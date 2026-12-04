import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { eq, sql } from "drizzle-orm";
import { db, pool } from "@/db";
import { autopay, onlinePayments } from "@/db/schema";
import { callTool } from "@/lib/mcp/protocol";
import { upsertInvoice } from "@/lib/data/invoices";
import { clientPayState, startCheckout } from "@/lib/data/online-pay";
import { confirmAutopayReturn, getAutopay, planAutopay, runAutopay, startAutopaySetup, turnOffAutopay } from "@/lib/data/autopay";
import type { Viewer } from "@/lib/data/viewer";
import { autopayDay, autopayMonthly } from "@/lib/billing";
import { signStripePayload, type CheckoutSession, type PaymentIntent, type SetupIntent } from "@/lib/stripe";
import { autopayResponse } from "@/lib/pay";
import { POST as webhook } from "@/app/api/pay/stripe/route";
import { makeAgency, resetDb, switchOn } from "./helpers";
import { setAutomation } from "@/lib/data/automations";

/**
 * Autopay against a real database and a fake Stripe: save a card or bank account on a setup page,
 * then let runAutopay charge invoices as they come due. The fake keeps customers, sessions, setup
 * intents and payment intents in memory and records what it was sent.
 */

const WHSEC = "whsec_test_do_not_use_anywhere_real";
let server: http.Server;
const sessions = new Map<string, CheckoutSession>();
const setups = new Map<string, SetupIntent>();
const intents = new Map<string, PaymentIntent>();
const byKey = new Map<string, PaymentIntent>();
const sent: { url: string; form: Record<string, string>; key?: string }[] = [];
const detached: string[] = [];
/** How the next charge ends: a card that goes through, a bank debit that clears later, a decline, or no answer at all. */
let nextCharge: "succeeded" | "processing" | "decline" | "down" = "succeeded";
let seq = 0;
const run = Date.now().toString(36);
const nid = (p: string) => p + "_" + run + String(++seq).padStart(8, "0");

beforeAll(async () => {
  server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      const send = (code: number, json: unknown) => {
        res.writeHead(code, { "content-type": "application/json" });
        res.end(JSON.stringify(json));
      };
      if (req.headers.authorization !== "Bearer sk_test_fake") return send(401, { error: { message: "bad key" } });
      const url = (req.url || "").split("?")[0]!;
      const form = Object.fromEntries(new URLSearchParams(body));
      const key = req.headers["idempotency-key"] as string | undefined;
      if (req.method === "POST") sent.push({ url, form, key });
      const meta = (prefix: string) =>
        Object.fromEntries(
          Object.entries(form)
            .filter(([k]) => k.startsWith(prefix + "["))
            .map(([k, v]) => [k.slice(prefix.length + 1, -1), v]),
        );

      if (req.method === "POST" && url === "/v1/customers") return send(200, { id: nid("cus") });
      if (req.method === "POST" && url === "/v1/checkout/sessions") {
        const id = nid("cs_test");
        const s: CheckoutSession = {
          id,
          url: "https://checkout.stripe.test/" + id,
          status: "open",
          payment_status: "unpaid",
          amount_total: null,
          currency: form.currency ?? null,
          client_reference_id: form.client_reference_id ?? null,
          metadata: meta("metadata"),
          payment_intent: null,
          mode: form.mode,
          customer: form.customer ?? null,
          setup_intent: null,
        };
        sessions.set(id, s);
        return send(200, s);
      }
      let m = /^\/v1\/checkout\/sessions\/(cs_[A-Za-z0-9_]+)(\/expire)?$/.exec(url);
      if (m) {
        const s = sessions.get(m[1]!);
        if (!s) return send(404, { error: { message: "No such session" } });
        if (m[2] && s.status === "open") s.status = "expired";
        return send(200, s);
      }
      m = /^\/v1\/setup_intents\/(seti_[A-Za-z0-9_]+)$/.exec(url);
      if (m) {
        const si = setups.get(m[1]!);
        return si ? send(200, si) : send(404, { error: { message: "No such setup intent" } });
      }
      m = /^\/v1\/payment_methods\/(pm_[A-Za-z0-9_]+)\/detach$/.exec(url);
      if (m) {
        detached.push(m[1]!);
        return send(200, { id: m[1] });
      }
      if (req.method === "POST" && url === "/v1/payment_intents") {
        if (nextCharge === "down") return send(500, {});
        if (key && byKey.has(key)) return send(200, byKey.get(key));
        const pi: PaymentIntent = {
          id: nid("pi"),
          status: nextCharge === "decline" ? "requires_payment_method" : nextCharge,
          amount: Number(form.amount),
          amount_received: nextCharge === "succeeded" ? Number(form.amount) : 0,
          currency: form.currency!,
          metadata: meta("metadata"),
          last_payment_error: nextCharge === "decline" ? { message: "Your card was declined." } : null,
        };
        intents.set(pi.id, pi);
        if (key) byKey.set(key, pi);
        if (nextCharge === "decline") return send(402, { error: { message: "Your card was declined.", code: "card_declined", payment_intent: pi } });
        return send(200, pi);
      }
      m = /^\/v1\/payment_intents\/(pi_[A-Za-z0-9_]+)$/.exec(url);
      if (m) {
        const pi = intents.get(m[1]!);
        return pi ? send(200, pi) : send(404, { error: { message: "No such payment intent" } });
      }
      send(404, { error: { message: "unknown " + url } });
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  process.env.STRIPE_API_BASE = "http://127.0.0.1:" + (server.address() as AddressInfo).port;
  process.env.STRIPE_SECRET_KEY = "sk_test_fake";
  process.env.STRIPE_WEBHOOK_SECRET = WHSEC;
  process.env.APP_URL = "https://portal.example.test";
});

