import { cache } from "react";
import { and, asc, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { plannedStatus, plannedWork } from "@/db/schema";
import { today } from "@/lib/format";
import { assertAdmin, NotFoundError, resolveClientId, type Viewer } from "./viewer";
import { addWorkLog } from "./updates";

// "Coming up": what we have planned for a client. We write it, they read it on Work and Home.

export type PlannedStatus = (typeof plannedStatus.enumValues)[number];
export type PlannedInput = { title: string; note?: string; status?: PlannedStatus; whenLabel?: string; sort?: number };

/** What is still to come, in our order. */
export const listPlanned = cache(async function listPlanned(viewer: Viewer, clientId?: string) {
  const id = await resolveClientId(viewer, clientId);
  return db
    .select()
    .from(plannedWork)
    .where(and(eq(plannedWork.clientId, id), isNull(plannedWork.doneAt)))
    .orderBy(asc(plannedWork.status), asc(plannedWork.sort), asc(plannedWork.createdAt));
});

export async function createPlanned(viewer: Viewer, clientId: string, input: PlannedInput) {
  assertAdmin(viewer);
  const id = await resolveClientId(viewer, clientId);
  const [row] = await db.insert(plannedWork).values({ agencyId: viewer.agencyId, clientId: id, ...input }).returning();
  return row!;
}

function mine(viewer: Viewer, plannedId: string) {
  assertAdmin(viewer);
  return and(eq(plannedWork.id, plannedId), eq(plannedWork.agencyId, viewer.agencyId), isNull(plannedWork.doneAt));
}

/** Changes only the fields given. */
export async function updatePlanned(viewer: Viewer, plannedId: string, input: Partial<PlannedInput>) {
  const [row] = await db
    .update(plannedWork)
    .set({ ...input, updatedAt: new Date() })
    .where(mine(viewer, plannedId))
    .returning();
  if (!row) throw new NotFoundError();
  return row;
}

/** Finished: takes it off "Coming up" and adds it to the client's work log, which tells them. */
export async function completePlanned(viewer: Viewer, plannedId: string, log: { tag: string; doneOn?: string }) {
  const now = new Date();
  const [row] = await db.update(plannedWork).set({ doneAt: now, updatedAt: now }).where(mine(viewer, plannedId)).returning();
  if (!row) throw new NotFoundError();
  await addWorkLog(viewer, row.clientId, { title: row.title, tag: log.tag, doneOn: log.doneOn ?? today() });
  return row;
}

export async function deletePlanned(viewer: Viewer, plannedId: string) {
  const gone = await db.delete(plannedWork).where(mine(viewer, plannedId)).returning({ id: plannedWork.id });
  if (!gone.length) throw new NotFoundError();
}
