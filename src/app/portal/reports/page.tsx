import Link from "next/link";
import { requireClient } from "@/lib/auth/session";
import { getSiteStats } from "@/lib/data/stats";
import { listAiAnswers, listRankings } from "@/lib/data/rankings";
import { listNotes, listWorkLog } from "@/lib/data/updates";
import { listReports } from "@/lib/data/monthly-reports";
import { defaultReportMonth, pageName, reportMonths, reportPeriods, shiftMonth, summarise } from "@/lib/reports";
import { formatDate, formatDateTime, formatMonthKey, today } from "@/lib/format";
import { charts } from "@/lib/charts";
import { Change, Count, KitCard, KitHead, KitTile, Svg } from "@/components/kit";
import { Highlights } from "@/components/features/MonthlyReport";
import { MonthlyNote } from "@/components/features/MonthlyNote";
import { WorkLogList } from "@/components/features/WorkLogList";
import { PrintButton } from "@/components/features/PrintButton";

export const metadata = { title: "Monthly reports" };

function bars(rows: { name: string; n: number }[], unit: string) {
  const max = Math.max(1, ...rows.map((r) => r.n));
  return charts.bars(rows.map((r) => ({ label: r.name, pct: (r.n / max) * 100, note: `${r.n} ${r.n === 1 ? unit.replace(/s$/, "") : unit}` })));
}

