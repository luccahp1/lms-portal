/**
 * Client emails (docs/client-emails.md). The portal emails each client's active portal logins from
 * hello@londonmarketingsolutions.ca:
 *
 *  - billing:  the first hour from 8 am on or after the 1st that a client has a sent invoice dated
 *              this month (LMS Dash drafts the monthly invoice on the 1st; it goes once it's sent).
 *  - due_soon: 3 days before an invoice is due, only if something is still left on it and no online
 *              payment for it is on its way. On autopay it's a heads-up that the charge is coming.
 *  - autopay_failed: an automatic charge failed (within the last 3 days) and the invoice is still
 *              unpaid, with Stripe's reason. Autopay never retries, so the client has to pay it.
 *  - report:   when last month's monthly report is published (emailed_at null), with its highlights.
 *  - update:   "new in your portal", only through announceUpdate with send: true (MCP
 *              announce_portal_update). Nothing scheduled ever sends one.
 *
 * The portal sends rather than LMS Dash because only the portal knows who logs in for a client,
 * whether autopay is on, and which Stripe payments are still on their way to Dash. Dash stays the
 * source of the amounts: everything here reads the invoices Dash pushed.
 *
 * Every send is one email_sends row per (client, kind, key), inserted before the email goes, so a
 * rerun, a restart or a second server process never sends it twice. A row left at "sending" by a
 * crash is never retried (it may have gone); a "failed" one is retried up to MAX_ATTEMPTS times.
 *
 * Nothing scheduled goes unless the agency's Automations switches (./automations.ts, set in LMS
 * Dash) allow it: the main "Send client emails automatically" and the email's own. The words come
 * from the agency's edited templates when there are any (src/lib/email/copy.ts otherwise).
 */
import { and, desc, eq, inArray, isNull, lt, sql } from "drizzle-orm";
import { db } from "@/db";
import { agencies, autopay, clients, emailSends, invoices, monthlyReports, onlinePayments } from "@/db/schema";
import { autopayDay } from "@/lib/billing";
import { sendMail, smtpConfig, verifySmtp } from "@/lib/email/send";
import { autopayFailedEmail, billingEmail, dueSoonEmail, reportEmail, updateEmail, type BillingLine, type Rendered, type UpdateSection } from "@/lib/email/messages";
import type { Copy, TemplateKind } from "@/lib/email/copy";
import { SAMPLE_HIGHLIGHTS, SAMPLE_UPDATE, sampleEmail } from "@/lib/email/samples";
import { copiesFor, emailAllowed, switchesFor } from "./automations";
import { dueReportMonth } from "@/lib/monthly-report";
import { TIME_ZONE } from "@/lib/format";
import { leftOn } from "./invoices";
import { inFlight } from "./online-pay";
import { assertAdmin, resolveClientId, type Viewer } from "./viewer";
import { notifyClient } from "./notifications";
import { loginsByClient } from "./companies";
import { switchedOff, type EmailPref } from "./email-prefs";

export type EmailKind = "billing" | "due_soon" | "autopay_failed" | "report" | "update";

/** Scheduled emails wait until this hour (Toronto time), so nobody gets a bill at 1 am. */
export const SEND_FROM_HOUR = 8;
/** How many days before the due date the reminder goes. */
export const REMIND_DAYS_BEFORE = 3;
const MAX_ATTEMPTS = 3;
export const CHANGELOG_URL = "https://londonmarketingsolutions.ca/updates.html";

function appUrl(): string {
  return (process.env.APP_URL || "http://localhost:3000").replace(/\/+$/, "");
}

function dayOf(at: Date): string {
  return at.toLocaleDateString("en-CA", { timeZone: TIME_ZONE });
}

function hourOf(at: Date): number {
  return Number(at.toLocaleString("en-CA", { timeZone: TIME_ZONE, hour: "numeric", hourCycle: "h23" }));
}

