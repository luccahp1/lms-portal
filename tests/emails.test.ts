import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { autopay, clients, emailSends, invoices, monthlyReports, onlinePayments, users } from "@/db/schema";
import { announceUpdate, planClientEmails, runClientEmails, setUpdateEmails } from "@/lib/data/emails";
import { billingEmail, dueSoonEmail, reportEmail, updateEmail } from "@/lib/email/messages";
import { callTool } from "@/lib/mcp/protocol";
import { startCatcher } from "../scripts/mail-catcher";
import { makeAgency as newAgency, resetDb, switchOn, toViewer } from "./helpers";
import { getEmailPrefs, setEmailPref } from "@/lib/data/email-prefs";
import { ForbiddenError } from "@/lib/data/viewer";
import { getTemplate, resetTemplate, saveTemplate, setAutomation, switchesFor } from "@/lib/data/automations";
import { automationStatus, previewTemplate, sendTestEmail, TEST_TO } from "@/lib/data/automation-admin";
import { sanitizeRich } from "@/lib/email/rich";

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

/** An agency with every email switch on, as the scheduled tests below expect. */
async function makeAgency() {
  const made = await newAgency();
  await switchOn(made.agency.id);
  return made;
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
    const r = reportEmail({ names: [], month: "2026-11", highlights: ["50 visits to your website."], reportUrl: "https://p/portal/results?month=2026-11" });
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
    // The send log records the real clock; put it on the day this test pretends it is.
    await db.update(emailSends).set({ sentAt: at("2026-12-01") }).where(eq(emailSends.clientId, clientA.client.id));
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
    expect(catcher.messages[0]!.html).toContain("https://portal.example.test/portal/results?month=2026-11");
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

describe("Automations switches", () => {
  it("start off: nothing scheduled goes until the main switch and the email's own are on", async () => {
    const { agency, admin, clientA } = await newAgency();
    await invoice(agency.id, clientA.client.id);
    expect(Object.values(await switchesFor(agency.id)).every((s) => !s.on)).toBe(true);
    expect((await planClientEmails(at("2026-12-01"))).map((p) => p.kind)).toEqual(["billing"]); // what would go
    expect(await runClientEmails(at("2026-12-01"))).toEqual([]);

    await setAutomation(admin, "billing", true, "Lucca");
    expect(await runClientEmails(at("2026-12-01"))).toEqual([]); // main switch still off
    await setAutomation(admin, "client_emails", true, "Lucca");
    await setAutomation(admin, "billing", false, "Evan");
    expect(await runClientEmails(at("2026-12-01"))).toEqual([]); // its own switch off
    expect(catcher.messages).toHaveLength(0);
    expect(await db.select().from(emailSends)).toEqual([]);

    await setAutomation(admin, "billing", true, "Lucca");
    expect((await runClientEmails(at("2026-12-01"))).map((r) => r.outcome)).toEqual(["sent"]);
    const s = await switchesFor(agency.id);
    expect(s.billing).toMatchObject({ on: true, changedBy: "Lucca" });
    expect(s.billing.changedAt).toBeInstanceOf(Date);
  });

  it("status shows each switch with what it would send now, and the main switch holding the rest", async () => {
    const { agency, admin, clientA } = await newAgency();
    await invoice(agency.id, clientA.client.id, { issuedOn: new Date().toISOString().slice(0, 7) + "-01" });
    const st = await automationStatus(admin);
    const billing = st.switches.find((x) => x.key === "billing")!;
    expect(billing.on).toBe(false);
    expect(billing.heldBy).toBeTruthy();
    expect(st.switches.map((x) => x.key)).toEqual(["client_emails", "billing", "due_soon", "autopay_failed", "report", "autopay"]);
    expect(st.sendingNow).toEqual([]);
    await callTool(admin, "set_automation", { key: "report", on: true, by: "Lucca" });
    expect((await switchesFor(agency.id)).report).toMatchObject({ on: true, changedBy: "Lucca" });
    expect(await callTool(clientA.viewer, "set_automation", { key: "report", on: true })).toMatchObject({ isError: true });
  });
});

describe("edited email wording", () => {
  it("an edited template renders with the real numbers, through the hourly job", async () => {
    const { agency, admin, clientA } = await makeAgency();
    await invoice(agency.id, clientA.client.id, { amountCents: 41000 });
    await saveTemplate(
      admin,
      "billing",
      {
        subject: "{month} invoice for {client_name}: {amount}",
        intro: "<p>Thanks for being with us, <b>{first_name}</b>! Here's <span style=\"color:#1b4332;font-size:18px\">{month}</span>.</p><ul><li>Total {amount}</li></ul>",
        pay_by: "<p style=\"text-align:center\">Due <i>{due_date}</i>. <a href=\"https://example.com/help\">Help</a></p>",
      },
      "Lucca",
    );
    await runClientEmails(at("2026-12-01"));
    const m = catcher.messages[0]!;
    expect(m.subject).toBe(`December invoice for ${clientA.client.name}: $410.00`);
    expect(m.html).toContain('<strong style="font-weight:700">there</strong>');
    expect(m.html).toContain('<span style="color:#1B4332;font-size:18px;line-height:1.35">December</span>');
    expect(m.html).toContain("text-align:center");
    expect(m.text).toContain("Total: $410.00"); // the invoice table still comes from the data
    expect(m.text).toContain("Thanks for being with us, there! Here's December.");
    expect(m.text).toContain("+ Total $410.00");
    expect(m.text).toContain("Due Dec 16, 2026. Help (https://example.com/help) The Pay button");
    expect((await getTemplate(admin, "billing")).updatedBy).toBe("Lucca");

    await resetTemplate(admin, "billing");
    const t = await getTemplate(admin, "billing");
    expect(t.edited).toBe(false);
    expect(t.fields.subject).toBe("Your {month} invoice from London Marketing Solutions");
  });

  it("a bad placeholder is refused with a clear message, and nothing is saved", async () => {
    const { admin, clientA } = await makeAgency();
    await expect(saveTemplate(admin, "billing", { intro: "Hi {firstname}" })).rejects.toThrow(/\{firstname\} isn't available in this email/);
    await expect(saveTemplate(admin, "due_soon", { intro: "Pay {amount by Friday" })).rejects.toThrow(/isn't part of a placeholder/);
    await expect(saveTemplate(admin, "due_soon", { subject: "Hi {card}" })).rejects.toThrow(/\{card\} isn't available/); // only in the autopay version
    await expect(saveTemplate(admin, "report", { button_report: "" })).rejects.toThrow(/can't be empty/);
    expect((await getTemplate(admin, "billing")).edited).toBe(false);
    const viaMcp = await callTool(admin, "save_email_template", { kind: "billing", fields: { intro: "{oops}" } });
    expect(viaMcp).toMatchObject({ isError: true });
    expect(JSON.stringify(viaMcp)).toContain("{oops}");
    expect(await callTool(clientA.viewer, "get_email_template", { kind: "billing" })).toMatchObject({ isError: true });
  });

  it("cleans what the editor sends to email-safe HTML", () => {
    const dirty =
      '<div onclick="x()">Hi <script>alert(1)</script><b style="position:fixed">there</b><img src=x onerror=alert(1)></div><p><a href="javascript:alert(1)">bad</a> <a href="https://ok.test" target="_blank">ok</a> <font size="5" color="red">big</font></p><style>p{}</style><iframe src="https://x"></iframe><h1>Head</h1><ul><li>one</li><li><u>two</u></li></ul>';
    expect(sanitizeRich(dirty)).toBe('<p>Hi <strong>there</strong></p><p>bad <a href="https://ok.test">ok</a> <span style="font-size:22px">big</span></p><h2>Head</h2><ul><li>one</li><li><u>two</u></li></ul>');
  });

  it("previews with a real client's numbers, and a test goes only to hello@ without touching email_sends", async () => {
    const { agency, admin, clientA } = await makeAgency();
    await invoice(agency.id, clientA.client.id, { amountCents: 12345 });
    const p = await previewTemplate(admin, "due_soon", { clientId: clientA.client.id, fields: { intro: "<p>{invoice_number} owes {amount}</p>" } });
    expect(p.ok).toBe(true);
    if (!p.ok) return;
    expect(p.source).toBe("client");
    expect(p.text).toContain("owes $123.45");
    expect(p.to).toEqual([clientA.viewer.email]);
    expect((await previewTemplate(admin, "report", { clientId: clientA.client.id })).ok).toBe(true); // no report: sample numbers
    const bad = await previewTemplate(admin, "due_soon", { fields: { intro: "{nope}" } });
    expect(bad).toMatchObject({ ok: false });

    await sendTestEmail(admin, "due_soon", { clientId: clientA.client.id });
    expect(catcher.messages.map((m) => m.to)).toEqual([[TEST_TO]]);
    expect(catcher.messages[0]!.subject).toMatch(/^\[Test\] Reminder: invoice /);
    expect(await db.select().from(emailSends)).toEqual([]);
  });
});

describe("each person's own choice of emails", () => {
  const recipients = async (day: string) => (await planClientEmails(at(day))).map((p) => [p.kind, p.to]);

  /** Client A with two people: Owner, and Pat who does the books. */
  async function twoPeople() {
    const made = await makeAgency();
    const { agency, clientA } = made;
    const [pat] = await db
      .insert(users)
      .values({ agencyId: agency.id, clientId: clientA.client.id, role: "client", name: "Pat", email: "pat@test.local" })
      .returning();
    return { ...made, owner: clientA.viewer, pat: toViewer(pat!) };
  }

  it("everyone gets everything until they say otherwise, then only that person is left out", async () => {
    const { agency, clientA, owner, pat } = await twoPeople();
    await invoice(agency.id, clientA.client.id);
    expect(await recipients("2026-12-01")).toEqual([["billing", [owner.email, pat.email]]]);
    await setEmailPref(owner, "billing", false);
    expect(await recipients("2026-12-01")).toEqual([["billing", [pat.email]]]);
    await setEmailPref(owner, "billing", true);
    expect(await recipients("2026-12-01")).toEqual([["billing", [owner.email, pat.email]]]);
  });

  it("sends nothing when everyone switched it off, and greets only who it goes to", async () => {
    const { agency, clientA, owner, pat } = await twoPeople();
    await invoice(agency.id, clientA.client.id);
    await setEmailPref(owner, "billing", false);
    const [plan] = await planClientEmails(at("2026-12-01"));
    expect(plan!.mail.text).toContain("Hi Pat,");
    await setEmailPref(pat, "billing", false);
    expect(await runClientEmails(at("2026-12-01"))).toEqual([]);
    expect(catcher.messages).toHaveLength(0);
  });

  it("still reminds someone who skipped the invoice email, and nobody who got it", async () => {
    const { agency, clientA, owner, pat } = await twoPeople();
    await invoice(agency.id, clientA.client.id, { issuedOn: "2026-12-01", dueOn: "2026-12-03" });
    await setEmailPref(owner, "billing", false);
    expect(await recipients("2026-12-01")).toEqual([
      ["billing", [pat.email]],
      ["due_soon", [owner.email]],
    ]);
    await setEmailPref(owner, "due_soon", false);
    expect(await recipients("2026-12-01")).toEqual([["billing", [pat.email]]]);
  });

  it("the report goes by its own switch, and a failed autopay always goes to everyone", async () => {
    const { agency, clientA, owner, pat } = await twoPeople();
    const cid = clientA.client.id;
    await db.insert(monthlyReports).values({ agencyId: agency.id, clientId: cid, month: "2026-11-01", data: { highlights: ["Busy month."] } as never });
    const inv = await invoice(agency.id, cid, { issuedOn: "2026-11-01", dueOn: "2026-12-02" });
    await db.insert(onlinePayments).values({ agencyId: agency.id, clientId: cid, kind: "invoice", invoiceNumbers: [inv.number], amountCents: inv.amountCents, status: "failed", autoInvoice: inv.number, updatedAt: at("2026-12-01", 13) });
    for (const kind of ["billing", "due_soon", "report"] as const) await setEmailPref(owner, kind, false);
    expect(await recipients("2026-12-01")).toEqual([
      ["autopay_failed", [owner.email, pat.email]],
      ["report", [pat.email]],
    ]);
  });

  it("only the person can change theirs", async () => {
    const { admin, owner } = await twoPeople();
    await expect(setEmailPref(admin, "billing", false)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(setEmailPref({ ...owner, previewBy: "Admin" }, "billing", false)).rejects.toBeInstanceOf(ForbiddenError);
    expect((await getEmailPrefs(owner)).every((p) => p.on)).toBe(true);
  });
});
