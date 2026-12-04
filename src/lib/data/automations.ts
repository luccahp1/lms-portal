/**
 * The Automations switches and the edited email wording (docs/client-emails.md, "Switches" and
 * "Editing the wording"). LMS Dash shows and changes them through MCP; the portal's hourly job
 * reads them before it sends an email or charges a saved card.
 *
 * Every switch is off until someone turns it on (no row = off). Above them, CLIENT_EMAILS=off and
 * AUTOPAY=off in .env still stop the hourly job outright, without a deploy.
 */
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { automationSettings, emailTemplates } from "@/db/schema";
import { cleanCopy, fieldSpecs, isTemplateKind, KINDS, TEMPLATE_KINDS, withDefaults, type Copy, type TemplateKind } from "@/lib/email/copy";
import { sanitizeRich } from "@/lib/email/rich";
import type { EmailKind } from "./emails";
import { assertAdmin, type Viewer } from "./viewer";

export const AUTOMATIONS = [
  {
    key: "client_emails",
    label: "Send client emails automatically",
    about: "The main switch. Off: no scheduled email goes to any client, whatever the switches below say.",
  },
  {
    key: "billing",
    label: "Monthly invoice email",
    about: "From 8 am the day the month's invoice is sent in LMS Dash (normally the 1st): every invoice still owing, the total and when to pay.",
  },
  {
    key: "due_soon",
    label: "Invoice reminders",
    about: "3 days before an invoice is due, if something is left on it. Clients on autopay get the heads-up version (\"Autopay will pay it on ...\").",
  },
  {
    key: "autopay_failed",
    label: "\"Autopay couldn't pay\"",
    about: "The first hourly run after an automatic charge fails, with Stripe's reason and a Pay now button.",
  },
  {
    key: "report",
    label: "Monthly report ready",
    about: "From 8 am once last month's report is published (normally the 1st), with its highlights.",
  },
  {
    key: "autopay",
    label: "Autopay charges saved cards",
    about: "Charges each sent invoice to the client's saved card or bank account the day before it's due. Off: saved cards and bank accounts are not charged.",
  },
] as const;

export type AutomationKey = (typeof AUTOMATIONS)[number]["key"];
export type Switch = { key: AutomationKey; on: boolean; changedBy: string; changedAt: Date | null };

export function isAutomationKey(k: string): k is AutomationKey {
  return AUTOMATIONS.some((a) => a.key === k);
}

/** Every switch of one agency, off where nothing was ever saved. */
export async function switchesFor(agencyId: string): Promise<Record<AutomationKey, Switch>> {
  const rows = await db.select().from(automationSettings).where(eq(automationSettings.agencyId, agencyId));
  const out = {} as Record<AutomationKey, Switch>;
  for (const a of AUTOMATIONS) {
    const r = rows.find((x) => x.key === a.key);
    out[a.key] = { key: a.key, on: !!r?.on, changedBy: r?.changedBy ?? "", changedAt: r?.changedAt ?? null };
  }
  return out;
}

/** Agencies with this switch on (for the hourly jobs, which run across agencies). */
export async function agenciesWith(key: AutomationKey): Promise<Set<string>> {
  const rows = await db
    .select({ agencyId: automationSettings.agencyId })
    .from(automationSettings)
    .where(and(eq(automationSettings.key, key), eq(automationSettings.on, true)));
  return new Set(rows.map((r) => r.agencyId));
}

/** Whether the hourly job may send this kind of email for the agency: the main switch and its own. */
export function emailAllowed(s: Record<AutomationKey, Switch>, kind: EmailKind): boolean {
  if (kind === "update") return false; // never scheduled
  return s.client_emails.on && s[kind].on;
}

export async function setAutomation(viewer: Viewer, key: string, on: boolean, by?: string) {
  assertAdmin(viewer);
  if (!isAutomationKey(key)) throw new Error(`No such switch: ${key}. The switches are ${AUTOMATIONS.map((a) => a.key).join(", ")}.`);
  const changedBy = (by?.trim() || viewer.name || viewer.email).slice(0, 120);
  const changedAt = new Date();
  await db
    .insert(automationSettings)
    .values({ agencyId: viewer.agencyId, key, on, changedBy, changedAt })
    .onConflictDoUpdate({ target: [automationSettings.agencyId, automationSettings.key], set: { on, changedBy, changedAt } });
  return { key, on, changedBy, changedAt };
}

