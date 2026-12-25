import { cache } from "react";
import { and, asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { agencies, clients, users } from "@/db/schema";
import { assertAdmin, NotFoundError, resolveClientId, type Viewer } from "./viewer";
import { createInvite } from "./invites";
import { isStage } from "@/lib/intake";
import { notifyClient } from "./notifications";
import { belongsToClient, revokeClientAccess } from "./companies";

export const getAgency = cache(async function getAgency(viewer: Viewer) {
  const [row] = await db.select().from(agencies).where(eq(agencies.id, viewer.agencyId));
  if (!row) throw new NotFoundError();
  return row;
});

// Every client column except the stats token, which never leaves the server.
const clientColumns = {
  id: clients.id,
  agencyId: clients.agencyId,
  name: clients.name,
  websiteUrl: clients.websiteUrl,
  planName: clients.planName,
  monthlyCents: clients.monthlyCents,
  creditCents: clients.creditCents,
  lateFees: clients.lateFees,
  statsUrl: clients.statsUrl,
  reviewUrl: clients.reviewUrl,
  stage: clients.stage,
  dashboardUrl: clients.dashboardUrl,
  phone: clients.phone,
  billingEmail: clients.billingEmail,
  homeSummary: clients.homeSummary,
  homeSummaryAt: clients.homeSummaryAt,
  createdAt: clients.createdAt,
};

export const listClients = cache(async function listClients(viewer: Viewer) {
  assertAdmin(viewer);
  return db.select(clientColumns).from(clients).where(eq(clients.agencyId, viewer.agencyId)).orderBy(asc(clients.name));
});

export const getClient = cache(async function getClient(viewer: Viewer, clientId?: string) {
  const id = await resolveClientId(viewer, clientId);
  const [row] = await db.select(clientColumns).from(clients).where(eq(clients.id, id));
  if (!row) throw new NotFoundError();
  return row;
});

export async function setPaymentInstructions(viewer: Viewer, text: string) {
  assertAdmin(viewer);
  await db.update(agencies).set({ paymentInstructions: text.trim() }).where(eq(agencies.id, viewer.agencyId));
}

export class EmailTakenError extends Error {
  constructor() {
    super("Someone already uses that email address");
  }
}

/**
 * Give someone a login to a client's portal without the sign-up step. Returns a one-time
 * link (14 days) for them to choose their own password. Nothing is emailed.
 */
export async function createClientUser(viewer: Viewer, clientId: string, input: { email: string; name: string }) {
  assertAdmin(viewer);
  const id = await resolveClientId(viewer, clientId);
  const email = input.email.trim().toLowerCase();
  const [taken] = await db.select({ id: users.id }).from(users).where(eq(users.email, email));
  if (taken) throw new EmailTakenError();
  const [user] = await db
    .insert(users)
    .values({ agencyId: viewer.agencyId, clientId: id, role: "client", status: "active", email, name: input.name.trim() })
    .returning({ id: users.id });
  return { userId: user!.id, token: await createInvite(user!.id) };
}

/** People who can log in to a client's portal. `shared` marks a login whose home is another client. */
export async function listClientUsers(viewer: Viewer, clientId: string) {
  assertAdmin(viewer);
  const id = await resolveClientId(viewer, clientId);
  const rows = await db
    .select({ id: users.id, name: users.name, email: users.email, createdAt: users.createdAt, home: users.clientId })
    .from(users)
    .where(and(belongsToClient(id), eq(users.agencyId, viewer.agencyId), eq(users.status, "active")))
    .orderBy(asc(users.createdAt));
  return rows.map(({ home, ...u }) => ({ ...u, shared: home !== id }));
}

export async function createClient(viewer: Viewer, input: { name: string; websiteUrl?: string; planName?: string }) {
  assertAdmin(viewer);
  const [client] = await db
    .insert(clients)
    .values({
      agencyId: viewer.agencyId,
      name: input.name,
      websiteUrl: input.websiteUrl || null,
      planName: input.planName || null,
    })
    .returning();
  return client;
}

export async function updateClient(
  viewer: Viewer,
  clientId: string,
  input: { name: string; websiteUrl?: string; planName?: string },
) {
  assertAdmin(viewer);
  const id = await resolveClientId(viewer, clientId);
  const [before] = await db.select({ planName: clients.planName }).from(clients).where(eq(clients.id, id));
  await db
    .update(clients)
    .set({ name: input.name, websiteUrl: input.websiteUrl || null, planName: input.planName || null })
    .where(eq(clients.id, id));
  const plan = input.planName || null;
  if (plan && before && before.planName !== plan) {
    await notifyClient(id, { kind: "pricing", title: `Your plan is now ${plan}`, href: "/portal/billing" });
  }
}

// The link is rendered to the client as a button, so only a plain https address is stored:
// no credentials in it, no javascript: or http: targets.
export function cleanDashboardUrl(input: string | null | undefined): string | null {
  const text = (input ?? "").trim();
  if (!text) return null;
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    throw new Error("That doesn't look like a web address. It should start with https://");
  }
  if (url.protocol !== "https:" || url.username || url.password) {
    throw new Error("The dashboard link must be a plain https:// address.");
  }
  return url.origin + (url.pathname === "/" ? "" : url.pathname.replace(/\/+$/, ""));
}

