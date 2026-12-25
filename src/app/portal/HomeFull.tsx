import type { Viewer } from "@/lib/data/viewer";
import { currentHomeSummary, getClient } from "@/lib/data/clients";
import { getIntake } from "@/lib/data/intake";
import { listNeedsYou, openNeeds } from "@/lib/data/needs";
import { listTodos } from "@/lib/data/todos";
import { getSiteStats } from "@/lib/data/stats";
import { listRankings } from "@/lib/data/rankings";
import { listWorkLog } from "@/lib/data/updates";
import { listPlanned } from "@/lib/data/planned";
import { listReports } from "@/lib/data/monthly-reports";
import { CUSTOM_DESIGN, designName } from "@/lib/templates";
import { formatAgo, formatDate, formatDay, formatMonthKey, today } from "@/lib/format";
import { greeting, lastThirty, versusBefore } from "@/lib/home";
import { latestPositions, movement } from "@/lib/positions";
import { Change, Count, KitHead } from "@/components/kit";
import { Panel, PanelLink, Tag } from "@/components/portal";
import { ButtonLink } from "@/components/ui";
import { FinishedTodos } from "@/components/features/FinishedTodos";
import { NeedsYou } from "@/components/features/NeedsYou";
import { PLANNED_LABEL } from "@/components/features/Planned";
import { ProjectTracker, showProjectTracker } from "@/components/features/ProjectTracker";
import { VisitsChart } from "@/components/features/VisitsChart";
import { BillingPanel } from "./BillingPanel";

const plural = (n: number, one: string) => `${n.toLocaleString("en-CA")} ${one}${n === 1 ? "" : "s"}`;

