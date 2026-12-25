import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { emailPrefs } from "@/db/schema";
import { assertSelf } from "./profile";
import type { Viewer } from "./viewer";

// Which client emails each person wants (Settings > Emails). It belongs to the login, so it holds
// for every company they open. No row = on. The Automations switches and CLIENT_EMAILS in .env
// sit above this: they can stop an email a person wants, never send one a person switched off.

export const EMAIL_PREFS = [
  { kind: "billing", label: "An invoice is ready", sent: true },
  { kind: "due_soon", label: "A payment is due in 3 days", sent: true },
  { kind: "report", label: "My monthly report is ready", sent: true },
  // Nothing sends these two yet. The choice is kept, so it counts from the first one that does.
  { kind: "message", label: "You reply to a message", sent: false },
  { kind: "needs_ok", label: "Something needs my OK", sent: false },
] as const;

export type EmailPref = (typeof EMAIL_PREFS)[number]["kind"];

export function isEmailPref(kind: string): kind is EmailPref {
  return EMAIL_PREFS.some((p) => p.kind === kind);
}

/** This person's choices. A "View as client" preview shows theirs. */
export async function getEmailPrefs(viewer: Viewer) {
  const off = await switchedOff([viewer.userId]);
  return EMAIL_PREFS.map((p) => ({ ...p, on: !off(viewer.userId, p.kind) }));
}

export async function setEmailPref(viewer: Viewer, kind: EmailPref, on: boolean) {
  assertSelf(viewer);
  const updatedAt = new Date();
  await db
    .insert(emailPrefs)
    .values({ userId: viewer.userId, kind, on, updatedAt })
    .onConflictDoUpdate({ target: [emailPrefs.userId, emailPrefs.kind], set: { on, updatedAt } });
}

/** For the senders: whether a person switched an email off. */
export async function switchedOff(userIds: string[]): Promise<(userId: string, kind: EmailPref) => boolean> {
  const rows = userIds.length
    ? await db.select().from(emailPrefs).where(and(inArray(emailPrefs.userId, userIds), eq(emailPrefs.on, false)))
    : [];
  const off = new Set(rows.map((r) => `${r.userId}:${r.kind}`));
  return (userId, kind) => off.has(`${userId}:${kind}`);
}