afterAll(async () => {
  await new Promise<void>((r) => server.close(() => r()));
  await pool.end();
});

beforeEach(async () => {
  await resetDb();
  await db.execute(sql`truncate stripe_events`);
  sent.length = 0;
  detached.length = 0;
  nextCharge = "succeeded";
  process.env.STRIPE_SECRET_KEY = "sk_test_fake";
});

const DAY = 86_400_000;
/** A calendar day `n` days from now, where LMS is. */
function day(n: number, from = Date.now()) {
  return new Date(from + n * DAY).toLocaleDateString("en-CA", { timeZone: "America/Toronto" });
}

/** Play Stripe: the client finished the setup page with a card or a bank account (which may still be verifying). */
function finishSetup(sessionId: string, how: "card" | "bank" | "bank-verifying"): SetupIntent {
  const s = sessions.get(sessionId)!;
  const pm =
    how === "card"
      ? { id: nid("pm"), type: "card", card: { brand: "visa", last4: "4242" } }
      : { id: nid("pm"), type: "acss_debit", acss_debit: { bank_name: "RBC Royal Bank", last4: "6789" } };
  const si: SetupIntent = {
    id: nid("seti"),
    status: how === "bank-verifying" ? "requires_action" : "succeeded",
    customer: s.customer ?? null,
    payment_method: pm,
    metadata: s.metadata,
  };
  setups.set(si.id, si);
  s.status = "complete";
  s.setup_intent = si.id;
  return si;
}

let eventSeq = 0;
function deliver(type: string, object: unknown) {
  const raw = JSON.stringify({ id: "evt_" + run + "_" + ++eventSeq, type, data: { object } });
  return webhook(
    new Request("https://portal.example.test/api/pay/stripe", {
      method: "POST",
      headers: { "stripe-signature": signStripePayload(raw, WHSEC), "content-type": "application/json" },
      body: raw,
    }),
  );
}

async function setup() {
  const made = await makeAgency();
  await switchOn(made.agency.id, "autopay");
  return { ...made, cid: made.clientA.client.id, client: made.clientA.viewer };
}

/** Autopay on with a card (or bank account), the way the client does it. Returns the session id. */
async function turnOn(client: Viewer, how: "card" | "bank" | "bank-verifying" = "card") {
  const started = await startAutopaySetup(client);
  if (!started.ok) throw new Error(started.error);
  const id = started.url.split("/").pop()!;
  finishSetup(id, how);
  await confirmAutopayReturn(client, id);
  return id;
}

async function invoice(admin: Viewer, cid: string, number: string, dueOn: string, amountCents = 50_000, paidCents = 0) {
  await upsertInvoice(admin, cid, { number, description: "Monthly services", amountCents, paidCents, issuedOn: day(-1), dueOn, status: "sent" });
}

const charges = () => sent.filter((s) => s.url === "/v1/payment_intents");
const autoRows = (cid: string) => db.select().from(onlinePayments).where(eq(onlinePayments.clientId, cid));

