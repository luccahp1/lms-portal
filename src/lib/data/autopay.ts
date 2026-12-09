/**
 * Autopay: a client saves a card or bank account with Stripe once, and the portal charges each
 * sent invoice by itself the day before it is due (the 15th for the monthly invoice due the 16th).
 * Clients on autopay get 5% off their monthly fee: LMS Dash reads `listAutopay` when it starts the
 * monthly invoice and adds the discount line. docs/autopay.md.
 *
 * Saving: a Stripe Checkout page in setup mode (no money moves). Stripe's webhook or the return
 * page brings back the setup intent; a card is ready at once, a bank account may wait on Stripe to
 * verify it ("verifying") and is ready on `setup_intent.succeeded`.
 *
 * Charging: `runAutopay` (hourly in production, src/instrumentation-node.ts) makes one
 * online_payments row per invoice with `autoInvoice` set, then a PaymentIntent on the saved method.
 * The row goes in first and is unique per (client, invoice), and the row id is Stripe's idempotency
 * key, so an invoice is charged at most once however often the run repeats or crashes. From there
 * it is an ordinary online payment: `settle` marks it paid, Dash imports it and sends it back.
 * A failed charge is not retried: Billing tells the client and shows the Pay button.
 */

import { and, eq, gte, isNotNull, notInArray } from "drizzle-orm";
import { db } from "@/db";
import { autopay, clients, invoices, onlinePayments } from "@/db/schema";
import { autopayDay } from "@/lib/billing";
import { TIME_ZONE } from "@/lib/format";
import {
  chargeSaved,
  createCustomer,
  createSetupCheckout,
  detachPaymentMethod,
  getCheckout,
  getPaymentIntent,
  getSetupIntent,
  methodLabel,
  stripeConfig,
  type CheckoutSession,
  type PaymentIntent,
  type PaymentMethod,
  type SetupIntent,
} from "@/lib/stripe";
import { notifyDashActivity } from "@/lib/webhook";
import { agenciesWith } from "./automations";
import { notifyClient } from "./notifications";
import { leftOn } from "./invoices";
import { closeOpenPages, hold, inFlight, onlinePayReady, settle, tell, type CheckoutOutcome, type OnlinePayment } from "./online-pay";
import { assertAdmin, resolveClientId, type Viewer } from "./viewer";

export type Autopay = typeof autopay.$inferSelect;
export type AutopayError = "preview" | "off" | "failed";

const SESSION_RE = /^cs_[A-Za-z0-9_]{8,200}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** How long a charge Stripe never answered keeps being retried under the same idempotency key (Stripe keeps keys 24 hours). */
const RETRY_HOURS = 20;

function appUrl(): string {
  return (process.env.APP_URL || "").replace(/\/+$/, "");
}

function dayOf(at: Date): string {
  return at.toLocaleDateString("en-CA", { timeZone: TIME_ZONE });
}

function method(type: string): string {
  return type === "acss_debit" ? "Bank debit (autopay)" : "Card (autopay)";
}

const AUTOPAY_NOTICE: Record<string, string> = {
  active: "Autopay is on. We'll pay each invoice the day before it's due",
  verifying: "We're confirming your bank account for autopay",
  off: "Autopay is off",
};

async function changed(clientId: string, status: string) {
  notifyDashActivity("autopay.updated", clientId, { status });
  const title = AUTOPAY_NOTICE[status];
  if (title) await notifyClient(clientId, { kind: "autopay", title, href: "/portal/billing#autopay" });
}

/* ── Turning it on and off ───────────────────────────────────────────── */

/**
 * A Stripe page where the client saves a card or bank account for autopay. Also how they change
 * the one on file: autopay stays on with the old one until the new one is ready.
 */
