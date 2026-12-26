import { cache } from "react";
import { and, asc, eq, gt, inArray, or, sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { clientAccess, clients, sessions, users } from "@/db/schema";
import { assertAdmin, ForbiddenError, NotFoundError, resolveClientId, type Viewer } from "./viewer";

// One client login, more than one company (docs/multiple-companies.md).
// users.client_id is the login's home company and where every session starts. Each client_access
// row adds another company; the session's active_client_id says which one is open right now.
// Every data function keeps reading viewer.clientId, so a switch moves the whole portal at once.

/** The viewer for a session id (sha256 of the cookie), with the session's open company applied. */
export async function viewerForSession(sessionId: string): Promise<Viewer | null> {
  const [row] = await db
    .select({
      userId: users.id,
      agencyId: users.agencyId,
      role: users.role,
      status: users.status,
      homeClientId: users.clientId,
      name: users.name,
      email: users.email,
      // Only counts while the access row is still there: taking access away closes it at once.
      activeClientId: clientAccess.clientId,
    })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .leftJoin(clientAccess, and(eq(clientAccess.userId, users.id), eq(clientAccess.clientId, sessions.activeClientId)))
    .where(and(eq(sessions.id, sessionId), gt(sessions.expiresAt, new Date())));
  if (!row) return null;
  const { homeClientId, activeClientId, ...rest } = row;
  const clientId = rest.role === "client" && homeClientId ? (activeClientId ?? homeClientId) : homeClientId;
  return { ...rest, clientId };
}

/** The companies a client login can open, home company first. One entry means no switcher. */
export const listCompanies = cache(async function listCompanies(viewer: Viewer) {
  if (viewer.role !== "client" || viewer.previewBy) return [];
  const [me] = await db.select({ home: users.clientId }).from(users).where(eq(users.id, viewer.userId));
  if (!me?.home) return [];
  const extra = await db
    .select({ id: clientAccess.clientId })
    .from(clientAccess)
    .where(eq(clientAccess.userId, viewer.userId));
  const ids = [me.home, ...extra.map((e) => e.id)];
  const rows = await db
    .select({ id: clients.id, name: clients.name })
    .from(clients)
    .where(and(inArray(clients.id, ids), eq(clients.agencyId, viewer.agencyId)))
    .orderBy(asc(clients.name));
  return rows
    .map((c) => ({ ...c, home: c.id === me.home, current: c.id === viewer.clientId }))
    .sort((a, b) => Number(b.home) - Number(a.home));
});

/** Open another of the viewer's companies in this session. */
export async function switchCompany(viewer: Viewer, sessionId: string, clientId: string) {
  if (viewer.role !== "client" || viewer.previewBy) throw new ForbiddenError();
  const target = (await listCompanies(viewer)).find((c) => c.id === clientId);
  if (!target) throw new NotFoundError();
  await db
    .update(sessions)
    .set({ activeClientId: target.home ? null : target.id })
    .where(and(eq(sessions.id, sessionId), eq(sessions.userId, viewer.userId)));
  return target;
}

/** SQL: this user can log in to this client, as their home company or an extra one. */
export function belongsToClient(clientId: string): SQL {
  return or(
    eq(users.clientId, clientId),
    sql`exists (select 1 from ${clientAccess} where ${clientAccess.userId} = ${users.id} and ${clientAccess.clientId} = ${clientId})`,
  )!;
}

/** Active client logins per client, home or extra: who sees and hears about each company. */
export async function loginsByClient(clientIds: string[]) {
  const out = new Map<string, { userId: string; email: string; name: string }[]>();
  if (!clientIds.length) return out;
  const person = { userId: users.id, email: users.email, name: users.name, createdAt: users.createdAt };
  const active = and(eq(users.role, "client"), eq(users.status, "active"));
  const [home, extra] = await Promise.all([
    db.select({ clientId: users.clientId, ...person }).from(users).where(and(inArray(users.clientId, clientIds), active)),
    db
      .select({ clientId: clientAccess.clientId, ...person })
      .from(clientAccess)
      .innerJoin(users, eq(users.id, clientAccess.userId))
      .where(and(inArray(clientAccess.clientId, clientIds), active)),
  ]);
  const byAge = (x: { createdAt: Date }, y: { createdAt: Date }) => x.createdAt.getTime() - y.createdAt.getTime();
  // The company's own logins first, then owners who reach it from another company.
  for (const r of [...home.sort(byAge), ...extra.sort(byAge)]) {
    if (!r.clientId) continue;
    const list = out.get(r.clientId) ?? [];
    if (!list.some((p) => p.userId === r.userId)) list.push({ userId: r.userId, email: r.email, name: r.name });
    out.set(r.clientId, list);
  }
  return out;
}

/** Who can open this company, for its own people to see. */
export async function listLogins(viewer: Viewer) {
  const id = await resolveClientId(viewer);
  const people = (await loginsByClient([id])).get(id) ?? [];
  return people.map((p) => ({ name: p.name, email: p.email, you: p.userId === viewer.userId }));
}

export class NotAClientLoginError extends Error {
  constructor() {
    super("No client login has that email.");
  }
}

/**
 * Admin: let an existing client login also open another client (same owner, second business).
 * Their password and link stay the same; their home company stays the default.
 */
export async function grantClientAccess(admin: Viewer, clientId: string, who: { userId?: string; email?: string }) {
  assertAdmin(admin);
  const id = await resolveClientId(admin, clientId);
  const match = who.userId ? eq(users.id, who.userId) : eq(users.email, (who.email ?? "").trim().toLowerCase());
  const [user] = await db
    .select({ id: users.id, home: users.clientId, name: users.name, email: users.email })
    .from(users)
    .where(and(match, eq(users.agencyId, admin.agencyId), eq(users.role, "client"), eq(users.status, "active")));
  if (!user) throw new NotAClientLoginError();
  if (user.home !== id) await db.insert(clientAccess).values({ userId: user.id, clientId: id }).onConflictDoNothing();
  return { userId: user.id, name: user.name, email: user.email };
}

/** Admin: take an extra company away from a login. Their home company and login stay. */
export async function revokeClientAccess(admin: Viewer, clientId: string, userId: string) {
  assertAdmin(admin);
  const id = await resolveClientId(admin, clientId);
  const gone = await db
    .delete(clientAccess)
    .where(and(eq(clientAccess.clientId, id), eq(clientAccess.userId, userId)))
    .returning({ userId: clientAccess.userId });
  return gone.length > 0;
}
