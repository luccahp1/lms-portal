# lms-portal

London Marketing Solutions client portal. Next.js 15 (App Router, server actions), TypeScript,
Tailwind 4, Postgres 16 via Drizzle, R2 for files, Vitest. Live at
https://portal.londonmarketingsolutions.ca. Start with HANDOFF.md, then README.md.

## Rules

- All reads/writes go through `src/lib/data/*`, scoped by the `Viewer`. Tenant isolation lives
  there; pages, server actions and MCP tools never query the db for client data themselves.
- MCP tools (`src/lib/mcp/tools.ts`) call the same data functions as the admin pages. New admin
  feature = data function + page/action + MCP tool + test in `tests/`.
- Messages, comments, files and non-draft invoices are visible to the client. Confirm wording with
  Lucca before sending anything through the `lms-portal` MCP server.
- Adding a client: docs/adding-a-client.md (MCP: `new_client_guide`). Check it with
  **View as client** before telling the client it's ready.
- Schema change: edit `src/db/schema.ts`, `npm run db:generate`, commit the file in `drizzle/`.
- Deploying to luccaserver changes production: docs/deploy-home-server.md, and ask Lucca first.

## Checks

`npm run typecheck && npm run lint && npm test`, then `npm run build` (needs `DATABASE_URL` set).
Tests need a real Postgres: see the Gotchas in HANDOFF.md for the embedded-postgres setup.

## Gotchas

- "View as client" is a second cookie (`lms_preview`) read only by `requireClient()`. Server
  actions still use the real admin viewer; the portal wraps preview pages in a disabled fieldset.
- `.claude/` is gitignored; never commit it.
- Live updates: Postgres triggers (`drizzle/0004_live_notify.sql`) NOTIFY on every client table; a new
  client-visible table needs adding to that trigger list (new migration) or its pages won't refresh live.
- `clients.stats_token` is secret: `getClient`/`listClients` select explicit columns without it. Keep it that way.
- `src/instrumentation.ts` only imports `instrumentation-node.ts` under `NEXT_RUNTIME === "nodejs"`;
  importing db code directly there breaks the Edge build (`Can't resolve 'fs'`).
- Bash heredocs with long inline Python sometimes fail to parse ("unexpected EOF"); write the script to the
  scratchpad and run it instead.
- Performance notes and how to measure: docs/performance.md. Reads a layout and its page both make are
  wrapped in React `cache()` in `src/lib/data`; keep new shared reads wrapped too.
- A new long-lived response (another SSE route) must register with `trackStream` (`src/lib/live/hub.ts`)
  or restarts hang until systemd's 90 s stop timeout.
- LMS Dash is the source for rankings, AI answers and invoices; it pushes them here. Don't edit those
  by hand in the portal or the next Dash sync overwrites them. docs/live-updates-and-dash-sync.md.
- `src/kit/` is a copy of LMS Dash's `app/static/kit/`. Never edit it here: change it in lms-dash and run its `scripts/sync_kit.py`. Kit classes start with `k-`.
- `src/lib/auth/session.ts` imports `server-only`, so tests can't import it; pure helpers (homePath, dashUrl) live in `src/lib/auth/home.ts`.
- `next build` fails with "Unexpected end of JSON input" while `next dev` is running in the same folder (shared `.next`). Stop dev first.
- The review frame (`/site/<token>/...`) serves a client's own site through the portal. Everything it returns must keep the
  `sandbox` CSP from `frameHeaders()` and it must stay GET-only: that is what stops a client site's scripts acting as the portal.
  docs/website-changes.md. Bump `AGENT_VERSION` in `src/lib/review/proxy.ts` when `public/review-agent.js` changes.
- `src/templates/*.ts` are HTML inside a template literal: no backticks, no `${`, no backslashes in them.
- Review and intake writes refuse a viewer with `previewBy` set. Keep that in any new client-side write.
- `start_links`, `intakes`, `change_notes` and `clients` are on the live-notify trigger (migration 0010).
- Online payments (docs/online-payments.md): a Stripe payment lives in `online_payments`, never in `payments` (Dash's
  `sync_payments` replaces that set). Dash imports it via `list_online_payments` and sends it back with ref = `pi_...`.
  Tests fake Stripe on a local port (`STRIPE_API_BASE`). `online_payments` is on the live-notify trigger (0012).
- Autopay (docs/autopay.md): a saved card or PAD account, charged by `runAutopay` the day before each invoice is due;
  each charge is an `online_payments` row with `auto_invoice` set (unique per client and invoice, and the row id is
  Stripe's idempotency key). The 5% discount is a line Dash adds to the monthly draft from `list_autopay`, never a
  portal-side price change. Stripe webhooks route through `src/lib/data/stripe-events.ts`.
- Invoicing (Settled) is a paid add-on (docs/settled.md). Screens live in `src/settled` (ported from the Settled
  repo), all CSS scoped under `.stl` with tokens mapped onto the kit in `src/settled/styles/bridge.css`. They talk only
  to `/portal/invoicing/api/*` (the proxy), which uses the client's `clients.settled_api_key`: never select that
  column for a page. Switch it with MCP `set_client_invoicing`. `.stl` must not get `overflow: hidden` (breaks the
  sticky section bar); use `clip`.
- Client emails (docs/client-emails.md) go from hello@ via Gmail SMTP, logged in `email_sends` (one row per client, kind,
  key, written before sending). Never send a real one without Lucca's OK; test against `scripts/mail-catcher.ts`.
  `announce_portal_update` previews unless `send: true`, and nothing scheduled ever announces.
  Each scheduled email and autopay has an on/off switch (`automation_settings`, no row = off) and editable wording
  (`email_templates`, defaults in `src/lib/email/copy.ts`), both set from LMS Dash's Automations tab through MCP. The
  `.env` kill switches (`CLIENT_EMAILS=off`, `AUTOPAY=off`) sit above them. A new email kind needs a `KINDS` entry.
- Monthly reports publish themselves on the 1st from the hourly job (`publishDueReports`, src/lib/data/monthly-reports.ts).
  A published month is frozen: change it with MCP `publish_monthly_report` and `replace: true`, never by editing rows.
- Notifications bell (docs/notifications.md): a new client-facing event (anything a client should hear about) calls
  `notifyClient` in its data function, with an href to the page it is about and a `key` if it must happen once. It never
  throws. The team's bell is in LMS Dash; it learns about client actions from the webhook (`by`, `actor`).
- A client login can open more than one company (docs/multiple-companies.md): `viewer.clientId` is the session's open
  company, not `users.client_id`. To find a company's people use `belongsToClient`/`loginsByClient`
  (src/lib/data/companies.ts), never `eq(users.clientId, ...)`.
