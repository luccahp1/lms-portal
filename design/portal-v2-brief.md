# Portal v2: build brief

From: Lucca (planned with Claude in chat, 2026-12-25)
To: Claude Code
Repo: `C:\Projects\lms-portal` (github.com/luccahp1/lms-portal), live at https://portal.londonmarketingsolutions.ca

## What this is

We redesigned the client side of the portal: the pages a client sees under `/portal`. Admin/agency screens are
not part of this. The goal is a portal that feels premium and calm for a non-technical small-business owner,
because a portal clients actually use is one of our best reasons for them to keep paying us every month.

The approved design is a clickable prototype: **`design/portal-v2.dc.html`**. It is one HTML file in the
Design canvas format: `<x-dc>` template markup, then a `class Component` script at the bottom that holds all the
sample data and the click logic. Treat it as the source of truth for layout, wording, spacing, colours, states
and motion. It is **not production code** and its numbers are sample data (a made-up client, Northridge
Plumbing). Rebuild it properly in the existing Next.js app, reading real data from `src/lib/data/*`.

To understand it quickly: each page is an `<sc-if value="{{isX}}">` block (homeFull, homeSimple, isResults,
isWork, isMessages, isFiles, isBilling, isSettings, isTool), and `renderVals()` shows what each block expects.
`design/client-portal-mockup.dc.html` is the old mockup. Ignore it where the two disagree.

## Read first, in this order

1. `CLAUDE.md`: its rules all still apply. The ones that bite here:
   - all reads and writes go through `src/lib/data/*`, scoped by the `Viewer`
   - a new admin feature means a data function, plus a page or action, plus an MCP tool, plus a test
   - a new client-visible table needs a migration adding it to the live-notify trigger
   - `src/kit/` is a copy from lms-dash: never edit it here
   - `previewBy` viewers can't write
   - never send a real client email
2. `HANDOFF.md` (latest entries first), `README.md`, `ROADMAP.md`, `docs/notifications.md`,
   `docs/online-payments.md`, `docs/autopay.md`, `docs/multiple-companies.md`, `docs/deploy-home-server.md`.
3. `design/portal-v2.dc.html`: the whole file.
4. The current client pages: `src/app/portal/**`, `src/components/AppShell.tsx`, `NavLinks.tsx`,
   `NotificationBell.tsx`, `src/components/kit.tsx`, `src/components/features/*`.

Then write a short plan into `HANDOFF.md` (a new dated section) before writing code.

## Ground rules for this job

- Work on a branch `portal-v2`. Commit after each phase below, with a clear message. Push the branch as you go.
- Re-use what exists before building new things. The kit already has `Count` (count-up), `k-reveal`,
  `KitCard`, `KitTile`, `KitPill`, `Change`/`Delta`, the bell, the LIVE pill and the theme toggle.
- **Styling:** the design's colours are the kit tokens (`--forest #1F7A4F`, `--forest-deep`, `--forest-tint`,
  `--jay`, `--violet`, `--amber`, `--coral`, `--ink`, `--line`, `--bg`), with Bricolage Grotesque for headings,
  Inter for body text, and tabular numbers.
  - Use the tokens, never hex, so **dark mode keeps working**. The portal has a theme toggle; check every page in both themes.
  - If a style really belongs in the kit, add it in `C:\Projects\lms-dash` (`app/static/kit/`) and run its
    `scripts/sync_kit.py`, as CLAUDE.md says. Otherwise use Tailwind or a portal component.
- **Motion** (see the `<helmet><style>` block in the design file):
  - sections fade up and stagger as a page opens
  - KPI numbers count up, the chart line draws itself, report bars grow
  - cards lift on hover, buttons press down a little, toggles slide
  - a toast slides in with Undo, and badges pop
  
  CSS-first: no new animation library unless one is already a dependency. Everything must switch off under
  `prefers-reduced-motion: reduce`, with each element styled in its final look and only the starting state in
  `from {}`.
- Accessibility as drawn: real buttons and links, `aria-current` on the nav, `role="switch"` + `aria-checked` on
  toggles, 44px touch targets, visible `:focus-visible` rings, text contrast 4.5:1 in both themes.
- Don't break anything that works today. Above all: paying online, pay full balance, Stripe returns, autopay,
  failed-payment notices, late fees, credit, payment instructions, View as client, multiple companies,
  Request website changes (`/review`), live updates, notifications.
- Old URLs must keep working. Clients have them in emails and bookmarks, and the `notifications` table stores
  hrefs. Add redirects (see Phase 1) and test them.

## Phases

### Phase 1: Shell and navigation

New nav (`src/app/portal/layout.tsx` + `AppShell`):

- **Your portal:** Home · Results · Work · Messages · Files · Billing
- **Account:** Settings
- **Your tools:**
  - Job dashboard: only when `client.dashboardUrl` is set; keeps the `/sso/dashboard` new-tab behaviour; small "opens" tag
  - Invoicing: the Settled add-on, with an "add-on" tag, locked when not enabled
