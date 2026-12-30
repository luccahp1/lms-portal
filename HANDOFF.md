# Handoff

## 2026-12-30: Website quote requests reach our inbox

`send_team_email` (`src/lib/data/document-emails.ts`) sends a plain note to hello@ and nowhere else: the
recipient is fixed in code, the caller only gives a subject, a message and who Reply goes to. LMS Dash
calls it for every quote form request (lms-dash docs/website-leads.md). Deploy this before Dash; until then
Dash saves the lead and logs that the email failed. No migration. Tests: `tests/document-emails.test.ts`.

## 2026-12-26: Portal v2 (deployed 63db383, 17:48 UTC; backups *.20261226-174703.pre-portal-v2)

Brief: `design/portal-v2-brief.md`. Approved design: `design/portal-v2.dc.html`. What each part covers:

1. **Shell and menu.** New sidebar groups with counts, account chip opens Settings, old addresses
   redirect (`/portal/reports`, `/rankings`, `/requests`, `/todos`, `/brand`) and keep `?month=` and `#anchors`.
2. **Needs you.** `listNeedsYou` merges open to-dos, requests in review and files to approve. Undo is a
   reverse action that only works for a short time, for the person who did it.
3. **Home.** Greeting, Needs you, 30-day website numbers, chart with work markers, "What this means"
   (`home_summary`, written by us), rankings, billing, what we did, coming up.
4. **Simple view.** `users.simple_view`, per login.
5. **Results.** Monthly report, rankings and AI answers in one page with tabs; one-page print.
6. **Work.** `planned_work` table with MCP tools; tabs Coming up, What we did, Requests.
7. **Messages and Files.** Bubbles and composer; approvals, brand kit and all files on one page.
8. **Billing.** Paying stays on top and works as before; three numbers, invoice table, printable invoice.
9. **Settings.** Company details, people, email switches per person, display and password.

The version before it is tagged `pre-portal-v2` (6d44579). To go back: restore
`current.20261226-174703.pre-portal-v2` over `current` and restart; the new tables are harmless.

Checked: typecheck, lint, 261 tests and build; every page as View as client in light and dark, on
desktop and phone, with reduced motion and in print; the Stripe forms against a local stand-in. Live:
every client page opened read-only for two real clients.

LMS Dash has the editor for planned work and the home summary (a client's Monthly reports page) and bell
lines for `client.updated` and `file.reopened`, live since 2026-12-26 (Dash 607e4c4).

Left:
- Planned work is filled in for the two active clients (2026-12-26), and a home summary for the one with
  website numbers. That summary names December leads, so replace it in early January.
- A client's phone and billing email (Settings) can only be set by the client: no MCP tool or admin form does it.
- The rest of the list is in ROADMAP.md, under Portal v2.

Migrations only add columns and tables. No client email is sent by any of this.
The old `emails.test.ts` autopay failure is fixed: the send log used the real clock while the test
pretended it was December 13.

## 2026-12-21: First Pour, the cafe design (deployed 2026-12-22, 6d44579; backups *.20261222-225221.pre-cafe)

An eleventh site design, slug `cafe` (`src/templates/cafe.ts`): looping video hero, six pages in one
document switched by the address hash, an order ticket, a catering estimate and live opening hours.
It is an original design; the pictures and clips are our own renders (`scripts/cafe-scene`, served from
`public/template-media`). Supper is now described as restaurants, bistros and bars. The review frame
sends `/template-media/*` on to the public files. lms-dash lists the design
too. Checks: typecheck, lint, build, and all tests except the old emails.test.ts autopay failure.
The job form and the address, hours and prices are samples to replace for each client.


## 2026-12-17: formatted document emails and signatures (deployed 0a5f1bf, 19:58 UTC; backups *.20261217-195707.pre-sig)

`send_document_email` takes optional `html` (Dash's editor: font, size, bold, italic, underline,
checked by parseRich) and `signature` ({name, role, phone}, drawn by layout.ts signatureHtml).
rich.ts gained `FONTS` (six mail-safe families) and span `font`, which the Automations wording
also accepts. Deploy before lms-dash. Tests: 225 pass; the old emails.test.ts autopay failure remains.

## 2026-12-17: send estimates and invoices from Dash (deployed f0def70, 19:24 UTC)

New MCP tool `send_document_email` (src/lib/data/document-emails.ts): LMS Dash's Send button hands it
the approved To/CC/subject/message and the PDF, and it goes out from hello@ over the existing Gmail
SMTP login. `sendMail` now takes `cc` and `attachments`. docs/client-emails.md has the details.
Checked end to end on a local copy (portal dev + mail catcher + Dash): the email arrived from hello@
with the CC, the edited text and the PDF. Deployed with lms-dash 8896ad0. Backups
`/srv/backups/lms-portal/*.20261217-192345.pre-send`. Live check from the Dash server: a call with a
non-PDF attachment came back "The attachment is not a PDF." (tool reachable, nothing sent).
- Already failing on main before this change: tests/emails.test.ts "autopay: the billing email and
  the reminder say it's paid automatically" (the 2026-12-13 reminder never goes). Not looked into.

## 2026-12-17: clients can find their intake answers again (deployed 38bceb0, 19:05 UTC; f59fa06 after it is not deployed)

"Your project" (`/portal/project`, the design pick and the about-your-business answers) is now in
the portal sidebar for every client, and the first two steps on the Overview's project card link to
it. Before this the only way in was the card's button while those steps were open, so a client who
had sent their answers, or whose site was live, had no way back to change them. A signed-in client
who has sent answers now lands on the answers, not the "that is everything" card. A client whose
pick is `custom` no longer sees the ten-template gallery on the start link or in the portal (a click
there would have swapped the custom build for a template); they get a short "built for you" note,
and the card's "Mark up my design" link is hidden for them. The `emails.test.ts` autopay test still
fails on main, unrelated.

## 2026-12-15: one login, more than one company

Renato owns Maple Rental and London Transport Solutions. His one login (office@maplerental.ca)
now opens both: the account chip top right is a company menu. Maple stays the company he lands on.
`client_access` table and `sessions.active_client_id` (migration 0020); details in
docs/multiple-companies.md. Admin: client Settings, "Same owner as another client". MCP:
`share_client_login`, and `remove_client_user` takes `clientId` to take away just one company.
**Deployed 2026-12-15 21:33** (be1e378, also brought 0019 late fees up). Backups
`/srv/backups/lms-portal/*.20261215-213117.pre-companies`. Renato's login has LTS (one
`client_access` row). `clients.late_fees` came up as true for everyone: Maple went off on Dash's
`sync_payments` (checked 2026-12-16: `late_fees = false`). Reconnect the `lms-portal` MCP (`/mcp`) to see `share_client_login`.
Pre-existing, not from this: `tests/emails.test.ts` "autopay: the billing email and the reminder
say it's paid automatically" fails on main too (date dependent, needs a look).

