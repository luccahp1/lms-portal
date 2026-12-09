import { and, desc, eq, gt, inArray, isNotNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { actionItems, autopay, clients, invoices, notifications, onlinePayments, users } from "@/db/schema";
import { autopayDay } from "@/lib/billing";
import { formatDate, formatMoney, TIME_ZONE } from "@/lib/format";
import { leftOn } from "./invoices";
import { inFlight } from "./online-pay";
import { assertAdmin, resolveClientId, type Viewer } from "./viewer";

// The bell in the client portal's top bar. Each client has their own list; everyone at that client
// sees it, and each person's own notifications_seen_at decides whether it glows for them.
// Notifications are made by the data functions as things happen (an invoice sent, a reply, a payment)
// and by the hourly job (bills coming due). docs/notifications.md.

export type NoticeKind =
  | "invoice"
  | "payment"
  | "reminder"
  | "pricing"
  | "autopay"
  | "message"
  | "request"
  | "website"
  | "file"
  | "todo"
  | "report"
  | "update"
  | "work";

export type NoticeInput = {
  kind: NoticeKind;
  title: string;
  body?: string;
  /** A path inside the portal. Anything else is dropped, so a notification can't send a client off-site. */
  href?: string;
  /** Makes it happen once per client: a second notification with the same key is ignored. */
  key?: string;
};

const LIST_LIMIT = 30;
const BODY_MAX = 240;

export function cleanHref(href: string | undefined): string {
  const h = (href ?? "").trim();
  return h.startsWith("/portal") && !h.startsWith("//") ? h : "";
}

function snippet(text: string, max = BODY_MAX) {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length > max ? flat.slice(0, max - 1).trimEnd() + "…" : flat;
}

/**
 * Add a notification to a client's bell. Never throws: a notification is a nicety, and the thing
 * that caused it (a payment, an invoice) must not fail because of it. Returns whether one was added.
 */
export async function notifyClient(clientId: string, n: NoticeInput): Promise<boolean> {
  try {
    const [client] = await db.select({ agencyId: clients.agencyId }).from(clients).where(eq(clients.id, clientId));
    if (!client) return false;
    const rows = await db
      .insert(notifications)
      .values({
        agencyId: client.agencyId,
        clientId,
        kind: n.kind,
        title: snippet(n.title, 160),
        body: snippet(n.body ?? ""),
        href: cleanHref(n.href),
        key: n.key ?? null,
      })
      .onConflictDoNothing()
      .returning({ id: notifications.id });
    return rows.length > 0;
  } catch (err) {
    console.warn("notification failed:", err instanceof Error ? err.message : err);
    return false;
  }
}

/** The bell: the newest notifications for the viewer's client, and how many are new to this person. */
export async function listNotifications(viewer: Viewer, clientId?: string, limit = LIST_LIMIT) {
  const id = await resolveClientId(viewer, clientId);
  const [items, [me]] = await Promise.all([
    db
      .select({
        id: notifications.id,
        kind: notifications.kind,
        title: notifications.title,
        body: notifications.body,
        href: notifications.href,
        createdAt: notifications.createdAt,
      })
      .from(notifications)
      .where(eq(notifications.clientId, id))
      .orderBy(desc(notifications.createdAt))
      .limit(limit),
    viewer.role === "client"
      ? db.select({ seenAt: users.notificationsSeenAt }).from(users).where(eq(users.id, viewer.userId))
      : Promise.resolve([{ seenAt: null as Date | null }]),
  ]);
  const seenAt = me?.seenAt ?? null;
  const unread = viewer.role === "client" ? items.filter((n) => !seenAt || n.createdAt > seenAt).length : 0;
  return { items: items.map((n) => ({ ...n, unread: viewer.role === "client" && (!seenAt || n.createdAt > seenAt) })), unread, seenAt };
}

/** The client opened the bell: it stops glowing until something new comes in. Previews never mark. */
export async function markNotificationsSeen(viewer: Viewer) {
  await resolveClientId(viewer);
  if (viewer.previewBy || viewer.role !== "client") return;
  await db.update(users).set({ notificationsSeenAt: new Date() }).where(eq(users.id, viewer.userId));
}

/** Admin (LMS Dash, MCP): post a notification to a client by hand, e.g. "Your new logo is ready". */
export async function postClientNotification(viewer: Viewer, clientId: string, input: { title: string; body?: string; href?: string }) {
  assertAdmin(viewer);
  const id = await resolveClientId(viewer, clientId);
  const title = input.title.trim();
  if (!title) throw new Error("A notification needs a title");
  await notifyClient(id, { kind: "update", title, body: input.body, href: input.href || "/portal" });
}

/* ── Invoice notices: shared by every place an invoice is written ────── */

type InvoiceLike = { number: string; description?: string; amountCents: number; paidCents?: number; dueOn: string; status: string };

export function payHref(number: string) {
  return `/portal/billing#pay-${encodeURIComponent(number)}`;
}

/** What a client hears about an invoice after it was created or changed. Drafts are invisible to them. */
export async function noticeInvoiceChange(clientId: string, before: InvoiceLike | null, after: InvoiceLike) {
  if (after.status === "draft") return;
  const name = `Invoice ${after.number}`;
  if (!before || before.status === "draft") {
    await notifyClient(clientId, {
      kind: "invoice",
      title: after.status === "paid" ? `${name} is paid` : `New invoice: ${after.number} for ${formatMoney(after.amountCents)}`,
      body: after.status === "paid" ? after.description || "" : `${after.description ? after.description + ". " : ""}Due ${formatDate(after.dueOn)}.`,
      href: after.status === "paid" ? "/portal/billing#invoices" : payHref(after.number),
      key: `invoice:${after.number}:sent`,
    });
    return;
  }
  if (before.status !== "paid" && after.status === "paid") {
    await notifyClient(clientId, {
      kind: "payment",
      title: `${name} is paid in full. Thank you!`,
      href: "/portal/billing#invoices",
      key: `invoice:${after.number}:paid`,
    });
    return;
  }
  const changes: string[] = [];
  if (before.amountCents !== after.amountCents) changes.push(`it's now ${formatMoney(after.amountCents)} (was ${formatMoney(before.amountCents)})`);
  if (before.dueOn !== after.dueOn) changes.push(`it's now due ${formatDate(after.dueOn)}`);
  if (changes.length) {
    await notifyClient(clientId, {
      kind: "invoice",
      title: `${name} was updated`,
      body: changes.join(", and ").replace(/^./, (c) => c.toUpperCase()) + ".",
      href: after.status === "paid" ? "/portal/billing#invoices" : payHref(after.number),
    });
  }
}

/* ── The hourly job: bills coming due and past due, to-dos due ───────── */

const SOON_DAYS = 3;

function addDays(day: string, n: number) {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/**
 * Reminders in the bell (not emails, so the email switches don't hold them): an invoice due within
 * three days, one past due, and a to-do due tomorrow. Each happens once per invoice and due date.
 * Safe to run as often as you like. Returns how many were added.
 */
export async function runNotificationReminders(at: Date = new Date(), only?: { agencyId: string }): Promise<number> {
  const day = at.toLocaleDateString("en-CA", { timeZone: TIME_ZONE });
  const soon = addDays(day, SOON_DAYS);
  let added = 0;

  const open = await db
    .select()
    .from(invoices)
    .where(and(eq(invoices.status, "sent"), only ? eq(invoices.agencyId, only.agencyId) : undefined));
  const owing = open.filter((i) => leftOn(i) > 0 && i.dueOn <= soon);
  if (owing.length) {
    const ids = [...new Set(owing.map((i) => i.clientId))];
    const [auto, pending] = await Promise.all([
      db.select().from(autopay).where(and(inArray(autopay.clientId, ids), eq(autopay.status, "active"))),
      db.select().from(onlinePayments).where(inArray(onlinePayments.clientId, ids)),
    ]);
    for (const inv of owing) {
      // Money already on its way for this invoice: nothing to remind them of.
      if (pending.some((p) => p.clientId === inv.clientId && inFlight(p) && (p.kind === "balance" || p.invoiceNumbers.includes(inv.number)))) continue;
      const left = formatMoney(leftOn(inv));
      const ap = auto.find((a) => a.clientId === inv.clientId);
      if (inv.dueOn < day) {
        added += Number(
          await notifyClient(inv.clientId, {
            kind: "reminder",
            title: `Invoice ${inv.number} is past due`,
            body: `${left} was due ${formatDate(inv.dueOn)}. You can pay it online in Billing.`,
            href: payHref(inv.number),
            key: `overdue:${inv.number}:${inv.dueOn}`,
          }),
        );
      } else if (ap && ap.activeSince && autopayDay(inv.dueOn) >= day) {
        added += Number(
          await notifyClient(inv.clientId, {
            kind: "autopay",
            title: `Autopay will pay invoice ${inv.number} on ${formatDate(autopayDay(inv.dueOn))}`,
            body: `${left} from ${ap.label || "your saved payment method"}. Nothing for you to do.`,
            href: "/portal/billing#autopay",
            key: `due-soon:${inv.number}:${inv.dueOn}`,
          }),
        );
      } else {
        added += Number(
          await notifyClient(inv.clientId, {
            kind: "reminder",
            title: `Invoice ${inv.number} is due ${inv.dueOn === day ? "today" : formatDate(inv.dueOn)}`,
            body: `${left} left to pay.`,
            href: payHref(inv.number),
            key: `due-soon:${inv.number}:${inv.dueOn}`,
          }),
        );
      }
    }
  }

  const tomorrow = addDays(day, 1);
  const todos = await db
    .select({ id: actionItems.id, clientId: actionItems.clientId, title: actionItems.title, dueOn: actionItems.dueOn })
    .from(actionItems)
    .where(
      and(
        eq(actionItems.status, "open"),
        isNotNull(actionItems.dueOn),
        gt(actionItems.dueOn, day),
        sql`${actionItems.dueOn} <= ${tomorrow}`,
        only ? eq(actionItems.agencyId, only.agencyId) : undefined,
      ),
    );
  for (const t of todos) {
    added += Number(
      await notifyClient(t.clientId, {
        kind: "todo",
        title: `To-do due tomorrow: ${t.title}`,
        href: "/portal/todos",
        key: `todo-due:${t.id}:${t.dueOn}`,
      }),
    );
  }
  return added;
}