- **Your project:** pinned at the top only while `showProjectTracker(client.stage)` is true.
- **Badges:**
  - Home = open "needs you" items (Phase 2)
  - Work = requests waiting for the client's OK
  - Messages = unread
  - Files = pending approvals
- The account chip at the top right opens Settings. The company switcher keeps working for multi-company logins.
- The header gets a **Simple view** switch (Phase 4) next to LIVE, the bell and the theme toggle.
- Redirects: work out the real current set from `src/app/portal/**`. The intended mapping:
  - `/portal/reports` → `/portal/results`
  - `/portal/rankings` → `/portal/results?tab=rankings`
  - `/portal/requests` → `/portal/work?tab=requests`. Keep `/portal/requests/new` and `/portal/requests/[id]` as real pages.
  - `/portal/todos` → `/portal#needs-you`
  - `/portal/brand` → `/portal/files#brand`
  - Keep `#anchor` links working. The bell's `flashAnchor` relies on them, e.g. `/portal/billing#pay-LMS-0006`.

### Phase 2: "Needs you", one list for everything waiting on the client

- New data function, e.g. `listNeedsYou(viewer)` in `src/lib/data`. It merges:
  - open to-dos
  - requests with status `review`
  - files with approval `pending`
  
  Each item becomes `{ kind: 'approve' | 'todo' | 'file', title, detail, href, actionable }`.
- Home shows it as a card with a "x of n done" progress bar. Each row has its main action inline: approve the
  request, approve the file, mark the to-do done. Use the server actions that already exist; only add one
  where none exists.
