import { and, eq, ne } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { sessions, users } from "@/db/schema";
import { assertSelf } from "@/lib/data/profile";
import type { Viewer } from "@/lib/data/viewer";
import { hashPassword } from "./crypto";
import { attemptLogin, type LoginResult } from "./login";

export const newPassword = z.string().min(10, "Use a password with at least 10 characters.").max(200);

/**
 * Change your own password. The current one is checked like a sign-in, with the same limit on
 * wrong tries. Every other browser signed in to this account is signed out.
 */
export async function changePassword(viewer: Viewer, sessionId: string, input: { current: string; next: string; address: string }): Promise<LoginResult> {
  assertSelf(viewer);
  const result = await attemptLogin(viewer.email, input.current, input.address);
  if (!result.ok) return result;
  const passwordHash = await hashPassword(input.next);
  await db.transaction(async (tx) => {
    await tx.update(users).set({ passwordHash }).where(eq(users.id, viewer.userId));
    await tx.delete(sessions).where(and(eq(sessions.userId, viewer.userId), ne(sessions.id, sessionId)));
  });
  return result;
}