function addDays(day: string, n: number): string {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export type PlannedEmail = {
  agencyId: string;
  clientId: string;
  client: string;
  kind: EmailKind;
  key: string;
  to: string[];
  mail: Rendered;
  detail: Record<string, unknown>;
  /** Runs once the email is accepted (the report's emailed_at). */
  after?: () => Promise<void>;
};

type Person = { userId: string; email: string; name: string };

/** Who hears about a client's account: its active portal logins. */
async function recipientsByClient(clientIds: string[]): Promise<Map<string, Person[]>> {
  const out = new Map<string, Person[]>();
  for (const [clientId, people] of await loginsByClient(clientIds)) {
    const ok = people.filter((p) => p.email.includes("@"));
    if (ok.length) out.set(clientId, ok);
  }
  return out;
}

/**
 * Whether autopay will charge this invoice, by the same rule as runAutopay
 * (src/lib/data/autopay.ts): autopay on with a saved method, the invoice came due while it was on,
 * no automatic charge made for it yet, and its charge day hasn't passed.
 */
function autopayWillPay(
  ap: typeof autopay.$inferSelect | undefined,
  inv: { number: string; dueOn: string },
  mine: { autoInvoice: string | null }[],
  today: string,
): boolean {
  if (!ap || ap.status !== "active" || !ap.paymentMethodId || !ap.activeSince) return false;
  if (inv.dueOn < dayOf(ap.activeSince)) return false;
  if (mine.some((p) => p.autoInvoice === inv.number)) return false;
  return autopayDay(inv.dueOn) >= today;
}

/** Everything the scheduled job would send right now, not yet sent. Sends nothing. */
export async function planClientEmails(at: Date = new Date(), only?: { agencyId: string }): Promise<PlannedEmail[]> {
  const today = dayOf(at);
  const month = today.slice(0, 7);
  const out: PlannedEmail[] = [];

  const all = await db
    .select({ id: clients.id, agencyId: clients.agencyId, name: clients.name, payInstructions: agencies.paymentInstructions })
    .from(clients)
    .innerJoin(agencies, eq(agencies.id, clients.agencyId))
    .where(only ? eq(clients.agencyId, only.agencyId) : undefined);
  const people = await recipientsByClient(all.map((c) => c.id));
  const withPeople = all.filter((c) => people.has(c.id));
  if (!withPeople.length) return out;
  const ids = withPeople.map((c) => c.id);
  const off = await switchedOff([...people.values()].flat().map((p) => p.userId));
  const copies = new Map<string, Partial<Record<TemplateKind, Copy>>>();
  for (const a of new Set(withPeople.map((c) => c.agencyId))) copies.set(a, await copiesFor(a));

  const [sent, sentInvoices, autopays, pays, reports] = await Promise.all([
    db
      .select({ clientId: emailSends.clientId, kind: emailSends.kind, key: emailSends.key, status: emailSends.status, attempts: emailSends.attempts, sentAt: emailSends.sentAt, detail: emailSends.detail })
      .from(emailSends)
      .where(inArray(emailSends.clientId, ids)),
    db.select().from(invoices).where(and(inArray(invoices.clientId, ids), eq(invoices.status, "sent"))),
    db.select().from(autopay).where(inArray(autopay.clientId, ids)),
    db.select().from(onlinePayments).where(inArray(onlinePayments.clientId, ids)),
    db
      .select()
      .from(monthlyReports)
      .where(and(inArray(monthlyReports.clientId, ids), isNull(monthlyReports.emailedAt), eq(monthlyReports.month, `${dueReportMonth(today)}-01`))),
  ]);

  /** Not sent yet, or failed and still worth another try. */
  const open = (clientId: string, kind: EmailKind, key: string) => {
    const s = sent.find((r) => r.clientId === clientId && r.kind === kind && r.key === key);
    return !s || (s.status === "failed" && s.attempts < MAX_ATTEMPTS);
  };

  for (const c of withPeople) {
    try {
      await planClient(c);
    } catch (err) {
      console.error(`client emails for ${c.name} could not be planned`, err);
    }
  }
  return out;

  async function planClient(c: (typeof withPeople)[number]) {
    const everyone = people.get(c.id)!;
    /** The people here who want this email (Settings > Emails). */
    const wanting = (kind: EmailPref) => everyone.filter((p) => !off(p.userId, kind));
    const names = (to: Person[]) => to.map((p) => p.name);
    const emails = (to: Person[]) => to.map((p) => p.email);
    const ap = autopays.find((a) => a.clientId === c.id);
    const mine = pays.filter((p) => p.clientId === c.id);
    const covered = new Set(mine.filter(inFlight).flatMap((p) => p.invoiceNumbers));
    const billingUrl = `${appUrl()}/portal/billing`;
    const owed = sentInvoices
      .filter((i) => i.clientId === c.id && leftOn(i) > 0 && !covered.has(i.number))
      .sort((a, b) => a.dueOn.localeCompare(b.dueOn));
    const label = ap?.label || "your saved card or bank account";
    const copy = copies.get(c.agencyId) ?? {};

    // The month's invoice is out.
    const fresh = owed.filter((i) => i.issuedOn.startsWith(month));
    const billTo = wanting("billing");
    if (fresh.length && billTo.length && open(c.id, "billing", month)) {
      const lines: BillingLine[] = owed.map((i) => ({
        number: i.number,
        description: i.description,
        dueOn: i.dueOn,
        leftCents: leftOn(i),
        autopayOn: autopayWillPay(ap, i, mine, today) ? autopayDay(i.dueOn) : null,
      }));
      out.push({
        agencyId: c.agencyId,
        clientId: c.id,
        client: c.name,
        kind: "billing",
        key: month,
        to: emails(billTo),
        detail: { invoices: owed.map((i) => i.number) },
        mail: billingEmail({
          names: names(billTo),
          month,
          today,
          lines,
          owingCents: lines.reduce((s, l) => s + l.leftCents, 0),
          autopayLabel: label,
          payInstructions: c.payInstructions,
          billingUrl,
          clientName: c.name,
          copy: copy.billing,
        }),
      });
    }

    // 3 days before it's due, still unpaid.
    const billedJustNow = new Set(
      sent
        .filter((s) => s.clientId === c.id && s.kind === "billing" && s.status === "sent" && s.sentAt && at.getTime() - s.sentAt.getTime() < REMIND_DAYS_BEFORE * 86_400_000)
        .flatMap((s) => ((s.detail as { invoices?: string[] }).invoices ?? [])),
    );
    for (const i of owed) {
      if (today < addDays(i.dueOn, -REMIND_DAYS_BEFORE) || today >= i.dueOn) continue;
      // The billing email lists every open invoice, so one that just went (or goes now) is reminder enough.
      // People who don't get the billing email were told nothing, so they still get this one.
      const told = billedJustNow.has(i.number) || out.some((o) => o.clientId === c.id && o.kind === "billing");
      const remind = wanting("due_soon").filter((p) => !told || off(p.userId, "billing"));
      if (!remind.length) continue;
      if (!open(c.id, "due_soon", i.number)) continue;
      // A recent failed automatic charge gets its own email, which already asks them to pay.
      if (mine.some((p) => p.status === "failed" && p.autoInvoice === i.number && at.getTime() - p.updatedAt.getTime() <= REMIND_DAYS_BEFORE * 86_400_000)) continue;
      const auto = autopayWillPay(ap, i, mine, today);
      out.push({
        agencyId: c.agencyId,
        clientId: c.id,
        client: c.name,
        kind: "due_soon",
        key: i.number,
        to: emails(remind),
        detail: { invoice: i.number, leftCents: leftOn(i), autopay: auto },
        mail: dueSoonEmail({
          names: names(remind),
          invoice: { number: i.number, description: i.description, dueOn: i.dueOn, amountCents: i.amountCents, leftCents: leftOn(i) },
          autopay: auto ? { on: autopayDay(i.dueOn), label } : null,
          billingUrl,
          clientName: c.name,
          copy: auto ? copy.due_soon_autopay : copy.due_soon,
        }),
      });
    }

    // An automatic charge failed: they have to pay it themselves. Nobody can switch this one off.
    for (const p of mine) {
      if (p.status !== "failed" || !p.autoInvoice || at.getTime() - p.updatedAt.getTime() > REMIND_DAYS_BEFORE * 86_400_000) continue;
      const inv = owed.find((i) => i.number === p.autoInvoice);
      if (!inv || !open(c.id, "autopay_failed", p.id)) continue;
      out.push({
        agencyId: c.agencyId,
        clientId: c.id,
        client: c.name,
        kind: "autopay_failed",
        key: p.id,
        to: emails(everyone),
        detail: { invoice: inv.number, problem: p.problem },
        mail: autopayFailedEmail({
          names: names(everyone),
          invoice: { number: inv.number, description: inv.description, dueOn: inv.dueOn, leftCents: leftOn(inv) },
          label: ap?.label || "your saved card or bank account",
          problem: p.problem,
          billingUrl,
          clientName: c.name,
          copy: copy.autopay_failed,
        }),
      });
    }

    // Last month's report is out.
    for (const r of reports.filter((r) => r.clientId === c.id)) {
      const m = String(r.month).slice(0, 7);
      const markEmailed = async () => {
        await db.update(monthlyReports).set({ emailedAt: new Date() }).where(eq(monthlyReports.id, r.id));
      };
      if (!open(c.id, "report", m)) {
        // Sent before but emailed_at never got set (a crash in between): just record it.
        if (sent.some((s) => s.clientId === c.id && s.kind === "report" && s.key === m && s.status === "sent")) await markEmailed();
        continue;
      }
      const readers = wanting("report");
      if (!readers.length) continue;
      out.push({
        agencyId: c.agencyId,
        clientId: c.id,
        client: c.name,
        kind: "report",
        key: m,
        to: emails(readers),
        detail: { month: m },
        mail: reportEmail({ names: names(readers), month: m, highlights: r.data.highlights ?? [], reportUrl: `${appUrl()}/portal/results?month=${m}`, clientName: c.name, copy: copy.report }),
        after: markEmailed,
      });
    }
  }
}

export type SendResult = { clientId: string; client: string; kind: EmailKind; key: string; to: string[]; outcome: "sent" | "failed" | "skipped"; error?: string };

/**
 * Take the (client, kind, key) slot, then send. Returns "skipped" when someone else has it: sent
 * already, being sent right now, or out of retries.
 */
async function claimAndSend(p: PlannedEmail): Promise<SendResult> {
  const base = { clientId: p.clientId, client: p.client, kind: p.kind, key: p.key, to: p.to };
  const values = { recipients: p.to, subject: p.mail.subject, detail: p.detail, status: "sending", error: "" };
  let [row] = await db
    .insert(emailSends)
    .values({ agencyId: p.agencyId, clientId: p.clientId, kind: p.kind, key: p.key, ...values, attempts: 1 })
    .onConflictDoNothing()
    .returning({ id: emailSends.id });
  if (!row) {
    [row] = await db
      .update(emailSends)
      .set({ ...values, attempts: sql`${emailSends.attempts} + 1` })
      .where(
        and(
          eq(emailSends.clientId, p.clientId),
          eq(emailSends.kind, p.kind),
          eq(emailSends.key, p.key),
          eq(emailSends.status, "failed"),
          lt(emailSends.attempts, MAX_ATTEMPTS),
        ),
      )
      .returning({ id: emailSends.id });
  }
  if (!row) return { ...base, outcome: "skipped" };
  try {
    await sendMail({ to: p.to, subject: p.mail.subject, html: p.mail.html, text: p.mail.text });
  } catch (err) {
    const error = (err instanceof Error ? err.message : String(err)).slice(0, 500);
    await db.update(emailSends).set({ status: "failed", error }).where(eq(emailSends.id, row.id));
    return { ...base, outcome: "failed", error };
  }
  await db.update(emailSends).set({ status: "sent", sentAt: new Date() }).where(eq(emailSends.id, row.id));
  await p.after?.();
  return { ...base, outcome: "sent" };
}

/**
 * The hourly job: send whatever is due. Waits until 8 am Toronto time, does nothing without
 * SMTP_HOST, never throws per email.
 */
export async function runClientEmails(at: Date = new Date(), only?: { agencyId: string; anyHour?: boolean }): Promise<SendResult[]> {
  if (!smtpConfig()) return [];
  if (!only?.anyHour && hourOf(at) < SEND_FROM_HOUR) return [];
  const out: SendResult[] = [];
  const planned = await planClientEmails(at, only);
  const switches = new Map<string, Awaited<ReturnType<typeof switchesFor>>>();
  for (const a of new Set(planned.map((p) => p.agencyId))) switches.set(a, await switchesFor(a));
  for (const p of planned.filter((x) => emailAllowed(switches.get(x.agencyId)!, x.kind))) {
    try {
      out.push(await claimAndSend(p));
    } catch (err) {
      console.error(`client email ${p.kind} ${p.key} for ${p.client} failed`, err);
    }
  }
  return out;
}

/* ── Admin (MCP) ─────────────────────────────────────────────────────── */

/** What's been sent lately, what the job would send now, and whether mail is set up. */
export async function emailStatus(viewer: Viewer, opts: { clientId?: string; limit?: number } = {}) {
  assertAdmin(viewer);
  const cid = opts.clientId ? await resolveClientId(viewer, opts.clientId) : undefined;
  const cfg = smtpConfig();
  const recent = await db
    .select({
      client: clients.name,
      clientId: emailSends.clientId,
      kind: emailSends.kind,
      key: emailSends.key,
      status: emailSends.status,
      subject: emailSends.subject,
      recipients: emailSends.recipients,
      error: emailSends.error,
      attempts: emailSends.attempts,
      sentAt: emailSends.sentAt,
      createdAt: emailSends.createdAt,
    })
    .from(emailSends)
    .innerJoin(clients, eq(clients.id, emailSends.clientId))
    .where(and(eq(emailSends.agencyId, viewer.agencyId), cid ? eq(emailSends.clientId, cid) : undefined))
    .orderBy(desc(emailSends.createdAt))
    .limit(Math.min(opts.limit ?? 50, 200));
  const due = (await planClientEmails(new Date(), { agencyId: viewer.agencyId })).filter((p) => !cid || p.clientId === cid);
  const switches = await switchesFor(viewer.agencyId);
  return {
    sending: cfg ? { host: cfg.host, user: cfg.user, from: cfg.from } : null,
    sendsFrom: `${SEND_FROM_HOUR}:00 ${TIME_ZONE}`,
    /** Held by CLIENT_EMAILS=off in .env, whatever the switches say. */
    heldByEnv: process.env.CLIENT_EMAILS === "off",
    // switchedOn: the Automations switches let the hourly job send it. Off ones wait.
    dueNow: due.map((p) => ({ client: p.client, clientId: p.clientId, kind: p.kind, key: p.key, to: p.to, subject: p.mail.subject, switchedOn: emailAllowed(switches, p.kind) })),
    recent,
  };
}

/** Sign in to the mail server without sending anything. */
export async function checkMailLogin(viewer: Viewer) {
  assertAdmin(viewer);
  return verifySmtp();
}

/** Send what's due now for this agency (the same as the hourly job, switches included, without waiting for it). */
export async function sendDueEmails(viewer: Viewer) {
  assertAdmin(viewer);
  if (!smtpConfig()) throw new Error("SMTP_HOST is not set, so nothing can be sent. docs/client-emails.md, Setup.");
  return runClientEmails(new Date(), { agencyId: viewer.agencyId, anyHour: true });
}

export async function setUpdateEmails(viewer: Viewer, clientId: string, on: boolean) {
  assertAdmin(viewer);
  const id = await resolveClientId(viewer, clientId);
  await db.update(clients).set({ updateEmails: on }).where(eq(clients.id, id));
  return { clientId: id, updateEmails: on };
}

export type Announcement = {
  /** Unique per announcement, e.g. the release date "2026-12-02". A client gets each one once. */
  release: string;
  title: string;
  summary: string[];
  sections: UpdateSection[];
  changelogUrl?: string;
};

/**
 * "New in your portal". Without send it only shows the email and who would get it. testTo sends
 * one copy to that address and records nothing. send: true emails every client with update
 * emails on (or just clientIds), once per release.
 */
export async function announceUpdate(
  viewer: Viewer,
  a: Announcement,
  opts: { send?: boolean; testTo?: string; clientIds?: string[] } = {},
) {
  assertAdmin(viewer);
  const changelogUrl = a.changelogUrl || `${CHANGELOG_URL}#${a.release}`;
  const copy = (await copiesFor(viewer.agencyId)).update;
  const render = (names: string[]) =>
    updateEmail({ names, title: a.title, summary: a.summary, sections: a.sections, changelogUrl, portalUrl: `${appUrl()}/portal`, copy });

  if (opts.testTo) {
    const mail = render([]);
    await sendMail({ to: [opts.testTo], ...mail });
    return { test: true, sentTo: opts.testTo, subject: mail.subject };
  }

  const ids = opts.clientIds?.length ? await Promise.all(opts.clientIds.map((c) => resolveClientId(viewer, c))) : null;
  const targets = await db
    .select({ id: clients.id, name: clients.name, updateEmails: clients.updateEmails })
    .from(clients)
    .where(and(eq(clients.agencyId, viewer.agencyId), ids ? inArray(clients.id, ids) : undefined));
  const people = await recipientsByClient(targets.map((t) => t.id));
  const already = await db
    .select({ clientId: emailSends.clientId, status: emailSends.status })
    .from(emailSends)
    .where(and(eq(emailSends.agencyId, viewer.agencyId), eq(emailSends.kind, "update"), eq(emailSends.key, a.release)));

  const plan = targets.map((t) => {
    const to = people.get(t.id) ?? [];
    const prior = already.find((s) => s.clientId === t.id);
    const skip = !t.updateEmails ? "update emails off" : !to.length ? "no portal login" : prior && prior.status !== "failed" ? `already ${prior.status}` : null;
    return { t, to, skip };
  });

  if (!opts.send) {
    const sample = render(plan.find((p) => !p.skip)?.to.map((p) => p.name) ?? []);
    return {
      preview: true,
      subject: sample.subject,
      text: sample.text,
      changelogUrl,
      clients: plan.map((p) => ({ client: p.t.name, clientId: p.t.id, to: p.to.map((x) => x.email), skip: p.skip })),
      next: "Show this to Lucca. Only after he says yes, call again with send: true.",
    };
  }

  // The bell too, for every client (also those with update emails off), once per release.
  for (const p of plan) {
    await notifyClient(p.t.id, { kind: "update", title: `New in your portal: ${a.title}`, body: a.summary.join(" "), href: "/portal", key: `release:${a.release}` });
  }
  const results: SendResult[] = [];
  for (const p of plan) {
    if (p.skip) {
      results.push({ clientId: p.t.id, client: p.t.name, kind: "update", key: a.release, to: p.to.map((x) => x.email), outcome: "skipped", error: p.skip });
      continue;
    }
    results.push(
      await claimAndSend({
        agencyId: viewer.agencyId,
        clientId: p.t.id,
        client: p.t.name,
        kind: "update",
        key: a.release,
        to: p.to.map((x) => x.email),
        mail: render(p.to.map((x) => x.name)),
        detail: { title: a.title, changelogUrl },
      }),
    );
  }
  return { preview: false, results };
}

/* ── Previews for the Automations editor ─────────────────────────────── */

export type Preview = { mail: Rendered; to: string[]; client: string | null; source: "sample" | "client"; note: string };

/**
 * One email drawn with the given words: with made-up numbers, or with a real client's (their
 * people, open invoices, autopay, last report). When the client has nothing for this email (no
 * open invoice, no report yet) it falls back to the sample numbers with their name and says so.
 * Sends nothing and records nothing.
 */
export async function previewEmail(agencyId: string, kind: TemplateKind, copy: Copy | null, clientId?: string, at: Date = new Date()): Promise<Preview> {
  const portal = appUrl();
  if (!clientId) return { mail: sampleEmail(kind, { portal, copy }), to: [], client: null, source: "sample", note: "Sample numbers." };
  const [c] = await db
    .select({ id: clients.id, name: clients.name, payInstructions: agencies.paymentInstructions })
    .from(clients)
    .innerJoin(agencies, eq(agencies.id, clients.agencyId))
    .where(and(eq(clients.id, clientId), eq(clients.agencyId, agencyId)));
  if (!c) throw new Error("Not found: that client isn't in this agency.");
  const people = (await recipientsByClient([c.id])).get(c.id) ?? [];
  const names = people.map((p) => p.name);
  const to = people.map((p) => p.email);
  const today = dayOf(at);
  const billingUrl = `${portal}/portal/billing`;
  const sample = (why: string): Preview => ({
    mail: sampleEmail(kind, { portal, copy, names: names.length ? names : undefined, clientName: c.name }),
    to,
    client: c.name,
    source: "sample",
    note: `${c.name} ${why}, so this shows sample numbers with their name.`,
  });
  const real = (mail: Rendered, note = ""): Preview => ({ mail, to, client: c.name, source: "client", note: note || `${c.name}'s real numbers.` });

  const [open, aps, pays, reports] = await Promise.all([
    db.select().from(invoices).where(and(eq(invoices.clientId, c.id), eq(invoices.status, "sent"))),
    db.select().from(autopay).where(eq(autopay.clientId, c.id)),
    db.select().from(onlinePayments).where(eq(onlinePayments.clientId, c.id)),
    db.select().from(monthlyReports).where(eq(monthlyReports.clientId, c.id)).orderBy(desc(monthlyReports.month)).limit(1),
  ]);
  const ap = aps[0];
  const label = ap?.label || "your saved card or bank account";
  const covered = new Set(pays.filter(inFlight).flatMap((p) => p.invoiceNumbers));
  const owed = open.filter((i) => leftOn(i) > 0 && !covered.has(i.number)).sort((a, b) => a.dueOn.localeCompare(b.dueOn));
  const next = owed.find((i) => i.dueOn >= today) ?? owed[0];
  const asInvoice = (i: (typeof owed)[number]) => ({ number: i.number, description: i.description, dueOn: i.dueOn, amountCents: i.amountCents, leftCents: leftOn(i) });

  switch (kind) {
    case "billing": {
      if (!owed.length) return sample("has nothing owing");
      const lines: BillingLine[] = owed.map((i) => ({ number: i.number, description: i.description, dueOn: i.dueOn, leftCents: leftOn(i), autopayOn: autopayWillPay(ap, i, pays, today) ? autopayDay(i.dueOn) : null }));
      return real(
        billingEmail({ names, month: today.slice(0, 7), today, lines, owingCents: lines.reduce((s, l) => s + l.leftCents, 0), autopayLabel: label, payInstructions: c.payInstructions, billingUrl, clientName: c.name, copy }),
      );
    }
    case "due_soon":
      if (!next) return sample("has no open invoice");
      return real(dueSoonEmail({ names, invoice: asInvoice(next), billingUrl, clientName: c.name, copy }));
    case "due_soon_autopay":
      if (!next) return sample("has no open invoice");
      return real(
        dueSoonEmail({ names, invoice: asInvoice(next), autopay: { on: autopayDay(next.dueOn), label: ap?.label || "Visa ending 4242" }, billingUrl, clientName: c.name, copy }),
        ap?.label ? "" : `${c.name}'s real invoice; they have no saved card, so it shows a sample one.`,
      );
    case "autopay_failed": {
      const failed = pays.filter((p) => p.status === "failed" && p.autoInvoice).sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())[0];
      const inv = (failed && open.find((i) => i.number === failed.autoInvoice)) || next;
      if (!inv) return sample("has no open invoice");
      return real(
        autopayFailedEmail({ names, invoice: asInvoice(inv), label: ap?.label || "Visa ending 4242", problem: failed?.problem || "Your card was declined.", billingUrl, clientName: c.name, copy }),
        failed ? "" : `${c.name}'s real invoice; no charge of theirs has failed, so the reason is a sample.`,
      );
    }
    case "report": {
      const r = reports[0];
      if (!r) return sample("has no published report yet");
      const m = String(r.month).slice(0, 7);
      const highlights = r.data.highlights?.length ? r.data.highlights : SAMPLE_HIGHLIGHTS;
      return real(reportEmail({ names, month: m, highlights, reportUrl: `${portal}/portal/results?month=${m}`, clientName: c.name, copy }));
    }
    case "update":
      return real(
        updateEmail({ names, ...SAMPLE_UPDATE, changelogUrl: CHANGELOG_URL, portalUrl: `${portal}/portal`, copy }),
        "Their name; the announcement text is a sample, since each announcement brings its own.",
      );
  }
}