export async function startAutopaySetup(viewer: Viewer): Promise<{ ok: true; url: string } | { ok: false; error: AutopayError }> {
  if (viewer.role !== "client" || viewer.previewBy) return { ok: false, error: "preview" };
  if (!onlinePayReady()) return { ok: false, error: "off" };
  const clientId = await resolveClientId(viewer);
  const [row] = await db.select().from(autopay).where(eq(autopay.clientId, clientId));

  let customerId = row?.customerId ?? "";
  if (!customerId) {
    const [client] = await db.select({ name: clients.name }).from(clients).where(eq(clients.id, clientId));
    const made = await createCustomer({ name: client?.name ?? "", email: viewer.email, metadata: { client_id: clientId } });
    if (!made.ok) {
      console.warn("Stripe customer failed:", made.error);
      return { ok: false, error: "failed" };
    }
    customerId = made.data.id;
  }

  const billing = appUrl() + "/portal/billing";
  const made = await createSetupCheckout({ customerId, clientId, successUrl: billing + "?autopay={CHECKOUT_SESSION_ID}", cancelUrl: billing });
  if (!made.ok || !made.data.url) {
    console.warn("Stripe autopay setup failed:", made.ok ? "no url" : made.error);
    return { ok: false, error: "failed" };
  }
  const keep = row?.status === "active" || row?.status === "verifying";
  const values = {
    agencyId: viewer.agencyId,
    customerId,
    sessionId: made.data.id,
    status: keep ? row!.status : "setting_up",
    problem: "",
    enabledBy: viewer.userId,
    updatedAt: new Date(),
  };
  await db
    .insert(autopay)
    .values({ clientId, ...values })
    .onConflictDoUpdate({ target: autopay.clientId, set: values });
  return { ok: true, url: made.data.url };
}

/** Autopay off, by the client or an admin. The saved card or bank account is removed from Stripe. */
export async function turnOffAutopay(viewer: Viewer, clientId?: string): Promise<{ ok: boolean; error?: AutopayError }> {
  if (viewer.role === "client" && viewer.previewBy) return { ok: false, error: "preview" };
  const cid = await resolveClientId(viewer, clientId);
  const [row] = await db.select().from(autopay).where(eq(autopay.clientId, cid));
  if (!row || row.status === "off") return { ok: true };
  await db
    .update(autopay)
    .set({ status: "off", paymentMethodId: "", methodType: "", label: "", sessionId: null, setupIntentId: null, activeSince: null, problem: "", updatedAt: new Date() })
    .where(eq(autopay.clientId, cid));
  if (row.paymentMethodId) await detachPaymentMethod(row.paymentMethodId);
  await changed(cid, "off");
  return { ok: true };
}

/* ── Hearing back about a saved method ───────────────────────────────── */

/** The saved method is ready: autopay is on with it, and any method it replaces is removed. */
async function activate(row: Autopay, si: SetupIntent): Promise<"active" | "ignored"> {
  const pm = typeof si.payment_method === "object" && si.payment_method ? (si.payment_method as PaymentMethod) : null;
  if (!pm?.id) return "ignored";
  if (row.paymentMethodId === pm.id && row.status === "active") return "active";
  await db
    .update(autopay)
    .set({
      status: "active",
      paymentMethodId: pm.id,
      methodType: pm.type,
      label: methodLabel(pm),
      sessionId: null,
      setupIntentId: si.id,
      problem: "",
      activeSince: row.status === "active" && row.activeSince ? row.activeSince : new Date(),
      updatedAt: new Date(),
    })
    .where(eq(autopay.clientId, row.clientId));
  if (row.paymentMethodId && row.paymentMethodId !== pm.id) await detachPaymentMethod(row.paymentMethodId);
  await changed(row.clientId, "active");
  return "active";
}

export type SetupOutcome = "active" | "verifying" | "failed" | "open" | "expired" | "ignored";