async function mcp(viewer: Viewer, name: string, args: Record<string, unknown> = {}) {
  const result = await callTool(viewer, name, args);
  const text = result.content[0]!.text;
  return { isError: result.isError ?? false, data: result.isError ? text : JSON.parse(text) };
}

describe("Billing rules", () => {
  it("charges the day before the due date and takes 5% off the monthly fee", () => {
    expect(autopayDay("2027-01-16")).toBe("2027-01-15");
    expect(autopayDay("2027-03-01")).toBe("2027-02-28");
    expect(autopayMonthly(50_000)).toBe(47_500);
    expect(autopayMonthly(29_999)).toBe(28_499);
  });
});

describe("Turning autopay on", () => {
  it("opens a setup page that saves a card or a business PAD agreement, and charges nothing", async () => {
    const { client, cid } = await setup();
    const started = await startAutopaySetup(client);
    expect(started.ok).toBe(true);
    const page = sent.find((s) => s.url === "/v1/checkout/sessions")!.form;
    expect(page.mode).toBe("setup");
    expect(page.customer).toMatch(/^cus_/);
    expect(page["payment_method_types[0]"]).toBe("card");
    expect(page["payment_method_types[1]"]).toBe("acss_debit");
    expect(page["payment_method_options[acss_debit][mandate_options][payment_schedule]"]).toBe("interval");
    expect(page["payment_method_options[acss_debit][mandate_options][transaction_type]"]).toBe("business");
    expect(page["payment_method_options[acss_debit][currency]"]).toBe("cad");
    expect(page["metadata[client_id]"]).toBe(cid);
    expect(page.success_url).toBe("https://portal.example.test/portal/billing?autopay={CHECKOUT_SESSION_ID}");
    expect(charges()).toHaveLength(0);
    expect((await getAutopay(client)).status).toBe("setting_up");
  });

  it("is on with the card once the client comes back", async () => {
    const { client, cid } = await setup();
    await turnOn(client);
    const a = await getAutopay(client);
    expect(a).toMatchObject({ status: "active", label: "Visa ending 4242", methodType: "card", activeSince: day(0) });
    const [row] = await db.select().from(autopay).where(eq(autopay.clientId, cid));
    expect(row!.sessionId).toBeNull();
  });

  it("is on from the webhook alone, and the return page after it changes nothing", async () => {
    const { client } = await setup();
    const started = await startAutopaySetup(client);
    const id = (started as { url: string }).url.split("/").pop()!;
    finishSetup(id, "card");
    const res = await deliver("checkout.session.completed", sessions.get(id));
    expect(res.status).toBe(200);
    expect((await getAutopay(client)).status).toBe("active");
    expect(await confirmAutopayReturn(client, id)).toBe("active");
  });

  it("waits on a bank account Stripe is still verifying, then turns on when it is", async () => {
    const { client } = await setup();
    const id = await turnOn(client, "bank-verifying");
    expect((await getAutopay(client)).status).toBe("verifying");
    const si = setups.get(sessions.get(id)!.setup_intent as string)!;
    si.status = "succeeded";
    // The webhook carries the payment method as an id; the portal reads it back filled in.
    const res = await deliver("setup_intent.succeeded", { ...si, payment_method: (si.payment_method as { id: string }).id });
    expect(res.status).toBe(200);
    expect(await getAutopay(client)).toMatchObject({ status: "active", label: "RBC Royal Bank account ending 6789", methodType: "acss_debit" });
  });

  it("swaps in a new card and removes the old one, staying on the whole time", async () => {
    const { client, cid } = await setup();
    await turnOn(client);
    const [before] = await db.select().from(autopay).where(eq(autopay.clientId, cid));
    const started = await startAutopaySetup(client);
    expect((await getAutopay(client)).status).toBe("active");
    finishSetup((started as { url: string }).url.split("/").pop()!, "bank");
    await confirmAutopayReturn(client, (started as { url: string }).url.split("/").pop()!);
    const [after] = await db.select().from(autopay).where(eq(autopay.clientId, cid));
    expect(after!.label).toBe("RBC Royal Bank account ending 6789");
    expect(after!.activeSince).toEqual(before!.activeSince);
    expect(detached).toEqual([before!.paymentMethodId]);
    expect(sent.filter((s) => s.url === "/v1/customers")).toHaveLength(1);
  });

  it("is refused in View as client and when online payment is not set up", async () => {
    const { client } = await setup();
    expect(await startAutopaySetup({ ...client, previewBy: "admin" })).toEqual({ ok: false, error: "preview" });
    process.env.STRIPE_SECRET_KEY = "";
    expect(await startAutopaySetup(client)).toEqual({ ok: false, error: "off" });
  });

  it("goes back to off when the setup page expires unused", async () => {
    const { client } = await setup();
    const started = await startAutopaySetup(client);
    const s = sessions.get((started as { url: string }).url.split("/").pop()!)!;
    s.status = "expired";
    await deliver("checkout.session.expired", s);
    expect((await getAutopay(client)).status).toBe("off");
  });

  it("is turned off from the Billing page's form, removing the saved card", async () => {
    const { client, cid } = await setup();
    await turnOn(client);
    const [row] = await db.select().from(autopay).where(eq(autopay.clientId, cid));
    const form = new FormData();
    form.set("action", "off");
    const res = await autopayResponse(client, form);
    expect(res.headers.get("location")).toBe("/portal/billing?autopay=off");
    expect((await getAutopay(client)).status).toBe("off");
    expect(detached).toEqual([row!.paymentMethodId]);
  });
});