## 2026-12-15: late fees can be turned off per client

`clients.late_fees` (migration 0019, default true). LMS Dash sends it with `sync_payments`
(`lateFees`, optional: left out keeps it as is). Off hides the "more than 30 days past due,
interest of 2% a month" notice on the client's Billing page; overdue amounts still show, and the
general FAQ wording (the agreement's terms) is unchanged. Off for Maple Rental.

## 2026-12-14: "custom" design pick

`save_intake` (team only) accepts `templateSlug: "custom"`: a site we built for the client instead
of one of the ten designs (`CUSTOM_DESIGN` in `src/lib/templates.ts`, shown as "Built for you" via
`designName()`). The start link and the client's own portal still only take the ten. LMS Dash shows
the built site (the review source) on the client's Onboarding page. London Transport Solutions is
set to it. Test: tests/intake.test.ts. `tests/emails.test.ts` "autopay: the billing email..." already
failed on main before this change.

## 2026-12-09: Client emails turned on

`CLIENT_EMAILS=off` removed from `/srv/apps/lms-portal/.env` (backup
`/srv/backups/lms-portal/env.20261209-214331.pre-client-emails.bak`) and `lms-portal` restarted.
Automations switches on: `client_emails`, `billing`, `due_soon`, `autopay_failed`, `report`. The
`autopay` switch stays off: the live Stripe key still can't read Customers (see the 2026-12-04 entry).
Maple's December invoice LMS-0006 was marked sent in Dash, then `send_due_client_emails` sent
Maple's December billing email ($665: LMS-0002 $250 and LMS-0004 $50 past due, LMS-0006 $365 due
Dec 16) and the November report email to office@maplerental.ca. To hold everything again, put
`CLIENT_EMAILS=off` back in `.env` and restart.

## 2026-12-08: Notifications bell for clients