/** What a finished (or expired) setup page means for the client's autopay, applied once. */
export async function applySetupSession(session: CheckoutSession, source: "return" | "checkout.session.completed" | "checkout.session.expired"): Promise<SetupOutcome> {
  if (session.mode !== "setup" || session.metadata?.autopay !== "1") return "ignored";
  const clientId = session.metadata?.client_id || session.client_reference_id || "";
  if (!UUID_RE.test(clientId)) return "ignored";
  const [row] = await db.select().from(autopay).where(eq(autopay.clientId, clientId));
  if (!row || row.sessionId !== session.id) return "ignored";

  if (source === "checkout.session.expired" || session.status === "expired") {
    await db
      .update(autopay)
      .set({ status: row.status === "setting_up" ? "off" : row.status, sessionId: null, updatedAt: new Date() })
      .where(and(eq(autopay.clientId, clientId), eq(autopay.sessionId, session.id)));
    return "expired";
  }
  if (session.status !== "complete") return "open";

  const siId = typeof session.setup_intent === "string" ? session.setup_intent : (session.setup_intent?.id ?? "");
  const si = await getSetupIntent(siId);
  if (!si.ok) throw new Error("Could not read setup intent " + siId + ": " + si.error);
  return applySetupIntent(si.data, row);
}

/** A setup intent's state, from the return page, the session's webhook or setup_intent.* webhooks. */
export async function applySetupIntent(si: SetupIntent, known?: Autopay): Promise<SetupOutcome> {
  let row = known;
  if (!row) {
    const clientId = si.metadata?.client_id ?? "";
    if (si.metadata?.autopay !== "1" || !UUID_RE.test(clientId)) return "ignored";
    [row] = await db.select().from(autopay).where(eq(autopay.clientId, clientId));
    if (!row || row.customerId !== si.customer) return "ignored";
    // The webhook carries the method as an id: read it again with the method filled in.
    if (typeof si.payment_method === "string") {
      const full = await getSetupIntent(si.id);
      if (!full.ok) throw new Error("Could not read setup intent " + si.id + ": " + full.error);
      si = full.data;
    }
  }
  if (row.status === "off" && row.setupIntentId !== si.id && !row.sessionId) return "ignored";

  if (si.status === "succeeded") return activate(row, si);
  if (si.status === "processing" || si.status === "requires_action") {
    await db
      .update(autopay)
      .set({ status: row.status === "active" ? "active" : "verifying", setupIntentId: si.id, sessionId: null, updatedAt: new Date() })
      .where(eq(autopay.clientId, row.clientId));
    if (row.status !== "active") await changed(row.clientId, "verifying");
    return "verifying";
  }
  const problem = si.last_setup_error?.message || "Stripe could not set up that payment method.";
  await db
    .update(autopay)
    .set({ status: row.status === "active" ? "active" : "off", setupIntentId: si.id, sessionId: null, problem, updatedAt: new Date() })
    .where(eq(autopay.clientId, row.clientId));
  return "failed";
}

/** The return page's check: only the client's own setup page. */
export async function confirmAutopayReturn(viewer: Viewer, sessionId: string): Promise<SetupOutcome | null> {
  if (!SESSION_RE.test(sessionId) || !stripeConfig()) return null;
  const clientId = await resolveClientId(viewer);
  const [row] = await db.select().from(autopay).where(and(eq(autopay.clientId, clientId), eq(autopay.sessionId, sessionId)));
  if (!row) {
    // Already applied by the webhook.
    const [now] = await db.select({ status: autopay.status }).from(autopay).where(eq(autopay.clientId, clientId));
    return now?.status === "active" ? "active" : now?.status === "verifying" ? "verifying" : null;
  }
  const s = await getCheckout(sessionId);
  if (!s.ok || (s.data.metadata?.client_id || s.data.client_reference_id) !== clientId) return null;
  return applySetupSession(s.data, "return");
}

/* ── Charging ────────────────────────────────────────────────────────── */

