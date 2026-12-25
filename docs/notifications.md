# Notifications bell

Every client has a bell in the top bar of the portal, next to the theme switch. It glows (with a
count) when something new came in since that person last opened it. Opening it stops the glow.
Each item leads to the page it is about.

Each client has their own list. People at the same client share the list, but each person has
their own "seen" mark (`users.notifications_seen_at`). An admin's **View as client** preview shows
the list but never marks it seen.

The team's bell (Lucca and Evan) lives in LMS Dash, not here: see lms-dash docs/notifications.md.
Client actions reach it through the existing Dash webhook (`src/lib/webhook.ts`), which now also
sends `actor` and `by` so Dash can tell a client's request or reply from our own.

## Where notifications come from

All of them are made by `notifyClient` in `src/lib/data/notifications.ts`, called from the data
functions as things happen. It never throws, so a failed notification never breaks the thing that
caused it.

| What happened | Made in | Leads to |
|---|---|---|
| Invoice sent (not a draft), changed amount or due date, paid | `noticeInvoiceChange` (invoices.ts: upsert, create, set status) | `/portal/billing#pay-<number>` |
| Payment recorded by Dash, or paid online | payments.ts `syncPayments`, online-pay.ts `tell` | `/portal/billing#payments` |
| Bank debit on its way, online payment failed, autopay charge failed | online-pay.ts `tell` | Billing or the invoice's Pay row |
| Monthly price changed, plan renamed | payments.ts `syncPayments`, clients.ts `updateClient` | `/portal/billing` |
| Autopay turned on, off, or waiting on the bank | autopay.ts `changed` | `/portal/billing#autopay` |
| Message from us | messages.ts `sendMessage` | `/portal/messages` |
| Our reply on a request, a request moved to in progress, review or done, a request we opened | requests.ts | `/portal/requests/<id>` |
| A website change note ticked done | review.ts `setNoteDone` | `/portal/requests/<id>` |
| A file from us, or one that needs their approval | files.ts `uploadFile` | `/portal/files` |
| A new to-do | todos.ts `saveTodo` | `/portal#needs-you` |
| Monthly report published | monthly-reports.ts | `/portal/results?month=YYYY-MM` |
| Monthly update note, a work log entry | updates.ts | `/portal` |
| "New in your portal" announcement sent | emails.ts `announceUpdate` (send: true) | `/portal` |
| Anything else, by hand | MCP `notify_client` | any `/portal...` path |

Things a client does themselves (their own message, reply or upload) never notify them.

## Reminders (hourly job)

`runNotificationReminders` runs every hour in production (`src/instrumentation-node.ts`):

- an invoice with something left on it, due within three days: "Invoice X is due ..." (or "Autopay
  will pay invoice X on ..." for a client on autopay);
- an invoice past due: "Invoice X is past due";
- an open to-do due tomorrow.

Each happens once per invoice and due date (the `key` column, unique per client). Money already on
its way for an invoice (a processing bank debit, a paid Stripe payment Dash has not recorded yet)
skips the reminder. These are in-app only, so the client email switches do not hold them.
`NOTIFICATION_REMINDERS=off` in `.env` turns them off.

## Links into a page

Billing has anchors so a link lands on the right spot: `#pay` (the balance card with the Pay
buttons), `#pay-<invoice number>` (that invoice's row and Pay button), `#payments`, `#autopay` and
`#invoices`. Next's client-side navigation does not move `:target`, so the bell finds the anchor
after navigating, scrolls to it and flashes it (`flashAnchor` in `src/components/NotificationBell.tsx`;
the flash style is `.k-main .is-target` in the kit).

Links are portal paths only: `cleanHref` drops anything that does not start with `/portal`, and
`notify_client` refuses one.

## Live updates

`notifications` is on the live-notify trigger (migration 0018), so the bell lights up the moment a
notification is added, without a reload.

## MCP

- `list_client_notifications` (clientId, limit): what is in a client's bell.
- `notify_client` (clientId, title, body?, href?): add one by hand. The client sees it: confirm the
  wording with Lucca first.
