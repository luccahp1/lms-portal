# Roadmap

Where the client portal is and what comes next. The *why* behind each feature lives in
[docs/spec.md](docs/spec.md); this file is the order we build things in. Tick items off as
they ship and move finished phases to the top.

**Strategy:** use it with our own clients first and build anything that only matters for
other agencies later. Every phase should either make clients stickier or cut our own admin
time, and keep running costs at $0 until the portal earns money.

---

## ✅ Phase 1: Core portal (live)

Live at **https://portal.londonmarketingsolutions.ca**: home server, Postgres 16, Cloudflare R2
for files, its own Cloudflare Tunnel.

- [x] Multi-tenant base (agency → clients), tenant isolation in the data layer, tested
- [x] Self sign-up via the agency's sign-up link, admin approval, password reset links
- [x] Client Home: monthly update, stats, requests, messages, "What we did for you"
- [x] Requests with comments and client approval
- [x] Messages (refreshes every 15s)
- [x] Files & approvals in R2, signed downloads, 8 GB total cap
- [x] Billing: manual invoices (draft → sent → paid)
- [x] Admin: clients, request inbox, sign-ups, per-client tabs
- [x] Rate limits on login / sign-up / reset
- [x] MCP endpoint (`/api/mcp`) so Claude can do any admin task, with admin API tokens ([docs/mcp.md](docs/mcp.md))

---

## ✅ Phase 2a: Results for clients (live 2026-11-03)

- [x] **Monthly reports**: visitors, page views, leads, sources, top pages, percent change against the
      month before (or the same days of last month while a month is in progress)
- [x] **Onboarding** (2026-11-11): ten site designs, start links, intake answers, project card. docs/adding-a-client.md
- [x] **Request website changes** (2026-11-11): the client's site in a frame with comment, edit-text, draw and page-note tools. docs/website-changes.md
- [x] **Website analytics** from the client's own site (anonymous counts in Cloudflare D1), refreshed hourly
- [x] **Google rankings** and **AI answer checks**, typed in LMS Dash and pushed to the portal
- [x] **Rankings forecast** three months ahead, with a range and a plain explanation
- [x] **To-dos**: what the client has to do themselves, with numbered steps and a link
- [x] **Brand kit**: business card and logo previews and downloads
- [x] **Billing**: current balance, overdue, payment instructions, paid to date
- [x] **Live updates** over SSE from Postgres `NOTIFY` (replaces polling)
- [x] **LMS Dash sync**: signed ticket webhook, `list_request_activity`, sync tools for rankings and invoices
- [ ] One login for LMS Dash and the portal (see Decisions)

## ✅ Portal v2 (2026-12-26)

- [x] New client layout: Home with "Needs you", Results, Work, Messages, Files, Billing, Settings, Simple view
- [x] Planned work and the "What this means" line, written by us through MCP
- [x] **Editor in LMS Dash** for planned work and the "What this means" line, and bell lines for
      `client.updated` and `file.reopened` (on Dash's main, goes live with its next deploy)
- [ ] **Google Business Profile** numbers. The Performance API needs Google's approval, so apply early
- [ ] **Search Console** clicks and searches in Results (Settings > Connected accounts is ready for both)
- [ ] The one-page snapshot as a real PDF file, instead of the browser's print
- [ ] Invite and remove people from Settings
- [ ] Brand kit "Download all" as a ZIP
- [ ] Emails for "You reply to a message" and "Something needs my OK" (the choices are already saved)
- [ ] GA4, only for a client who already uses it

## Next up: Housekeeping (small, do first)

Quick wins that protect what's live.

- [x] **Merge PR #1 into `main`.** Production runs from `main` since 2026-10-27.
- [ ] **Off-box database backups.** Nightly `pg_dump` of `lms_portal` copied to R2 (the
      server has one disk). Client data is the one thing we can't lose.
- [ ] **Uptime check** for `/login` (the server's health-check timer, or a free external
      monitor), so an outage doesn't go unnoticed.
- [ ] **CI on GitHub:** typecheck, lint, tests against a Postgres service, and build on
      every push.
- [ ] **Clean-up job:** delete expired sessions and used/expired password links nightly.
- [ ] **Onboard our real clients** and write the first monthly updates. Note what they
      actually use; it decides Phase 3.

## Phase 1.5: Email

Sending is set up (2026-12-02): hello@londonmarketingsolutions.ca through Google Workspace's SMTP,
with a send log so nothing goes twice. docs/client-emails.md.

- [x] Email the client when their monthly **invoice is out**, **3 days before it is due** if unpaid
      (autopay clients get a heads-up instead), and when their **monthly report** is published
- [x] "New in your portal" announcements, sent only when asked, linking to the website's Updates page

- [ ] Self-service **"Forgot password?"** (replaces admin-made reset links)
- [ ] Email to the client when their sign-up is **approved**
- [ ] Email to us on a **new sign-up** or **new request**
- [ ] Email to the client when we **reply**, **post the monthly update**, **share a file to
      approve**, or **send an invoice** (with a per-person on/off setting)

## Phase 2: Results modules

The "secondary" screens from the mockup: leads, performance, site health. Each client only
sees the modules for services they buy (needs a per-client module switch).

- [ ] **Per-client modules:** admin toggles which sections each client sees
- [ ] **Leads inbox:** the client's own website forms POST to the portal (a per-client key),
      New/Contacted status, count on Home. Website forms only, no email or call tracking.
- [x] **Performance:** visitors, top pages, sources. Built on each site's own D1 counters instead
      of Cloudflare Web Analytics (Phase 2a).
- [ ] **Site health:** uptime checks, SSL expiry, Google PageSpeed score, last deploy
- [ ] **Automatic work log** from git commits marked client-visible
- [ ] Big headline number on Home switches to leads this month (as in the mockup)

## Phase 3: Selling it to other agencies (beta)

Only once our own clients have used it for a couple of months. Start with the one agency we
know.

- [ ] Agency sign-up and onboarding
- [ ] Branding settings: logo upload, accent color, "Powered by [portal]" badge
- [ ] Per-agency storage limits (today's 8 GB cap is shared by all agencies)
- [ ] Agency billing with **Stripe** subscriptions, plan limits (clients, modules)
- [ ] Super-admin view for us
- [ ] Landing page + waitlist; product name and pricing decided
- [ ] **Hosting move:** managed Postgres + a Node host once agencies pay. Files are already
      in R2; it's a `DATABASE_URL` change plus a data copy.

## Phase 4: Grow

- [ ] Clients pay invoices online (Stripe), invoice PDFs, receipts
- [ ] SEO and Ads modules (Search Console, Google Ads, Meta)
- [ ] Custom domains per agency and a full white-label plan (no badge)
- [ ] Premium client tier (which modules are gated: decide from Phase 2 usage)
- [ ] More than one admin role (owner / staff), activity log

---

## Decisions still open

| Decision | Needed by |
|---|---|
| Portal product name | Phase 3 |
| Pricing for agencies; whether there's a premium client tier | Phase 3 |
| Analytics source if a client's site isn't on Cloudflare | Phase 2 |
| Merge LMS Dash and the portal behind one login (portal as the sign-in, Dash trusts it) or one app | After the Dash sync has run a month |

## Not doing (for now)

- Email inbox syncing or reading clients' email
- Lead sources other than the client's own website forms
- Docker / Kubernetes, or anything that needs more than the home server's 8 GB RAM