- After an action: an instant check mark, the row dims and gets struck through, the bar and all badges update,
  and a toast says what happens next (wording is in the design's `needs` data). The toast has **Undo** for about
  4 seconds. Undo calls a reverse action where one exists or is easy (un-approve inside a short window). If an
  action can't be undone, show the toast without Undo. Don't fake it.
- `previewBy` viewers see the list but the buttons are disabled.
- Tests: isolation (one client never sees another's items) and the counts.

### Phase 3: Home (full view)

Match `homeFull` in the design:

- **Greeting** by time of day in America/Toronto, then the date, then one line: leads in the last 30 days against
  the 30 before, and how many things need them. Buttons: Message us, Ask for a change.
- **Needs you** (Phase 2).
- **Your website, last 30 days:**
  - KPI tiles for leads, calls, quote requests and visits, each with its change; use the existing `summarise`
  - the area chart, with dashed markers for work-log entries dated inside the 30 days, and a legend under it
  - a **"What this means"** line. Source it from an admin-written field, so add a short `home_summary` to the
    monthly note or the client: plus a data function, an MCP tool to set it, and a test. Hide the line when it's empty.
- **Google rankings** (top 4 plus "x of n on page one") and **Billing** (balance pill, next invoice, autopay
  date), side by side.
- **What we did this month** (work log) and **Coming up next** (Phase 6), side by side.
- **Freshness footer:** when the website numbers were last fetched, the rankings month, and when the last report
  was published. A pulsing dot on the live one.
- Keep the project tracker card while a client is in onboarding.

### Phase 4: Simple view

- A per-person setting: new column `users.simple_view boolean default false` (migration). Set it from the header
  switch and from Settings, through a server action. It is per login, not per company.
- In Simple view the nav shows only Home · Messages · Billing, plus Settings. "Your tools" is hidden.
- Simple Home (`homeSimple`):
  - a big greeting
  - one dark-green results card: a large count-up number, then one sentence
  - "N things we need from you" with big buttons
  - "This month we" as 3 plain-language bullets: from the work log, or let the admin write them
  - a paid-up / next-payment line and a Message us button
- Switching view resets to Home, and the numbers count up again.

### Phase 5: Results

`/portal/results` with tabs (the active tab lives in `?tab=`):

- **Monthly report:** what `/portal/reports` does today, restyled: the short version, then how people got in
  touch / where visitors came from / most viewed pages as bar cards, with a month picker.
- **Rankings:** today's rankings and forecast, as a table: search, now, since last month, forecast.
- **AI answers:** questions × assistants, with Named / Not yet pills.
- A **"1-page snapshot"** button. For now, build a print stylesheet for the monthly report, so Print → Save as
  PDF gives a clean single page. A real PDF can come later; note it in ROADMAP.

### Phase 6: Work and planned work ("Coming up")

- `/portal/work` with tabs **Coming up** · **What we did** · **Requests**.
- **New table `planned_work`:**
  - columns: `id, agency_id, client_id, title, note, status ('in_progress' | 'scheduled' | 'waiting_client'), when_label, sort, created_at, updated_at, done_at null`
  - client-visible, so add it to the live-notify trigger in a new migration
  - data functions plus MCP tools to list, create, update, complete and delete
  - isolation tests
- Coming up = three columns (In progress / Scheduled / Waiting on you). The "Waiting on you" column also lists
  the open Needs-you items.
- What we did = the full work log as a timeline. Requests = the current list plus New request, plus a link to
  Request website changes.
- In lms-dash, add a small "Coming up" editor for a client's planned work, using the new MCP tools. It's a
  separate repo, so follow its own CLAUDE.md. If it grows, do it after the portal phases and note it in both handoffs.

### Phase 7: Messages, Files

- **Messages:** restyle the thread to the design (bubbles, avatars, composer with Attach and Send). A sent
  message fades in and a toast confirms it. Keep live refresh.
- **Files:** in this order:
  1. "Waiting for your OK": preview, Ask for changes, Approve, then an Approved state
  2. **Brand kit**: move the `/portal/brand` content here with the `#brand` anchor
  3. All files, each with a download button

### Phase 8: Billing (taken from Draft B)

Match `isBilling` in the design:

- A **3-number row** under a heavy top rule: balance (with paid-up or past-due state), monthly (with the autopay
  price and the next invoice and pay dates), and paid this year (with the count).
- **Invoices table:** number, issued, amount, status pill, and a PDF/print button per row. Use whatever invoice
  view or PDF exists; if none, link to a printable invoice page.
- On the side: the **Autopay** card (the existing `AutopayCard`, restyled) and **Billing questions** (the existing
  `BillingFaq` as `<details>`).
- When there's a balance, the open invoices with their Pay buttons, "Pay full balance", the Stripe wording,
  failed and processing notices, the late-fee line, credit and payment instructions all stay. They sit at the
  top, above the numbers row, exactly as they work today. Test with a client that owes money and with one that's
  paid up.
- The page subtitle says billing their own customers lives under Invoicing, so the two can't be confused.

### Phase 9: Settings (new) `/portal/settings`

Sections, with an in-page section nav:

1. **Company:** name, website, phone, billing email. Check the `clients` schema; add columns by migration if
   needed. Clients can edit these. Each change fires the existing webhook to Dash (with `by`/`actor`) so we hear about it.
2. **People & logins:** who can open this company (`loginsByClient`) and their roles. Read-only list first; an
   Invite flow can be a follow-up unless it's quick with what exists.
3. **Emails:** one switch per email kind in `src/lib/email` (invoice ready, due in 3 days, report ready, we
   replied, something needs your OK). Store them **per person** (new table or column), and make the senders
   **check the preference before sending**. Missing preference = on. The existing `.env` kill switches and
   `automation_settings` stay above it.
4. **Connected accounts:** for Google Search Console / Business Profile. Show only once there is real data
   behind it. Leave a placeholder component for now and note it in ROADMAP.
5. **Your business answers:** link to the existing intake/project page.
6. **Sign-in & display:** a Simple view default switch, and **Change password** (current + new, using the
   existing scrypt helpers and rate limits).

### Phase 10: Polish pass, tests, docs

- Go through every page in light and dark, at 1280 and 1440 wide, and check it still works on a phone (menus
  stack, tables scroll). Check with View as client and a multi-company login.
- Motion check with reduced motion on.
- `npm run typecheck && npm run lint && npm test`, then `npm run build` (stop `next dev` first; see Gotchas).
  Add tests for every new data function (isolation), the redirects, and the email-preference check.
- Update `HANDOFF.md` (what changed, migrations, how to check), `README.md` status, and `ROADMAP.md`:
  - **add** Google Search Console integration: queries, clicks, impressions, average position. Clients add our
    agency account to their property as a one-time to-do. Mark the last 2–3 days as still coming in.
  - **add** Google Business Profile Performance API: calls, directions, website clicks from Maps. API access needs
    Google's approval, so apply early.
  - **add** the real 1-page snapshot PDF
  - GA4: per client, only if they already use it.

## Shipping

- Push `portal-v2` and open a PR to `main` with a summary and screenshots of each page.
- When every check passes and you've walked through the pages with View as client, you're cleared to merge and
  deploy to luccaserver **following `docs/deploy-home-server.md` exactly**:
  - `pg_dump` the production database first, and keep it
  - tag the current production commit (`pre-portal-v2`) so we can roll back
  - run the migrations, build, restart, then check `/login` and a client portal page live
  - write the deploy into HANDOFF.md like the earlier entries
- **Stop and ask Lucca instead of going ahead if:**
  - a migration would drop or rewrite existing data
  - a check fails and the fix isn't obvious
  - the deploy doesn't come up cleanly (roll back to the tag first)
  - anything would email clients
- Never call `announce_portal_update` with `send: true`, and don't send any real client email. Lucca will
  announce v2 himself.

## Done means

Every page in the design exists with real data, in light and dark. Old links redirect. Payments behave exactly
as before. Tests and build pass. It's deployed with a backup and a rollback tag. HANDOFF, README and ROADMAP are
updated. At the end, give Lucca a short summary: what shipped, what's left (the Dash editor if deferred, Invite,
GSC/GBP, the PDF), and anything he needs to do.
