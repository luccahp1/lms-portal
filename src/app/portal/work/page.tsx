import Link from "next/link";
import { requireClient } from "@/lib/auth/session";
import type { Viewer } from "@/lib/data/viewer";
import { getClient } from "@/lib/data/clients";
import { listNeedsYou } from "@/lib/data/needs";
import { listPlanned, type PlannedStatus } from "@/lib/data/planned";
import { listRequests } from "@/lib/data/requests";
import { listNotes, listWorkLog } from "@/lib/data/updates";
import { ButtonLink } from "@/components/ui";
import { KitHead } from "@/components/kit";
import { PageTabs } from "@/components/PageTabs";
import { MonthlyNote } from "@/components/features/MonthlyNote";
import { PLANNED_LABEL } from "@/components/features/Planned";
import { RequestList } from "@/components/features/RequestList";
import { WorkLogList } from "@/components/features/WorkLogList";

export const metadata = { title: "Work" };

export default async function WorkPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const viewer = await requireClient();
  const { tab } = await searchParams;
  const current = tab === "requests" || tab === "done" ? tab : "next";
  return (
    <>
      <KitHead
        title="Work"
        sub="What we’re doing for you, what’s next, and anything you’ve asked for."
        actions={<ButtonLink href="/portal/requests/new">New request</ButtonLink>}
      />
      <PageTabs
        label="Work"
        current={current}
        tabs={[
          { id: "next", label: "Coming up", href: "/portal/work" },
          { id: "done", label: "What we did", href: "/portal/work?tab=done" },
          { id: "requests", label: "Requests", href: "/portal/work?tab=requests" },
        ]}
      />
      {current === "next" && <ComingUp viewer={viewer} />}
      {current === "done" && <Done viewer={viewer} />}
      {current === "requests" && <Requests viewer={viewer} />}
    </>
  );
}

const COLUMNS: PlannedStatus[] = ["in_progress", "scheduled", "waiting_client"];

async function ComingUp({ viewer }: { viewer: Viewer }) {
  const [planned, needs] = await Promise.all([listPlanned(viewer), listNeedsYou(viewer)]);
  const open = needs.filter((n) => !n.done);
  return (
    <div className="p-three">
      {COLUMNS.map((status) => {
        const { label, tone } = PLANNED_LABEL[status];
        const items = [
          ...planned
            .filter((p) => p.status === status)
            .map((p) => ({ id: p.id, title: p.title, note: [p.whenLabel, p.note].filter(Boolean).join(" · "), href: null as string | null })),
          // What they can answer themselves leads to where they can.
          ...(status === "waiting_client" ? open.map((n) => ({ id: n.id, title: n.title, note: n.detail, href: n.href ?? "/portal#needs-you" })) : []),
        ];
        return (
          <section key={status} className="p-card p-plan k-reveal" aria-labelledby={status}>
            <h2 id={status}>
              <i className={`p-dot p-dot--${tone}`} aria-hidden="true" />
              {label}
              <span>{items.length}</span>
            </h2>
            {items.length === 0 && <p className="p-sub">{status === "waiting_client" ? "Nothing waiting on you." : "Nothing here right now."}</p>}
            {items.map((i) => {
              const inner = (
                <>
                  <b>{i.title}</b>
                  {i.note && <small>{i.note}</small>}
                </>
              );
              return i.href ? (
                <Link key={i.id} href={i.href}>
                  {inner}
                </Link>
              ) : (
                <div key={i.id}>{inner}</div>
              );
            })}
          </section>
        );
      })}
    </div>
  );
}

async function Done({ viewer }: { viewer: Viewer }) {
  const [log, notes] = await Promise.all([listWorkLog(viewer, undefined, 200), listNotes(viewer)]);
  return (
    <>
      {notes[0] && <MonthlyNote note={notes[0]} agencyName="us" />}
      <section className="p-card k-reveal">
        <WorkLogList entries={log} />
      </section>
    </>
  );
}

async function Requests({ viewer }: { viewer: Viewer }) {
  const [requests, client] = await Promise.all([listRequests(viewer), getClient(viewer)]);
  return (
    <>
      <section className="p-card k-reveal">
        <RequestList rows={requests} basePath="/portal" />
      </section>
      {(client.reviewUrl || client.websiteUrl) && (
        <p className="p-note">
          Want to point at something on your site?{" "}
          {/* A full page load: the review tool has its own layout. */}
          <a className="font-semibold" href="/review">
            Request website changes
          </a>{" "}
          opens your site with comment and draw tools.
        </p>
      )}
    </>
  );
}
