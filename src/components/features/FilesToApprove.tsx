"use client";

import { useTransition } from "react";
import { respondToFileAction } from "@/app/actions";
import type { Need } from "@/lib/data/needs";
import { KitIcon } from "@/components/kit";
import { toast } from "@/components/Toast";
import { useNeeds } from "./NeedsYou";

export type FileToApprove = { need: Need; name: string; kind: string; about: string; image: boolean };

/** Files waiting for the client's OK, each with a look at it and the two answers. */
export function FilesToApprove({ items: files }: { items: FileToApprove[] }) {
  const { items, act } = useNeeds(files.map((f) => f.need));
  const [asking, start] = useTransition();

  const askForChanges = (id: string) =>
    start(async () => {
      const data = new FormData();
      data.set("fileId", id);
      data.set("decision", "changes_requested");
      await respondToFileAction(data).then(
        () => toast({ text: "Got it. Send us a message with what to change." }),
        () => toast({ tone: "bad", text: "That didn’t go through. Refresh the page and try again." }),
      );
    });

  return files.map((f, i) => {
    const need = items[i]!;
    return (
      <section key={need.id} id={`file-${need.id}`} className="p-card p-ok k-reveal" aria-labelledby={`ok-${need.id}`}>
        <a href={`/files/${need.id}`} className="p-ok__view" aria-label={`Download ${f.name}`}>
          {f.image ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={`/files/${need.id}?view=1`} alt="" />
          ) : (
            <span>{f.kind}</span>
          )}
        </a>
        <div className="p-ok__m">
          <span className="p-ok__k">{need.done ? "Your answer" : "Waiting for your OK"}</span>
          <h2 id={`ok-${need.id}`} className="p-h2">
            {f.name}
          </h2>
          <span className="p-sub">{f.about}</span>
        </div>
        {need.done ? (
          <span className="p-need__ok">
            <KitIcon name="check" />
            Approved
          </span>
        ) : (
          <div className="p-ok__a">
            <button type="button" className="k-btn" disabled={!need.actionable || asking} onClick={() => askForChanges(need.id)}>
              Ask for changes
            </button>
            <button type="button" className="k-btn k-btn--pri" disabled={!need.actionable || asking} onClick={() => act(need)}>
              Approve
            </button>
          </div>
        )}
      </section>
    );
  });
}
