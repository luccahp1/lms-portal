import { formatDay } from "@/lib/format";

const W = 1000;
const H = 150;
const TOP = 14;
const MAX_MARKERS = 4;

type Day = { day: string; visits: number };

/** Visits a day as an area, with a dashed line on each day we changed something. */
export function VisitsChart({ series, work }: { series: Day[]; work: { id: string; title: string; doneOn: string }[] }) {
  const peak = Math.max(...series.map((d) => d.visits), 1);
  const x = (i: number) => (W * i) / Math.max(series.length - 1, 1);
  const y = (n: number) => Math.round((H - ((H - TOP) * n) / peak) * 10) / 10;
  const line = series.map((d, i) => `${i ? "L" : "M"}${Math.round(x(i) * 10) / 10} ${y(d.visits)}`).join(" ");
  // Newest first in, drawn oldest first so the legend reads left to right like the chart.
  const marks = work
    .filter((w) => series.some((d) => d.day === w.doneOn))
    .slice(0, MAX_MARKERS)
    .reverse();
  const first = series[0]!;
  const last = series.at(-1)!;
  const total = series.reduce((s, d) => s + d.visits, 0);
  const label =
    `Visits a day from ${formatDay(first.day)} to ${formatDay(last.day)}: ${total.toLocaleString("en-CA")} in total, ${peak} on the busiest day.` +
    (marks.length ? ` Markers show ${marks.map((m) => `${m.title} on ${formatDay(m.doneOn)}`).join(", ")}.` : "");
  return (
    <figure className="p-chart">
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={label}>
        <path className="k-fade p-chart__area" d={`${line} L${W} ${H} L0 ${H} Z`} />
        <path className="k-draw p-chart__line" d={line} pathLength={1} />
        {marks.map((m) => {
          const at = x(series.findIndex((d) => d.day === m.doneOn));
          return <line key={m.id} className="k-fade p-chart__mark" x1={at} x2={at} y1={6} y2={H} />;
        })}
      </svg>
      <figcaption>
        <span className="p-chart__axis" aria-hidden="true">
          <span>{formatDay(first.day)}</span>
          <span>Visits a day, busiest {peak}</span>
          <span>{formatDay(last.day)}</span>
        </span>
        {marks.length > 0 && (
          <span className="p-chart__legend" aria-hidden="true">
            {marks.map((m) => (
              <span key={m.id}>
                <i />
                {formatDay(m.doneOn)} · {m.title}
              </span>
            ))}
          </span>
        )}
      </figcaption>
    </figure>
  );
}
