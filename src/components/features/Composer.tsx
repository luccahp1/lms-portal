"use client";

import { useRef, useState } from "react";
import { sendMessageAction } from "@/app/actions";
import { toast } from "@/components/Toast";
import { FormError } from "@/components/ui";
import { useSubmit } from "@/components/useSubmit";

/** Writes to the other side of a message thread. The text stays put until the server has it. */
export function Composer({ clientId }: { clientId?: string }) {
  const file = useRef<HTMLInputElement>(null);
  const [attached, setAttached] = useState("");
  const { submit, pending, error } = useSubmit(sendMessageAction, (form) => {
    form.reset();
    setAttached("");
    toast({ text: clientId ? "Sent." : "Sent. We usually reply the same day." });
  });

  return (
    <form onSubmit={submit} className="p-compose">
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
      <div className="w-full empty:hidden">
        <FormError message={error} />
      </div>
    </form>
  );
}
