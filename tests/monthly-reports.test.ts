import { beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { clients, keywordRanks, keywords, monthlyReports, siteStats, workLog, type StatRow } from "@/db/schema";
import { buildSnapshot, dueReportMonth } from "@/lib/monthly-report";
import { listReports, publishDueReports, publishReport, reportStatus } from "@/lib/data/monthly-reports";
import { makeAgency, resetDb } from "./helpers";

const row = (day: string, kind: string, n = 1, extra: Partial<StatRow> = {}): StatRow => ({
  day,
  kind,
  page: "",
  source: "",
  detail: "",
  n,
  ...extra,
});

const ROWS = [
  row("2026-10-05", "visit", 40, { source: "www.google.com" }),
  row("2026-11-03", "visit", 30, { source: "www.google.com" }),
  row("2026-11-04", "visit", 20),
  row("2026-11-04", "view", 70, { page: "/dry-van-trailer-rental" }),
  row("2026-11-05", "call", 2),
  row("2026-11-06", "quote", 1, { detail: "Reefer" }),
  row("2026-12-01", "visit", 99), // next month, not in November's report
];

describe("monthly report snapshot", () => {
  it("freezes last month's numbers and says what they mean", () => {
    const s = buildSnapshot({
      month: "2026-11",
      stats: { connected: true, since: "2026-10-01", rows: ROWS },
      rankings: [
        { keyword: "maple rental london", history: [{ month: "2026-10", position: 4 }, { month: "2026-11", position: 1 }] },
        { keyword: "trailer rental london", history: [{ month: "2026-11", position: 0 }] },
      ],
      ai: [{ answers: [{ month: "2026-11", engine: "ChatGPT", result: "yes" }, { month: "2026-11", engine: "Gemini", result: "no" }] }],
      work: [
        { title: "New reefer page", tag: "Website", doneOn: "2026-11-10" },
        { title: "Old thing", tag: "Website", doneOn: "2026-10-10" },
      ],
    });
    expect(s).toMatchObject({ month: "2026-11", tracked: true, visits: 50, views: 70, calls: 2, quotes: 1, leads: 3 });
    expect(s.prev).toMatchObject({ visits: 40 });
    expect(s.topPages[0]).toEqual({ name: "Dry van trailer rental", n: 70 });
    expect(s.rankings).toMatchObject({ tracked: 2, top3: 1, pageOne: 1, up: 1 });
    expect(s.ai).toEqual({ named: 1, total: 2 });
    expect(s.work.map((w) => w.title)).toEqual(["New reefer page"]);
    expect(s.highlights).toEqual([
      "50 visits to your website, 25% more than October.",
      "Your website brought in 3 leads: 2 phone calls and 1 quote request.",
      "Most visitors (60%) found you on Google or another search engine.",
      'You\'re #1 on Google for "maple rental london".',
      "1 search moved up since October.",
      "AI assistants like ChatGPT named you in 1 of 2 answers we checked.",
      "We made 1 update to your site and listings.",
    ]);
  });

  it("doesn't compare against a month before counting started", () => {
    const s = buildSnapshot({ month: "2026-11", stats: { connected: true, since: "2026-11-02", rows: ROWS }, rankings: [], ai: [], work: [] });
    expect(s.prev).toBeNull();
    expect(s.highlights[0]).toBe("50 visits to your website.");
  });

  it("is due for the month that just ended", () => {
    expect(dueReportMonth("2026-12-01")).toBe("2026-11");
    expect(dueReportMonth("2027-01-01")).toBe("2026-12");
  });
});

describe("publishing monthly reports", () => {
  beforeEach(resetDb);

  async function setUp() {
    const a = await makeAgency();
    const id = a.clientA.client.id;
    // An address that refuses at once: the refresh fails and the stored rows stay.
    await db.update(clients).set({ statsUrl: "https://127.0.0.1:9/stats", statsToken: "t" }).where(eq(clients.id, id));
    await db.insert(siteStats).values({ clientId: id, agencyId: a.agency.id, rows: ROWS, since: "2026-10-01", fetchedAt: new Date() });
    const [kw] = await db.insert(keywords).values({ agencyId: a.agency.id, clientId: id, keyword: "maple rental london" }).returning();
    await db.insert(keywordRanks).values({ keywordId: kw!.id, month: "2026-11", position: 2 });
    await db.insert(workLog).values({ agencyId: a.agency.id, clientId: id, title: "Faster homepage", doneOn: "2026-11-20" });
    return a;
  }

  it("publishes last month once for each client with something to report", async () => {
    const a = await setUp();
    const first = await publishDueReports("2026-12-02");
    expect(first).toEqual([{ clientId: a.clientA.client.id, client: a.clientA.client.name, month: "2026-11", outcome: "published" }]);
    expect((await publishDueReports("2026-12-02"))[0]!.outcome).toBe("exists");
    const [r] = await listReports(a.clientA.viewer);
    expect(r).toMatchObject({ month: "2026-11", emailedAt: null });
    expect(r!.data).toMatchObject({ visits: 50, leads: 3, work: [{ title: "Faster homepage" }] });
    expect(r!.data.highlights[3]).toBe('You\'re #2 on Google for "maple rental london".');
    // Client B had nothing to report and sees nothing.
    expect(await listReports(a.clientB.viewer)).toEqual([]);
  });

  it("waits on the 1st when the site can't be reached, then goes ahead on the 2nd", async () => {
    await setUp();
    expect((await publishDueReports("2026-12-01"))[0]!.outcome).toBe("waiting");
    expect(await db.select().from(monthlyReports)).toHaveLength(0);
    expect((await publishDueReports("2026-12-02"))[0]!.outcome).toBe("published");
  });

  it("lets an admin publish or rebuild a month, and shows who is up to date", async () => {
    const a = await setUp();
    await expect(publishReport(a.clientA.viewer, a.clientA.client.id, "2026-11")).rejects.toThrow();
    expect((await publishReport(a.admin, a.clientA.client.id, "2026-11")).outcome).toBe("published");
    expect((await publishReport(a.admin, a.clientA.client.id, "2026-11", true)).outcome).toBe("replaced");
    const status = await reportStatus(a.admin);
    expect(status.clients).toEqual([
      expect.objectContaining({ client: a.clientA.client.name, latestMonth: "2026-11", emailedAt: null }),
    ]);
  });
});
