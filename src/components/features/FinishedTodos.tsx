import { setTodoStatusAction } from "@/app/actions";
import type { ActionItem } from "@/db/schema";
import { formatDate } from "@/lib/format";

/** To-dos finished before today, folded away under "Needs you", with a way to reopen one. */
export function FinishedTodos({ todos }: { todos: ActionItem[] }) {
  if (!todos.length) return null;
  return (
    <details className="p-more">
      <summary>Finished to-dos ({todos.length})</summary>
      <ul className="p-needs">
        {todos.map((t) => (
          <li className="p-need" key={t.id}>
            <div className="p-need__m">
              <b>{t.title}</b>
              {t.doneAt && <small>Done {formatDate(t.doneAt)}</small>}
            </div>
            <form action={setTodoStatusAction}>
              <input type="hidden" name="todoId" value={t.id} />
              <input type="hidden" name="status" value="open" />
              <button type="submit" className="k-btn k-btn--ghost" aria-label={`Not done yet: ${t.title}`}>
                Not done yet
              </button>
            </form>
          </li>
        ))}
      </ul>
    </details>
  );
}
