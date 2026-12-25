// Portal pages that moved when the portal was redesigned. Clients have the old addresses in
// emails and bookmarks, and the notifications table stores them, so they keep working: next.config.ts
// turns this list into redirects, and the bell uses currentHref() to go straight to the new place.
// Only the exact address moves: /portal/requests/new and /portal/requests/<id> are still pages.
export const OLD_URLS: { from: string; to: string }[] = [
  { from: "/portal/reports", to: "/portal/results" },
  { from: "/portal/rankings", to: "/portal/results?tab=rankings" },
  { from: "/portal/requests", to: "/portal/work?tab=requests" },
  { from: "/portal/todos", to: "/portal#needs-you" },
  { from: "/portal/brand", to: "/portal/files#brand" },
];

/** Where a stored portal link leads today. Keeps its ?query, and its #anchor unless the page brings its own. */
export function currentHref(href: string): string {
  const [, path = "", query = "", hash = ""] = /^([^?#]*)(?:\?([^#]*))?(?:#(.*))?$/.exec(href) ?? [];
  const moved = OLD_URLS.find((u) => u.from === path);
  if (!moved) return href;
  const to = new URL(moved.to, "http://portal");
  for (const [k, v] of new URLSearchParams(query)) if (!to.searchParams.has(k)) to.searchParams.set(k, v);
  if (hash && !to.hash) to.hash = hash;
  return to.pathname + to.search + to.hash;
}
