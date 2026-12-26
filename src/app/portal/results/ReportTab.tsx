import type { Viewer } from "@/lib/data/viewer";
import type { getSiteStats } from "@/lib/data/stats";
import type { listReports } from "@/lib/data/monthly-reports";
import { listAiAnswers, listRankings } from "@/lib/data/rankings";
import { listNotes, listWorkLog } from "@/lib/data/updates";
import { latestAnswers } from "@/lib/ai-answers";
import { pageName, reportPeriods, shiftMonth, summarise } from "@/lib/reports";
import { formatDate, formatDateTime, formatMonthKey, today } from "@/lib/format";
import { latestPositions, movement, positionText } from "@/lib/positions";
import { Change, Count } from "@/components/kit";
import { Panel, PanelLink } from "@/components/portal";
import { BarCard } from "@/components/features/BarCard";
import { MonthlyNote } from "@/components/features/MonthlyNote";
import { VisitsChart } from "@/components/features/VisitsChart";
import { WorkLogList } from "@/components/features/WorkLogList";

type Props = {
  viewer: Viewer;
  month: string;
  stats: Awaited<ReturnType<typeof getSiteStats>>;
  report?: Awaited<ReturnType<typeof listReports>>[number];
};

const short = (m: string) => formatMonthKey(m).replace(/ \d{4}$/, "");

export async function ReportTab({ viewer, month, stats, report }: Props) {
  const [rankings, ai, notes, work] = await Promise.all([
    listRankings(viewer),
    listAiAnswers(viewer),
    listNotes(viewer),
    listWorkLog(viewer, undefined, 200),
  ]);
  const name = formatMonthKey(month);
  const { current, previous, partial } = reportPeriods(month, today());
  const cur = summarise(stats.rows, current);
  const prev = stats.since && previous.end >= stats.since ? summarise(stats.rows, previous) : null;
  const than = partial ? "the same days last month" : short(shiftMonth(month, -1));
  const note = notes.find((n) => n.month.slice(0, 7) === month);
  const done = work.filter((w) => w.doneOn.slice(0, 7) === month);
  // Rankings and AI answers as they stood that month, or the latest check before it.
  const ranks = latestPositions(rankings.map((k) => ({ ...k, history: k.history.filter((h) => h.month <= month) })));
  const answers = latestAnswers(ai, month);

  return (
    <>
      <Panel title="The short version" sub={report ? `${name}, ready ${formatDate(report.publishedAt)}` : partial ? `${name} so far` : name}>
        {report && report.data.highlights.length > 0 ? (
          <ul className="p-bullets">
            {report.data.highlights.map((h) => (
              <li key={h}>{h}</li>
            ))}
          </ul>
        ) : (
          <p className="p-note">
            {stats.connected && `${cur.visits.toLocaleString("en-CA")} visits and ${cur.leads.toLocaleString("en-CA")} ${cur.leads === 1 ? "lead" : "leads"}${partial ? " so far" : ""}. `}
            {partial && "Your full report comes out on the 1st."}
            {!stats.connected && !partial && "Your website’s numbers were not being counted yet."}
          </p>
        )}
      </Panel>

      <Panel title="Your website" sub={`${partial ? `${name} so far` : name}, against ${than}`}>
        {stats.connected ? (
          <>
            <div className="p-kpis">
              {(
                [
                  ["Leads", "leads"],
                  ["Visits", "visits"],
                  ["Pages viewed", "views"],
                ] as const
              ).map(([label, key]) => (
                <div className="p-kpi" key={key}>
                  <span>{label}</span>
                  <b>
                    <Count value={cur[key]} />
                  </b>
                  <Change cur={cur[key]} prev={prev && prev[key]} />
                </div>
              ))}
              <div className="p-kpi">
                <span>Visitors who got in touch</span>
                <b>{cur.visits ? <Count value={(100 * cur.leads) / cur.visits} format="dec1" suf="%" /> : "—"}</b>
              </div>
            </div>
            {cur.visits ? <VisitsChart series={cur.series} work={done} /> : <p className="p-note">No visits counted in this period yet.</p>}
          </>
        ) : (
          <p className="p-note">Website analytics aren’t connected yet. We’ll switch them on as soon as your site is live.</p>
        )}
      </Panel>

      {stats.connected && (
        <div className="p-three">
          <BarCard
            title="How people got in touch"
            rows={[
              { name: "Phone calls", n: cur.calls },
              { name: "Quote requests", n: cur.quotes },
              { name: "Emails", n: cur.emails },
              { name: "Directions", n: cur.directions },
            ]}
          />
          <BarCard title="Where visitors came from" rows={cur.channels.filter((c) => c.visits).map((c) => ({ name: c.label, n: c.visits }))} />
          <BarCard title="Most viewed pages" rows={cur.pages.slice(0, 5).map((p) => ({ name: pageName(p.name), n: p.n }))} />
        </div>
      )}
      {cur.services.length > 0 && <BarCard title="What the quote requests were for" rows={cur.services} />}

      <div className={answers.engines.length ? "p-two" : "contents"}>
        <Panel title="Google rankings" sub={ranks.month && ranks.month !== month ? `checked in ${short(ranks.month)}` : undefined} end={ranks.month && <PanelLink href="/portal/results?tab=rankings">All {ranks.rows.length}</PanelLink>}>
          {ranks.month ? (
            <>
              <p className="p-sub">
                <b>
                  {ranks.onPageOne} of {ranks.rows.length}
                </b>{" "}
                tracked searches on page one
              </p>
              <ul className="p-list">
                {ranks.rows.slice(0, 5).map((r) => {
                  const mv = movement(r.now, r.prev);
                  return (
                    <li key={r.keyword}>
                      <span className="p-list__m">{r.keyword}</span>
                      <b>{positionText(r.now)}</b>
                      <span className={`p-mv p-mv--${mv.dir}`} aria-label={mv.label}>
                        {mv.text}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </>
          ) : (
            <p className="p-note">We’re setting up the searches we track for you.</p>
          )}
        </Panel>
        {answers.engines.length > 0 && (
          <Panel title="AI answers" sub={answers.month && `checked in ${short(answers.month)}`} end={<PanelLink href="/portal/results?tab=ai">Every question</PanelLink>}>
            <p className="p-sub">How often each assistant names you</p>
            <ul className="p-list">
              {answers.engines.map((e) => (
                <li key={e.engine}>
                  <span className="p-list__m">{e.engine}</span>
                  <b>
                    {e.named} of {e.asked}
                  </b>
                </li>
              ))}
            </ul>
          </Panel>
        )}
      </div>

      <Panel title={partial ? "What we did so far" : "What we did"} sub={name}>
        {done.length ? <WorkLogList entries={done} /> : <p className="p-note">Nothing logged for {name} yet.</p>}
      </Panel>
      {note && <MonthlyNote note={note} agencyName="us" />}

      <p className="p-sub">
        Counted by your own website, without cookies or personal data.
        {stats.since && ` Counting since ${formatDate(stats.since)}.`}
        {stats.fetchedAt && ` Updated ${formatDateTime(stats.fetchedAt)}.`}
        {stats.error && " The latest refresh didn’t go through, so these are the last numbers we have."}
      </p>
    </>
  );
}
