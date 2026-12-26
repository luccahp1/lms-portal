import { beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { autopay, invoices, notifications, onlinePayments, users } from "@/db/schema";
import { listNotifications, markNotificationsSeen, notifyClient, runNotificationReminders } from "@/lib/data/notifications";
import { setInvoiceStatus, upsertInvoice } from "@/lib/data/invoices";
import { syncPayments } from "@/lib/data/payments";
import { sendMessage } from "@/lib/data/messages";
import { addRequestComment, createRequest, setRequestStatus } from "@/lib/data/requests";
import { saveTodo } from "@/lib/data/todos";
import { uploadFile } from "@/lib/data/files";
import { tell } from "@/lib/data/online-pay";
import { callTool } from "@/lib/mcp/protocol";
import { makeAgency, resetDb } from "./helpers";

/**
 * The notifications bell: each client has their own list, made as things happen, and each person
 * has their own "seen" mark. Times are Toronto: 14:00Z is 9 am in December.
 */

const at = (day: string) => new Date(`${day}T14:00:00Z`);
const bell = async (viewer: Parameters<typeof listNotifications>[0]) => (await listNotifications(viewer)).items;

beforeEach(resetDb);

const inv = { description: "Monthly services, December 2026", amountCents: 36500, issuedOn: "2026-12-01", dueOn: "2026-12-16" };

describe("notifications bell", () => {
  it("tells a client about a sent invoice once, never a draft, and links to paying it", async () => {
    const { admin, clientA } = await makeAgency();
    await upsertInvoice(admin, clientA.client.id, { number: "LMS-0006", ...inv, status: "draft" });
    expect(await bell(clientA.viewer)).toEqual([]);

    await upsertInvoice(admin, clientA.client.id, { number: "LMS-0006", ...inv, status: "sent" });
    await upsertInvoice(admin, clientA.client.id, { number: "LMS-0006", ...inv, status: "sent" }); // Dash resyncs
    const items = await bell(clientA.viewer);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ kind: "invoice", title: "New invoice: LMS-0006 for $365.00", href: "/portal/billing#pay-LMS-0006", unread: true });
    expect(items[0]!.body).toContain("Due Dec 16, 2026");

    await upsertInvoice(admin, clientA.client.id, { number: "LMS-0006", ...inv, amountCents: 40000, status: "sent" });
    expect((await bell(clientA.viewer))[0]).toMatchObject({ title: "Invoice LMS-0006 was updated", body: "It's now $400.00 (was $365.00)." });

    const [row] = await db.select().from(invoices).where(eq(invoices.number, "LMS-0006"));
    await setInvoiceStatus(admin, row!.id, "paid");
    expect((await bell(clientA.viewer))[0]).toMatchObject({ kind: "payment", title: "Invoice LMS-0006 is paid in full. Thank you!" });
  });

  it("keeps each client's list to themselves", async () => {
    const { admin, clientA, clientB } = await makeAgency();
    await sendMessage(admin, "Your site is live!", clientA.client.id);
    expect(await bell(clientA.viewer)).toHaveLength(1);
    expect(await bell(clientB.viewer)).toEqual([]);
    await expect(listNotifications(clientB.viewer, clientA.client.id)).rejects.toThrow();
  });

  it("stops glowing once opened, for that person only, and never from a preview", async () => {
    const { admin, agency, clientA } = await makeAgency();
    const [second] = await db
      .insert(users)
      .values({ agencyId: agency.id, clientId: clientA.client.id, role: "client", name: "Partner", email: "partner@test.local" })
      .returning();
    const partner = { ...clientA.viewer, userId: second!.id, name: "Partner", email: "partner@test.local" };
    await sendMessage(admin, "Hello", clientA.client.id);
    expect((await listNotifications(clientA.viewer)).unread).toBe(1);

    await markNotificationsSeen({ ...clientA.viewer, previewBy: admin.userId });
    expect((await listNotifications(clientA.viewer)).unread).toBe(1);

    await markNotificationsSeen(clientA.viewer);
    expect((await listNotifications(clientA.viewer)).unread).toBe(0);
    expect((await listNotifications(partner)).unread).toBe(1);

    await new Promise((r) => setTimeout(r, 15));
    await sendMessage(admin, "One more thing", clientA.client.id);
    const after = await listNotifications(clientA.viewer);
    expect(after.unread).toBe(1);
    expect(after.items.map((n) => n.unread)).toEqual([true, false]);
  });

  it("messages, replies, request moves, files and to-dos lead to their pages; the client's own don't notify them", async () => {
    const { admin, clientA } = await makeAgency();
    const rid = await createRequest(clientA.viewer, { title: "New photos on the home page", details: "" });
    await addRequestComment(clientA.viewer, rid, "Here they are");
    await sendMessage(clientA.viewer, "Thanks!");
    expect(await bell(clientA.viewer)).toEqual([]);

    await addRequestComment(admin, rid, "On it");
    await setRequestStatus(admin, rid, "review");
    await sendMessage(admin, "Have a look", clientA.client.id);
    await uploadFile(admin, { name: "logo.png", mimeType: "image/png", data: Buffer.from("png"), needsApproval: true }, clientA.client.id);
    await saveTodo(admin, clientA.client.id, { title: "Send us your hours", dueOn: "2026-12-20" });

    const items = await bell(clientA.viewer);
    const by = (kind: string) => items.filter((n) => n.kind === kind);
    expect(by("request").map((n) => [n.title, n.href])).toEqual([
      ['Ready for you to look over: New photos on the home page', `/portal/requests/${rid}`],
      ['Admin replied on "New photos on the home page"', `/portal/requests/${rid}`],
    ]);
    expect(by("message")[0]).toMatchObject({ title: "New message from Admin", body: "Have a look", href: "/portal/messages" });
    expect(by("file")[0]).toMatchObject({ title: "Please look over and approve: logo.png", href: "/portal/files" });
    expect(by("todo")[0]).toMatchObject({ title: "New to-do for you: Send us your hours", href: "/portal#needs-you" });
  });

  it("announces a payment once, whether it came from Dash or Stripe first, and a monthly price change", async () => {
    const { admin, clientA } = await makeAgency();
    const cid = clientA.client.id;
    await syncPayments(admin, cid, { monthlyCents: 36500, creditCents: 0 }, []);
    expect((await bell(clientA.viewer))[0]).toMatchObject({ kind: "pricing", title: "Your monthly price is now $365.00" });

    // A Stripe payment the client made: the portal hears first, then Dash sends it back with ref pi_...
    const [op] = await db
      .insert(onlinePayments)
      .values({ agencyId: clientA.viewer.agencyId, clientId: cid, kind: "invoice", invoiceNumbers: ["LMS-0006"], amountCents: 36500, status: "paid", ref: "pi_123" })
      .returning();
    await tell(op!, "paid");
    await syncPayments(admin, cid, { monthlyCents: 36500, creditCents: 0 }, [{ ref: "pi_123", amountCents: 36500, paidOn: "2026-12-10" }]);
    await syncPayments(admin, cid, { monthlyCents: 36500, creditCents: 0 }, [
      { ref: "pi_123", amountCents: 36500, paidOn: "2026-12-10" },
      { ref: "77", amountCents: 5000, paidOn: "2026-12-11", note: "e-Transfer" },
    ]);
    const pays = (await bell(clientA.viewer)).filter((n) => n.kind === "payment");
    expect(pays.map((n) => n.title)).toEqual(["Payment received: $50.00. Thank you!", "Payment received: $365.00. Thank you!"]);
    expect(pays[0]!.href).toBe("/portal/billing#payments");

    await syncPayments(admin, cid, { monthlyCents: 40000, creditCents: 0 }, [
      { ref: "pi_123", amountCents: 36500, paidOn: "2026-12-10" },
      { ref: "77", amountCents: 5000, paidOn: "2026-12-11" },
    ]);
    expect((await bell(clientA.viewer))[0]).toMatchObject({ title: "Your monthly price is now $400.00", body: "It was $365.00. Your next invoice uses the new price." });
  });

  it("reminds about bills coming due and past due once per due date, and says so when autopay will pay", async () => {
    const { admin, agency, clientA, clientB } = await makeAgency();
    const only = { agencyId: agency.id };
    await upsertInvoice(admin, clientA.client.id, { number: "LMS-0002", ...inv, dueOn: "2026-11-16", status: "sent" });
    await upsertInvoice(admin, clientA.client.id, { number: "LMS-0006", ...inv, status: "sent" });
    await upsertInvoice(admin, clientB.client.id, { number: "LMS-0007", ...inv, status: "sent" });
    await db.insert(autopay).values({ clientId: clientB.client.id, agencyId: agency.id, status: "active", label: "Visa ending 4242", paymentMethodId: "pm_1", activeSince: at("2026-12-01") });

    expect(await runNotificationReminders(at("2026-12-10"), only)).toBe(1); // only the past-due one
    expect(await runNotificationReminders(at("2026-12-13"), only)).toBe(2);
    expect(await runNotificationReminders(at("2026-12-13"), only)).toBe(0);

    const a = await bell(clientA.viewer);
    expect(a.find((n) => n.title === "Invoice LMS-0002 is past due")).toMatchObject({ kind: "reminder", href: "/portal/billing#pay-LMS-0002" });
    expect(a.find((n) => n.title === "Invoice LMS-0006 is due Dec 16, 2026")).toMatchObject({ body: "$365.00 left to pay." });
    expect((await bell(clientB.viewer))[0]).toMatchObject({
      kind: "autopay",
      title: "Autopay will pay invoice LMS-0007 on Dec 15, 2026",
      href: "/portal/billing#autopay",
    });

    // LMS-0006 paid in the meantime: nothing more about it. LMS-0007 still unpaid the day after: past due.
    const [row] = await db.select().from(invoices).where(eq(invoices.number, "LMS-0006"));
    await setInvoiceStatus(admin, row!.id, "paid");
    expect(await runNotificationReminders(at("2026-12-17"), only)).toBe(1);
    expect((await bell(clientB.viewer))[0]).toMatchObject({ title: "Invoice LMS-0007 is past due" });
    expect((await bell(clientA.viewer)).some((n) => n.title === "Invoice LMS-0006 is past due")).toBe(false);
  });

  it("MCP: notify_client posts one by hand (portal links only) and list_client_notifications reads them", async () => {
    const { admin, clientA, clientB } = await makeAgency();
    const ok = await callTool(admin, "notify_client", { clientId: clientA.client.id, title: "Your new logo is ready", href: "/portal/files" });
    expect(ok.isError).toBeUndefined();
    const bad = await callTool(admin, "notify_client", { clientId: clientA.client.id, title: "Phish", href: "https://evil.example" });
    expect(bad.isError).toBe(true);
    expect(await callTool(clientB.viewer, "notify_client", { clientId: clientA.client.id, title: "x" })).toMatchObject({ isError: true });

    const out = await callTool(admin, "list_client_notifications", { clientId: clientA.client.id });
    const list = JSON.parse(out.content[0]!.text);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ kind: "update", title: "Your new logo is ready", href: "/portal/files" });
  });

  it("drops a link that would leave the portal", async () => {
    const { clientA } = await makeAgency();
    await notifyClient(clientA.client.id, { kind: "update", title: "x", href: "//evil.example/portal" });
    const [row] = await db.select().from(notifications).where(eq(notifications.clientId, clientA.client.id));
    expect(row!.href).toBe("");
  });
});
