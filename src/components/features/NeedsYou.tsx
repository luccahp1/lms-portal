"use client";

import Link from "next/link";
import { useOptimistic, useTransition } from "react";
import { approveRequestAction, respondToFileAction, setTodoStatusAction, undoNeedAction } from "@/app/actions";
import type { Need, NeedKind } from "@/lib/data/needs";
import { KitIcon } from "@/components/kit";
import { toast } from "@/components/Toast";

const KIND: Record<NeedKind, { label: string; cta: string; thanks: string }> = {
  approve: { label: "Approve", cta: "Approve", thanks: "Approved. We’ll take it from here." },
  todo: { label: "To-do", cta: "Mark done", thanks: "Thanks! We’ve been told it’s done." },
  file: { label: "File", cta: "Approve", thanks: "Approved. Thank you!" },
};

function form(fields: Record<string, string>) {
  const data = new FormData();
  for (const [k, v] of Object.entries(fields)) data.set(k, v);
  return data;
}

function answer(need: Need) {
  if (need.kind === "approve") return approveRequestAction(form({ requestId: need.id }));
  if (need.kind === "file") return respondToFileAction(form({ fileId: need.id, decision: "approved" }));
  return setTodoStatusAction(form({ todoId: need.id, status: "done" }));
}

/** Answers items on the spot: the row changes at once, the page catches up when the server has it. */
export function useNeeds(needs: Need[]) {
  const [, start] = useTransition();
  const [items, mark] = useOptimistic(needs, (list, { id, done }: { id: string; done: boolean }) => list.map((n) => (n.id === id ? { ...n, done } : n)));

  const failed = () => toast({ tone: "bad", text: "That didn’t go through. Refresh the page and try again." });
  const undo = (need: Need) =>
    start(async () => {
      mark({ id: need.id, done: false });
      await undoNeedAction(form({ kind: need.kind, id: need.id })).catch(failed);
    });
  const act = (need: Need) =>
    start(async () => {
      mark({ id: need.id, done: true });
      await answer(need).then(() => toast({ text: KIND[need.kind].thanks, undo: () => undo(need) }), failed);
    });
  return { items, act };
}

function Row({ need, act, simple }: { need: Need; act: (n: Need) => void; simple: boolean }) {
  const kind = KIND[need.kind];
  const more = need.steps.length > 0 || need.link;
  return (
    <li className={`p-need ${need.done ? "is-done" : ""}`}>
      {!simple && <span className={`p-kind p-kind--${need.kind}`}>{kind.label}</span>}
      <div className="p-need__m">
        {need.href ? <Link href={need.href}>{need.title}</Link> : <b>{need.title}</b>}
        {!simple && need.detail && <small>{need.detail}</small>}
        {more && !need.done && (
          <details>
            <summary>How to do it</summary>
            {need.steps.length > 0 && (
              <ol>
                {need.steps.map((s, i) => (
                  <li key={i}>{s}</li>
                ))}
              </ol>
            )}
            {need.link && (
              <a href={need.link.url} target="_blank" rel="noopener noreferrer">
                {need.link.label} ↗
              </a>
            )}
          </details>
        )}
      </div>
      {need.done ? (
        <span className="p-need__ok">
          <KitIcon name="check" />
          Done
        </span>
      ) : (
        <button type="button" className={`k-btn ${simple ? "k-btn--pri" : "p-btn--line"}`} disabled={!need.actionable} onClick={() => act(need)} aria-label={`${kind.cta}: ${need.title}`}>
          {kind.cta}
        </button>
      )}
    </li>
  );
}

/** Everything waiting on the client. `children` goes under the list. */
export function NeedsYou({ needs, simple = false, children }: { needs: Need[]; simple?: boolean; children?: React.ReactNode }) {
  const { items, act } = useNeeds(needs);
  const done = items.filter((n) => n.done).length;
  const open = items.length - done;
  return (
    <section id="needs-you" className={`p-card k-reveal ${simple ? "p-card--big" : ""}`} aria-labelledby="needs">
      {simple ? (
        <h2 id="needs" className="p-h2">
          {open === 0 ? "Nothing needs you. Thank you!" : open === 1 ? "One thing we need from you" : `${open} things we need from you`}
        </h2>
      ) : (
        <>
          <div className="p-head">
            <h2 id="needs" className="p-h2">
              Needs you
            </h2>
            <span className="p-sub">Approvals, to-dos and files, in one place</span>
            {items.length > 0 && (
              <b className="p-head__end p-good">
                {done} of {items.length} done
              </b>
            )}
          </div>
          {items.length > 0 ? (
            <div className="p-prog" aria-hidden="true">
              <i style={{ width: `${(done / items.length) * 100}%` }} />
            </div>
          ) : (
            <p className="p-note">Nothing needs you right now. We’ll add it here when something does.</p>
          )}
        </>
      )}
      {items.length > 0 && (
        <ul className="p-needs">
          {items.map((n) => (
            <Row key={n.id} need={n} act={act} simple={simple} />
          ))}
        </ul>
      )}
      {children}
    </section>
  );
}
