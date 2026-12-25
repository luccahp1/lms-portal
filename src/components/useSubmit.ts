"use client";

import { useState, useTransition } from "react";
import type { ActionState } from "@/app/actions";

/** Sends a form to a server action and keeps what was typed when it is refused. */
export function useSubmit(action: (data: FormData) => Promise<ActionState>, onDone: (form: HTMLFormElement) => void) {
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();
  const submit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const data = new FormData(form);
    start(async () => {
      const result = await action(data).catch((): ActionState => ({ error: "That didn’t go through. Please try again." }));
      setError(result?.error);
      if (!result?.error) onDone(form);
    });
  };
  return { submit, pending, error };
}
