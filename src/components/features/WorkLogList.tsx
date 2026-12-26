import { deleteWorkLogAction } from "@/app/actions";
import { formatDay, today } from "@/lib/format";
import { Empty } from "@/components/ui";

type Entry = { id: string; title: string; tag: string; doneOn: string };

export function WorkLogList({ entries, canDelete = false }: { entries: Entry[]; canDelete?: boolean }) {
  if (entries.length === 0) return <Empty>Nothing logged yet.</Empty>;
  const thisYear = today().slice(0, 4);
  return (
    <ul className="p-list p-timeline">
      {entries.map((e) => (
        <li key={e.id}>
          <time dateTime={e.doneOn}>{formatDay(e.doneOn)}</time>
          <i className="p-dot p-dot--good" aria-hidden="true" />
          <span className="p-list__m">
            <b>{e.title}</b>
            <small>
              {e.tag}
              {!e.doneOn.startsWith(thisYear) && ` · ${e.doneOn.slice(0, 4)}`}
            </small>
          </span>
          {canDelete && (
            <form action={deleteWorkLogAction}>
              <input type="hidden" name="entryId" value={e.id} />
              <button type="submit" className="cursor-pointer text-xs text-muted hover:text-bad" aria-label={`Delete "${e.title}"`}>
                Delete
              </button>
            </form>
          )}
        </li>
      ))}
    </ul>
  );
}