/**
 * What a payment intent means for the autopay charge it was made for, applied once. Payment
 * intents from the Pay buttons belong to a Checkout session and are ignored here.
 */
export async function applyIntent(pi: PaymentIntent, source: string): Promise<CheckoutOutcome> {
  const pid = pi.metadata?.payment_id ?? "";
  if (!UUID_RE.test(pid)) return "ignored";
  const [row] = await db.select().from(onlinePayments).where(eq(onlinePayments.id, pid));
  if (!row || !row.autoInvoice || (row.ref && row.ref !== pi.id)) return "ignored";
  const [ap] = await db.select({ methodType: autopay.methodType }).from(autopay).where(eq(autopay.clientId, row.clientId));
  const how = method(ap?.methodType || (row.method.startsWith("Bank") ? "acss_debit" : "card"));
  const now = new Date();

  if (source === "payment_intent.payment_failed" || source === "payment_intent.canceled" || ["requires_payment_method", "requires_action", "canceled"].includes(pi.status)) {
    const problem =
      pi.status === "requires_action"
        ? "Your bank asked to confirm this payment, which autopay can't do."
        : pi.last_payment_error?.message || "The payment was declined.";
    const done = await db
      .update(onlinePayments)
      .set({ status: "failed", ref: pi.id, method: how, problem, updatedAt: now })
      .where(and(eq(onlinePayments.id, row.id), notInArray(onlinePayments.status, ["paid", "held", "failed"])))
      .returning({ id: onlinePayments.id });
    if (done.length) await tell(row, "failed");
    return "failed";
  }

  if (pi.status === "processing") {
    const done = await db
      .update(onlinePayments)
      .set({ status: "processing", ref: pi.id, method: how, updatedAt: now })
      .where(and(eq(onlinePayments.id, row.id), eq(onlinePayments.status, "open")))
      .returning({ id: onlinePayments.id });
    if (done.length) await tell(row, "processing");
    return "processing";
  }

  if (pi.status !== "succeeded") return "open";
  const got = pi.amount_received ?? pi.amount;
  if (got !== row.amountCents || pi.currency.toLowerCase() !== row.currency) {
    return hold(row, pi.id, `Stripe took ${got} ${pi.currency}, autopay asked for ${row.amountCents} ${row.currency}. Refund ${pi.id} in Stripe.`);
  }
  return settle(row, pi.id, how);
}

async function charge(ap: Autopay, row: OnlinePayment, description: string): Promise<CheckoutOutcome> {
  const res = await chargeSaved({
    paymentId: row.id,
    customerId: ap.customerId,
    paymentMethodId: ap.paymentMethodId,
    methodType: ap.methodType,
    amountCents: row.amountCents,
    description,
    metadata: { client_id: row.clientId, kind: "invoice", autopay: "1", invoice_numbers: row.invoiceNumbers.join(",") },
  });
  if (res.ok) return applyIntent(res.data, "charge");
  if (res.intent) return applyIntent(res.intent, "charge");
  // No answer from Stripe: the charge may or may not exist. The row stays open and the next run asks
  // again under the same idempotency key, which returns whatever Stripe did the first time.
  await db.update(onlinePayments).set({ problem: res.error, updatedAt: new Date() }).where(eq(onlinePayments.id, row.id));
  console.warn(`Autopay ${row.id} got no answer from Stripe: ${res.error}`);
  return "open";
}

export type AutopayRun = { charged: { clientId: string; invoice: string; amountCents: number; outcome: CheckoutOutcome }[]; checked: number };

/**
 * Charge every invoice that has come due for autopay: sent, something left on it, its autopay day
 * (the day before it is due) has come, and it came due while autopay was on (an invoice already
 * overdue when the client turned autopay on is theirs to pay, not a surprise charge). Safe to run
 * as often as you like.
 */