describe("Charging", () => {
  it("charges an invoice on the day before it is due, once, and passes it to Dash like any online payment", async () => {
    const { client, admin, cid } = await setup();
    await turnOn(client);
    await invoice(admin, cid, "LMS-10", day(4), 50_000, 5_000);

    expect((await runAutopay()).charged).toHaveLength(0);
    const at = new Date(Date.now() + 3 * DAY);
    const r = await runAutopay(at);
    expect(r.charged).toEqual([{ clientId: cid, invoice: "LMS-10", amountCents: 45_000, outcome: "paid" }]);
    const [c] = charges();
    expect(c!.form.amount).toBe("45000");
    expect(c!.form.off_session).toBe("true");
    expect(c!.form["payment_method_types[0]"]).toBe("card");
    expect(c!.key).toMatch(/^autopay-/);

    // Again, and again an hour later: nothing more.
    await runAutopay(at);
    await runAutopay(new Date(at.getTime() + 3_600_000));
    expect(charges()).toHaveLength(1);

    const listed = await mcp(admin, "list_online_payments", { pending: true });
    expect(listed.data.payments).toHaveLength(1);
    expect(listed.data.payments[0]).toMatchObject({ kind: "invoice", invoiceNumbers: ["LMS-10"], method: "Card (autopay)", auto: true, status: "paid" });
    expect((await clientPayState(client)).covered).toEqual(["LMS-10"]);
  });

  it("charges nothing while the Automations switch is off, and plans what it would charge", async () => {
    const { client, admin, cid, agency } = await setup();
    await turnOn(client);
    await invoice(admin, cid, "LMS-SW", day(1), 30_000);
    await setAutomation(admin, "autopay", false, "Lucca");
    expect(await planAutopay(admin)).toEqual([expect.objectContaining({ clientId: cid, invoice: "LMS-SW", amountCents: 30_000, method: "Visa ending 4242" })]);
    expect((await runAutopay()).charged).toHaveLength(0);
    expect(charges()).toHaveLength(0);
    expect(await autoRows(cid)).toEqual([]);
    await switchOn(agency.id, "autopay");
    expect((await runAutopay()).charged.map((c) => c.invoice)).toEqual(["LMS-SW"]);
    expect(await planAutopay(admin)).toEqual([]);
  });

  it("leaves alone an invoice that was already overdue when autopay went on", async () => {
    const { client, admin, cid } = await setup();
    await invoice(admin, cid, "LMS-OLD", day(-3));
    await turnOn(client);
    expect((await runAutopay()).charged).toHaveLength(0);
    expect(charges()).toHaveLength(0);
  });

  it("skips an invoice the client already paid from a Pay page", async () => {
    const { client, admin, cid } = await setup();
    await turnOn(client);
    await invoice(admin, cid, "LMS-11", day(1));
    const started = await startCheckout(client, { invoice: "LMS-11" });
    const s = sessions.get((started as { url: string }).url.split("/").pop()!)!;
    s.status = "complete";
    s.payment_status = "paid";
    s.amount_total = 50_000;
    s.currency = "cad";
    s.payment_intent = nid("pi");
    expect((await runAutopay()).charged).toHaveLength(0);
    expect(charges()).toHaveLength(0);
    const rows = await autoRows(cid);
    expect(rows.find((p) => p.sessionId === s.id)!.status).toBe("paid");
  });

  it("follows a bank debit until it clears", async () => {
    const { client, admin, cid } = await setup();
    await turnOn(client, "bank");
    await invoice(admin, cid, "LMS-12", day(1));
    nextCharge = "processing";
    const r = await runAutopay();
    expect(r.charged[0]!.outcome).toBe("processing");
    expect(charges()[0]!.form.off_session).toBeUndefined();
    expect(charges()[0]!.form["payment_method_types[0]"]).toBe("acss_debit");

    const [row] = await autoRows(cid);
    expect(row).toMatchObject({ status: "processing", method: "Bank debit (autopay)" });
    const pi = intents.get(row!.ref)!;
    pi.status = "succeeded";
    pi.amount_received = pi.amount;
    await deliver("payment_intent.succeeded", pi);
    const [after] = await autoRows(cid);
    expect(after!.status).toBe("paid");
  });

  it("tells the client when a card is declined, and does not try again", async () => {
    const { client, admin, cid } = await setup();
    await turnOn(client);
    await invoice(admin, cid, "LMS-13", day(1));
    nextCharge = "decline";
    expect((await runAutopay()).charged[0]!.outcome).toBe("failed");
    nextCharge = "succeeded";
    await runAutopay(new Date(Date.now() + DAY));
    expect(charges()).toHaveLength(1);

    const state = await clientPayState(client);
    expect(state.failed).toHaveLength(1);
    expect(state.failed[0]).toMatchObject({ auto: true, invoiceNumbers: ["LMS-13"], problem: "Your card was declined." });
    // The Pay button is back for it.
    expect(state.covered).toEqual([]);
    expect((await startCheckout(client, { invoice: "LMS-13" })).ok).toBe(true);
  });

  it("asks again under the same key when Stripe did not answer, so it can't charge twice", async () => {
    const { client, admin, cid } = await setup();
    await turnOn(client);
    await invoice(admin, cid, "LMS-14", day(1));
    nextCharge = "down";
    expect((await runAutopay()).charged[0]!.outcome).toBe("open");
    nextCharge = "succeeded";
    const r = await runAutopay();
    expect(r.charged).toEqual([{ clientId: cid, invoice: "LMS-14", amountCents: 50_000, outcome: "paid" }]);
    const keys = charges().map((c) => c.key);
    expect(keys).toHaveLength(2);
    expect(keys[0]).toBe(keys[1]);
  });

  it("charges nothing once autopay is off", async () => {
    const { client, admin, cid } = await setup();
    await turnOn(client);
    await turnOffAutopay(client);
    await invoice(admin, cid, "LMS-15", day(1));
    expect((await runAutopay()).charged).toHaveLength(0);
  });

  it("ignores payment intents from Pay pages", async () => {
    await setup();
    const res = await deliver("payment_intent.succeeded", { id: nid("pi"), status: "succeeded", amount: 100, currency: "cad", metadata: { payment_id: "x" } });
    expect(await res.json()).toMatchObject({ outcome: "ignored" });
  });
});

describe("MCP", () => {
  it("lists who is on autopay for Dash, scoped to the agency", async () => {
    const { client, admin, cid } = await setup();
    await turnOn(client);
    const other = await setup();
    const listed = await mcp(admin, "list_autopay");
    expect(listed.data.clients).toEqual([expect.objectContaining({ clientId: cid, status: "active", label: "Visa ending 4242" })]);
    expect((await mcp(other.admin, "list_autopay")).data.clients).toEqual([]);
    expect((await mcp(client, "list_autopay")).isError).toBe(true);
  });

  it("lets an admin turn it off and run it", async () => {
    const { client, admin, cid } = await setup();
    await turnOn(client);
    await invoice(admin, cid, "LMS-16", day(1));
    const ran = await mcp(admin, "run_autopay", { clientId: cid });
    expect(ran.data.charged).toHaveLength(1);
    await mcp(admin, "turn_off_autopay", { clientId: cid });
    expect((await getAutopay(client)).status).toBe("off");
  });
});