export async function HomeFull({ viewer }: { viewer: Viewer }) {
  const [client, intake, needs, todos, stats, rankings, workLog, planned, reports] = await Promise.all([
    getClient(viewer),
    getIntake(viewer),
    listNeedsYou(viewer),
    listTodos(viewer),
    getSiteStats(viewer),
    listRankings(viewer),
    listWorkLog(viewer),
    listPlanned(viewer),
    listReports(viewer),
  ]);
  const now = today();
  const open = openNeeds(needs);
  const inList = new Set(needs.map((n) => n.id));
  const { cur, prev, start } = lastThirty(stats, now);
  const leads = versusBefore(cur.leads, prev?.leads);
  const ranks = latestPositions(rankings);
  const summary = currentHomeSummary(client);
  const thisMonth = workLog.filter((w) => w.doneOn.startsWith(now.slice(0, 7)));
  const done = (thisMonth.length ? thisMonth : workLog).slice(0, 4);
  const report = reports[0];

  return (
    <>
      <KitHead
        big
        kicker={new Date(`${now}T12:00:00Z`).toLocaleDateString("en-CA", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" })}
        title={`${greeting()}, ${viewer.name.split(" ")[0]}`}
        sub={
          <>
            {stats.connected && cur.leads > 0 && (
              <>
                Your website brought in <b>{plural(cur.leads, "lead")}</b> in the last 30 days{leads && `, ${leads}`}.{" "}
              </>
            )}
            {open === 0 ? "Nothing needs you right now." : open === 1 ? "1 thing needs you." : `${open} things need you.`}
          </>
        }
        actions={
          <>
            <ButtonLink href="/portal/messages" variant="secondary">
              Message us
            </ButtonLink>
            <ButtonLink href="/portal/requests/new">Ask for a change</ButtonLink>
          </>
        }
      />

      {showProjectTracker(client.stage) && (
        <ProjectTracker
          stage={client.stage}
          templateName={designName(intake.templateSlug)}
          customDesign={intake.templateSlug === CUSTOM_DESIGN.slug}
          answersSent={Boolean(intake.submittedAt)}
          openTodos={openNeeds(needs, "todo")}
          hasSite={Boolean(client.reviewUrl || client.websiteUrl)}
        />
      )}

      <NeedsYou needs={needs}>
        <FinishedTodos todos={todos.filter((t) => t.status === "done" && !inList.has(t.id))} />
      </NeedsYou>

      <Panel title="Your website, last 30 days" end={<PanelLink href="/portal/results">Full report</PanelLink>}>
        {stats.connected ? (
          <>
            <div className="p-kpis">
              {(
                [
                  ["Leads", "leads"],
                  ["Phone calls", "calls"],
                  ["Quote requests", "quotes"],
                  ["Visits", "visits"],
                ] as const
              ).map(([label, key]) => (
                <div className="p-kpi" key={key}>
                  <span>{label}</span>
                  <b>
                    <Count value={cur[key]} />
                  </b>
                  <Change cur={cur[key]} prev={prev ? prev[key] : null} />
                </div>
              ))}
            </div>
            {cur.visits ? (
              <VisitsChart series={cur.series} work={workLog.filter((w) => w.doneOn >= start)} />
            ) : (
              <p className="p-note">No visits counted in the last 30 days yet.</p>
            )}
          </>
        ) : (
          <p className="p-note">We’re connecting your website’s numbers. They show up here once the first visits are counted.</p>
        )}
        {summary && (
          <p className="p-means">
            <b>What this means:</b> {summary}
          </p>
        )}
      </Panel>

      <div className="p-two">
        <Panel title="Google rankings" end={ranks.month && <PanelLink href="/portal/results?tab=rankings">All {ranks.rows.length}</PanelLink>}>
          {ranks.month ? (
            <>
              <p className="p-sub">
                <b>
                  {ranks.onPageOne} of {ranks.rows.length}
                </b>{" "}
                tracked searches on page one
              </p>
              {ranks.onPageOne || ranks.rows[0]?.now ? (
                <ul className="p-list">
                  {ranks.rows
                    .filter((r) => r.now)
                    .slice(0, 4)
                    .map((r) => {
                      const mv = movement(r.now, r.prev);
                      return (
                        <li key={r.keyword}>
                          <span className="p-list__m">{r.keyword}</span>
                          <b>#{r.now}</b>
                          <span className={`p-mv p-mv--${mv.dir}`} aria-label={mv.label}>
                            {mv.text}
                          </span>
                        </li>
                      );
                    })}
                </ul>
              ) : (
                <p className="p-note">Not in the first 3 pages yet. That usually takes a few months of steady work.</p>
              )}
            </>
          ) : (
            <p className="p-note">We’re choosing the searches to track for you. Rankings show up after the first check.</p>
          )}
        </Panel>
        <BillingPanel viewer={viewer} client={client} />
      </div>

      <div className={planned.length ? "p-two" : "contents"}>
        <Panel title={thisMonth.length || !done.length ? "What we did this month" : "What we did lately"} end={done.length > 0 && <PanelLink href="/portal/work?tab=done">All of it</PanelLink>}>
          {done.length ? (
            <ul className="p-list">
              {done.map((w) => (
                <li key={w.id}>
                  <time dateTime={w.doneOn}>{formatDay(w.doneOn)}</time>
                  <span className="p-list__m">
                    <b>{w.title}</b>
                    <small>{w.tag}</small>
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="p-note">Each thing we finish shows up here the day it’s done.</p>
          )}
        </Panel>
        {planned.length > 0 && (
          <Panel title="Coming up next" end={<PanelLink href="/portal/work">Plan</PanelLink>}>
            <ul className="p-list">
              {planned.slice(0, 4).map((p) => (
                <li key={p.id}>
                  <span className="p-list__m">
                    <b>{p.title}</b>
                    <small>{p.whenLabel || p.note}</small>
                  </span>
                  <Tag tone={PLANNED_LABEL[p.status].tone}>{PLANNED_LABEL[p.status].label}</Tag>
                </li>
              ))}
            </ul>
          </Panel>
        )}
      </div>

      <footer className="p-fresh">
        {stats.fetchedAt && (
          <span>
            <i className="p-live" aria-hidden="true" />
            Website numbers updated {formatAgo(stats.fetchedAt)}
          </span>
        )}
        {ranks.month && <span>Rankings checked in {formatMonthKey(ranks.month)}</span>}
        {report && (
          <span>
            {formatMonthKey(report.month)} report published {formatDate(report.publishedAt)}
          </span>
        )}
      </footer>
    </>
  );
}