/* ── edited wording ──────────────────────────────────────────────────── */

/** Every edited template of an agency, by kind (the hourly job loads these once per run). */
export async function copiesFor(agencyId: string): Promise<Partial<Record<TemplateKind, Copy>>> {
  const rows = await db.select().from(emailTemplates).where(eq(emailTemplates.agencyId, agencyId));
  const out: Partial<Record<TemplateKind, Copy>> = {};
  for (const r of rows) if (isTemplateKind(r.kind)) out[r.kind] = r.copy;
  return out;
}

function kindOf(kind: string): TemplateKind {
  if (!isTemplateKind(kind)) throw new Error(`No such email: ${kind}. The emails are ${TEMPLATE_KINDS.join(", ")}.`);
  return kind;
}

/** For the editor: rich fields in canonical HTML so the editor loads them as it saves them. */
function forEditor(kind: TemplateKind, copy: Copy): Copy {
  const out: Copy = {};
  for (const f of fieldSpecs(kind)) out[f.key] = f.type === "rich" ? sanitizeRich(copy[f.key] ?? "") : (copy[f.key] ?? "");
  return out;
}

/** One email's words as the editor needs them: fields in order, placeholders, current and default. */
export async function getTemplate(viewer: Viewer, kind: string) {
  assertAdmin(viewer);
  const k = kindOf(kind);
  const [row] = await db.select().from(emailTemplates).where(and(eq(emailTemplates.agencyId, viewer.agencyId), eq(emailTemplates.kind, k)));
  const spec = KINDS[k];
  return {
    kind: k,
    name: spec.name,
    about: spec.about,
    automation: spec.automation,
    placeholders: spec.placeholders,
    layout: spec.fields,
    fields: forEditor(k, withDefaults(k, row?.copy)),
    defaults: forEditor(k, withDefaults(k)),
    edited: !!row,
    updatedBy: row?.updatedBy ?? "",
    updatedAt: row?.updatedAt ?? null,
  };
}

export async function listTemplates(viewer: Viewer) {
  assertAdmin(viewer);
  const rows = await db.select().from(emailTemplates).where(eq(emailTemplates.agencyId, viewer.agencyId));
  return TEMPLATE_KINDS.map((k) => {
    const r = rows.find((x) => x.kind === k);
    return { kind: k, name: KINDS[k].name, about: KINDS[k].about, automation: KINDS[k].automation, edited: !!r, updatedBy: r?.updatedBy ?? "", updatedAt: r?.updatedAt ?? null };
  });
}

export class TemplateError extends Error {
  constructor(public errors: string[]) {
    super(`Not saved: ${errors.join(" ")}`);
  }
}

/** Check edited fields; throws TemplateError with every problem, or returns the cleaned copy. */
export function checkTemplate(kind: string, fields: Record<string, unknown>): { kind: TemplateKind; copy: Copy } {
  const k = kindOf(kind);
  const got = cleanCopy(k, fields);
  if (!got.ok) throw new TemplateError(got.errors);
  return { kind: k, copy: got.copy };
}

export async function saveTemplate(viewer: Viewer, kind: string, fields: Record<string, unknown>, by?: string) {
  assertAdmin(viewer);
  const { kind: k, copy } = checkTemplate(kind, fields);
  const updatedBy = (by?.trim() || viewer.name || viewer.email).slice(0, 120);
  const updatedAt = new Date();
  await db
    .insert(emailTemplates)
    .values({ agencyId: viewer.agencyId, kind: k, copy, updatedBy, updatedAt })
    .onConflictDoUpdate({ target: [emailTemplates.agencyId, emailTemplates.kind], set: { copy, updatedBy, updatedAt } });
  return getTemplate(viewer, k);
}

/** Back to the built-in wording in copy.ts. */
export async function resetTemplate(viewer: Viewer, kind: string) {
  assertAdmin(viewer);
  const k = kindOf(kind);
  await db.delete(emailTemplates).where(and(eq(emailTemplates.agencyId, viewer.agencyId), eq(emailTemplates.kind, k)));
  return getTemplate(viewer, k);
}
