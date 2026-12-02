import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { autopay, clients, emailSends, invoices, monthlyReports, onlinePayments, users } from "@/db/schema";
import { announceUpdate, planClientEmails, runClientEmails, setUpdateEmails } from "@/lib/data/emails";
import { billingEmail, dueSoonEmail, reportEmail, updateEmail } from "@/lib/email/messages";
import { callTool } from "@/lib/mcp/protocol";
import { startCatcher } from "../scripts/mail-catcher";
import { makeAgency, resetDb } from "./helpers";

/**
 * Client emails against a real database and a local fake mail server (scripts/mail-catcher.ts):
 * the month's invoice, the 3-day reminder, the report, and the announcement that only goes when
 * asked. Times are Toronto: 14:00Z is 9 am in December.
 */

const catcher = startCatcher({ quiet: true });
let port = 0;
const at = (day: string, hourUtc = 14) => new Date(`${day}T${String(hourUtc).padStart(2, "0")}:00:00Z`);

beforeAll(async () => {
  port = await catcher.ready;
  process.env.SMTP_HOST = "127.0.0.1";
  process.env.SMTP_PORT = String(port);
  process.env.SMTP_USER = "hello@londonmarketingsolutions.ca";
  process.env.SMTP_PASS = "not-a-real-password";
  process.env.APP_URL = "https://portal.example.test";
});

afterAll(async () => {
  await catcher.close();
  delete process.env.SMTP_HOST;
});

beforeEach(async () => {
  await resetDb();
  catcher.messages.length = 0;
});

async function invoice(agencyId: string, clientId: string, over: Partial<typeof invoices.$inferInsert> = {}) {
  const [row] = await db
    .insert(invoices)
    .values({ agencyId, clientId, number: `INV-${Math.random().toString(36).slice(2, 8)}`, description: "Monthly services, December 2026", amountCents: 36500, issuedOn: "2026-12-01", dueOn: "2026-12-16", status: "sent", ...over })
    .returning();
  return row!;
}

const noEmDash = (s: string) => expect(s).not.toMatch(/—/);

describe("email wording", () => {
  it("billing: what's owed, when, and the Pay link", () => {
    const m = billingEmail({
      names: ["Sam Rossi"],
      month: "2026-12",
      today: "2026-12-01",
      lines: [{ number: "INV-1042", description: "Monthly services, December 2026", dueOn: "2026-12-16", leftCents: 36500 }],
      owingCents: 36500,
      payInstructions: "Or e-Transfer to pay@example.test.",
      billingUrl: "https://portal.example.test/portal/billing",
    });
    expect(m.subject).toBe("Your December invoice from London Marketing Solutions");
    expect(m.text).toContain("Hi Sam,");
    expect(m.text).toContain("Total: $365.00");
    expect(m.text).toContain("Please pay by Dec 16, 2026.");
    expect(m.text).toContain("Pay in the portal: https://portal.example.test/portal/billing");
    expect(m.html).toContain('href="https://portal.example.test/portal/billing"');
    noEmDash(m.html + m.text);
  });

  it("billing with a past-due invoice never asks to pay by a date that's gone", () => {
    const m = billingEmail({
      names: [],
      month: "2026-12",
      today: "2026-12-01",
      lines: [
        { number: "INV-1", description: "", dueOn: "2026-12-16", leftCents: 36500 },
        { number: "INV-0", description: "", dueOn: "2026-11-20", leftCents: 15000 },
      ],
      owingCents: 51500,
      billingUrl: "x",
    });
    expect(m.text).toContain("One invoice is past due, so please pay it as soon as you can. The rest is due Dec 16, 2026.");
    expect(m.text).not.toContain("pay by Nov");
  });

  it("billing on autopay: nothing to do", () => {
    const m = billingEmail({
      names: ["A", "B"],
      month: "2026-12",
      today: "2026-12-01",
      lines: [{ number: "INV-1", description: "", dueOn: "2026-12-16", leftCents: 34675, autopayOn: "2026-12-15" }],
      owingCents: 34675,
      autopayLabel: "Visa ending 4242",
      billingUrl: "x",
    });
    expect(m.subject).toBe("Your December invoice (paid by autopay)");
    expect(m.text).toContain("Hi there,");
    expect(m.text).toContain("We'll charge Visa ending 4242 on Dec 15, 2026");
    expect(m.text).not.toContain("Please pay");
  });

  it("reminder: part paid shows what's left; autopay is a heads-up", () => {
    const inv = { number: "INV-7", description: "Monthly services", dueOn: "2026-12-16", amountCents: 36500, leftCents: 16500 };
    const r = dueSoonEmail({ names: ["Owner"], invoice: inv, billingUrl: "x" });
    expect(r.subject).toBe("Reminder: invoice INV-7 is due Dec 16, 2026");
    expect(r.text).toContain("Hi there,"); // "Owner" is the placeholder name, not a person
    expect(r.text).toContain("Paid so far: -$200.00");
    expect(r.text).toContain("Left to pay: $165.00");
    const a = dueSoonEmail({ names: [], invoice: inv, autopay: { on: "2026-12-15", label: "Visa ending 4242" }, billingUrl: "x" });
    expect(a.subject).toBe("Autopay will pay invoice INV-7 on Dec 15, 2026");
    expect(a.text).toContain("There's nothing to do on your end.");
    noEmDash(r.html + r.text + a.html + a.text);
  });

  it("report and update", () => {
    const r = reportEmail({ names: [], month: "2026-11", highlights: ["50 visits to your website."], reportUrl: "https://p/portal/reports?month=2026-11" });
    expect(r.subject).toBe("Your November report is ready");
    expect(r.text).toContain("+ 50 visits to your website.");
    const u = updateEmail({ names: [], title: "New in your portal", summary: ["Autopay"], sections: [{ heading: "New", items: ["Pay automatically."] }], changelogUrl: "https://l/updates#r", portalUrl: "https://p/portal" });
    expect(u.text.indexOf("+ Autopay")).toBeLessThan(u.text.indexOf("NEW"));
    expect(u.text).toContain("See all updates: https://l/updates#r");
    noEmDash(r.html + u.html);
  });

  it("escapes what came from the database", () => {
    const r = reportEmail({ names: ["<b>x</b>"], month: "2026-11", highlights: ['<script>alert("x")</script>'], reportUrl: "u" });
    expect(r.html).not.toContain("<script>");
    expect(r.html).toContain("&lt;script&gt;");
  });
});

