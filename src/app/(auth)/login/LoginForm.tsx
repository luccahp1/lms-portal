"use client";

import { useActionState } from "react";
import { Button, Field, FormError, Input } from "@/components/ui";
import { login } from "../actions";

export function LoginForm() {
  const [state, action, pending] = useActionState(login, undefined);
  return (
    <form action={action} className="flex flex-col gap-4">
      <FormError message={state?.error} />
      <Field label="Email or username">
        <Input name="email" type="text" autoComplete="username" required />
      </Field>
      <Field label="Password">
        <Input name="password" type="password" autoComplete="current-password" required />
      </Field>
      <label className="flex items-center gap-2">
        <input type="checkbox" name="remember" className="size-4 accent-[var(--accent)]" />
        Remember me for 30 days
      </label>
      <Button type="submit" disabled={pending}>
        {pending ? "Signing in…" : "Sign in"}
      </Button>
      <p className="text-xs text-muted">
        Forgot your password? Ask us for a reset link. Signing up for the first time? Use the link we sent you.
      </p>
    </form>
  );
}