Every client has a bell top right in the portal (docs/notifications.md). It glows with a count when
something new came in and stops once opened; each item opens the page it is about (Billing's Pay row
for an invoice, Messages, the request, Files, To-dos, the month's report).

- **Migration 0018**: `notifications` (per client, `key` unique per client so reminders and payments
  happen once, on the live-notify trigger) and `users.notifications_seen_at` (each person's mark).
- Made by `notifyClient` from the data functions: invoices sent, changed or paid; payments from Dash
  and Stripe (same key, so one notice); monthly price and plan changes; autopay on, off, failed;
  our messages, replies and request moves; website change notes done; files and approvals; new
  to-dos; monthly reports and notes; work log; portal announcements.
- **Hourly reminders** (`runNotificationReminders`): due within 3 days, past due, autopay will pay,
  to-do due tomorrow. In-app only, not held by the email switches. `NOTIFICATION_REMINDERS=off` stops it.
- `tell` (online-pay.ts) and autopay's `changed` are now async and awaited at every call site.
- Webhook to Dash carries `actor` and `by` on request events (and `by` on messages, files, to-dos),
  so Dash's team bell logs only what the client did.
- MCP: `list_client_notifications`, `notify_client` (client-visible: confirm wording with Lucca).
- Kit (synced from Dash): `.k-bell`, `.k-ntf`, the anchor flash. KitCard takes an `id`.
- Checks: typecheck, lint (the one old warning), 215 tests against embedded Postgres 16 (8 new in
  tests/notifications.test.ts), production build. End to end on a local dev server: events made
  through the real data functions lit the bell live, opening it stopped the glow and saved the seen
  mark, a new message lit it again with only that one marked new, invoice reminder opened Billing
  with the LMS-0042 row flashed, message and request items opened their pages, phone layout checked,
  a client message reached Dash's bell through the webhook. No console errors.

## 2026-12-04: Automations switches and editable email wording (deployed 2026-12-08, b8af805)

**Deployed 2026-12-08** after LMS Dash's Automations tab went live without it and returned 502
(the portal had no `automation_status`). Migration 0017 applied; `automation_settings` and
`email_templates` are empty, so every switch is off and every email uses the default wording.
`CLIENT_EMAILS=off` is still in `.env`. There is no `AUTOPAY=off` line in `.env`: charging is held
only by the Autopay switch, which is off. Backups:
`/srv/backups/lms-portal/*.20261208-233913.pre-automations` (src tgz, current, env, db dump); the
old tree is in `src.old`. Rollback: restore `current` and the dump, restart `lms-portal`.

LMS Dash's new Automations tab switches each automatic client email and autopay charging on or off,
and edits what every email says. Both live here, because the hourly job reads them; Dash goes
through MCP. Details: docs/client-emails.md (Switches, Editing the wording) and docs/autopay.md.

- **Migration 0017**: `automation_settings` (agency, key, on, who, when) and `email_templates`
  (agency, kind, copy jsonb, who, when). No row means off, and no row means the default wording, so
  deploying this changes nothing: every switch starts off.
- **Gates**: `runClientEmails` drops every email whose own switch or the main `client_emails`
  switch is off. `runAutopay` charges only for agencies with `autopay` on. `CLIENT_EMAILS=off` and
  `AUTOPAY=off` in `.env` stay above the switches as hard stops.
- **Wording**: field-based copy per kind in `src/lib/email/copy.ts`; the defaults reproduce the old
  wording exactly (every existing email test passes unchanged). Rich text is sanitized to a small
  allowlist by `src/lib/email/rich.ts` and drawn with inline styles in `layout.ts`. Unknown
  placeholders refuse the save. Planning is now per client inside a try, so one client's bad data
  or missing placeholder no longer stops everyone else's emails.
- **MCP**: `automation_status`, `set_automation`, `list_email_templates`, `get_email_template`,
  `save_email_template`, `reset_email_template`, `preview_email_template`, `send_test_email`
  (hello@ only), `save_email_draft` (hello@'s Drafts). Tests and drafts never touch `email_sends`.
  The IMAP draft code moved from `scripts/email-samples.ts` to `src/lib/email/drafts.ts`.
- **Checks**: typecheck, lint, full suite against embedded Postgres 16, production build. End to
  end against a local dev server with SMTP pointed at `scripts/mail-catcher.ts`: switches, the
  confirm before turning one on, editing with chips and formatting, preview with the demo client,
  save, bad placeholder refused, reset, and "Send me a test" (one email, To hello@ only,
  `email_sends` still empty). No real email was sent.
- **Deploy**: waits for Lucca's OK. Same steps as the entry below (back up, `git archive
  origin/main`, `npm ci`, `npm run build`, `npm run db:migrate`, restart). After deploy, every switch
  shows off; the `.env` lines stay as they are until Lucca decides.
- **Open question for Lucca**: the monthly report page's intro and headings are not editable yet
  (docs/client-emails.md, end of Editing the wording, says what it would take).

## 2026-12-04: Client emails and autopay deployed, emails held

**Deployed b734de1** (this brings autopay, 0014, and client emails, 0016) and LMS Dash b30af7d (the
autopay discount line). `CLIENT_EMAILS=off` is in the server `.env`, so the hourly job sends
nothing: Lucca wants to look at the drafts first. `email_sends` is empty. Backups:
`/srv/backups/lms-portal/*.20261204-222219.pre-emails` (src tgz, current, env, db dump); the old
tree is at `/srv/apps/lms-portal/src.old`. Rollback: restore `current` and the db dump, restart.
The server's `src/` is no longer a copy of a git checkout's working tree: it is `git archive
origin/main` unpacked, with `node_modules` carried over.

- **Drafts**: `npx tsx --env-file=.env scripts/email-samples.ts --drafts` (in `src/` on the server)
  saved 8 drafts in hello@'s Gmail: the real one that would go now (Maple's November report, to
  office@maplerental.ca) and a sample of every kind. Drafts are addressed to hello@, not the client.
- **To start sending**: remove `CLIENT_EMAILS=off` from `/srv/apps/lms-portal/.env` and restart
  `lms-portal`. The first run after 8 am sends Maple's November report.
- **Autopay is not ready for a client to use**: the live restricted key can't read Customers (and
  can't read webhook endpoints, so the events couldn't be checked). Before a client sets autopay up,
  give the key write on Customers and PaymentMethods and add the events in docs/autopay.md, Setup.

## 2026-12-02: Client emails

Clients now get emails from hello@londonmarketingsolutions.ca. Everything is in
docs/client-emails.md (rules, why the portal sends and not Dash, setup).

- **Scheduled, from 8 am Toronto time** (hourly job, `runClientEmails` in `src/lib/data/emails.ts`):
  the month's invoice once a sent invoice dated this month exists (Dash's monthly invoice is a
  draft until someone sends it); a reminder 3 days before an invoice is due if anything is left on
  it and no online payment for it is on its way; the monthly report with its highlights, then
  `emailed_at`. **Autopay**: the reminder becomes "Autopay will pay invoice X on Dec 15" (same rule
  as `runAutopay`, confirmed with the autopay session). A failed automatic charge gets its own
  email ("Autopay couldn't pay invoice X", Stripe's reason, Pay now), found by the hourly job from
  failed `auto_invoice` rows, so autopay.ts is unchanged.
- **Announcements** only through MCP `announce_portal_update` (preview by default, `testTo`, then
  `send: true` after Lucca's yes). They link to the new https://londonmarketingsolutions.ca/updates.html
  (lms-website b15e518, patch notes v1.0 to v1.7 from this file's history; v1.8 is written and
  commented out until this deploys). `set_client_update_emails` turns them off per client.
- **Never twice**: `email_sends` (migration 0016), one row per (client, kind, key) inserted before
  sending; failed sends retried up to 3 times; a crash mid-send is never retried.
  `clients.update_emails` (default on). MCP also: `client_email_status`, `check_mail_login`,
  `send_due_client_emails`.
- **Sending**: nodemailer to smtp.gmail.com:465 as hello@ (the domain is on Google Workspace; DKIM
  and SPF are already published). `SMTP_HOST` empty = nothing sent. `scripts/mail-catcher.ts` is a
  local fake SMTP server (tests use it); `scripts/email-samples.ts` sends one of each email to one
  address. New dep: `nodemailer`.
- Checks: typecheck, lint (the one old warning), full suite against embedded Postgres 16
  (`tests/emails.test.ts`: 20 tests, fake SMTP), production build. All seven emails rendered through
  the catcher and checked at 700 and 375 px. The production build (standalone `server.js`, seeded
  local DB) sent the demo client's December billing email from its hourly job to the catcher.
  No real email was sent.

**Setup done 2026-12-04** (docs/client-emails.md, Setup): app password for hello@, `SMTP_*` in the
server `.env` (backup `/srv/backups/lms-portal/env.20261204-220913.pre-smtp.bak`), Gmail login
checked without sending, DMARC `p=none` published. The running build predates the emails, so the
settings do nothing until the deploy (migration 0016), which waits for Lucca's OK. Main also carries autopay, which the reports deploy left
out as not ready, so this goes live together with autopay once its go-live steps (below) are done.

**What goes out on the first run after deploy** (checked on production 2026-12-02): Maple's November
report email (published 21:23 UTC today, `emailed_at` empty). Maple's December invoice LMS-0006 is
a draft; once it's sent in Dash, Maple gets the billing email listing LMS-0002 ($250 left, past
due), LMS-0004 ($50, past due) and LMS-0006 ($365, due Dec 16), then the reminder on Dec 13 if
LMS-0006 is still unpaid. To see it before anything goes: start with `CLIENT_EMAILS=off`, run
`client_email_status` (dueNow), then remove the line and restart.

## 2026-12-02: Monthly reports publish themselves on the 1st

**Deployed 2026-12-02 21:23 UTC** as 3faee54 + this change only (autopay a7c38c0 left out: not ready
to go live). 0015 applied; the first run published Maple's November report. Backups:
`/srv/backups/lms-portal/*.20261202-212208.pre-reports`. Rollback: `rm -rf current && cp -a
/srv/backups/lms-portal/current.20261202-212208.pre-reports current`, restart `lms-portal`. The
server's `src/` is that tree, not main: the next deploy of main brings autopay with it.

Checked first: nothing sent a report on the 1st. There was no job anywhere (no timer on
luccaserver, nothing in the portal or Dash), and Maple's only update was the Nov 16 note.

- **`monthly_reports`** (migration 0015, on the live-notify trigger): one frozen snapshot per
  client per month (`src/lib/monthly-report.ts`): visits, views, leads, calls, quotes, emails,
  directions, the month before, top pages, sources, rankings (top 3, page one, moved up, best),
  AI answers, that month's work log, and 3 to 7 plain-English highlights. `emailed_at` is left
  for the client email job to fill.
- **Publishing**: the hourly job in `src/instrumentation-node.ts` refreshes stats, then
  `publishDueReports()` publishes last month's report for every client with site counts or tracked
  searches that doesn't have one yet. So it goes out in the first hour of the 1st, or the first
  hour the server is up after it; never twice. If the client's site can't be reached on the 1st it
  waits for the next hour; from the 2nd on it uses the last stored counts. `MONTHLY_REPORTS=off`
  turns it off. Logs: `journalctl -u lms-portal | grep "monthly report"`.
- **MCP**: `monthly_report_status` (is last month out for everyone), `list_monthly_reports`,
  `publish_monthly_report { clientId, month, replace }` (rebuild after fixing rankings or the log).
- **Client side**: Overview gets a "Your November report" card at the top (highlights, four
  numbers, New for a week, Read the full report). Reports moved to the kit look: the short version,
  website tiles and a visits + leads chart, how people got in touch, sources, top pages, rankings
  gauge and moves, AI answer rings, what we did this month, the monthly note, and Save as PDF
  (print styles in `globals.css`). `features/Results.tsx` is down to `positionText`.
- Checks: typecheck, lint (the one old warning), 160 tests (6 new in
  `tests/monthly-reports.test.ts`), seeded local portal at 1440 and 375 px, no console errors.
- **Migration order**: 0015's `when` in `drizzle/meta/_journal.json` is set 1 ms before 0014_autopay's on
  purpose. The migrator runs anything newer than the last applied timestamp, and 0015 shipped to
  production before autopay; with its real timestamp, 0014 would be skipped when autopay deploys.
  A local dev database that already has 0014 but not 0015 skips 0015: recreate it.

## 2026-12-02: Autopay (not deployed)

Lucca's direction: clients connect a card or bank once, get charged automatically around the 15th,
and get 5% off for it. How it works: docs/autopay.md.

- **Client side**: an **Autopay** card on Billing. Off: the discounted monthly price and **Set up
  autopay** (Stripe Checkout in setup mode: card, Apple/Google Pay, or a business PAD agreement).
  On: the saved method, the next charge, change method, turn off (with a confirm step). The Monthly
  tile shows the discounted price; invoices autopay will pay show "Autopay <day>".
- **Charging**: `runAutopay` hourly in production charges each sent invoice the day before it is
  due (the 15th for monthly), only invoices that came due while autopay was on. One
  `online_payments` row per charge (`auto_invoice`, migration 0014), idempotency key = row id. Failed
  charges are not retried; the client sees why and pays with Pay. Dash imports paid ones as usual.
- **Discount**: LMS Dash adds an "Autopay discount (5%)" line to the monthly draft for clients that
  `list_autopay` says are active (lms-dash `monthly_drafts`).
- **Admin**: autopay status on the client's admin Billing page; MCP `list_autopay`,
  `turn_off_autopay`, `run_autopay`.

**Checks:** typecheck, lint (the one old warning), 328 tests pass against embedded Postgres 16
(`tests/autopay.test.ts` is new, fake Stripe), production build clean. Clicked through on
a local dev server with the demo seed: Billing card off and on, turn-off form round trip.

**To go live** (ask Lucca first): in Stripe, add the setup_intent and payment_intent events to the
`/api/pay/stripe` webhook (docs/autopay.md, Setup); try it in test mode; deploy the portal
(`npm run db:migrate` for 0014) and LMS Dash together. Dash before the portal is fine (no
`list_autopay` = no discounts); the portal before Dash means a client on autopay misses the
discount on any monthly draft Dash makes in between.

## 2026-12-01: Monthly reports open on last month

`/portal/reports` without `?month=` now opens the last full month (`defaultReportMonth` in
src/lib/reports.ts), so in December the client sees November instead of a few days of December.
A client whose stats started this month still sees this month. Matches LMS Dash.

## 2026-11-24 (deployed 2026-12-01 with 54262ec): Invoicing (Settled) as a paid add-on

Lucca's direction: Settled should live in the client portal as a service clients unlock with a
subscription, with the same look and motion as the standalone app. How it works: docs/settled.md.

- **Client side**: an **Invoicing** item in the nav (lock icon until it's on). Locked: what it does,
  the live demo of an invoice marking itself paid, and **Ask us to switch it on**, which files one
  portal request. On: the full Settled app inside the portal (overview, invoices and builder,
  invoice page with the Paid moment, Money in, customers, payments with bank CSV, recurring, setup,
  settings) under a sticky section bar with the Money in count and Ctrl/Cmd+K search.
- **Admin side**: MCP `set_client_invoicing { clientId, enabled }` and an **Invoicing (Settled)**
  card on the old admin client settings page. The first switch-on makes the client's Settled
  business through Settled's own API (client name, first portal login as owner) and stores its
  owner key in `clients.settled_api_key` (migration 0013). Off keeps the business.
- **Proxy** `src/app/portal/invoicing/api/[...path]`: key from the viewer only, preview is
  read-only, cross-site writes refused, friendly 403 when locked, 502 when Settled is down.
- **UI** `src/settled`: ported from `settled/src/app`, CSS scoped under `.stl`, Settled tokens mapped
  onto the kit (`styles/bridge.css`) so it follows the portal's fonts, green and dark mode.
  Removed for the portal: Settled sign-in, team, API keys, account tabs, Load sample data.
- New deps: `motion`, `lucide-react` (both already used by the Settled app). New env: `SETTLED_URL`.

**Checks:** typecheck clean, lint (the one old warning), 154 tests pass against embedded Postgres 16
(`tests/settled.test.ts` is new, 7 tests, fake Settled on a local port). Production build clean.
In a real browser and Playwright against a local portal and a local Settled engine: locked page,
Ask button (request appears with a Requests badge), switched on over the real `/api/mcp` endpoint,
every Invoicing page at 375, 768, 1280 and 1440 in light and dark with no sideways scroll and no
console errors; built and sent an invoice by keyboard, recorded a cheque and saw the Paid moment,
confirmed Money in, bank CSV, palette, a Setup step ticking, CSV export through the proxy; a live
e-Transfer (`npm run notice` in the Settled repo) turned INV-1007 Incoming, then Paid, on the open
portal page; admin switched it off (client locked, proxy 403) and on again (same business, data intact).

**To go live** (ask Lucca first): deploy Settled somewhere the portal can reach (`SETTLED_URL`)
with a public https `PUBLIC_URL` for customers' pay links, sending mail (SMTP) and the forwarding
domain; then deploy the portal with migration 0013 and `SETTLED_URL` set; reconnect the
`lms-portal` MCP client so it lists `set_client_invoicing`.

**Not done**: an Invoicing switch in LMS Dash's Portal tab (MCP works today); billing the add-on
(LMS bills it on the monthly invoice from Dash, like other services).

## Deployed 2026-11-24 03:30 UTC: 9dd779a, online payments live

Migration 0012 applied, Dash 1154f82 deployed with it. Backups
`/srv/backups/lms-portal/*.20261124-032304.pre-stripe`. Live Stripe account (London Marketing
Solutions, `acct_1Uf9...`): Cards and Canadian PAD on, webhook destination "lms-portal" with the 4
`checkout.session` events, restricted key "lms-portal" (Checkout Sessions write only) in
`STRIPE_SECRET_KEY`. No sandbox was used. Public `POST /api/pay/stripe` answers 400 "Bad
signature", so the keys are loaded. Every client with an open invoice now sees Pay.

The first live try failed: Stripe refuses `payment_method_options[acss_debit][currency]` in payment
mode (the fake Stripe accepted it). Fixed in 4919591, deployed 03:57 UTC. A real CA$1 card payment
then went through end to end on client "LMS Test (internal)" (invoice TEST-0001, Dash client 3):
Stripe webhook, Dash import with ref `pi_3UfB5t...`, `sync_payments` back, paid in both. The
restricted key needs only Checkout Sessions write. Stripe account verification
(owners, bank account) must be finished for payouts. Reconnect the Claude Code `lms-portal` MCP
client so it lists `list_online_payments`.

## State (2026-11-23): clients pay invoices online (Stripe)

On `main`, with the matching lms-dash change. Docs: [docs/online-payments.md](docs/online-payments.md).

- **Billing**: **Pay** on each unpaid invoice (its unpaid part) and **Pay full balance** (one
  Stripe Checkout page for everything open). Cards, Apple/Google Pay, Canadian PAD (business
  mandate), card-only fallback. Return page, processing, failed and held states shown plainly.
  No Stripe key: no Pay buttons, payment instructions as before.
- **Dash owns the payment**: the portal tracks Checkout pages in `online_payments` and never
  writes `payments`. On payment it POSTs `payment.updated` to Dash; Dash pulls
  `list_online_payments {pending: true}` (also every resync), records a payment with
  ref = the `pi_...` id, and `sync_payments` brings it back, which marks it recorded.
- **Migration `0012_online_payments`**: `online_payments` (on the live-notify trigger),
  `stripe_events`, `invoices.viewed_at`. Webhook `/api/pay/stripe`, Pay route
  `/portal/billing/pay`, MCP tool `list_online_payments`.
- Not ported from mikedash: reminder counts (the portal sends no reminders).
- Checks: typecheck, lint (the one old warning), 147 tests (26 new in `tests/online-pay.test.ts`
  against a fake Stripe, including a payment surviving `sync_payments`), build.
- Click-through 2026-11-23 against a throwaway DB, a fake Stripe with a hosted page and a local
  Dash, at 375 px: View as client (Pay disabled), card payment recorded in Dash and synced back
  within a second, bank debit processing then cleared, Dash Billing shows both under "Paid online".
- **Before it goes live (Lucca)**: LMS's Stripe account, Cards + PAD turned on, the webhook
  endpoint with the 4 events, `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET` in the server
  `.env`. Try with test keys first. Deploy the portal (migration 0012) before or with Dash; either
  order works (Dash skips a portal without the tool). Reconnect the Claude Code `lms-portal` MCP
  client so it lists `list_online_payments`.

## Deployed 2026-11-17 03:11 UTC: c248a26, client-view fixes from the Maple Rental walk-through

Backups: `/srv/backups/lms-portal/*.20261117-030922.pre-tz` (src, current/, db dump). Rollback: `rm -rf current && cp -a /srv/backups/lms-portal/current.20261117-030922.pre-tz current`, restart `lms-portal`.

- Timestamps (`formatDateTime`, `formatDate` on a `Date`) now render in `America/Toronto`. The server
  runs in UTC, so message, comment and "Updated ..." times showed 5 hours ahead.
- Reports: page paths read as words ("Dry van trailer rental"), and "1 view" instead of "1 views".
- Open: Cloudflare Email Obfuscation rewrites emails in the HTML to `[email protected]`, which breaks
  React hydration on Billing (payment instructions) and To-dos (React error 418, then a client
  re-render). Fix is turning Email Obfuscation off for `portal.londonmarketingsolutions.ca` in the LMS
  Cloudflare account (a Configuration Rule), not code.
- Maple's `clients.monthly_cents` is null, so Billing has no Monthly tile and the FAQ falls back to
  generic answers. Dash sends it with `sync_payments`.
- Checks: typecheck, lint (the one old warning), 121 tests, build.

## State (2026-11-11, merged 2026-11-13): onboarding, templates and Request website changes

Merged into `main` from `claude/loving-babbage-u1e3ts` (PR #2) with the matching lms-dash branch. Docs: docs/adding-a-client.md, docs/website-changes.md; lms-dash docs/onboarding.md.

- Migrations `0010_onboarding_and_change_notes` and `0011_live_notify_onboarding` (renumbered after
  `0009_payments` at the merge; same SQL) (new tables
  `start_links`, `intakes`, `change_notes`; `clients.review_url`, `clients.stage`; the notify
  trigger now covers them and `clients`).
- Deploy this before Dash. `REVIEW_SECRET=<long random string>` belongs in the server `.env`
  (without it each process makes its own, so review links stop working after a restart)
  (`python -c "import secrets; print(secrets.token_urlsafe(48))"`). Do not set `REVIEW_ALLOW_PRIVATE`.
- `skipTrailingSlashRedirect` is on in `next.config.ts` (the review frame needs it); `/portal/`
  and `/portal` both still work.
- Checks: typecheck, lint (the one old warning), 100 tests, build (shared first load still 103 kB).
  Walked end to end with Dash locally in Chromium at 1440 and 390 px.
- Before showing clients: the ten designs use drawn photo slots, not photographs, and their sample
  wording and prices are placeholders. Check `/site/...` against Maple's real site once deployed
  (fonts, the quote form staying switched off, visit counts not moving).
- Existing clients see one new thing: the **Request website changes** button, because they have a
  website address. No project card (their stage is empty).
## State (2026-11-13): payments, part-paid invoices, billing FAQ (deployed 2a8a843; onboarding merge 3fbc1cd deployed 23:00 UTC)

LMS Dash now records payments and works out how much of each invoice they cover; the portal shows
the result. Dash is the source: nothing here changes a payment.

- **Migration `0009_payments`**: `payments` table (with the live-update trigger), `invoices.paid_cents`,
  `clients.monthly_cents` and `clients.credit_cents`.
- **`sync_payments` MCP tool** (`src/lib/data/payments.ts`): replaces a client's payments by Dash's
  ref, keeping `seen_at` so a dismissed notice stays dismissed. `upsert_invoice` takes `paidCents`.
- **`balance()`** (`src/lib/data/invoices.ts`) counts only the unpaid part of a sent invoice and
  returns the open list for "Owed for". Billing rules (1st / 16th / 2% after 30 days) are in
  `src/lib/billing.ts`.
- **Client UI**: "Payment received" notice on every portal page until dismissed
  (`PaymentNotice`, `dismissPaymentsAction`; an admin preview never clears it). Billing page moved to
  the kit: balance card (owed for, paid, monthly with next invoice and due date, credit, late-fee
  flag), payments list, invoices with "Part paid", and the billing FAQ at the bottom. The FAQ text is
  `src/kit/billing-faq.json`, synced from lms-dash `app/static/kit` like the rest of the kit.
- Checks: typecheck, lint (the one old warning), 92 tests, build. Tried end to end against a local
  Dash: a $1,000 payment showed the notice and the new balance live; a removed payment rolled back.
- **To deploy** (before or with Dash; ask Lucca first): back up the database, archive `main`,
  `npm ci && npm run build && npm run db:migrate`, rebuild `../current`, restart `lms-portal`.
  Then reconnect the Claude Code `lms-portal` MCP client so it lists `sync_payments`.

## Deployed 2026-11-13: 5446a53

Sign-in limit and `delete_invoice` (below) are live. No migration (still 0000 to 0008).
- Backups: `/srv/backups/lms-portal/{src.tgz,current/,env.bak,lms_portal.dump}` named `*.20261113-111823.pre-audit`.
- Checked: `/login` 200 local and public; the 11th wrong try from one browser shows "Too many tries";
  a wrong try from another address still gets the normal "don't match"; MCP `tools/list` has 52
  tools including `delete_invoice`. A correct sign-in was not tried (no test account).
- Rollback: `rm -rf current && cp -a /srv/backups/lms-portal/current.20261113-111823.pre-audit current`,
  then restart `lms-portal`.

## State (2026-11-12, later): sign-in limit and delete_invoice

From the cross-repo audit (`lms-dash/docs/SYSTEM-AUDIT.md`). Two changes on `main`, neither on the
server yet. No migration in either.

- **Sign-in limits wrong tries** (50d7c0d). The sign-in page is public and opens both the portal and
  LMS Dash, and it took unlimited password guesses. `src/lib/auth/login.ts` counts wrong tries in
  memory for 15 minutes: 10 per address, 30 per email. The address is `cf-connecting-ip` (set by
  Cloudflare, not the browser), then the last hop of `x-forwarded-for`. An unknown email is checked
  against a throwaway hash, so it is refused as slowly as a wrong password. `checkCredentials` in
  `session.ts` is gone; `attemptLogin` replaces it and is testable (no `server-only`).
  `tests/login.test.ts`.
- **`delete_invoice` MCP tool** (4236118), `deleteInvoiceByNumber` in `src/lib/data/invoices.ts`.
  Removes one client's invoice by number. LMS Dash calls it when an invoice is deleted, renumbered,
  moved to another client or turned into an estimate there; before, the old copy stayed on the
  client's Billing page and in what they owe. Dash falls back to hiding the invoice as a draft
  while the portal does not have the tool, so the two can be deployed in either order.
  `tests/sync.test.ts`.
- Checks: typecheck, lint (the one old warning), 89 tests against embedded Postgres 16, build.
- **To deploy** (docs/deploy-home-server.md, ask Lucca first): archive `main`, `npm ci && npm run
  build`, rebuild `../current`, restart `lms-portal`. `npm run db:migrate` has nothing to apply.
  After it, check a wrong password ten times from one browser gets "Too many tries", and that the
  Claude Code `lms-portal` MCP client is reconnected so it lists `delete_invoice`.
- Not done: the limit is per process and resets on restart; no lockout notice is sent to anyone.

## State (2026-11-12): job dashboard link and one-click sign-in into it

luccahp1/lms-portal#3 merged. A client whose company has the job dashboard (mikedash, one installation
per company) gets **Open your dashboard** in the side menu.

- `clients.dashboard_url` (migration 0007), set by an admin (client Settings, MCP `set_client_dashboard`,
  or Dash's Job dashboard box). Plain `https://` only.
- **One-click sign-in** (migration 0008, `dashboard_sso_links` + `clients.dashboard_sso_secret_hash`).
  `/sso/dashboard` makes a 2-minute, single-use token (sha256 stored, bound to the client) and sends the
  browser to `<dashboard>/dashboard/sso?t=`. The dashboard redeems it at `POST /api/dashboard-sso/redeem`
  with its own secret (Bearer). One 401 for every failure; the token burns on the first try. Admins in
  View as client and clients without a secret get the plain address. MCP `set_client_dashboard_sign_in
  {clientId, enabled}` makes (shows once) or removes the secret. docs/sso.md, "Into a client's job dashboard".
- Tests: 81 pass against embedded Postgres 16 (`tests/dashboard-sso.test.ts` is new). Lint: no new
  warnings (the one in `tests/dash-admin.test.ts` is old).
- Checked in a browser against a local portal and a local mikedash: client signs in to the portal,
  Open your dashboard lands signed in; a bad token lands on the dashboard's login with a note; the
  admin form shows and saves the address.
- **Deployed 2026-11-12** (f40374b, migrations 0007 and 0008 applied). Backups: `/srv/backups/lms-portal/*.20261112-181651.pre-dashboard-sso*`.

## State (2026-11-05, latest): same look and one login with LMS Dash, deployed

Deployed f28fb93 (migration `0006_sso_links` applied). Backups first:
`/srv/backups/lms-portal/src.20261105-031032.pre-one-workspace.tgz`, `current.20261105-031032.pre-one-workspace/`,
`env.20261105-031032.pre-one-workspace.bak`, `lms_portal.20261105-031032.pre-one-workspace.dump`.

- **Design kit** in `src/kit/` is a copy of LMS Dash's `app/static/kit/` (edit it there, run its
  `scripts/sync_kit.py`; `tests/sso.test.ts` checks they match). Tailwind's colours map onto the
  kit tokens in `src/app/globals.css`; light by default, dark via the band's toggle (`lms_look`
  cookie read in `src/app/layout.tsx`, no flash). Pieces: `src/components/kit.tsx`
  (KitCard, KitTile, KitHead, Count, Svg), `src/lib/charts.ts`, `src/components/KitClient.tsx`
  (motion on each page, theme toggle, phone drawer).
- **Shell** (`AppShell.tsx`, `NavLinks.tsx`) is Dash's: brand band, Live pill (follows the SSE
  stream), account chip, left nav. Nav names match Dash's client nav: Overview, To-dos, Monthly
  reports, Rankings, Requests, Messages, Files & approvals, Brand, Billing.
- **Overview** (`src/app/portal/page.tsx`) is the same section cards as the client Overview in
  Dash. Reports and Rankings use the kit tiles and charts.
- **One login** ([docs/sso.md](docs/sso.md)): one Sign in page, no role choice. Admins go on to
  Dash through `/sso/dash` (table `sso_links`, migration `0006_sso_links`, MCP tool
  `redeem_sso_link`) once `DASH_URL` is set; clients go to `/portal`. `/logout` (GET) is what
  Dash's sign out calls.
- Checks: typecheck, lint (one old warning in tests/dash-admin.test.ts), 71 tests, build (103 kB
  shared first load, unchanged). End to end with Dash locally, at 1440 and 375 px.
- Server `.env`: `DASH_URL` and `ADMIN_HOME_URL` are https://dash.londonmarketingsolutions.ca (Dash's
  new address on the `lms` tunnel; lms-dev.pawsit.ca is retired). Old files
  `env.20261105-031202.pre-dash-url.bak`, `env.20261105-032548.pre-dash-domain.bak`.
- Evan Koza has an `agency_admin` account (evankoza.marketingsolutions@gmail.com, LMS agency);
  the 14-day set-password link went to Lucca, nothing emailed.
- Checked on production over the public URLs with temporary session rows (deleted after): admin
  `/sso/dash` lands in Dash signed in, View as client from Dash opens `/portal`, a used token is
  refused, Dash's sign out ends the portal session, a client on `/sso/dash` goes to `/portal`.
- Rollback: unset `DASH_URL` and restart (admins land on `/admin`, which follows `ADMIN_HOME_URL`).

## State (2026-11-04, latest): performance pass

- Deployed 2d9d3fe + 088284c. Details, measurements and sources: docs/performance.md. Backups
  `/srv/backups/lms-portal/*20261104-074054.pre-perf*`.
- Reads shared by layouts and pages are wrapped in React `cache()` (Home 18 queries to 13). New
  layout/page reads that both call the same function should be wrapped the same way.
- The pg pool keeps idle connections 10 minutes (first request after a pause 35-45 ms to 28 ms) and
  logs idle connection errors instead of crashing.
- Restarts no longer hang 90 s: `/api/live` streams are closed on SIGTERM (0.8 s with a page open).
  No unit change was needed.
- Fixed: the request list comment count was always 0.
- Held back for Lucca: `pg_stat_statements` (needs a Postgres restart, which PawSit shares).

## State (2026-11-04, later): agency side moved to LMS Dash

- The admin pages now live in LMS Dash (https://dash.londonmarketingsolutions.ca, was lms-dev.pawsit.ca): each client's **Portal** tab and a
  **Sign-ups** page. `/admin` here redirects to `ADMIN_HOME_URL` (set in the server .env). Unset it to
  bring the old admin pages back. Deployed 07f237b with Dash 0ec6b6e; backups `*20261104-072841*`.
- View as client from Dash: `create_preview_link`, then `/preview/<token>`: one use, 2 minutes,
  opening a read-only one-hour preview of that one client (tables `preview_links`, `preview_sessions`).
- (Fixed in the performance pass: restarts used to take about 90 s while `/api/live` streams were open.)

## State (2026-11-04)

- **Results release live** (e3ae9d3, R2 upload fix c1dc47d): Monthly reports, Rankings forecast,
  Your to-dos, Your brand, Billing balance, live updates over SSE, LMS Dash sync. Docs:
  docs/analytics.md, docs/live-updates-and-dash-sync.md. Migrations 0003 + 0004 applied in production.
  Backups before deploy: `/srv/backups/lms-portal/*20261104-023404.pre-results*`.
- **Maple Rental is set up**: analytics connected to https://maplerental.ca/api/stats (hourly),
  14 tracked searches and 3 invoices pushed from LMS Dash, 3 to-dos (Google verification video,
  real trailer photos, customer logos), brand kit (business card front/back/PDF, two logos),
  payment instructions (e-Transfer). Login **office@maplerental.ca** created 2026-11-04 with a
  14-day set-password link given to Lucca; nothing emailed. Make a new link from client Settings if it lapses.
- **Invoices LMS-0002/3/4 are drafts** (copied from Dash), so Maple's balance shows $0 until they're
  marked sent in LMS Dash. Dash is the source; don't change them in the portal.
- Production checked end to end 2026-11-04: portal ticket → Dash webhook in under a second, Dash reply
  and status → portal, Dash push_all → rankings and invoices here. Test ticket deleted. Open item on
  the Dash side: it doesn't drop tickets deleted in the portal yet (`request.deleted`).
- Server `.env` has `LMS_DASH_WEBHOOK_URL` and `LMS_DASH_WEBHOOK_SECRET` (set by the Dash deploy).

## State (2026-10-31)

- Live at https://portal.londonmarketingsolutions.ca, running `main` on luccaserver
  (`/srv/apps/lms-portal`, systemd `lms-portal`, 127.0.0.1:3010). Deploy steps: docs/deploy-home-server.md.
- Admin account: lucca.marketingsolutions@gmail.com.
- MCP endpoint `/api/mcp` with admin API tokens (docs/mcp.md) is live since 2026-10-31 (0ec13ef).
  Claude Code on lucca-mainpc has it as user-scope MCP server `lms-portal`, token label
  "Claude Code (lucca-mainpc)". Lost or leaked token: revoke it on the server and add a new one.
- Clients: **Maple Rental** (id `69943bce-49ad-4e43-97d0-9d24bc997d20`, created 2026-10-31 over MCP).
  (Superseded 2026-11-04: login created directly, see above.)
- **View as client** (2026-10-31): admin button on each client page opens `/portal` as that client's
  first user, read-only, with a banner and Exit preview. Settings has one per person. How to add a
  client: docs/adding-a-client.md (also the MCP tool `new_client_guide`).

## Next

- Lucca: check Maple's to-dos with View as client, then send office@ the set-password link.
- Mark LMS-0002/3/4 sent in LMS Dash when they go out.
- Housekeeping and email from ROADMAP.md.
- 8 old commits carry AI-authorship trailers (repo_hygiene.py blocker). Removing them needs a
  history rewrite + force push; left alone until Lucca decides.

## Gotchas

- No Postgres on lucca-mainpc. Tests run against a throwaway one: `npx embedded-postgres`
  (npm package `embedded-postgres`, Postgres 16) started from a scratch folder, then
  `TEST_DATABASE_URL=postgres://lms_portal:devpass@127.0.0.1:<port>/lms_portal_test npm test`.
  PGlite does not work: it is single-connection, so transactions deadlock the pool.
- `npm run build` needs `DATABASE_URL` set (any value) or page-data collection fails.
- npm under Git Bash can fail from very long working paths; install throwaway packages from a short
  folder such as `C:\Users\lucca\pgtmp` (embedded-postgres 16.14.0-beta.17 is installed there).
- `/srv/apps/lms-portal/src` on the server is not a git checkout; code goes up as a `git archive` of main.
  Redeploy: scp the archive to ~, extract over src, `npm ci && npm run build && npm run db:migrate`,
  rebuild `../current` from `.next/standalone` + `.next/static` + `public`, `sudo systemctl restart lms-portal`.
- The `lms-portal` MCP client in Claude Code caches the tool list from when it connected; new tools need
  a reconnect (`/mcp`) before they show up.
- Wrapping a data function in React `cache()` dedupes it within one render only; server actions and
  `/api/mcp` call straight through, so a write followed by a read in an action is never stale.
- R2 uploads must go out with a known length: sign with aws4fetch, then send with plain `fetch`
  (`src/lib/storage.ts`). aws4fetch's own fetch sends chunked and R2 answers 411.
