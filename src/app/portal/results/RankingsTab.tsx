import type { Viewer } from "@/lib/data/viewer";
import { listRankings } from "@/lib/data/rankings";
import { describeForecast, forecastKeyword, type ForecastPoint, type RankPoint } from "@/lib/forecast";
import { formatMonthKey } from "@/lib/format";
import { latestPositions, movement, positionText } from "@/lib/positions";
import { Panel, Tag } from "@/components/portal";

const MONTHS_AHEAD = 3;
const CHART_MAX = 40;

function short(month: string) {
  return formatMonthKey(month).replace(/ \d{4}$/, "").slice(0, 3);
}

/** Position over time: real months as a solid line, the forecast dashed with its range shaded. */
function ForecastChart({ history, forecast }: { history: RankPoint[]; forecast: ForecastPoint[] }) {
  const w = 360;
  const h = 150;
  const pad = { top: 10, right: 10, bottom: 22, left: 34 };
  const months = [...history.map((p) => p.month), ...forecast.map((p) => p.month)];
  const x = (i: number) => pad.left + ((w - pad.left - pad.right) * i) / Math.max(months.length - 1, 1);
  // Log scale: the gap between #1 and #3 matters as much as #10 to #30.
  const y = (pos: number | null) => {
    const p = pos === null || pos === 0 ? CHART_MAX : Math.min(pos, CHART_MAX);
    return pad.top + ((h - pad.top - pad.bottom) * Math.log(p)) / Math.log(CHART_MAX);
  };
  const real = history.map((p, i) => `${x(i)},${y(p.position)}`).join(" ");
  const lastReal = history.length - 1;
  const ahead = [`${x(lastReal)},${y(history[lastReal]!.position)}`, ...forecast.map((p, i) => `${x(lastReal + 1 + i)},${y(p.likely)}`)].join(" ");
  const band = [
    `${x(lastReal)},${y(history[lastReal]!.position)}`,
    ...forecast.map((p, i) => `${x(lastReal + 1 + i)},${y(p.best)}`),
    ...[...forecast].reverse().map((p, i) => `${x(lastReal + forecast.length - i)},${y(p.worst)}`),
  ].join(" ");
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="h-auto w-full" role="img" aria-label="Position history and forecast">
      {[1, 3, 10, 30].map((t) => (
        <g key={t}>
          <line x1={pad.left} x2={w - pad.right} y1={y(t)} y2={y(t)} stroke="var(--grid)" />
          <text x={pad.left - 6} y={y(t) + 4} textAnchor="end" fontSize="10" fill="var(--color-muted)">
            #{t}
          </text>
        </g>
      ))}
      <polygon points={band} fill="var(--violet)" opacity={0.1} />
      <polyline points={ahead} fill="none" stroke="var(--violet)" strokeWidth={2} strokeDasharray="5 4" />
      <polyline points={real} fill="none" stroke="var(--violet)" strokeWidth={2.5} />
      {history.map((p, i) => (
        <circle key={p.month} cx={x(i)} cy={y(p.position)} r={3.5} fill="var(--violet)" />
      ))}
      {months.map((m, i) => (
        <text key={m} x={x(i)} y={h - 6} textAnchor="middle" fontSize="10" fill="var(--color-muted)">
          {short(m)}
        </text>
      ))}
    </svg>
  );
}

export async function RankingsTab({ viewer }: { viewer: Viewer }) {
  const { month, before, rows: tracked, onPageOne } = latestPositions((await listRankings(viewer)).filter((k) => k.history.length > 0));
  if (!month) {
    return (
      <Panel title="Where you show up on Google">
        <p className="p-note">We’re setting up the searches we track for you. The forecast appears after the first month of rankings.</p>
      </Panel>
    );
  }
  const rows = tracked.map((k) => {
    const forecast = forecastKeyword(k.history, MONTHS_AHEAD);
    return { ...k, forecast, end: forecast.at(-1)! };
  });
  const horizon = rows[0]!.end.month;

  return (
    <>
      <Panel title="Where you show up on Google" sub={`Checked in ${formatMonthKey(month)} · forecast is our estimate for ${formatMonthKey(horizon)}`}>
        <p className="p-sub">
          <b>
            {onPageOne} of {rows.length}
          </b>{" "}
          tracked searches on page one
        </p>
        <div className="p-scroll" tabIndex={0} role="region" aria-label="Google rankings">
          <table className="p-table">
            <thead>
              <tr>
                <th scope="col">Search</th>
                <th scope="col">Now</th>
                <th scope="col">{before ? `Since ${short(before)}` : "Change"}</th>
                <th scope="col">{short(horizon)} forecast</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const mv = movement(r.now, r.prev);
                return (
                  <tr key={r.keyword}>
                    <th scope="row">{r.keyword}</th>
                    <td>
                      <b>{positionText(r.now)}</b>
                    </td>
                    <td>
                      <span className={`p-mv p-mv--${mv.dir}`} aria-label={mv.label}>
                        {mv.text}
                      </span>
                    </td>
                    <td>{positionText(r.end.likely)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Panel>

      <Panel title="Each search over time" sub="Solid line: where you were. Dashed: where we expect you to be.">
        <div className="p-ranks">
          {rows.map((r) => (
            <details key={r.keyword}>
              <summary>
                <span>{r.keyword}</span>
                <Tag tone={r.end.likely !== null && (r.now === 0 || r.end.likely < r.now) ? "good" : "mute"}>{describeForecast(r.now, r.end.likely)}</Tag>
              </summary>
              {r.end.best !== null && r.end.best !== r.end.likely && (
                <p className="p-sub">
                  Likely range by {formatMonthKey(r.end.month)}: {positionText(r.end.best)} to {positionText(r.end.worst).replace("Not in top 30", "30+")}
                </p>
              )}
              <ForecastChart history={r.history} forecast={r.forecast} />
            </details>
          ))}
        </div>
      </Panel>

      <Panel title="How this forecast works">
        <div className="flex flex-col gap-2">
          <p className="p-note">
            It starts from where each search ranks today and how local searches usually move when the website and
            Google profile get steady monthly work: searches on page two tend to climb fastest, the top three move slowly,
            and a search you aren’t found for yet usually takes a few months to break into the top 30.
          </p>
          <p className="p-note">
            Every month we check your real positions, and the forecast leans more on your own trend as that history
            grows. The shaded band is the likely range.
          </p>
          <p className="p-sub">
            It’s an estimate, not a promise. Google changes its results all the time, and nobody can guarantee a position.
          </p>
        </div>
      </Panel>
    </>
  );
}
