import { refreshAllStats } from "@/lib/stats/refresh";
import { publishDueReports } from "@/lib/data/monthly-reports";
import { closeAllStreams } from "@/lib/live/hub";
import { runAutopay } from "@/lib/data/autopay";
import { runClientEmails } from "@/lib/data/emails";
import { runNotificationReminders } from "@/lib/data/notifications";

// Next's own SIGTERM handler waits for open connections before exiting; end the live
// streams so a restart takes a moment instead of systemd's 90 s stop timeout.
process.once("SIGTERM", closeAllStreams);
process.once("SIGINT", closeAllStreams);

// Refreshes every client's site stats hourly, so the Reports page reads a fresh stored copy
// instead of calling the client's site on each view, then publishes last month's report for
// any client still missing it (so on the 1st, or the first hour the server is up after it).
// Production only; STATS_REFRESH=off skips both, MONTHLY_REPORTS=off skips the reports.

const HOUR_MS = 60 * 60 * 1000;

if (process.env.NODE_ENV === "production" && process.env.STATS_REFRESH !== "off") {
  const run = async () => {
    await refreshAllStats().catch((err) => console.error("hourly stats refresh failed", err));
    if (process.env.MONTHLY_REPORTS !== "off") {
      await publishDueReports().catch((err) => console.error("monthly reports failed", err));
    }
  };
  setTimeout(() => void run(), 30_000);
  setInterval(() => void run(), HOUR_MS);
}

// Autopay charges each invoice the day before it is due (docs/autopay.md). Hourly, so a server that
// was off on the 15th catches up; every charge is made once however often this runs. AUTOPAY=off skips it;
// below that, runAutopay charges only for agencies with the "autopay" switch on (LMS Dash, Automations).
if (process.env.NODE_ENV === "production" && process.env.AUTOPAY !== "off") {
  const charge = () =>
    runAutopay()
      .then((r) => r.charged.length && console.log(`autopay: ${r.charged.map((c) => `${c.invoice} ${c.outcome}`).join(", ")}`))
      .catch((err) => console.error("autopay run failed", err));
  setTimeout(charge, 60_000);
  setInterval(charge, HOUR_MS);
}

// Client emails (docs/client-emails.md): the month's invoice, the 3-days-before reminder and the
// monthly report, from 8 am Toronto time. Every email is sent once however often this runs. Needs
// SMTP_HOST; CLIENT_EMAILS=off skips it. Below that, each email goes only while its Automations switch
// and the main one are on (LMS Dash). "New in your portal" emails never go from here.
if (process.env.NODE_ENV === "production" && process.env.CLIENT_EMAILS !== "off") {
  const mail = () =>
    runClientEmails()
      .then((r) => r.forEach((s) => console.log(`client email ${s.kind} ${s.key} for ${s.client}: ${s.outcome}${s.error ? ` (${s.error})` : ""}`)))
      .catch((err) => console.error("client emails failed", err));
  setTimeout(mail, 120_000);
  setInterval(mail, HOUR_MS);
}

// Bell reminders (docs/notifications.md): an invoice due within three days or past due, a to-do due
// tomorrow. In the portal only, never emailed, so the email switches don't hold them. Each happens once.
// NOTIFICATION_REMINDERS=off skips it.
if (process.env.NODE_ENV === "production" && process.env.NOTIFICATION_REMINDERS !== "off") {
  const remind = () =>
    runNotificationReminders()
      .then((n) => n && console.log(`notification reminders: ${n} added`))
      .catch((err) => console.error("notification reminders failed", err));
  setTimeout(remind, 90_000);
  setInterval(remind, HOUR_MS);
}
