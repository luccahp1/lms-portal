import { and, desc, eq } from "drizzle-orm";
import { cache } from "react";
import { db } from "@/db";
import { clients, keywords, monthlyReports, siteStats } from "@/db/schema";
import { buildSnapshot, dueReportMonth, type ReportSnapshot } from "@/lib/monthly-report";
import { refreshClientStats } from "@/lib/stats/refresh";
import { formatMonth, today } from "@/lib/format";
import { notifyClient } from "./notifications";
import { listAiAnswers, listRankings } from "./rankings";
import { listWorkLog } from "./updates";
import { assertAdmin, resolveClientId, type Viewer } from "./viewer";

// Monthly reports: on the 1st the hourly job publishes last month's report for every client
// with site counts or tracked searches. It catches up on its own if the server was down on
// the 1st, and never publishes the same month twice. MCP: publish_monthly_report,
// monthly_report_status, list_monthly_reports.

export type PublishResult = { clientId: string; client: string; month: string; outcome: "published" | "replaced" | "exists" | "waiting" | "nothing" };

/** Reads every client function needs, as the agency. Never used for a page. */
function systemViewer(agencyId: string): Viewer {
  return { userId: "00000000-0000-0000-0000-000000000000", agencyId, role: "agency_admin", status: "active", clientId: null, name: "Monthly reports", email: "" };
}

async function snapshotFor(clientId: string, agencyId: string, month: string): Promise<ReportSnapshot> {
  const viewer = systemViewer(agencyId);
  const [[client], [stats], rankings, ai, work] = await Promise.all([
    db.select({ statsUrl: clients.statsUrl }).from(clients).where(eq(clients.id, clientId)),
    db.select().from(siteStats).where(eq(siteStats.clientId, clientId)),
    listRankings(viewer, clientId),
    listAiAnswers(viewer, clientId),
    listWorkLog(viewer, clientId, 200),
  ]);
  return buildSnapshot({
    month,
    stats: { connected: Boolean(client?.statsUrl), since: stats?.since ?? null, rows: stats?.rows ?? [] },
    rankings,
    ai,
    work: work.map((w) => ({ title: w.title, tag: w.tag, doneOn: String(w.doneOn) })),
  });
}

/**
 * Publish one client's report for `month`. Refreshes the site counts first so the last day
 * of the month is in. If the site can't be reached on the 1st, waits for the next hourly run;
 * from the 2nd on it publishes with the last stored counts.
 */
async function publishOne(
  client: { id: string; agencyId: string; name: string; statsUrl: string | null },
  month: string,
  opts: { replace?: boolean; now?: string } = {},
): Promise<PublishResult> {
  const base = { clientId: client.id, client: client.name, month };
  const [existing] = await db
    .select({ id: monthlyReports.id })
    .from(monthlyReports)
    .where(and(eq(monthlyReports.clientId, client.id), eq(monthlyReports.month, `${month}-01`)));
  if (existing && !opts.replace) return { ...base, outcome: "exists" };
  if (client.statsUrl) {
    await refreshClientStats(client.id);
    const [stats] = await db.select({ error: siteStats.error }).from(siteStats).where(eq(siteStats.clientId, client.id));
    const now = opts.now ?? today();
    if (stats?.error && now.slice(8, 10) === "01" && !opts.replace) return { ...base, outcome: "waiting" };
  }
  const data = await snapshotFor(client.id, client.agencyId, month);
  if (!data.tracked && !data.rankings.tracked && !data.work.length) return { ...base, outcome: "nothing" };
  await db
    .insert(monthlyReports)
    .values({ agencyId: client.agencyId, clientId: client.id, month: `${month}-01`, data })
    .onConflictDoUpdate({ target: [monthlyReports.clientId, monthlyReports.month], set: { data, publishedAt: new Date() } });
  if (!existing) {
    await notifyClient(client.id, {
      kind: "report",
      title: `Your ${formatMonth(`${month}-01`)} report is ready`,
      body: "Visits, leads, where you rank, and what we did this month.",
      href: `/portal/reports?month=${month}`,
      key: `report:${month}`,
    });
  }
  return { ...base, outcome: existing ? "replaced" : "published" };
}

/** Clients that get a report: site counts connected, or searches tracked. */
async function reportClients(agencyId?: string) {
  const all = await db
    .select({ id: clients.id, agencyId: clients.agencyId, name: clients.name, statsUrl: clients.statsUrl })
    .from(clients);
  const withKeywords = new Set((await db.selectDistinct({ id: keywords.clientId }).from(keywords)).map((r) => r.id));
  return all.filter((c) => (!agencyId || c.agencyId === agencyId) && (c.statsUrl || withKeywords.has(c.id)));
}

/** The hourly job: publish last month's report wherever it is missing. Never throws per client. */
export async function publishDueReports(now = today()): Promise<PublishResult[]> {
  const month = dueReportMonth(now);
  const out: PublishResult[] = [];
  for (const c of await reportClients()) {
    try {
      const r = await publishOne(c, month, { now });
      if (r.outcome !== "exists") console.log(`monthly report ${month} for ${c.name}: ${r.outcome}`);
      out.push(r);
    } catch (err) {
      console.error(`monthly report ${month} for ${c.name} failed`, err);
    }
  }
  return out;
}

/** Admin: publish (or with replace, rebuild) a client's report for a month now. */
export async function publishReport(viewer: Viewer, clientId: string, month: string, replace = false) {
  assertAdmin(viewer);
  const id = await resolveClientId(viewer, clientId);
  const [c] = await db
    .select({ id: clients.id, agencyId: clients.agencyId, name: clients.name, statsUrl: clients.statsUrl })
    .from(clients)
    .where(eq(clients.id, id));
  return publishOne(c!, month, { replace });
}

/** Admin: for each client, whether last month's report is out. */
export async function reportStatus(viewer: Viewer) {
  assertAdmin(viewer);
  const month = dueReportMonth(today());
  const rows = await db
    .select({ clientId: monthlyReports.clientId, month: monthlyReports.month, publishedAt: monthlyReports.publishedAt, emailedAt: monthlyReports.emailedAt })
    .from(monthlyReports)
    .where(eq(monthlyReports.agencyId, viewer.agencyId))
    .orderBy(desc(monthlyReports.month));
  return {
    dueMonth: month,
    clients: (await reportClients(viewer.agencyId)).map((c) => {
      const latest = rows.find((r) => r.clientId === c.id);
      return {
        clientId: c.id,
        client: c.name,
        latestMonth: latest ? String(latest.month).slice(0, 7) : null,
        publishedAt: latest?.publishedAt ?? null,
        emailedAt: latest?.emailedAt ?? null,
        upToDate: Boolean(latest && String(latest.month).slice(0, 7) >= month),
      };
    }),
  };
}

export const listReports = cache(async function listReports(viewer: Viewer, clientId?: string) {
  const id = await resolveClientId(viewer, clientId);
  const rows = await db.select().from(monthlyReports).where(eq(monthlyReports.clientId, id)).orderBy(desc(monthlyReports.month));
  return rows.map((r) => ({ month: String(r.month).slice(0, 7), data: r.data, publishedAt: r.publishedAt, emailedAt: r.emailedAt }));
});