// Set or clear (empty) the link to the client's own job dashboard.
export async function setClientDashboard(viewer: Viewer, clientId: string, dashboardUrl: string | null | undefined) {
  assertAdmin(viewer);
  const id = await resolveClientId(viewer, clientId);
  const clean = cleanDashboardUrl(dashboardUrl);
  await db.update(clients).set({ dashboardUrl: clean }).where(eq(clients.id, id));
  return clean;
}

async function loadClientUser(viewer: Viewer, userId: string) {
  assertAdmin(viewer);
  const [user] = await db
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.id, userId), eq(users.agencyId, viewer.agencyId), eq(users.role, "client")));
  if (!user) throw new NotFoundError();
  return user;
}

/** One-time link that lets a client set a new password (until email reset exists). */
export async function createPasswordResetLink(viewer: Viewer, userId: string) {
  const user = await loadClientUser(viewer, userId);
  return createInvite(user.id);
}

/**
 * Remove someone's access to the portal. Their messages and requests stay.
 * With clientId, on a client that is not the login's home, only that extra company is taken away.
 */
export async function removeClientUser(viewer: Viewer, userId: string, clientId?: string) {
  const user = await loadClientUser(viewer, userId);
  if (clientId && (await revokeClientAccess(viewer, clientId, user.id))) return;
  await db.delete(users).where(eq(users.id, user.id));
}

export class BadUrlError extends Error {
  constructor() {
    super("Use a full web address starting with https://");
  }
}

/**
 * The address "Request website changes" loads for this client: the preview build while we
 * are building. Empty clears it, and the tool falls back to the client's live website.
 */
export async function setReviewSource(viewer: Viewer, clientId: string, url: string) {
  assertAdmin(viewer);
  const id = await resolveClientId(viewer, clientId);
  let value: string | null = null;
  if (url.trim()) {
    let parsed: URL;
    try {
      parsed = new URL(url.trim());
    } catch {
      throw new BadUrlError();
    }
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") throw new BadUrlError();
    if (parsed.username || parsed.password) throw new BadUrlError();
    value = parsed.toString();
  }
  await db.update(clients).set({ reviewUrl: value }).where(eq(clients.id, id));
  return value;
}

// The line describes the last 30 days, so an old one would sit under numbers it no longer explains.
const HOME_SUMMARY_DAYS = 45;

/** "What this means" under the numbers on the client's Home. Empty hides it. */
export async function setHomeSummary(viewer: Viewer, clientId: string, text: string) {
  assertAdmin(viewer);
  const id = await resolveClientId(viewer, clientId);
  const homeSummary = text.trim();
  await db.update(clients).set({ homeSummary, homeSummaryAt: homeSummary ? new Date() : null }).where(eq(clients.id, id));
}

/** The summary while it is fresh, else "". */
export function currentHomeSummary(client: { homeSummary: string; homeSummaryAt: Date | null }, now = Date.now()) {
  return client.homeSummaryAt && now - client.homeSummaryAt.getTime() < HOME_SUMMARY_DAYS * 86_400_000 ? client.homeSummary : "";
}

/** Where the project stands (LMS Dash pushes this). "" hides the project card. */
export async function setStage(viewer: Viewer, clientId: string, stage: string) {
  assertAdmin(viewer);
  const id = await resolveClientId(viewer, clientId);
  if (stage !== "" && !isStage(stage)) throw new Error("Unknown stage");
  await db.update(clients).set({ stage }).where(eq(clients.id, id));
}
