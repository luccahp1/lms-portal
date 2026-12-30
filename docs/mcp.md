# MCP endpoint

The portal is also an MCP server, so an AI client such as Claude Code can do anything an agency
admin can do in the admin pages: read and write monthly updates and the work log, handle requests,
message clients, upload and read files, manage invoices, and approve sign-ups.

- URL: `https://portal.londonmarketingsolutions.ca/api/mcp`
- Transport: Streamable HTTP, stateless (one JSON-RPC message per POST, JSON reply, no sessions)
- Auth: `Authorization: Bearer lmsp_...`, a token tied to one agency admin

## How it works

`src/app/api/mcp/route.ts` checks the token and hands the message to `src/lib/mcp/protocol.ts`,
which implements `initialize`, `ping`, `tools/list` and `tools/call`. The tools in
`src/lib/mcp/tools.ts` call the same `src/lib/data` functions as the admin pages, so tenant
isolation, role checks and validation work the same way as in the UI. A token only works while
its owner is an active `agency_admin`, and it can only reach that admin's agency.

Tools that change data refresh the portal's pages afterwards. Tools are annotated `readOnlyHint`
or `destructiveHint` so clients can ask before deleting.

## Tools added for results and LMS Dash (2026-11-03)

| Tool | Does |
|---|---|
| `create_client_user` | Login for a client without the sign-up step; returns a set-password link |
| `set_stats_source`, `get_site_stats` | Connect a client site's analytics; read the stored copy |
| `sync_rankings`, `list_rankings` | Replace / read tracked Google searches and monthly positions |
| `sync_ai_answers` | Replace the AI answer checks |
| `upsert_invoice` | Create or update an invoice by number |
| `delete_invoice` | Remove one client's invoice by number (LMS Dash calls it when one is deleted, renumbered or moved there) |
| `sync_payments` | Replace a client's payments, monthly amount and credit (LMS Dash). New payments show the client a "Payment received" notice |
| `list_autopay` | Each client's autopay (saved card or bank account charged the day before each invoice is due): active, verifying, setting_up, off. LMS Dash gives active clients 5% off the monthly invoice ([autopay.md](autopay.md)) |
| `turn_off_autopay` | Turn a client's autopay off and remove their saved method from Stripe |
| `run_autopay` | Charge now whatever autopay would charge on its hourly run |
| `list_online_payments` | Payments clients made online on Billing (Stripe): processing, paid, failed, held. Asks Stripe about any still waiting. LMS Dash imports the paid ones ([online-payments.md](online-payments.md)) |
| `set_payment_instructions` | How clients pay, shown on Billing |
| `client_email_status` | Client emails ([client-emails.md](client-emails.md)): whether sending is set up, what the hourly job would send now, recent sends and failures |
| `check_mail_login` | Sign in to the mail server and hang up, sending nothing |
| `send_due_client_emails` | Send now what the hourly job would send (real clients: check `client_email_status` first) |
| `announce_portal_update` | "New in your portal" email. Previews unless `send: true`; only when Lucca asks and has approved the preview |
| `set_client_update_emails` | Turn announcement emails off or on for a client |
| `automation_status` | The Automations switches (LMS Dash > Automations): each one's state, who changed it, what holds it, and what would go out right now if it were on |
| `set_automation` | Turn one switch on or off (`client_emails`, `billing`, `due_soon`, `autopay_failed`, `report`, `autopay`) |
| `list_email_templates` / `get_email_template` | Which emails have edited wording; one email's fields, placeholders and current words |
| `save_email_template` / `reset_email_template` | Save edited wording (refused with the reason if a placeholder is unknown or a required field is empty); go back to the default |
| `preview_email_template` | Draw an email with given or saved words, sample numbers or a real client's. Sends nothing |
| `send_team_email` | A plain note to hello@ only. LMS Dash calls it for each website quote request |
| `send_test_email` / `save_email_draft` | One copy to hello@ only, or a draft in hello@'s Gmail. Neither writes to `email_sends` |
| `list_request_activity` | Requests changed since a time, with comments (Dash resync) |
| `delete_request` | Remove a test or spam ticket |
| `list_todos`, `save_todo`, `set_todo_status`, `delete_todo` | The client's To-dos |
| `upload_file` `folder: "brand"` | File into the client's Brand kit |

How LMS Dash uses them: [live-updates-and-dash-sync.md](live-updates-and-dash-sync.md).

## One login (2026-11-04)

| Tool | Does |
|---|---|
| `redeem_sso_link {token}` | Swaps the one-time token an admin got at sign-in for their email and name. LMS Dash calls it from `/sso`. [sso.md](sso.md) |

## Onboarding clients

`new_client_guide` returns the onboarding steps in order with the live sign-up link, and the
server's `instructions` tell clients to call it first. `get_overview`, `get_client` and
`create_client` include a `previewUrl` per client: the **View as client** page, which works in a
browser logged in as an admin. Full walkthrough: [adding-a-client.md](adding-a-client.md).

## Tokens

Run these on the server from `/srv/apps/lms-portal/src` (they read `.env`). Live since 2026-10-31; Claude Code on lucca-mainpc is connected as `lms-portal`.


```bash
npm run api-token -- create you@example.com "Claude Code"   # prints the token once
npm run api-token -- list you@example.com
npm run api-token -- revoke you@example.com "Claude Code"   # omit the label to revoke all
```

Only the sha256 of a token is stored (`api_tokens` table). A lost token can't be recovered:
revoke it and create a new one.

## Connecting Claude Code

```bash
claude mcp add --transport http --scope user lms-portal https://portal.londonmarketingsolutions.ca/api/mcp --header "Authorization: Bearer lmsp_..."
```

## Adding a tool

Add an entry to `tools` in `src/lib/mcp/tools.ts` with a zod input schema and a `run` that calls a
data-layer function. Mark it `readOnly` or `destructive` as appropriate, and cover it in
`tests/mcp.test.ts`.

## Onboarding and change notes (2026-11-11)

| Tool | What |
|---|---|
| `list_site_templates` | The site designs with a link to each |
| `create_start_link { clientId, contactName? }` | A client's personal start link (30 days). Returns the URL once |
| `get_intake { clientId }` | The design they picked, their note, their answers, the link's state |
| `save_intake { clientId, templateSlug?, templateNote?, answers? }` | Record a pick or answers made in a meeting. `templateSlug: "custom"` is a site we built for them |
| `set_client_stage { clientId, stage }` | discovery, design, build, review, launched, or "" |
| `set_review_source { clientId, url }` | What Request website changes loads; empty for the live site |
| `set_change_note_done { noteId, done }` | Tick a change note. The client sees it |

`get_request` and `list_request_activity` return `changeNotes`; `get_client_portal` returns
`intake` and `startLink`. See [adding-a-client.md](adding-a-client.md) and [website-changes.md](website-changes.md).
