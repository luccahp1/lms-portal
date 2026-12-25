import type { Viewer } from "@/lib/data/viewer";
import { listAiAnswers } from "@/lib/data/rankings";
import { latestAnswers } from "@/lib/ai-answers";
import { formatMonthKey } from "@/lib/format";
import { Panel, Tag } from "@/components/portal";

export async function AiTab({ viewer }: { viewer: Viewer }) {
  const { month, rows } = latestAnswers(await listAiAnswers(viewer));
  return (
    <Panel title="Do AI assistants name you?" sub={month && `Checked in ${formatMonthKey(month)}`}>
      <p className="p-sub">We ask each one the questions your customers ask, every month.</p>
      {rows.length ? (
        <ul className="p-list p-ai">
          {rows.map((r) => (
            <li key={r.question}>
              <span className="p-list__m">{r.question}</span>
              <span className="p-ai__a">
                {r.answers.map((a) => (
                  <Tag key={a.engine} tone={a.named ? "good" : "mute"}>
                    {a.engine} · {a.named ? "Named" : "Not yet"}
                  </Tag>
                ))}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="p-note mt-3">We’re choosing the questions to ask for you. The answers show up here after the first check.</p>
      )}
    </Panel>
  );
}
