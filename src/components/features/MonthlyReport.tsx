import Link from "next/link";
import type { ReportSnapshot } from "@/lib/monthly-report";
import { formatDate, formatMonthKey } from "@/lib/format";
import { Change, Count, KitCard, KitIcon, KitPill, KitTile } from "@/components/kit";

// The monthly report as the client first sees it: the highlights in plain words and the
// four numbers that matter. On Overview (MonthlyReportCard) and at the top of Reports.

export function Highlights({ items }: { items: string[] }) {
  return (
    <ul className="flex flex-col gap-2.5">
      {items.map((h) => (
        <li key={h} className="flex items-start gap-2.5 text-[15px] leading-snug">
          <span className="k-cb on mt-0.5 shrink-0">
            <KitIcon name="check" />
          </span>
          <span>{h}</span>
        </li>
      ))}
    </ul>
  );
}

export function ReportTiles({ data }: { data: ReportSnapshot }) {
  const p = data.prev;
  return (
    <div className="k-tiles">
      <KitTile label="Visits" delta={<Change cur={data.visits} prev={p?.visits ?? null}/>}>
        <Count value={data.visits} />
      </KitTile>
      <KitTile label="Leads" delta={<Change cur={data.leads} prev={p?.leads ?? null} />}>
        <Count value={data.leads} />
      </KitTile>
      <KitTile label="Phone calls" delta={<Change cur={data.calls} prev={p?.calls ?? null} />}>
        <Count value={data.calls} />
      </KitTile>
      <KitTile label="Quote requests" delta={<Change cur={data.quotes} prev={p?.quotes ?? null} />}>
        <Count value={data.quotes} />
      </KitTile>
    </div>
  );
}

/** Overview: the latest report, marked New for the first week after it comes out. */
export function MonthlyReportCard({ report, now }: { report: { month: string; data: ReportSnapshot; publishedAt: Date }; now: Date }) {
  const isNew = now.getTime() - report.publishedAt.getTime() < 7 * 24 * 60 * 60 * 1000;
  const name = formatMonthKey(report.month);
  return (
    <KitCard
      c="jay"
      icon="report"
      title={`Your ${name.replace(/ \d{4}$/, "")} report`}
      sub={`${name} · ready ${formatDate(report.publishedAt)}`}
      span="k-s12"
      go={`/portal/reports?month=${report.month}`}
      end={isNew ? <KitPill tone="good">New</KitPill> : undefined}
    >
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] lg:items-center">
        <Highlights items={report.data.highlights.slice(0, 4)} />
        {report.data.tracked && <ReportTiles data={report.data} />}
      </div>
      <div className="mt-5">
        <Link className="k-btn k-btn--pri" href={`/portal/reports?month=${report.month}`}>
          Read the full report
        </Link>
      </div>
    </KitCard>
  );
}
