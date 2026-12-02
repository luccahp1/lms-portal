import type { StatRow } from "@/db/schema";
import { change, CHANNEL_LABEL, pageName, reportPeriods, shiftMonth, summarise } from "@/lib/reports";
import { formatMonthKey } from "@/lib/format";

// The monthly report a client gets on the 1st: last month's numbers frozen into one
// snapshot, plus a few plain sentences that say what they mean. Pure functions, no db.
// src/lib/data/monthly-reports.ts stores it; the Overview and Reports pages show it.

export type Ranking = { keyword: string; history: { month: string; position: number }[] };
export type AiQuestion = { answers: { month: string; engine: string; result: string }[] };
export type WorkItem = { title: string; tag: string; doneOn: string };

export type ReportSnapshot = {
  month: string;
  /** False when the site's counts weren't connected for that month. */
  tracked: boolean;
  visits: number;
  views: number;
  leads: number;
  calls: number;
  quotes: number;
  emails: number;
  directions: number;
  /** The month before, for the comparisons. Null when counting started this month. */
  prev: { visits: number; views: number; leads: number; calls: number; quotes: number } | null;
  topPages: { name: string; n: number }[];
  channels: { key: string; label: string; visits: number }[];
  rankings: { tracked: number; top3: number; pageOne: number; up: number; best: { keyword: string; position: number }[] };
  ai: { named: number; total: number } | null;
  work: WorkItem[];
  highlights: string[];
};

const CHANNEL_PHRASE: Record<string, string> = {
  direct: "typed in your address or came back from a bookmark",
  search: "found you on Google or another search engine",
  social: "came from social media",
  ai: "came from AI assistants like ChatGPT",
  email: "came from an email",
  other: "came from links on other websites",
};

function plural(n: number, one: string, many = `${one}s`) {
  return `${n.toLocaleString("en-CA")} ${n === 1 ? one : many}`;
}

function lastDayOf(month: string) {
  const d = new Date(`${shiftMonth(month, 1)}-01T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

export function buildSnapshot(input: {
  month: string;
  stats: { connected: boolean; since: string | null; rows: StatRow[] };
  rankings: Ranking[];
  ai: AiQuestion[];
  work: WorkItem[];
}): ReportSnapshot {
  const { month, stats } = input;
  const end = lastDayOf(month);
  const { current, previous } = reportPeriods(month, end);
  const tracked = stats.connected && Boolean(stats.since && stats.since <= end);
  const cur = summarise(stats.rows, current);
  const hasPrev = tracked && Boolean(stats.since && stats.since <= previous.end);
  const before = summarise(stats.rows, previous);

  const prevMonth = shiftMonth(month, -1);
  const ranks = input.rankings.map((k) => {
    const pos = k.history.find((h) => h.month === month)?.position;
    const was = k.history.find((h) => h.month === prevMonth)?.position;
    return { keyword: k.keyword, pos, up: pos !== undefined && was !== undefined && (pos || 99) < (was || 99) };
  });
  const found = ranks.filter((r) => r.pos) as { keyword: string; pos: number; up: boolean }[];

  const aiChecks = input.ai.flatMap((q) => q.answers.filter((a) => a.month === month));
  const work = input.work.filter((w) => w.doneOn.slice(0, 7) === month).sort((a, b) => a.doneOn.localeCompare(b.doneOn));

  const snap: ReportSnapshot = {
    month,
    tracked,
    visits: cur.visits,
    views: cur.views,
    leads: cur.leads,
    calls: cur.calls,
    quotes: cur.quotes,
    emails: cur.emails,
    directions: cur.directions,
    prev: hasPrev ? { visits: before.visits, views: before.views, leads: before.leads, calls: before.calls, quotes: before.quotes } : null,
    topPages: cur.pages.slice(0, 5).map((p) => ({ name: pageName(p.name), n: p.n })),
    channels: cur.channels.map((c) => ({ key: c.key, label: CHANNEL_LABEL[c.key] ?? c.label, visits: c.visits })),
    rankings: {
      tracked: ranks.filter((r) => r.pos !== undefined).length,
      top3: found.filter((r) => r.pos <= 3).length,
      pageOne: found.filter((r) => r.pos <= 10).length,
      up: ranks.filter((r) => r.up).length,
      best: found.sort((a, b) => a.pos - b.pos).slice(0, 5).map((r) => ({ keyword: r.keyword, position: r.pos })),
    },
    ai: aiChecks.length ? { named: aiChecks.filter((a) => a.result !== "no").length, total: aiChecks.length } : null,
    work: work.map((w) => ({ title: w.title, tag: w.tag, doneOn: w.doneOn })),
    highlights: [],
  };
  snap.highlights = highlights(snap);
  return snap;
}

/** Three to six short sentences a client reads first. Facts only, no spin. */
export function highlights(s: ReportSnapshot): string[] {
  const out: string[] = [];
  const lastName = formatMonthKey(shiftMonth(s.month, -1)).replace(/ \d{4}$/, "");
  if (s.tracked) {
    const pct = s.prev ? change(s.visits, s.prev.visits) : null;
    const vs =
      pct === null || !s.prev || s.prev.visits < 5
        ? ""
        : pct === 0
          ? `, the same as ${lastName}`
          : `, ${Math.abs(pct)}% ${pct > 0 ? "more" : "fewer"} than ${lastName}`;
    out.push(`${plural(s.visits, "visit")} to your website${vs}.`);
    if (s.leads) {
      const parts = [
        s.calls && plural(s.calls, "phone call"),
        s.quotes && plural(s.quotes, "quote request"),
        s.emails && plural(s.emails, "email"),
      ].filter(Boolean) as string[];
      const list = parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}` : parts[0];
      out.push(`Your website brought in ${plural(s.leads, "lead")}: ${list}.`);
    } else {
      out.push("No calls or quote requests came through the website this month.");
    }
    const top = s.channels[0];
    if (top && s.visits) out.push(`Most visitors (${Math.round((100 * top.visits) / s.visits)}%) ${CHANNEL_PHRASE[top.key] ?? `came from ${top.label.toLowerCase()}`}.`);
  }
  if (s.rankings.tracked) {
    const best = s.rankings.best[0];
    if (best && best.position <= 3) {
      out.push(`You're #${best.position} on Google for "${best.keyword}"${s.rankings.top3 > 1 ? `, and in the top 3 for ${s.rankings.top3 - 1} more` : ""}.`);
    } else {
      out.push(`${s.rankings.pageOne} of ${s.rankings.tracked} tracked searches show you on Google's first page.`);
    }
    if (s.rankings.up) out.push(`${plural(s.rankings.up, "search", "searches")} moved up since ${lastName}.`);
  }
  if (s.ai) out.push(`AI assistants like ChatGPT named you in ${s.ai.named} of ${s.ai.total} answers we checked.`);
  if (s.work.length) out.push(`We made ${plural(s.work.length, "update")} to your site and listings.`);
  return out;
}

/** The month whose report is due on `today` (YYYY-MM-DD): the one that just ended. */
export function dueReportMonth(today: string) {
  return shiftMonth(today.slice(0, 7), -1);
}
