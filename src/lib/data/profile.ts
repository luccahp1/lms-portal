import { cache } from "react";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { ForbiddenError, type Viewer } from "./viewer";

// Settings that belong to the person, not the company: they follow the login everywhere.

/** Changing these is for the person themselves: not an admin, and not a "View as client" preview. */
export function assertSelf(viewer: Viewer) {
  if (viewer.role !== "client" || viewer.status !== "active" || viewer.previewBy) throw new ForbiddenError();
}

/** Whether this person opens the portal in Simple view. A preview shows what they see. */
export const getSimpleView = cache(async function getSimpleView(viewer: Viewer) {
  const [row] = await db.select({ on: users.simpleView }).from(users).where(eq(users.id, viewer.userId));
  return row?.on ?? false;
});

export async function setSimpleView(viewer: Viewer, on: boolean) {
  assertSelf(viewer);
  await db.update(users).set({ simpleView: on }).where(eq(users.id, viewer.userId));
}
