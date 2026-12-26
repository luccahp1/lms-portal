import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { pool } from "@/db";
import { ForbiddenError, NotFoundError } from "@/lib/data/viewer";
import { billingGlance } from "@/lib/data/billing-glance";
import * as clientsData from "@/lib/data/clients";
import * as invoicesData from "@/lib/data/invoices";
import * as planned from "@/lib/data/planned";
import { previewViewer } from "@/lib/data/preview";
import { getSimpleView, setSimpleView } from "@/lib/data/profile";
import { listWorkLog } from "@/lib/data/updates";
import { nextInvoice } from "@/lib/billing";
import { formatAgo, today } from "@/lib/format";
import { greeting, lastThirty, versusBefore } from "@/lib/home";
import { latestPositions, movement } from "@/lib/positions";
import { makeAgency, resetDb } from "./helpers";

beforeEach(resetDb);
afterAll(() => pool.end());

describe("planned work", () => {
  it("is written by the agency and read only by its own client", async () => {
    const { admin, clientA, clientB } = await makeAgency();
    const row = await planned.createPlanned(admin, clientA.client.id, { title: "Frozen pipes page", whenLabel: "January" });
    await planned.createPlanned(admin, clientA.client.id, { title: "Review requests", status: "in_progress" });
    expect((await planned.listPlanned(clientA.viewer)).map((p) => p.title)).toEqual(["Review requests", "Frozen pipes page"]);
    expect(await planned.listPlanned(clientB.viewer)).toEqual([]);
    await expect(planned.listPlanned(clientB.viewer, clientA.client.id)).rejects.toBeInstanceOf(NotFoundError);

    for (const run of [
      () => planned.createPlanned(clientA.viewer, clientA.client.id, { title: "x" }),
      () => planned.updatePlanned(clientA.viewer, row.id, { title: "x" }),
      () => planned.completePlanned(clientA.viewer, row.id, { tag: "x" }),
      () => planned.deletePlanned(clientA.viewer, row.id),
    ])
      await expect(run()).rejects.toBeInstanceOf(ForbiddenError);

    const other = await makeAgency();
    await expect(planned.createPlanned(other.admin, clientA.client.id, { title: "x" })).rejects.toBeInstanceOf(NotFoundError);
    await expect(planned.updatePlanned(other.admin, row.id, { title: "x" })).rejects.toBeInstanceOf(NotFoundError);
    await expect(planned.completePlanned(other.admin, row.id, { tag: "x" })).rejects.toBeInstanceOf(NotFoundError);
    await expect(planned.deletePlanned(other.admin, row.id)).rejects.toBeInstanceOf(NotFoundError);
  });

  it("moves to the work log when it is done, once", async () => {
    const { admin, clientA } = await makeAgency();
    const row = await planned.createPlanned(admin, clientA.client.id, { title: "Frozen pipes page", note: "n" });
    expect(await planned.updatePlanned(admin, row.id, { status: "in_progress" })).toMatchObject({ status: "in_progress", note: "n" });
    await planned.completePlanned(admin, row.id, { tag: "Content" });
    expect(await planned.listPlanned(clientA.viewer)).toEqual([]);
    expect(await listWorkLog(clientA.viewer)).toMatchObject([{ title: "Frozen pipes page", tag: "Content", doneOn: today() }]);
    await expect(planned.completePlanned(admin, row.id, { tag: "Content" })).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe("the home summary", () => {
  it("is set by the agency, and hides when empty or old", async () => {
    const { admin, clientA } = await makeAgency();
    await expect(clientsData.setHomeSummary(clientA.viewer, clientA.client.id, "x")).rejects.toBeInstanceOf(ForbiddenError);
    expect(clientsData.currentHomeSummary(await clientsData.getClient(clientA.viewer))).toBe("");
    await clientsData.setHomeSummary(admin, clientA.client.id, " More calls. ");
    const client = await clientsData.getClient(clientA.viewer);
    expect(clientsData.currentHomeSummary(client)).toBe("More calls.");
    expect(clientsData.currentHomeSummary(client, Date.now() + 46 * 86_400_000)).toBe("");
    await clientsData.setHomeSummary(admin, clientA.client.id, "");
    expect((await clientsData.getClient(clientA.viewer)).homeSummaryAt).toBeNull();
  });
});

describe("simple view", () => {
  it("belongs to the person, and a preview shows it without changing it", async () => {
    const { admin, clientA, clientB } = await makeAgency();
    expect(await getSimpleView(clientA.viewer)).toBe(false);
    await setSimpleView(clientA.viewer, true);
    expect(await getSimpleView({ ...clientA.viewer, clientId: clientB.client.id })).toBe(true);
    expect(await getSimpleView(clientB.viewer)).toBe(false);
    const preview = await previewViewer(admin, clientA.client.id);
    expect(await getSimpleView(preview)).toBe(true);
    await expect(setSimpleView(preview, false)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(setSimpleView(admin, true)).rejects.toBeInstanceOf(ForbiddenError);
  });
});

describe("billing on Home", () => {
  it("says what is owed, or what comes next", async () => {
    const { admin, clientA } = await makeAgency();
    const client = { monthlyCents: 34900, creditCents: 0 };
    expect(await billingGlance(clientA.viewer, client)).toMatchObject({ owed: { owing: 0 }, autopayOn: false, processing: false, paysOn: null, next: { cents: 34900, paysOn: null } });
    await invoicesData.createInvoice(admin, clientA.client.id, { number: "A-1", description: "", amountCents: 5000, issuedOn: "2026-01-01", dueOn: "2026-01-16", status: "sent" });
    expect((await billingGlance(clientA.viewer, client)).owed).toMatchObject({ owing: 5000, overdueCount: 1 });
  });

  it("works out the next invoice with and without autopay", () => {
    expect(nextInvoice(34900, true, "2026-12-18")).toEqual({ cents: 33155, invoiceOn: "2027-01-01", dueOn: "2027-01-16", paysOn: "2027-01-15" });
    expect(nextInvoice(34900, false, "2026-12-18")).toMatchObject({ cents: 34900, paysOn: null });
    expect(nextInvoice(null, true, "2026-12-18")).toBeNull();
  });
});

describe("words and numbers on Home", () => {
  it("greets by the clock in Toronto", () => {
    expect(greeting(new Date("2026-12-18T14:00:00Z"))).toBe("Good morning");
    expect(greeting(new Date("2026-12-18T17:00:00Z"))).toBe("Good afternoon");
    expect(greeting(new Date("2026-12-18T23:00:00Z"))).toBe("Good evening");
    expect(greeting(new Date("2026-12-18T05:30:00Z"))).toBe("Good evening");
  });

  it("compares 30 days with the 30 before only once both were counted", () => {
    const row = (day: string, kind: string, n: number) => ({ day, kind, page: "/", source: "", detail: "", n });
    const rows = [row("2026-12-18", "call", 3), row("2026-11-19", "call", 2), row("2026-11-18", "call", 4), row("2026-10-19", "call", 8)];
    const long = lastThirty({ rows, since: "2026-10-20" }, "2026-12-18");
    expect([long.start, long.cur.leads, long.prev?.leads]).toEqual(["2026-11-19", 5, 4]);
    expect(lastThirty({ rows, since: "2026-10-25" }, "2026-12-18").prev).toBeNull();
    expect(versusBefore(5, 4)).toBe("1 more than the month before");
    expect(versusBefore(4, 5)).toBe("1 fewer than the month before");
    expect(versusBefore(4, 4)).toBe("the same as the month before");
    expect(versusBefore(4, null)).toBeNull();
  });

  it("ranks by the latest month and says how each search moved", () => {
    const h = (...p: number[]) => p.map((position, i) => ({ month: `2026-1${i}`, position }));
    const r = latestPositions([{ keyword: "lost", history: h(5, 0) }, { keyword: "b", history: h(14, 9) }, { keyword: "a", history: h(2, 2) }]);
    expect([r.month, r.onPageOne, r.rows.map((x) => x.keyword)]).toEqual(["2026-11", 2, ["a", "b", "lost"]]);
    expect(movement(9, 14)).toMatchObject({ text: "↑ 5", dir: "up" });
    expect(movement(14, 9)).toMatchObject({ text: "↓ 5", dir: "down" });
    expect(movement(2, 2).text).toBe("same");
    expect(movement(11, 0).text).toBe("new");
    expect(movement(0, 5).dir).toBe("down");
    expect(latestPositions([]).month).toBeNull();
  });

  it("says how fresh a number is", () => {
    const now = Date.parse("2026-12-18T12:00:00Z");
    const ago = (min: number) => formatAgo(new Date(now - min * 60_000), now);
    expect([ago(0), ago(12), ago(60), ago(300), ago(3000)]).toEqual(["just now", "12 min ago", "1 hour ago", "5 hours ago", "Dec 16"]);
  });
});
