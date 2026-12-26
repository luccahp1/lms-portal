// Google positions as listRankings returns them: 0 means not found in the top 30.

export function positionText(position: number | null | undefined) {
  if (position === undefined) return "—";
  if (position === null || position === 0 || position > 30) return "Not in top 30";
  return `#${position}`;
}

type Tracked = { keyword: string; history: { month: string; position: number }[] };

/** Where each tracked search stands in the latest month we checked, best first, against the month before. */
export function latestPositions(rankings: Tracked[]) {
  const months = [...new Set(rankings.flatMap((k) => k.history.map((h) => h.month)))].sort();
  const month = months.at(-1) ?? null;
  const before = months.at(-2) ?? null;
  const at = (k: Tracked, m: string | null) => k.history.find((h) => h.month === m)?.position;
  const rows = rankings
    .map((k) => ({ keyword: k.keyword, now: at(k, month) ?? 0, prev: at(k, before), history: k.history }))
    .sort((a, b) => (a.now || 99) - (b.now || 99));
  return { month, before, rows, onPageOne: rows.filter((r) => r.now > 0 && r.now <= 10).length };
}

/** "↑ 3", "same", "new": how a search moved since the month before. */
export function movement(now: number, prev: number | undefined): { text: string; label: string; dir: "up" | "down" | "flat" } {
  if (!now) return prev ? { text: "↓ out", label: "dropped out of the top 30", dir: "down" } : { text: "–", label: "not found yet", dir: "flat" };
  if (!prev) return { text: "new", label: "new in the top 30", dir: "up" };
  const d = prev - now;
  if (!d) return { text: "same", label: "no change", dir: "flat" };
  return d > 0 ? { text: `↑ ${d}`, label: `up ${d}`, dir: "up" } : { text: `↓ ${-d}`, label: `down ${-d}`, dir: "down" };
}
