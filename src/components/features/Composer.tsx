"use client";

import { useRef, useState, useTransition } from "react";
import { sendMessageAction } from "@/app/actions";
import { toast } from "@/components/Toast";

const SENT = "Sent. We usually reply the same day.";
const FAILED = "That didn’t send. Your message is still here, so please try again.";

/** Writes to the other side of a message thread. The text stays put until the server has it. */
export function Composer({ clientId }: { clientId?: string }) {
  const form = useRef<HTMLFormElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const [attached, setAttached] = useState("");
  const [pending, start] = useTransition();

  const send = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    start(async () => {
      const result = await sendMessageAction(data).catch(() => ({ error: FAILED }));
      if (result?.error) return toast({ tone: "bad", text: result.error });
      form.current?.reset();
      setAttached("");
      toast({ text: clientId ? "Sent." : SENT });
    });
  };

  return (
    <form ref={form} onSubmit={send} className="p-compose">
      {clientId && <input type="hidden" name="clientId" value={clientId} />}
      <label>
        Your message
        <textarea name="body" rows={2} maxLength={5000} required={!attached} placeholder="Ask a question, share an idea, anything" />
      </label>
      {!clientId && (
        <>
          <input ref={file} type="file" name="file" hidden onChange={(e) => setAttached(e.target.files?.[0]?.name ?? "")} />
          <button type="button" className="k-btn" disabled={pending} onClick={() => file.current?.click()}>
            Attach
          </button>
        </>
      )}
      <button type="submit" className="k-btn k-btn--pri" disabled={pending}>
        {pending ? "Sending…" : "Send"}
      </button>
      {attached && (
        <p className="p-sub">
          Attached: <b>{attached}</b>{" "}
          <button
            type="button"
            onClick={() => {
              file.current!.value = "";
              setAttached("");
            }}
          >
            Remove
          </button>
        </p>
      )}
    </form>
  );
}
