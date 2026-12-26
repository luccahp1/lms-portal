import { cache } from "react";
import { and, asc, eq, gt, isNull, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { messageReads, messages, users } from "@/db/schema";
import { resolveClientId, type Viewer } from "./viewer";
import { notifyDashActivity } from "@/lib/webhook";
import { notifyClient } from "./notifications";

export async function listMessages(viewer: Viewer, clientId?: string) {
  const id = await resolveClientId(viewer, clientId);
  return db
    .select({
      id: messages.id,
      body: messages.body,
      createdAt: messages.createdAt,
      authorId: messages.authorId,
      authorName: users.name,
      authorRole: users.role,
    })
    .from(messages)
    .leftJoin(users, eq(users.id, messages.authorId))
    .where(eq(messages.clientId, id))
    .orderBy(asc(messages.createdAt));
}

export async function sendMessage(viewer: Viewer, body: string, clientId?: string) {
  const id = await resolveClientId(viewer, clientId);
  await db.insert(messages).values({ agencyId: viewer.agencyId, clientId: id, authorId: viewer.userId, body });
  if (viewer.role === "client") notifyDashActivity("message.created", id, { by: viewer.name });
  else await notifyClient(id, { kind: "message", title: `New message from ${viewer.name}`, body, href: "/portal/messages" });
}

/** How many messages from the agency this person has not read yet in the open company. */
export const countUnreadMessages = cache(async function countUnreadMessages(viewer: Viewer) {
  const id = await resolveClientId(viewer);
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(messages)
    .innerJoin(users, and(eq(users.id, messages.authorId), eq(users.role, "agency_admin")))
    .leftJoin(messageReads, and(eq(messageReads.clientId, messages.clientId), eq(messageReads.userId, viewer.userId)))
    .where(and(eq(messages.clientId, id), or(isNull(messageReads.seenAt), gt(messages.createdAt, messageReads.seenAt))));
  return row?.n ?? 0;
});

/** This person has the thread open. An admin previewing never marks a client's messages read. */
export async function markMessagesSeen(viewer: Viewer) {
  const id = await resolveClientId(viewer);
  if (viewer.previewBy || viewer.role !== "client") return;
  // The database's clock, which also stamps the messages: ours is coarser, and could fall just before the last one.
  const seenAt = sql`now()`;
  await db
    .insert(messageReads)
    .values({ userId: viewer.userId, clientId: id, seenAt })
    .onConflictDoUpdate({ target: [messageReads.userId, messageReads.clientId], set: { seenAt } });
}