export async function runAutopay(at: Date = new Date(), only?: { agencyId: string; clientId?: string }): Promise<AutopayRun> {
  const out: AutopayRun = { charged: [], checked: 0 };
  if (!stripeConfig()) return out;
  const today = dayOf(at);
  // The Automations switch (LMS Dash): agencies with it off charge nothing, not even a retry.
  const allowed = await agenciesWith("autopay");
  if (!allowed.size) return out;

  // Charges Stripe never answered: ask again under the same key while it still remembers it.
  const unanswered = await db
    .select()
    .from(onlinePayments)
    .where(and(isNotNull(onlinePayments.autoInvoice), eq(onlinePayments.status, "open"), eq(onlinePayments.ref, "")));
  for (const row of unanswered) {
    if (only && (row.agencyId !== only.agencyId || (only.clientId && row.clientId !== only.clientId))) continue;
    if (!allowed.has(row.agencyId)) continue;
    if (at.getTime() - row.createdAt.getTime() > RETRY_HOURS * 3_600_000) {
      await db
        .update(onlinePayments)
        .set({ status: "failed", problem: "Stripe never answered this charge. Check Stripe for it before charging again.", updatedAt: new Date() })
        .where(and(eq(onlinePayments.id, row.id), eq(onlinePayments.status, "open")));
      await tell(row, "failed");
      continue;
    }
    const [ap] = await db.select().from(autopay).where(eq(autopay.clientId, row.clientId));
    if (ap?.paymentMethodId) out.charged.push({ clientId: row.clientId, invoice: row.autoInvoice!, amountCents: row.amountCents, outcome: await charge(ap, row, `Invoice ${row.autoInvoice}`) });
  }

  const on = await db
    .select()
    .from(autopay)
    .where(
      and(
        eq(autopay.status, "active"),
        only ? eq(autopay.agencyId, only.agencyId) : undefined,
        only?.clientId ? eq(autopay.clientId, only.clientId) : undefined,
      ),
    );
  for (const ap of on) {
    if (!ap.paymentMethodId || !ap.activeSince || !allowed.has(ap.agencyId)) continue;
    out.checked++;
    const due = await dueFor(ap, today);
    if (!due.length) continue;

    let mine = await db.select().from(onlinePayments).where(eq(onlinePayments.clientId, ap.clientId));
    // A Pay page the client left open could be paid after we charge: settle it first.
    if (mine.some((p) => p.status === "open" && p.sessionId)) {
      await closeOpenPages(mine);
      mine = await db.select().from(onlinePayments).where(eq(onlinePayments.clientId, ap.clientId));
    }
    for (const inv of due) {
      if (mine.some((p) => p.autoInvoice === inv.number)) continue;
      if (mine.some((p) => inFlight(p) && (p.kind === "balance" || p.invoiceNumbers.includes(inv.number)))) continue;
      const [row] = await db
        .insert(onlinePayments)
        .values({ agencyId: ap.agencyId, clientId: ap.clientId, kind: "invoice", invoiceNumbers: [inv.number], amountCents: leftOn(inv), autoInvoice: inv.number, method: method(ap.methodType) })
        .onConflictDoNothing()
        .returning();
      if (!row) continue;
      const outcome = await charge(ap, row, `Invoice ${inv.number}${inv.description ? ", " + inv.description : ""}`.slice(0, 200));
      out.charged.push({ clientId: ap.clientId, invoice: inv.number, amountCents: row.amountCents, outcome });
    }
  }
  return out;
}

/** Sent invoices of an autopay client whose charge day has come (not yet checked for payments on their way). */
async function dueFor(ap: Autopay, today: string) {
  const since = dayOf(ap.activeSince!);
  const open = await db
    .select()
    .from(invoices)
    .where(and(eq(invoices.clientId, ap.clientId), eq(invoices.status, "sent")));
  return open.filter((i) => leftOn(i) > 0 && autopayDay(i.dueOn) <= today && i.dueOn >= since).sort((a, b) => a.dueOn.localeCompare(b.dueOn));
}

