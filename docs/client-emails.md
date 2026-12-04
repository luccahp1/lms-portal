# Client emails

The portal emails clients from **hello@londonmarketingsolutions.ca** so they hear about their
account without opening the portal. Each email goes to every active portal login of that client
(for Maple Rental, office@maplerental.ca). Replies go to hello@.

| Email | When | Key (sent once per client) |
|---|---|---|
| **Your December invoice is ready** | From 8 am on the 1st, or the first hourly run after that once the client has a *sent* invoice dated this month | `billing` / `YYYY-MM` |
| **Reminder: invoice X is due Dec 16** | 3 days before an invoice's due date (and up to the day before), only if something is still left on it | `due_soon` / invoice number |
| **Autopay couldn't pay invoice X** | The first run after an automatic charge fails (within 3 days of it failing), if the invoice still has something left on it | `autopay_failed` / the online payment's id |
| **Your November report is ready** | From 8 am once last month's report is published (`monthly_reports.emailed_at` null) | `report` / `YYYY-MM` |
| **New in your portal: ...** | Only when someone runs MCP `announce_portal_update` with `send: true` | `update` / release id |

Code: `src/lib/data/emails.ts` (who gets what, the send log), `src/lib/email/messages.ts`
(wording), `src/lib/email/layout.ts` (the LMS look), `src/lib/email/send.ts` (SMTP). The hourly
job in `src/instrumentation-node.ts` runs `runClientEmails()`. Tests: `tests/emails.test.ts`.

## Who sends: the portal, not LMS Dash

LMS Dash owns invoices and payments and pushes them here, so it might look like Dash should send
billing emails. The portal sends them because only the portal knows:

- who logs in for each client (the email addresses on file are portal logins);
- whether the client is on autopay, with which card, and whether a charge for this invoice already
  happened or failed;
- which Stripe payments are on their way but not yet recorded by Dash. A client who paid by bank
  debit yesterday still shows as owing in Dash; the portal knows not to remind them.

Dash stays the source of the numbers: every amount in an email is read from the invoices Dash
pushed (`balance()` / `leftOn()` rules in `src/lib/data/invoices.ts`). No email changes anything.

## The rules

**Billing email.** LMS Dash starts the month's invoice as a draft on the 1st and a person sends it.
The email waits for that: it goes the first hourly run (from 8 am Toronto time) after the client
has a sent invoice whose issue date is in the current month, so normally on the 1st. It lists every
invoice with something still left on it (not just the new one), the total, and when to pay; past-due
invoices are called out. An invoice with an online payment on its way is left out. With nothing
sent this month, there is no billing email that month.

**Due-soon reminder.** For each sent invoice with something left on it, when today is between 3
days before the due date and the day before. Not sent when:

- it is fully paid (paid status, or `paidCents` covers it). Part paid counts as unpaid: the email
  shows what is left and thanks them for what they paid;
- an online payment for it is processing or received and not yet recorded by Dash;
- a billing email listing it went out in the last 3 days (an invoice sent on the 14th and due the
  16th gets one email, not two).

**Autopay clients get a different reminder, not none.** When autopay will pay the invoice (autopay
on with a saved method, the invoice came due while autopay was on, no automatic charge made for it
yet, same rule as `runAutopay`), the reminder becomes a heads-up: "Autopay will pay invoice X on
Dec 15", with the amount and the saved card or bank account, and nothing to do. It is the usual
courtesy before a pre-authorized debit and gives them a chance to change the card first. If
the automatic charge failed (it runs the day before the due date, after the heads-up), they get
the "Autopay couldn't pay" email below instead of a second reminder. An invoice autopay won't
charge (it was due before autopay went on, or an earlier charge for it failed) gets the ordinary
"please pay" reminder. The billing email
on the 1st says the same: "You're on autopay, so there's nothing to do".

**Autopay failed.** Autopay never retries a failed charge (docs/autopay.md), so the client has to
pay it: the email gives Stripe's reason (`online_payments.problem`) and a Pay now link. It is found
by the hourly job from failed rows with `auto_invoice` set, so autopay's own code needs no hook.
Only failures from the last 3 days, so a deploy doesn't dig up old ones.

**PAD notice.** For a bank account on autopay, the billing email on the 1st (amount and the debit
date) is the pre-debit notice docs/autopay.md relies on, so its date comes from the same
`autopayDay()` the charge uses.

