import { refreshAllStats } from "@/lib/stats/refresh";
import { closeAllStreams } from "@/lib/live/hub";
import { runAutopay } from "@/lib/data/autopay";

// Next's own SIGTERM handler waits for open connections before exiting; end the live
// streams so a restart takes a moment instead of systemd's 90 s stop timeout.
process.once("SIGTERM", closeAllStreams);
process.once("SIGINT", closeAllStreams);

// Refreshes every client's site stats hourly, so the Reports page reads a fresh stored copy
// instead of calling the client's site on each view. Production only; STATS_REFRESH=off skips it.

const HOUR_MS = 60 * 60 * 1000;

if (process.env.NODE_ENV === "production" && process.env.STATS_REFRESH !== "off") {
  const run = () => refreshAllStats().catch((err) => console.error("hourly stats refresh failed", err));
  setTimeout(run, 30_000);
  setInterval(run, HOUR_MS);
}

// Autopay charges each invoice the day before it is due (docs/autopay.md). Hourly, so a server that
// was off on the 15th catches up; every charge is made once however often this runs. AUTOPAY=off skips it.
if (process.env.NODE_ENV === "production" && process.env.AUTOPAY !== "off") {
  const charge = () =>
    runAutopay()
      .then((r) => r.charged.length && console.log(`autopay: ${r.charged.map((c) => `${c.invoice} ${c.outcome}`).join(", ")}`))
      .catch((err) => console.error("autopay run failed", err));
  setTimeout(charge, 60_000);
  setInterval(charge, HOUR_MS);
}
