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
(what each email holds), `src/lib/email/copy.ts` (the editable wording and its defaults),
`src/lib/email/rich.ts` (sanitizer and placeholders), `src/lib/email/layout.ts` (the LMS look),
`src/lib/email/send.ts` (SMTP). The hourly job in `src/instrumentation-node.ts` runs
`runClientEmails()`. Switches and saved wording: `src/lib/data/automations.ts`; what LMS Dash's
Automations tab asks for: `src/lib/data/automation-admin.ts`. Tests: `tests/emails.test.ts`.

## Switches (LMS Dash > Automations)

Lucca turns each automation on or off in LMS Dash's Automations tab. The switches live here, in
`automation_settings` (one row per agency and key, with who changed it and when; migration 0017),
because the portal's hourly job is what reads them. Dash only shows and changes them through MCP.

| Key | Off means |
|---|---|
| `client_emails` | The main switch. No scheduled email goes to any client, whatever the others say. |
| `billing` | No monthly invoice email. |
| `due_soon` | No reminder 3 days before an invoice is due (both the regular and the autopay version). |
| `autopay_failed` | No "Autopay couldn't pay" email. |
| `report` | No monthly report email. `emailed_at` stays empty, so the report goes once the switch is on. |
| `autopay` | `runAutopay` charges nothing. Saved cards and bank accounts stay saved. |

**Every switch starts off.** No row means off, so deploying this changed nothing. An email goes
only when the main switch and its own switch are both on. The `.env` lines stay above the switches
as hard stops: `CLIENT_EMAILS=off` stops every scheduled email and `AUTOPAY=off` stops every charge,
whatever the tab says. Portal update announcements have no switch; they only go by hand (below).

For each switch the tab shows what would go out right now if it were on (`planClientEmails`, and
`planAutopay` for charges), what is holding it (an `.env` line, no SMTP or Stripe, not the
production server, or the main switch), and "Going out this hour" lists what the job would send
with the switches as they are. MCP: `automation_status`, `set_automation`.

## Editing the wording

Every email's wording can be edited in the tab: subject, preview line, small heading, title, every
paragraph, button labels and footer, for billing, both reminders, autopay failed, the report and
update announcements. The invoice table, the totals and the report highlights still come from the
data. The default wording is in `src/lib/email/copy.ts`; an email with no saved wording uses it,
word for word what it said before this existed. Saved wording is one `email_templates` row per
agency and kind (migration 0017).

- **Placeholders** are `{name}`, inserted from a menu in the editor and shown as chips. Each email
  allows its own list (`KINDS` in copy.ts). An unknown placeholder, or a required field left empty,
  stops the save with a message naming the field. A placeholder the email has no value for at send
  time (say `{card}` with no saved card) stops that email and logs it, rather than sending a gap.
- **Formatting**: bold, italic, underline, links, text size, colour, alignment, bullet lists and two
  heading sizes. `rich.ts` keeps only those, drops everything else (scripts, iframes, `javascript:`
  links, classes, unknown styles), and `layout.ts` draws them with inline styles, so the result
  works in mail apps. The plain-text part is built from the same blocks.
- **Reset to default** deletes the saved row.
- **Preview** is drawn by the same `renderEmail`, with sample numbers or a real client's
  (`previewEmail` in emails.ts). **Send me a test** sends one copy to hello@ only, subject marked
  `[Test]`. **Save as Gmail draft** puts it in hello@'s Drafts, addressed to hello@
  (`src/lib/email/drafts.ts`, also used by `scripts/email-samples.ts --drafts`). Neither writes to
  `email_sends`, so a test never stops the real email.

MCP: `list_email_templates`, `get_email_template`, `save_email_template`, `reset_email_template`,
`preview_email_template`, `send_test_email`, `save_email_draft`.

**The monthly report page** (`/portal/results`) is not editable from the tab yet. It has no
intro paragraph; its headings are fixed strings in the React page. Making them editable would take
a per-agency `report_copy` row read by the page, editor fields for each heading plus an optional
intro, and a preview that renders the real page (renderEmail can't draw it). About a day of work;
waiting on Lucca's call.

## Estimates and invoices sent from LMS Dash

The **Send** button on a Dash estimate or invoice drafts an email, lets the person edit To, CC,
subject and message, then calls MCP `send_document_email` with those words and the PDF. The portal
sends it from hello@ through the same SMTP login, as a plain letter (no LMS template around it) with
the PDF attached (`src/lib/data/document-emails.ts`). It is a person's send, not a scheduled one, so
the Automations switches and `CLIENT_EMAILS=off` don't apply, and nothing is written to `email_sends`:
Dash logs it in its activity feed and marks the document sent. Admin tokens only; the attachment must
be a PDF under 8 MB. Tests: `tests/document-emails.test.ts`.

The message can come formatted (`html`, from Dash's editor: font, size, bold, italic, underline). It
goes through `parseRich` like edited email wording, so only what `rich.ts` knows survives; fonts are
limited to `FONTS` (mail-safe families). `signature` ({name, role, phone}) is drawn under it by
`layout.ts` `signatureHtml` / `signatureText`.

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

**Billing email.** LMS Dash makes the month's invoice on the 1st and marks it sent, or leaves a draft for a person to send when something needs a check (lms-dash docs/invoices.md).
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
`data.highlights` as bullets and a link to `/portal/results?month=YYYY-MM`; then `emailed_at` is set.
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

Live since 2026-12-09: `CLIENT_EMAILS=off` is out of `.env` and every email switch is on (the
autopay switch is still off). Still to do, after Lucca's OK: after a few weeks of clean DMARC
reports, tighten to `p=quarantine`.

`CLIENT_EMAILS=off` in `.env` stops the scheduled emails without a deploy. Gmail allows about 2,000
emails a day per account, far above what the portal sends.

## Trying it locally

```
npx tsx scripts/mail-catcher.ts 2525 .mail
SMTP_HOST=127.0.0.1 SMTP_PORT=2525 npx tsx scripts/email-samples.ts you@example.com
```

The catcher accepts everything, delivers nothing and writes `NNN.eml` and `NNN.html` into `.mail/`
(gitignored). Point a dev server at it the same way (`SMTP_HOST=127.0.0.1 SMTP_PORT=2525` in
`.env.local`) and MCP `send_due_client_emails` sends what is due to the catcher, for the emails
whose switches are on. Tests turn switches on with `switchOn()` from `tests/helpers.ts`.
