import { formatDateTime, initials } from "@/lib/format";
import type { listMessages } from "@/lib/data/messages";
import { Composer } from "./Composer";

type Message = Awaited<ReturnType<typeof listMessages>>[number];

export function MessageThread({
  messages,
  viewerId,
  clientId,
}: {
  messages: Message[];
  viewerId: string;
  /** Set on the admin side: which client this thread is with. */
  clientId?: string;
}) {
  return (
    <section className="p-card p-thread k-reveal" aria-label="Conversation">
      <div className="p-thread__scroll" tabIndex={0} role="region" aria-label="Messages">
        <ol>
          {messages.length === 0 && <li className="p-thread__none">No messages yet. Say hi!</li>}
          {messages.map((m) => {
            const mine = m.authorId === viewerId;
            const name = m.authorName ?? "Former user";
            return (
              <li key={m.id} className={mine ? "is-mine" : undefined}>
                <span className={`p-av ${m.authorRole === "client" ? "p-av--jay" : ""}`} aria-hidden="true">
                  {initials(name)}
                </span>
                <div>
                  <small>
                    {mine ? "You" : name} · {formatDateTime(m.createdAt)}
                  </small>
                  {m.body}
                </div>
              </li>
            );
          })}
        </ol>
      </div>
      <Composer clientId={clientId} />
    </section>
  );
}