/**
 * What runAutopay would charge right now if the switch were on, charging nothing (for the
 * Automations tab). It skips what runAutopay skips: invoices already charged, or with a payment on
 * its way. A Pay page left open is not asked about here, so in rare cases it lists one that the
 * real run then finds paid.
 */
export async function planAutopay(viewer: Viewer, at: Date = new Date()) {
  assertAdmin(viewer);
  const today = dayOf(at);
  const on = await db
    .select({ a: autopay, client: clients.name })
    .from(autopay)
    .innerJoin(clients, eq(clients.id, autopay.clientId))
    .where(and(eq(autopay.status, "active"), eq(autopay.agencyId, viewer.agencyId)));
  const out: { clientId: string; client: string; invoice: string; amountCents: number; method: string }[] = [];
  for (const { a: ap, client } of on) {
    if (!ap.paymentMethodId || !ap.activeSince) continue;
    const due = await dueFor(ap, today);
    if (!due.length) continue;
    const mine = await db.select().from(onlinePayments).where(eq(onlinePayments.clientId, ap.clientId));
    for (const inv of due) {
      if (mine.some((p) => p.autoInvoice === inv.number)) continue;
      if (mine.some((p) => inFlight(p) && (p.kind === "balance" || p.invoiceNumbers.includes(inv.number)))) continue;
      out.push({ clientId: ap.clientId, client, invoice: inv.number, amountCents: leftOn(inv), method: ap.label });
    }
  }
  return out;
}

/** Ask Stripe about autopay charges still clearing, in case a webhook was lost. */
export async function reconcileAutopay(agencyId: string): Promise<void> {
  if (!stripeConfig()) return;
  const waiting = await db
    .select()
    .from(onlinePayments)
    .where(
      and(
        eq(onlinePayments.agencyId, agencyId),
        isNotNull(onlinePayments.autoInvoice),
        eq(onlinePayments.status, "processing"),
        gte(onlinePayments.createdAt, new Date(Date.now() - 30 * 86_400_000)),
      ),
    )
    .limit(50);
  for (const w of waiting) {
    const pi = await getPaymentIntent(w.ref);
    if (pi.ok) await applyIntent(pi.data, "reconcile");
  }
}

/* ── Reading ─────────────────────────────────────────────────────────── */

function view(row: Autopay | undefined) {
  return {
    status: (row?.status ?? "off") as "setting_up" | "verifying" | "active" | "off",
    label: row?.label ?? "",
    methodType: row?.methodType ?? "",
    activeSince: row?.activeSince ? dayOf(row.activeSince) : null,
    problem: row?.problem ?? "",
  };
}

/** The client's autopay, for their Billing page. `available`: online payment is set up here. */
export async function getAutopay(viewer: Viewer, clientId?: string) {
  const cid = await resolveClientId(viewer, clientId);
  const [row] = await db.select().from(autopay).where(eq(autopay.clientId, cid));
  return { available: onlinePayReady(), ...view(row) };
}

/**
 * Every client's autopay, for LMS Dash and admins. Dash takes 5% off the monthly invoice of each
 * client with status "active" when it starts that invoice.
 */
export async function listAutopay(viewer: Viewer, opts: { clientId?: string } = {}) {
  assertAdmin(viewer);
  const cid = opts.clientId ? await resolveClientId(viewer, opts.clientId) : undefined;
  await reconcileAutopay(viewer.agencyId);
  const rows = await db
    .select({ a: autopay, clientName: clients.name })
    .from(autopay)
    .innerJoin(clients, eq(clients.id, autopay.clientId))
    .where(and(eq(autopay.agencyId, viewer.agencyId), cid ? eq(autopay.clientId, cid) : undefined));
  return {
    configured: onlinePayReady(),
    clients: rows.map((r) => ({ clientId: r.a.clientId, clientName: r.clientName, ...view(r.a) })),
  };
}

