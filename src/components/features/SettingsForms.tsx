"use client";

import { useOptimistic, useState, useTransition } from "react";
import { changePasswordAction, setEmailPrefAction, updateCompanyAction } from "@/app/actions";
import type { getEmailPrefs } from "@/lib/data/email-prefs";
import { Switch } from "@/components/Switch";
import { toast } from "@/components/Toast";
import { Button, Field, FormError, Input } from "@/components/ui";
import { useSubmit } from "@/components/useSubmit";

export function CompanyForm({ company }: { company: { name: string; website: string; phone: string; billingEmail: string } }) {
  const { submit, pending, error } = useSubmit(updateCompanyAction, () => toast({ text: "Saved. We’ve been told what changed." }));
  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <div className="p-fields">
        <Field label="Company name">
          <Input name="name" defaultValue={company.name} required maxLength={200} autoComplete="organization" />
        </Field>
        <Field label="Website">
          <Input name="website" defaultValue={company.website} maxLength={500} inputMode="url" autoComplete="url" />
        </Field>
        <Field label="Phone">
          <Input name="phone" type="tel" defaultValue={company.phone} maxLength={40} autoComplete="tel" />
        </Field>
        <Field label="Billing email" hint="Who we should ask about invoices. Invoice emails go to everyone who can log in.">
          <Input name="billingEmail" type="email" defaultValue={company.billingEmail} maxLength={200} autoComplete="email" />
        </Field>
      </div>
      <FormError message={error} />
      <Button type="submit" disabled={pending} className="self-start">
        {pending ? "Saving…" : "Save changes"}
      </Button>
    </form>
  );
}

type Pref = Awaited<ReturnType<typeof getEmailPrefs>>[number];

export function EmailSwitches({ prefs, disabled }: { prefs: Pref[]; disabled: boolean }) {
  const [, start] = useTransition();
  const [shown, show] = useOptimistic(prefs, (list, { kind, on }: Pick<Pref, "kind" | "on">) => list.map((p) => (p.kind === kind ? { ...p, on } : p)));
  const flip = ({ kind, on }: Pref) =>
    start(async () => {
      show({ kind, on: !on });
      await setEmailPrefAction(kind, !on).catch(() => toast({ tone: "bad", text: "That didn’t save. Please try again." }));
    });
  return (
    <div className="p-switches">
      {shown.map((p) => (
        <Switch key={p.kind} on={p.on} disabled={disabled} onClick={() => flip(p)}>
          {p.label}
          {!p.sent && <small>We don’t email this yet. We’ll go by your choice when we do.</small>}
        </Switch>
      ))}
    </div>
  );
}

export function PasswordForm() {
  const [open, setOpen] = useState(false);
  const { submit, pending, error } = useSubmit(changePasswordAction, () => {
    setOpen(false);
    toast({ text: "Password changed. Your other devices are signed out." });
  });
  if (!open) {
    return (
      <Button type="button" variant="secondary" className="self-start" onClick={() => setOpen(true)}>
        Change password
      </Button>
    );
  }
  return (
    <form onSubmit={submit} className="flex max-w-sm flex-col gap-4">
      <Field label="Current password">
        <Input name="current" type="password" required autoComplete="current-password" autoFocus />
      </Field>
      <Field label="New password" hint="At least 10 characters.">
        <Input name="password" type="password" required minLength={10} maxLength={200} autoComplete="new-password" />
      </Field>
      <Field label="New password again">
        <Input name="confirm" type="password" required autoComplete="new-password" />
      </Field>
      <FormError message={error} />
      <div className="flex gap-2.5">
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : "Save password"}
        </Button>
        <Button type="button" variant="secondary" onClick={() => setOpen(false)}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