describe("scheduled client emails", () => {
  it("emails the month's invoice once, from 8 am, to the client's logins only", async () => {
    const { agency, clientA } = await makeAgency();
    await invoice(agency.id, clientA.client.id);

    expect(await runClientEmails(at("2026-12-01", 12))).toEqual([]); // 7 am in Toronto
    const first = await runClientEmails(at("2026-12-01"));
    expect(first.map((r) => [r.kind, r.key, r.outcome])).toEqual([["billing", "2026-12", "sent"]]);
    expect(catcher.messages).toHaveLength(1);
    expect(catcher.messages[0]!.to).toEqual([clientA.viewer.email]);
    expect(catcher.messages[0]!.subject).toBe("Your December invoice from London Marketing Solutions");
    expect(catcher.messages[0]!.raw).toMatch(/^From: London Marketing Solutions <hello@londonmarketingsolutions.ca>/m);
    expect(catcher.messages[0]!.html).toContain("https://portal.example.test/portal/billing");

    expect(await runClientEmails(at("2026-12-01", 20))).toEqual([]);
    expect(catcher.messages).toHaveLength(1);
  });

  it("waits for the invoice to be sent: a draft on the 1st emails nothing", async () => {
    const { agency, clientA } = await makeAgency();
    const inv = await invoice(agency.id, clientA.client.id, { status: "draft" });
    expect(await runClientEmails(at("2026-12-01"))).toEqual([]);
    await db.update(invoices).set({ status: "sent" }).where(eq(invoices.id, inv.id));
    expect((await runClientEmails(at("2026-12-02"))).map((r) => r.kind)).toEqual(["billing"]);
  });

  it("reminds 3 days before the due date only while something is left", async () => {
    const { agency, clientA, clientB } = await makeAgency();
    const a = await invoice(agency.id, clientA.client.id, { paidCents: 20000, issuedOn: "2026-11-20" });
    await invoice(agency.id, clientB.client.id, { status: "paid", issuedOn: "2026-11-20" });

    expect(await runClientEmails(at("2026-12-12"))).toEqual([]); // 4 days out
    const r = await runClientEmails(at("2026-12-13"));
    expect(r.map((x) => [x.client, x.kind, x.key])).toEqual([[clientA.client.name, "due_soon", a.number]]);
    expect(catcher.messages[0]!.text).toContain("Left to pay: $165.00");
    expect(await runClientEmails(at("2026-12-14"))).toEqual([]);
    expect(await runClientEmails(at("2026-12-16"))).toEqual([]);
  });

  it("no reminder while an online payment for it is on its way", async () => {
    const { agency, clientA } = await makeAgency();
    const a = await invoice(agency.id, clientA.client.id, { issuedOn: "2026-11-20" });
    await db.insert(onlinePayments).values({ agencyId: agency.id, clientId: clientA.client.id, kind: "invoice", invoiceNumbers: [a.number], amountCents: 36500, status: "processing" });
    expect(await runClientEmails(at("2026-12-13"))).toEqual([]);
  });

  it("autopay: the billing email and the reminder say it's paid automatically", async () => {
    const { agency, clientA } = await makeAgency();
    await db.insert(autopay).values({
      clientId: clientA.client.id,
      agencyId: agency.id,
      status: "active",
      paymentMethodId: "pm_x",
      methodType: "card",
      label: "Visa ending 4242",
      activeSince: new Date("2026-11-20T15:00:00Z"),
    });
    const a = await invoice(agency.id, clientA.client.id);
    await runClientEmails(at("2026-12-01"));
    expect(catcher.messages[0]!.subject).toBe("Your December invoice (paid by autopay)");
    await runClientEmails(at("2026-12-13"));
    expect(catcher.messages[1]!.subject).toBe(`Autopay will pay invoice ${a.number} on Dec 15, 2026`);
    expect(catcher.messages[1]!.text).toContain("Visa ending 4242");
  });

  it("a failed autopay charge gets a failed-charge email instead of the heads-up", async () => {
    const { agency, clientA } = await makeAgency();
    await db.insert(autopay).values({ clientId: clientA.client.id, agencyId: agency.id, status: "active", paymentMethodId: "pm_x", label: "Visa", activeSince: new Date("2026-11-01T15:00:00Z") });
    const a = await invoice(agency.id, clientA.client.id, { issuedOn: "2026-11-20", dueOn: "2026-12-14" });
    await db.insert(onlinePayments).values({ agencyId: agency.id, clientId: clientA.client.id, kind: "invoice", invoiceNumbers: [a.number], amountCents: 36500, status: "failed", autoInvoice: a.number });
    await db
      .update(onlinePayments)
      .set({ problem: "Your card was declined.", updatedAt: at("2026-12-13", 13) })
      .where(eq(onlinePayments.autoInvoice, a.number));
    const r = await runClientEmails(at("2026-12-13"));
    expect(r.map((x) => x.kind)).toEqual(["autopay_failed"]); // one email, not a reminder as well
    expect(catcher.messages[0]!.subject).toBe(`Autopay couldn't pay invoice ${a.number}`);
    expect(catcher.messages[0]!.text).toContain("but it didn't go through: your card was declined.");
    expect(await runClientEmails(at("2026-12-13", 16))).toEqual([]);
  });

  it("an old failed autopay charge, or one since paid, emails nothing", async () => {
    const { agency, clientA } = await makeAgency();
    const a = await invoice(agency.id, clientA.client.id, { issuedOn: "2026-10-01", dueOn: "2026-10-16" });
    await db.insert(onlinePayments).values({ agencyId: agency.id, clientId: clientA.client.id, kind: "invoice", invoiceNumbers: [a.number], amountCents: 36500, status: "failed", autoInvoice: a.number, updatedAt: at("2026-10-15") });
    expect(await planClientEmails(at("2026-12-01"))).toEqual([]);
    await db.update(onlinePayments).set({ updatedAt: at("2026-11-30") }).where(eq(onlinePayments.autoInvoice, a.number));
    await db.update(invoices).set({ status: "paid" }).where(eq(invoices.id, a.id));
    expect(await planClientEmails(at("2026-12-01"))).toEqual([]);
  });

  it("emails last month's report with its highlights and sets emailed_at", async () => {
    const { agency, clientA } = await makeAgency();
    await db.insert(monthlyReports).values({
      agencyId: agency.id,
      clientId: clientA.client.id,
      month: "2026-11-01",
      data: { highlights: ["50 visits to your website, 25% more than October."] } as never,
    });
    const r = await runClientEmails(at("2026-12-01"));
    expect(r.map((x) => [x.kind, x.key])).toEqual([["report", "2026-11"]]);
    expect(catcher.messages[0]!.html).toContain("https://portal.example.test/portal/reports?month=2026-11");
    expect(catcher.messages[0]!.text).toContain("50 visits to your website, 25% more than October.");
    const [row] = await db.select().from(monthlyReports).where(eq(monthlyReports.clientId, clientA.client.id));
    expect(row!.emailedAt).not.toBeNull();
    expect(await runClientEmails(at("2026-12-02"))).toEqual([]);
  });

  it("a failed send is recorded and tried again, at most 3 times", async () => {
    const { agency, clientA } = await makeAgency();
    await invoice(agency.id, clientA.client.id);
    process.env.SMTP_PORT = "1"; // nothing listens there
    const r = await runClientEmails(at("2026-12-01"));
    expect(r[0]!.outcome).toBe("failed");
    process.env.SMTP_PORT = String(port);
    expect((await runClientEmails(at("2026-12-01", 15)))[0]!.outcome).toBe("sent");
    const [row] = await db.select().from(emailSends).where(eq(emailSends.clientId, clientA.client.id));
    expect(row).toMatchObject({ status: "sent", attempts: 2 });
  });

  it("two runs at once send one email", async () => {
    const { agency, clientA } = await makeAgency();
    await invoice(agency.id, clientA.client.id);
    const [x, y] = await Promise.all([runClientEmails(at("2026-12-01")), runClientEmails(at("2026-12-01"))]);
    expect([...x, ...y].filter((r) => r.outcome === "sent")).toHaveLength(1);
    expect(catcher.messages).toHaveLength(1);
  });

  it("a client with no active login gets nothing; nothing goes without SMTP_HOST", async () => {
    const { agency, clientA } = await makeAgency();
    await invoice(agency.id, clientA.client.id);
    await db.update(users).set({ status: "pending" }).where(eq(users.clientId, clientA.client.id));
    expect(await planClientEmails(at("2026-12-01"))).toEqual([]);
    await db.update(users).set({ status: "active" }).where(eq(users.clientId, clientA.client.id));
    delete process.env.SMTP_HOST;
    expect(await runClientEmails(at("2026-12-01"))).toEqual([]);
    process.env.SMTP_HOST = "127.0.0.1";
  });
});

