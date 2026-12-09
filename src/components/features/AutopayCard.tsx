import { AUTOPAY_DISCOUNT, autopayDay, autopayMonthly, nextMonthly } from "@/lib/billing";
import { formatDate, formatMoney } from "@/lib/format";
import { KitCard, KitPill } from "@/components/kit";

type Autopay = { status: "setting_up" | "verifying" | "active" | "off"; label: string; problem: string };
type Due = { number: string; dueOn: string; leftCents: number };

const PCT = `${Math.round(AUTOPAY_DISCOUNT * 100)}%`;

/**
 * Autopay on the client's Billing page: turn it on (Stripe saves a card or bank account), see
 * what it will charge next, change the saved method, or turn it off. Plain forms, no scripts.
 */
export function AutopayCard({ autopay, monthlyCents, open, covered, today, testMode }: {
  autopay: Autopay;
  monthlyCents: number | null;
  /** Open invoices, oldest due first. */
  open: Due[];
  /** Invoice numbers with a payment already on the way. */
  covered: string[];
  today: string;
  testMode: boolean;
}) {
  const on = autopay.status === "active";
  const saving = monthlyCents ? monthlyCents - autopayMonthly(monthlyCents) : 0;
  const next = open.find((i) => !covered.includes(i.number) && autopayDay(i.dueOn) >= today);
  const monthly = nextMonthly(today);

  return (
    <KitCard id="autopay"
      c="violet"
      icon="check"
      title="Autopay"
      sub={on ? `On, with your ${autopay.label}` : autopay.status === "verifying" ? "Verifying your bank account" : `Save ${PCT} on your monthly fee`}
      span="k-s12"
      end={on ? <KitPill tone="good">On</KitPill> : autopay.status === "verifying" ? <KitPill tone="jay">Verifying</KitPill> : undefined}
      still
    >
      {on ? (
        <>
          <p className="k-note">
            We charge each invoice the day before it&apos;s due, so your monthly invoice is paid on the 15th. You don&apos;t need to do anything.
            {saving > 0 && <> You&apos;re saving {formatMoney(saving)} a month.</>}
          </p>
          <p className="k-note">
            {next ? (
              <>
                <strong>Next charge:</strong> {formatMoney(next.leftCents)} on {formatDate(autopayDay(next.dueOn))} for invoice {next.number}.
              </>
            ) : monthlyCents ? (
              <>
                <strong>Next charge:</strong> your next monthly invoice, on {formatDate(autopayDay(monthly.dueOn))}.
              </>
            ) : (
              <>Nothing to charge right now.</>
            )}
          </p>
          <div className="k-acts mt-3">
            <form action="/portal/billing/autopay" method="post">
              <input type="hidden" name="action" value="on" />
              <button type="submit" className="k-btn k-btn--sm">
                Change card or bank account
              </button>
            </form>
          </div>
          <details className="mt-3">
            <summary className="k-note cursor-pointer">Turn off autopay</summary>
            <p className="k-note mt-2">
              You&apos;ll pay each invoice yourself from this page{saving > 0 ? `, and the ${PCT} discount ends from your next monthly invoice` : ""}. Your saved{" "}
              {autopay.label} is removed.
            </p>
            <form action="/portal/billing/autopay" method="post" className="mt-2">
              <input type="hidden" name="action" value="off" />
              <button type="submit" className="k-btn k-btn--sm">
                Turn off autopay
              </button>
            </form>
          </details>
        </>
      ) : autopay.status === "verifying" ? (
        <p className="k-note">
          Stripe is confirming your bank account, which can take a few business days. Autopay starts as soon as it&apos;s done, and we&apos;ll show it here.
        </p>
      ) : (
        <>
          <p className="k-note">
            Connect a card or bank account once and we&apos;ll pay each invoice for you the day before it&apos;s due: your monthly invoice goes out on the 1st and is
            paid on the 15th.
            {monthlyCents ? (
              <>
                {" "}
                You get {PCT} off your monthly fee: <strong>{formatMoney(autopayMonthly(monthlyCents))}</strong> a month instead of {formatMoney(monthlyCents)},
                starting with your next monthly invoice.
              </>
            ) : null}
          </p>
          <form action="/portal/billing/autopay" method="post" className="k-acts mt-3">
            <input type="hidden" name="action" value="on" />
            <button type="submit" className="k-btn k-btn--pri">
              Set up autopay
            </button>
          </form>
          <p className="k-note mt-2">
            Card, Apple Pay, Google Pay or pre-authorized debit from a Canadian bank account, saved by Stripe. Nothing is charged until an invoice is due, and you can
            turn it off any time.
            {testMode && <strong> Test mode: only Stripe test cards work, and no money moves.</strong>}
          </p>
        </>
      )}
      {autopay.problem && (
        <p className="k-late mt-2" role="alert">
          {autopay.problem}
        </p>
      )}
    </KitCard>
  );
}
