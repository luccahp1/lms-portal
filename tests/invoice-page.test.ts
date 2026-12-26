import { beforeAll, describe, expect, it } from "vitest";
import * as invoicesData from "@/lib/data/invoices";
import { NotFoundError } from "@/lib/data/viewer";
import { invoiceState } from "@/lib/billing";
import { makeAgency, resetDb } from "./helpers";

describe("one invoice, for its printable page", () => {
  let t: Awaited<ReturnType<typeof makeAgency>>;
  const invoice = (number: string, status: "draft" | "sent") => ({ number, description: "Website", amountCents: 10_000, issuedOn: "2026-12-01", dueOn: "2026-12-16", status });
  beforeAll(async () => {
    await resetDb();
    t = await makeAgency();
    await invoicesData.createInvoice(t.admin, t.clientA.client.id, invoice("T-1", "sent"));
    await invoicesData.createInvoice(t.admin, t.clientA.client.id, invoice("T-2", "draft"));
  });

  it("opens for the client it was sent to", async () => {
    expect((await invoicesData.getInvoice(t.clientA.viewer, "T-1")).amountCents).toBe(10_000);
  });

  it("is not found for another client, and a draft for nobody", async () => {
    await expect(invoicesData.getInvoice(t.clientB.viewer, "T-1")).rejects.toBeInstanceOf(NotFoundError);
    await expect(invoicesData.getInvoice(t.clientA.viewer, "T-2")).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe("invoiceState", () => {
  const inv = { number: "T-1", status: "sent" as const, paidCents: 0, dueOn: "2026-12-16" };
  it("says processing before overdue, and overdue before part paid", () => {
    expect(invoiceState(inv, "2026-12-20", ["T-1"]).label).toBe("Processing");
    expect(invoiceState({ ...inv, paidCents: 500 }, "2026-12-20").label).toBe("Overdue");
    expect(invoiceState({ ...inv, paidCents: 500 }, "2026-12-10").label).toBe("Part paid");
    expect(invoiceState(inv, "2026-12-10").label).toBe("Due");
    expect(invoiceState({ ...inv, status: "paid" }, "2026-12-20").label).toBe("Paid");
  });
});
