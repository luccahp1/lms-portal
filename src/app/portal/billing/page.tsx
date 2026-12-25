import { requireClient } from "@/lib/auth/session";
import { getAgency, getClient } from "@/lib/data/clients";
import { balance, listInvoices } from "@/lib/data/invoices";
import { listPayments } from "@/lib/data/payments";
import { clientPayState, confirmReturn, markInvoicesViewed, type CheckoutOutcome } from "@/lib/data/online-pay";
import { confirmAutopayReturn, getAutopay, type SetupOutcome } from "@/lib/data/autopay";
import { autopayDay, lateFees, nextInvoice } from "@/lib/billing";
import { formatDate, formatDay, formatMoney, today } from "@/lib/format";
import { Count, KitHead, KitPill } from "@/components/kit";
import { Panel } from "@/components/portal";
import { InvoiceTable } from "@/components/features/InvoiceTable";
import { BillingFaq } from "@/components/features/BillingFaq";
import { AutopayCard } from "@/components/features/AutopayCard";

export const metadata = { title: "Billing" };

/** Why the Pay button sent them back (src/lib/pay.ts). */
const PAY_ERRORS: Record<string, string> = {
  preview: "This is a preview. Clients pay from their own login.",
  paid: "That invoice is already paid.",
  busy: "A payment for this is already on its way, so there's nothing to pay again.",
  nothing: "There's nothing to pay right now.",
  off: "Paying online isn't available right now.",
  failed: "The payment page didn't open. Please try again in a minute.",
};

const RETURNED: Partial<Record<CheckoutOutcome, string>> = {
  paid: "Thank you, your payment went through. It shows as received here, and your balance updates once we've applied it.",
  processing: "Thank you. Your bank debit is on its way. It takes a few business days to clear, and we'll mark it paid when it does.",
  held: "Thank you, we received your payment. We'll be in touch about it.",
};

const AUTOPAY_RETURNED: Partial<Record<SetupOutcome | "off", string>> = {
  active: "Autopay is on. We'll pay each invoice for you the day before it's due.",
  verifying: "Thanks. Stripe is confirming your bank account, which can take a few business days. Autopay starts as soon as it's done.",
  failed: "Stripe couldn't set up that payment method. Please try again or use a different one.",
  off: "Autopay is off. You'll pay each invoice yourself from this page.",
};

const PENDING_LABEL: Record<string, string> = { processing: "Bank debit clearing", paid: "Received, processing", held: "Received" };

