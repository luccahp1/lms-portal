import type { StatRow } from "@/db/schema";
import { summarise } from "@/lib/reports";
import { TIME_ZONE } from "@/lib/format";

// The words and numbers on the client's Home. Pure functions, no db.

function addDays(day: string, n: number) {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** "Good morning" by the clock where the agency and its clients are. */
export function greeting(at = new Date()) {
  const hour = Number(at.toLocaleString("en-CA", { hour: "numeric", hourCycle: "h23", timeZone: TIME_ZONE }));
  return hour < 5 || hour >= 17 ? "Good evening" : hour < 12 ? "Good morning" : "Good afternoon";
}

/** The last 30 days against the 30 before. `prev` is null until we have counted for 60 days. */
export function lastThirty(stats: { rows: StatRow[]; since: string | null }, today: string) {
  const start = addDays(today, -29);
  const cur = summarise(stats.rows, { start, end: today });
  const counted = Boolean(stats.since && stats.since <= addDays(today, -59));
  const prev = counted ? summarise(stats.rows, { start: addDays(today, -59), end: addDays(today, -30) }) : null;
  return { start, cur, prev };
}

/** "9 more than the month before", or null when there is nothing to compare with. */
export function versusBefore(cur: number, prev: number | null | undefined) {
  if (prev === null || prev === undefined) return null;
  if (cur === prev) return "the same as the month before";
  return `${Math.abs(cur - prev).toLocaleString("en-CA")} ${cur > prev ? "more" : "fewer"} than the month before`;
}