describe("portal update announcements", () => {
  const release = { release: "2026-12-02", title: "New in your portal: autopay", summary: ["Pay invoices automatically."], sections: [{ heading: "New", items: ["Autopay."] }] };

  it("previews without sending, sends once on send: true, skips clients who opted out", async () => {
    const { admin, clientA, clientB } = await makeAgency();
    await setUpdateEmails(admin, clientB.client.id, false);

    const p = (await announceUpdate(admin, release)) as { preview: boolean; clients: { client: string; skip: string | null }[]; text: string };
    expect(p.preview).toBe(true);
    expect(p.text).toContain("https://londonmarketingsolutions.ca/updates.html#2026-12-02");
    expect(p.clients.find((c) => c.client === clientB.client.name)!.skip).toBe("update emails off");
    expect(catcher.messages).toHaveLength(0);

    const s = (await announceUpdate(admin, release, { send: true })) as { results: { client: string; outcome: string }[] };
    expect(s.results.map((r) => [r.client, r.outcome])).toEqual(
      expect.arrayContaining([
        [clientA.client.name, "sent"],
        [clientB.client.name, "skipped"],
      ]),
    );
    expect(catcher.messages.map((m) => m.to)).toEqual([[clientA.viewer.email]]);

    await announceUpdate(admin, release, { send: true });
    expect(catcher.messages).toHaveLength(1);
  });

  it("testTo sends one copy and records nothing; the scheduled job never announces", async () => {
    const { admin } = await makeAgency();
    await announceUpdate(admin, release, { testTo: "hello@londonmarketingsolutions.ca" });
    expect(catcher.messages.map((m) => m.to)).toEqual([["hello@londonmarketingsolutions.ca"]]);
    expect(await db.select().from(emailSends)).toEqual([]);
    expect(await runClientEmails(at("2026-12-02"))).toEqual([]);
  });

  it("is an MCP tool that only previews unless send is true, and clients can't call it", async () => {
    const { admin, clientA } = await makeAgency();
    const out = await callTool(admin, "announce_portal_update", release);
    expect(JSON.stringify(out)).toContain("preview");
    expect(catcher.messages).toHaveLength(0);
    expect(await callTool(clientA.viewer, "announce_portal_update", { ...release, send: true })).toMatchObject({ isError: true });
    expect(catcher.messages).toHaveLength(0);
    const [c] = await db.select({ updateEmails: clients.updateEmails }).from(clients).where(eq(clients.id, clientA.client.id));
    expect(c!.updateEmails).toBe(true);
  });
});
