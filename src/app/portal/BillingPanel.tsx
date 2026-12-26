import type { Viewer } from "@/lib/data/viewer";
import type { getClient } from "@/lib/data/clients";
import { billingGlance } from "@/lib/data/billing-glance";
import { AUTOPAY_DISCOUNT } from "@/lib/billing";
import { formatDay, formatMoney } from "@/lib/format";
import { Count } from "@/components/kit";
import { Panel, PanelLink, Tag } from "@/components/portal";

/** Home: what they owe, and when the next invoice comes. */
export async function BillingPanel({ viewer, client }: { viewer: Viewer; client: Awaited<ReturnType<typeof getClient>> }) {
  const { owed, next, autopayOn, paysOn, processing } = await billingGlance(viewer, client);
  return (
    <Panel title="Billing" className="p-bill">
      <p className="p-bill__s">
        {processing ? (
          <>
            <Tag tone="jay">Processing</Tag> Your payment is on its way.
          </>
        ) : owed.overdueCount ? (
          <>
            <Tag tone="coral">Past due</Tag> {formatMoney(owed.overdue)} is past its due date.
          </>
        ) : owed.owing ? (
          <>
            <Tag tone="amber">Due {formatDay(owed.nextDue!)}</Tag> {paysOn ? `Autopay pays it on ${formatDay(paysOn)}.` : ""}
          </>
        ) : (
          <>
            <Tag tone="good">All paid up</Tag> Thank you!
          </>
        )}
      </p>
      <p className="p-figure">
        <Count value={owed.owing / 100} format="cents" /> <small>owing</small>
      </p>
      {next && (
        <p className="p-note">
          Next invoice{" "}
          <b>
            {formatDay(next.invoiceOn)}, {formatMoney(next.cents)}
          </b>
          {autopayOn ? (
            <>
              {" "}
              ({AUTOPAY_DISCOUNT * 100}% autopay discount). Autopay pays it on <b>{formatDay(next.paysOn!)}</b>, so there’s nothing to do.
            </>
          ) : (
            <>, due {formatDay(next.dueOn)}.</>
          )}
        </p>
      )}
      <PanelLink href="/portal/billing">Invoices and payments</PanelLink>
    </Panel>
  );
}