export default async function ReportsPage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const viewer = await requireClient();
  const now = today();
  const [stats, rankings, ai, notes, reports, work] = await Promise.all([
    getSiteStats(viewer),
    listRankings(viewer),
    listAiAnswers(viewer),
    listNotes(viewer),
    listReports(viewer),
    listWorkLog(viewer, undefined, 200),
  ]);
  const months = [...new Set([...reportMonths(stats.since, now), ...reports.map((r) => r.month)])].sort().reverse();
  const asked = (await searchParams).month;
  const month = asked && months.includes(asked) ? asked : defaultReportMonth(months, now);
  const name = formatMonthKey(month);
  const short = (m: string) => formatMonthKey(m).replace(/ \d{4}$/, "");
  const { current, previous, partial } = reportPeriods(month, now);
  const cur = summarise(stats.rows, current);
  const prev = summarise(stats.rows, previous);
  const hasPrev = Boolean(stats.since && previous.end >= stats.since);
  const pv = (n: number) => (hasPrev ? n : null);
  const than = partial ? "the same days last month" : short(shiftMonth(month, -1));
  const report = reports.find((r) => r.month === month);
  const note = notes.find((n) => n.month.slice(0, 7) === month);
  const done = work.filter((w) => String(w.doneOn).slice(0, 7) === month);

  const dayLabels = cur.series.map((d, i) =>
    i === 0 || i === cur.series.length - 1 || i % 7 === 0
      ? new Date(`${d.day}T12:00:00Z`).toLocaleDateString("en-CA", { month: "short", day: "numeric", timeZone: "UTC" })
      : "",
  );

  // Rankings: this month's position against last month's, falling back to the latest we have.
  const rankRows = rankings.map((k) => {
    const latest = k.history.filter((h) => h.month <= month).at(-1);
    const pos = k.history.find((h) => h.month === month)?.position ?? latest?.position;
    const was = k.history.find((h) => h.month === shiftMonth(month, -1))?.position;
    // Lower is better; 0 means not found in the first pages.
    const mv =
      pos === undefined || was === undefined || (!was && pos)
        ? { dir: "flat", text: "new" }
        : !pos
          ? { dir: was ? "down" : "flat", text: was ? "out" : "same" }
          : was === pos
            ? { dir: "flat", text: "same" }
            : { dir: was > pos ? "up" : "down", text: `${was > pos ? "↗" : "↘"} ${Math.abs(was - pos)}` };
    return { keyword: k.keyword, pos, mv, asOf: latest?.month };
  });
  const ranked = rankRows.filter((r) => r.pos !== undefined);
  const pageOne = ranked.filter((r) => r.pos && r.pos <= 10).length;

  // AI answers: share of questions each assistant names you in, that month or the latest before it.
  const aiMonth = ai.flatMap((q) => q.answers).filter((a) => a.month <= month).map((a) => a.month).sort().at(-1);
  const engines = [...new Set(ai.flatMap((q) => q.answers.map((a) => a.engine)))];
  const rings = engines
    .map((e) => {
      const got = ai.map((q) => q.answers.find((a) => a.month === aiMonth && a.engine === e)?.result).filter(Boolean);
      const named = got.filter((r) => r !== "no").length;
      return got.length ? charts.ring((named / got.length) * 100, e, `${named}/${got.length}`) : "";
    })
    .filter(Boolean);

  return (
    <>
      <KitHead
        kicker={partial ? "Monthly report · so far" : "Monthly report"}
        title={name}
        sub={
          report
            ? `Ready ${formatDate(report.publishedAt)}. How your website, Google rankings and AI answers did, in one page.`
            : partial
              ? `${name} so far. Your full report comes out on the 1st.`
              : "How your website, Google rankings and AI answers did, in one page."
        }
        actions={
          <>
            <nav aria-label="Report month" className="flex flex-wrap gap-1.5 print:hidden">
              {months.slice(0, 6).map((m) => (
                <Link key={m} href={`/portal/reports?month=${m}`} aria-current={m === month ? "page" : undefined} className={`k-btn k-btn--sm ${m === month ? "k-btn--pri" : ""}`}>
                  {short(m)}
                </Link>
              ))}
            </nav>
            <PrintButton />
          </>
        }
      />

      <div className="k-grid">
        {report && report.data.highlights.length > 0 && (
          <KitCard c="jay" icon="report" title="The short version" sub={`${name} at a glance`} span="k-s12" still>
            <Highlights items={report.data.highlights} />
          </KitCard>
        )}

        <KitCard c="forest" icon="web" title="Your website" sub={partial ? `${name} so far, against ${than}` : `${name}, against ${than}`} span="k-s12">
          {stats.connected ? (
            <>
              <div className="k-tiles">
                <KitTile label="Visits" delta={<Change cur={cur.visits} prev={pv(prev.visits)} />}>
                  <Count value={cur.visits} />
                </KitTile>
                <KitTile label="Pages viewed" delta={<Change cur={cur.views} prev={pv(prev.views)} />}>
                  <Count value={cur.views} />
                </KitTile>
                <KitTile label="Leads" delta={<Change cur={cur.leads} prev={pv(prev.leads)} />}>
                  <Count value={cur.leads} />
                </KitTile>
                <KitTile label="Visitors who got in touch">
                  {cur.visits ? <Count value={(100 * cur.leads) / cur.visits} format="dec1" suf="%" /> : "—"}
                </KitTile>
              </div>
              {cur.visits ? (
                <Svg html={charts.area(cur.series.map((d) => d.visits), { h: 170, labels: dayLabels, second: cur.series.map((d) => d.leads), label: "Visits and leads per day" })} />
              ) : (
                <p className="k-note">No visits counted in this period yet.</p>
              )}
              <p className="k-note">
                Visits per day, leads underneath. Counted by your own website without cookies or personal data.
                {stats.fetchedAt && ` Updated ${formatDateTime(stats.fetchedAt)}.`}
                {stats.error && " The latest refresh didn’t go through; these are the last numbers we have."}
              </p>
            </>
          ) : (
            <p className="k-note">Website analytics aren’t connected yet. We’ll switch them on as soon as your site is live.</p>
          )}
        </KitCard>

        {stats.connected && (
          <>
            <KitCard c="coral" icon="chat" title="How people got in touch" sub={`${cur.leads} ${cur.leads === 1 ? "lead" : "leads"}`} span="k-s4">
              <div className="k-tiles">
                <KitTile label="Phone calls" delta={<Change cur={cur.calls} prev={pv(prev.calls)} />}>
                  <Count value={cur.calls} />
                </KitTile>
                <KitTile label="Quotes" delta={<Change cur={cur.quotes} prev={pv(prev.quotes)} />}>
                  <Count value={cur.quotes} />
                </KitTile>
                <KitTile label="Emails">
                  <Count value={cur.emails} />
                </KitTile>
                <KitTile label="Directions">
                  <Count value={cur.directions} />
                </KitTile>
              </div>
              {cur.services.length > 0 && <Svg html={bars(cur.services, "")} />}
            </KitCard>
            <KitCard c="amber" icon="home" title="Where visitors came from" sub="by visits" span="k-s4">
              {cur.channels.length ? (
                <Svg html={bars(cur.channels.map((c) => ({ name: c.label, n: c.visits })), "visits")} />
              ) : (
                <p className="k-note">Nothing yet.</p>
              )}
            </KitCard>
            <KitCard c="forest" icon="file" title="Most viewed pages" sub="by views" span="k-s4">
              {cur.pages.length ? (
                <Svg html={bars(cur.pages.slice(0, 6).map((p) => ({ name: pageName(p.name), n: p.n })), "views")} />
              ) : (
                <p className="k-note">Nothing yet.</p>
              )}
            </KitCard>
          </>
        )}

        <KitCard
          c="violet"
          icon="rank"
          title="Google rankings"
          sub={rankings.length ? `${rankings.length} tracked ${rankings.length === 1 ? "search" : "searches"}` : "being set up"}
          span={rings.length ? "k-s8" : "k-s12"}
          go="/portal/rankings"
        >
          {ranked.length ? (
            <div className="grid gap-5 md:grid-cols-[200px_minmax(0,1fr)] md:items-center">
              <Svg
                html={charts.gauge(
                  (pageOne / ranked.length) * 100,
                  "On page one",
                  `${charts.count(pageOne, { tag: "tspan" })}<tspan class="of" dx="4">/${ranked.length}</tspan>`,
                )}
              />
              <div>
                {ranked
                  .sort((a, b) => (a.pos || 99) - (b.pos || 99))
                  .map((k) => (
                    <div className="k-rank" key={k.keyword}>
                      <span className="k-rank__q">
                        {k.keyword}
                        {k.asOf && k.asOf !== month && <small className="text-muted"> ({short(k.asOf)})</small>}
                      </span>
                      <span className="k-rank__pos">{k.pos && k.pos <= 30 ? `#${k.pos}` : "30+"}</span>
                      <span className={`k-rank__mv k-${k.mv.dir}`}>{k.mv.text}</span>
                    </div>
                  ))}
              </div>
            </div>
          ) : (
            <p className="k-note">We’re setting up the searches we track for you.</p>
          )}
        </KitCard>

        {rings.length > 0 && (
          <KitCard c="violet" icon="chat" title="AI answers" sub={`Does the assistant name you? ${aiMonth ? short(aiMonth) : ""}`} span="k-s4">
            <Svg className="k-rings" html={rings.join("")} />
          </KitCard>
        )}

        <KitCard c="jay" icon="history" title="What we did this month" sub={done.length ? `${done.length} ${done.length === 1 ? "update" : "updates"}` : name} span="k-s12">
          {done.length ? <WorkLogList entries={done} /> : <p className="k-note">Nothing logged for {name} yet.</p>}
        </KitCard>

        {note && (
          <div className="k-s12 k-reveal">
            <MonthlyNote note={note} agencyName="us" />
          </div>
        )}
      </div>

      {stats.since && <p className="k-note mt-4">Counting since {formatDate(stats.since)}.</p>}
    </>
  );
}