**Report email.** One per published report for last month that has `emailed_at` null, with its
`data.highlights` as bullets and a link to `/portal/reports?month=YYYY-MM`; then `emailed_at` is set.
Reports of older months are never emailed (a backfill doesn't spam). Rebuilding a report with
`publish_monthly_report replace: true` doesn't email again.

**Update announcement.** Never scheduled. A later session runs it when Lucca asks ("let the clients
know about the new updates"):

1. Add the release to https://londonmarketingsolutions.ca/updates.html (`lms-website/updates.html`,
   newest first, `id` = the release date, New / Changed / Fixed) and push lms-website (that deploys).
2. MCP `announce_portal_update` with `release`, `title`, `summary` (the short version, 1 to 5 lines)
   and `sections` (the long version). Without `send` it returns the email text and who would get
   it, sending nothing.
3. Optional: `testTo: "hello@londonmarketingsolutions.ca"` sends one copy there and records nothing.
4. Show Lucca the preview. Only after his yes: the same call with `send: true`.

Each client gets a release once. A client who asks to stop: `set_client_update_emails { on: false }`
(billing and report emails still go; they are about their own account).

## Never twice

Every send is a row in `email_sends`, unique on (client, kind, key), inserted *before* the email
goes. A rerun, a restart or two processes at once find the row and skip. A row left at `sending`
(the process died mid-send) is never retried, because the email may have gone. A `failed` row (the
mail server refused) is retried on the next hourly runs, 3 tries in all. `client_email_status`
shows recent sends, failures with the server's reason, and what would go right now.

## Setup (Lucca)

londonmarketingsolutions.ca mail is on Google Workspace (MX `smtp.google.com`, SPF includes
`_spf.google.com`, DKIM `google._domainkey` published). The portal signs in to Gmail's SMTP as
hello@ with an app password, so Google signs each email for the domain and it lands like any email
from hello@ (and shows in hello@'s Sent folder).

Done on 2026-12-04: 2-Step Verification is on for hello@, an app password named "lms-portal"
exists, the server `.env` has the SMTP settings below (backup of the old file:
`/srv/backups/lms-portal/env.20261204-220913.pre-smtp.bak`), the Gmail login was checked without
sending anything, and DMARC is published (TXT `_dmarc` =
`v=DMARC1; p=none; rua=mailto:hello@londonmarketingsolutions.ca`, Cloudflare, LMS account).

```
SMTP_HOST=smtp.gmail.com
SMTP_PORT=465
SMTP_USER=hello@londonmarketingsolutions.ca
SMTP_PASS=<the app password, 16 letters, no spaces>
```

(`MAIL_FROM` defaults to `London Marketing Solutions <hello@londonmarketingsolutions.ca>`.) To
replace the password, paste it on the server so it never shows on screen, and strip the `\r` a
Windows clipboard adds (a trailing `\r` makes Gmail refuse the login):
`read -rs p; p=${p%$'\r'}; p=${p// /}; sed -i "s|^SMTP_PASS=.*|SMTP_PASS=$p|" .env; unset p`.

Deployed 2026-12-04 with `CLIENT_EMAILS=off`. To see every email in hello@'s Gmail as a draft
(the real ones the job would send now, plus a sample of each kind), sending nothing: in
`/srv/apps/lms-portal/src`, `npx tsx --env-file=.env scripts/email-samples.ts --drafts`.

Still to do, each after Lucca's OK:

1. Remove `CLIENT_EMAILS=off` from `.env` and restart `lms-portal` to start sending.
2. After a few weeks of clean DMARC reports, tighten to `p=quarantine`.

`CLIENT_EMAILS=off` in `.env` stops the scheduled emails without a deploy. Gmail allows about 2,000
emails a day per account, far above what the portal sends.

## Trying it locally

```
npx tsx scripts/mail-catcher.ts 2525 .mail
SMTP_HOST=127.0.0.1 SMTP_PORT=2525 npx tsx scripts/email-samples.ts you@example.com
```

The catcher accepts everything, delivers nothing and writes `NNN.eml` and `NNN.html` into `.mail/`
(gitignored). Point a dev server at it the same way (`SMTP_HOST=127.0.0.1 SMTP_PORT=2525` in
`.env.local`) and MCP `send_due_client_emails` sends what is due to the catcher.
