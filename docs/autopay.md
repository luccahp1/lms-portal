# Autopay

Clients can turn on autopay from their Billing page. They save a card (Apple Pay and Google Pay
included) or a Canadian business bank account (pre-authorized debit) with Stripe once, and the
portal then charges each sent invoice by itself the day before it is due. The monthly invoice goes
out on the 1st, is due the 16th, and is charged on the 15th. Clients on autopay get 5% off their
monthly fee.

PayPal is not offered: Stripe does not support it for Canadian accounts.

Code: `src/lib/data/autopay.ts` (all the rules), `src/lib/stripe.ts` (setup page, saved-method
charges), `src/lib/data/stripe-events.ts` (webhook routing), `src/app/portal/billing/autopay/route.ts`
(the buttons), `src/components/features/AutopayCard.tsx` (the Billing card),
`src/instrumentation-node.ts` (the hourly run). Constants: `AUTOPAY_DAYS_EARLY` and
`AUTOPAY_DISCOUNT` in `src/lib/billing.ts`. LMS Dash: `monthly_drafts()` and `AUTOPAY_LINE` in
`app/billing.py`, `autopay_clients()` in `app/portal.py`.

## What the client sees

- **Off:** an Autopay card with what they would pay a month with the discount and **Set up
  autopay**, which opens Stripe's page in setup mode. Nothing is charged there.
- **Verifying:** a bank account Stripe still has to confirm (it can take a few business days).
  Autopay starts when `setup_intent.succeeded` arrives.
- **On:** which card or account, the next charge (amount, day, invoice), **Change card or bank
  account** (autopay stays on with the old one until the new one is ready, then the old one is
  removed from Stripe), and **Turn off autopay** behind a confirm step. The Monthly tile shows the
  discounted amount and the charge day, and each open invoice autopay will pay shows
  "Autopay <day>".
- **A charge failed:** a red notice with Stripe's reason and the Pay button back on that invoice.

## The discount

LMS Dash owns invoices, so the discount is a line on the invoice: when Dash starts a client's
monthly draft on the 1st, it calls `list_autopay` and gives each client with status `active` an
**Autopay discount (5%)** line, negative, on the monthly lines before tax. The client sees it on the
invoice and the PDF, and the amount autopay charges is simply what the invoice says.

- Turning autopay on or off changes the next monthly invoice, not one already drafted. Editing the
  draft by hand before it is sent is how to change that.
- If the portal can't be asked, Dash drafts nothing and tries again next hour, so a monthly invoice
  is never made without a discount it should have.
- The line is never copied forward: the next month's draft takes the monthly lines without it and
  adds it again only if autopay is still on.

## Charging

`runAutopay` runs an hour after start and hourly after that (production only; `AUTOPAY=off` skips
it). Admins can run it now with the MCP tool `run_autopay`. It charges only for agencies whose
**Autopay charges saved cards** switch is on in LMS Dash > Automations (`automation_settings` key
`autopay`, off until Lucca turns it on; docs/client-emails.md, Switches). With it off, nothing is
charged and saved methods stay saved. `planAutopay` lists what it would charge right now; the tab
shows that list. An invoice is charged when:

- it is sent, with something left on it (its unpaid part is what is charged);
- its autopay day (the day before it is due, Toronto time) has come;
- it came due while autopay was on. An invoice already overdue when the client turned autopay on is
  not charged: that would be a surprise. The client pays it with Pay;
- no payment is already on its way for it. A Pay page the client left open is asked about first and
  closed, so it can't be paid as well.

Each charge is one `online_payments` row (`kind` "invoice", `autoInvoice` set) and one Stripe
PaymentIntent on the saved method. The row is written first and is unique per (client, invoice),
and its id is Stripe's idempotency key, so an invoice is charged at most once however often the
run repeats or crashes. If Stripe does not answer, the row stays open and the next run asks again
under the same key (which returns whatever Stripe did the first time) for up to 20 hours, then it
is marked failed with a note to check Stripe.

From there it is an ordinary online payment (docs/online-payments.md): paid goes to Dash with
`payment.updated`, Dash imports it with method "Card (autopay)" or "Bank debit (autopay)", and
`sync_payments` brings it back. A bank debit is "processing" until `payment_intent.succeeded`.

A declined card or bounced debit is **not retried**: the client sees why and pays with Pay, and
Dash hears `payment.updated` with status failed. Retrying a bank debit can cost the client NSF fees.

## PAD rules

The bank account gets a business PAD agreement with `payment_schedule: interval` and the text in
`AUTOPAY_MANDATE_TEXT` (debited the day before each invoice is due). Stripe shows the agreement and
emails the client a copy. Variable-amount PAD needs notice of the amount and date before each
debit; the invoice going out on the 1st (amount and due date, debited on the 15th) is that notice.
Keep monthly invoices going out on the 1st.

## Setup (Lucca, in LMS's Stripe account)

Nothing new to turn on in Payment methods: autopay uses the same Cards and Canadian pre-authorized
debits as the Pay buttons. In **Developers, Webhooks**, edit the existing
`/api/pay/stripe` endpoint and add these events (the full list is `WEBHOOK_EVENTS` in
`src/lib/data/stripe-events.ts`):

- `setup_intent.succeeded`, `setup_intent.setup_failed`
- `payment_intent.succeeded`, `payment_intent.processing`, `payment_intent.payment_failed`,
  `payment_intent.canceled`

A restricted key (`rk_...`) also needs write on Customers, SetupIntents, PaymentIntents and
PaymentMethods. Try it in test mode first: card `4242 4242 4242 4242` saves and charges; card
`4000 0000 0000 0341` saves and then declines when charged.

## MCP tools

| Tool | What it does |
| --- | --- |
| `list_autopay` | Each client's autopay: status (active, verifying, setting_up, off), the saved method's label, since when. Dash reads it for the discount. |
| `turn_off_autopay` | Turn a client's autopay off and remove their saved method from Stripe. |
| `run_autopay` | Charge now whatever is due (the hourly run, for one client or all). |

## Not covered

- Refunds are done in Stripe by hand, as for the Pay buttons.
- A client changing their mind about an invoice already charged: refund in Stripe, remove the
  payment in Dash.