export default async function BillingPage({ searchParams }: { searchParams: Promise<{ session?: string; autopay?: string; error?: string }> }) {
  const viewer = await requireClient();
  const params = await searchParams;
  // Back from Stripe's page: ask Stripe about it before drawing, so a missing webhook costs nothing.
  const returned = params.session ? await confirmReturn(viewer, params.session) : null;
  const setUp = params.autopay === "off" ? "off" : params.autopay ? await confirmAutopayReturn(viewer, params.autopay) : null;
  await markInvoicesViewed(viewer);
  const [agency, client, invoices, payments, pay, auto] = await Promise.all([
    getAgency(viewer),
    getClient(viewer),
    listInvoices(viewer),
    listPayments(viewer),
    clientPayState(viewer),
    getAutopay(viewer),
  ]);
  const autoOn = auto.status === "active";
  const covered = new Set(pay.covered);
  const canPay = pay.ready;
  const payError = params.error ? PAY_ERRORS[params.error] : undefined;
  const thanks = returned ? RETURNED[returned] : setUp ? AUTOPAY_RETURNED[setUp] : undefined;
  const now = today();
  const b = balance(invoices, now, client.creditCents);
  const late = client.lateFees ? lateFees(b.open, now) : { cents: 0, perMonthCents: 0 };
  const monthly = nextInvoice(client.monthlyCents, autoOn, now);
  const year = now.slice(0, 4);
  const paidThisYear = payments.filter((p) => p.paidOn.startsWith(year));

  return (
    <>
      <KitHead
        big
        title="Billing"
        sub="What you owe us, what you've paid, and every invoice. Billing your own customers lives in Invoicing, under Your tools."
      />
      {thanks && (
        <div className="k-notice" role="status">
          <div className="k-notice__m">{thanks}</div>
        </div>
      )}
      {payError && (
        <p className="k-late" role="alert">
          {payError}
        </p>
      )}
      {pay.failed.map((f) => (
        <p className="k-late" role="alert" key={f.id}>
          {f.auto ? (
            <>
              Autopay couldn&apos;t pay invoice {f.invoiceNumbers[0]} ({formatMoney(f.amountCents)}){f.problem ? `: ${f.problem}` : "."} Please pay it below, and check
              the card or bank account on file.
            </>
          ) : (
            <>Your bank debit of {formatMoney(f.amountCents)} didn&apos;t go through, so it hasn&apos;t been paid. You can pay again below.</>
          )}
        </p>
      ))}
      {b.open.length > 0 && (
        <Panel id="pay" title="To pay" sub={b.overdueCount ? `${formatMoney(b.overdue)} past due` : b.nextDue ? `Next payment due ${formatDate(b.nextDue)}` : "Due now"}>
          <div className="k-rows">
            {b.open.map((i) => (
              <div className="k-row flex-wrap sm:flex-nowrap" key={i.number} id={`pay-${i.number}`}>
                <span className="k-dot" />
                <div className="k-row__m">
                  <b>{i.description || `Invoice ${i.number}`}</b>
                  <small>
                    {i.number} · due {formatDate(i.dueOn)}
                  </small>
                </div>
                <div className="k-row__r">
                  {covered.has(i.number) ? (
                    <KitPill tone="jay">Processing</KitPill>
                  ) : autoOn && autopayDay(i.dueOn) >= now ? (
                    <KitPill tone="good">Autopay {formatDate(autopayDay(i.dueOn))}</KitPill>
                  ) : i.dueOn < now ? (
                    <KitPill tone="bad">Overdue</KitPill>
                  ) : i.partPaid ? (
                    <KitPill tone="jay">Part paid</KitPill>
                  ) : null}
                  <b>{formatMoney(i.leftCents)}</b>
                </div>
                {canPay && !covered.has(i.number) && (
                  // Its own full-width line on a phone, so the invoice name keeps its room.
                  <form action="/portal/billing/pay" method="post" className="w-full sm:w-auto">
                    <input type="hidden" name="invoice" value={i.number} />
                    <button type="submit" className="k-btn k-btn--sm w-full sm:w-auto" aria-label={`Pay invoice ${i.number}, ${formatMoney(i.leftCents)}`}>
                      Pay<span className="sm:hidden">&nbsp;{formatMoney(i.leftCents)}</span>
                    </button>
                  </form>
                )}
              </div>
            ))}
          </div>
          {canPay && b.open.length > 1 && !pay.balanceBusy && (
            <form action="/portal/billing/pay" method="post" className="k-acts mt-3">
              <input type="hidden" name="all" value="1" />
              <button type="submit" className="k-btn k-btn--pri">
                Pay full balance, {formatMoney(b.owing)}
              </button>
            </form>
          )}
          {canPay && (
            <p className="k-note mt-2">
              Pay by card, Apple Pay, Google Pay or bank debit (pre-authorized debit from a Canadian bank account) on Stripe&apos;s secure page.
              {pay.testMode && <strong> Test mode: only Stripe test cards work, and no money moves.</strong>}
            </p>
          )}
          {late.cents > 0 && (
            <p className="k-late">
              {formatMoney(late.cents)} is more than 30 days past due. Interest of 2% a month ({formatMoney(late.perMonthCents)}) can apply.
            </p>
          )}
          {agency.paymentInstructions && (
            <p className="k-note">
              <strong>{canPay ? "Or pay another way:" : "How to pay:"}</strong> {agency.paymentInstructions}
            </p>
          )}
        </Panel>
      )}

      <div className="p-figures k-reveal" id={b.open.length ? undefined : "pay"}>
        <div>
          <span>Balance</span>
          <b>
            <Count value={b.owing / 100} format="cents" />
          </b>
          <small className={b.overdueCount ? "is-late" : b.owing === 0 ? "is-good" : undefined}>
            {b.overdueCount ? `${formatMoney(b.overdue)} past due` : b.owing === 0 ? "All paid up. Thank you!" : b.nextDue ? `Due ${formatDate(b.nextDue)}` : "Due now"}
          </small>
          {b.credit > 0 && <small>You have a credit of {formatMoney(b.credit)}. It comes off your next invoice.</small>}
        </div>
        {monthly && (
          <div>
            <span>{autoOn ? "Monthly, with autopay" : "Monthly"}</span>
            <b>
              <Count value={monthly.cents / 100} format="cents" />
            </b>
            <small>
              Next invoice {formatDay(monthly.invoiceOn)}, {monthly.paysOn ? `paid ${formatDay(monthly.paysOn)}` : `due ${formatDay(monthly.dueOn)}`}
            </small>
          </div>
        )}
        <div>
          <span>Paid in {year}</span>
          <b>
            <Count value={paidThisYear.reduce((sum, p) => sum + p.amountCents, 0) / 100} format="cents" />
          </b>
          <small>
            {paidThisYear.length} {paidThisYear.length === 1 ? "payment" : "payments"}
          </small>
        </div>
      </div>

      <div className="p-aside">
        <div>
          <Panel id="invoices" title="Invoices">
            <InvoiceTable invoices={invoices} today={now} processing={pay.covered} />
          </Panel>
          <Panel id="payments" title="Payments" sub="Every payment we've received">
            {payments.length || pay.pending.length ? (
              <div className="k-rows">
                {pay.pending.map((p) => (
                  <div className="k-row" key={p.id}>
                    <div className="k-row__m">
                      <b>{formatMoney(p.amountCents)}</b>
                      <small>
                        {formatDate(p.paidOn ?? new Date(p.createdAt))} · {p.method || "Online"}
                        {p.kind === "invoice" ? ` · ${p.invoiceNumbers[0]}` : " · Full balance"}
                      </small>
                    </div>
                    <div className="k-row__r">
                      <KitPill tone="jay">{PENDING_LABEL[p.status] ?? "Processing"}</KitPill>
                    </div>
                  </div>
                ))}
                {payments.slice(0, 8).map((p) => (
                  <div className="k-row" key={p.id}>
                    <div className="k-row__m">
                      <b>{formatMoney(p.amountCents)}</b>
                      <small>
                        {formatDate(p.paidOn)}
                        {p.note ? ` · ${p.note}` : ""}
                      </small>
                    </div>
                    <div className="k-row__r">
                      <KitPill tone="good">Received</KitPill>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="k-note">Payments show here as soon as we receive them.</p>
            )}
          </Panel>
        </div>
        <aside>
          {(auto.available || auto.status !== "off") && (
            <AutopayCard autopay={auto} monthlyCents={client.monthlyCents} open={b.open} covered={pay.covered} today={now} testMode={pay.testMode} />
          )}
          <BillingFaq monthlyCents={client.monthlyCents} />
        </aside>
      </div>
    </>
  );
}
