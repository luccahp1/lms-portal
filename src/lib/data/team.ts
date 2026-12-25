import { cache } from "react";
import { and, asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import type { Viewer } from "./viewer";

/** First names of the people at the agency, for "Your team". Names only: no emails or ids. */
export const listTeam = cache(async function listTeam(viewer: Viewer): Promise<string[]> {
  const rows = await db
    .select({ name: users.name })
    .from(users)
    .where(and(eq(users.agencyId, viewer.agencyId), eq(users.role, "agency_admin"), eq(users.status, "active")))
    .orderBy(asc(users.createdAt));
  return rows.map((r) => r.name.split(" ")[0]!);
});

/** "Lucca", "Lucca and Evan", "Lucca, Evan and Sam". */
export function teamNames(team: string[], fallback = "us") {
  if (team.length < 2) return team[0] ?? fallback;
  return `${team.slice(0, -1).join(", ")} and ${team.at(-1)}`;
}
