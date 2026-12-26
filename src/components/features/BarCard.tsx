import { Panel } from "@/components/portal";

/** A short list of numbers with a bar under each, against the largest one. */
export function BarCard({ title, sub, rows }: { title: string; sub?: string; rows: { name: string; n: number }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.n));
  return (
    <Panel title={title} sub={sub} className="p-bars">
      {rows.length ? (
        <ul>
          {rows.map((r) => (
            <li key={r.name}>
              <span>{r.name}</span>
              <b>{r.n.toLocaleString("en-CA")}</b>
              <i aria-hidden="true">
                <i style={{ width: `${(r.n / max) * 100}%` }} />
              </i>
            </li>
          ))}
        </ul>
      ) : (
        <p className="p-note">Nothing counted yet.</p>
      )}
    </Panel>
  );
}
