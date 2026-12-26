import Link from "next/link";
import { setInvoiceStatusAction } from "@/app/actions";
import { formatDate, formatMoney } from "@/lib/format";
import { invoiceState, isPartPaid } from "@/lib/billing";
import { Tag } from "@/components/portal";
import { Empty } from "@/components/ui";
import type { InvoiceStatus } from "@/db/schema";

type Invoice = {
  id: string;
  number: string;
  description: string;
  amountCents: number;
  paidCents?: number;
  issuedOn: string;
  dueOn: string;
  status: InvoiceStatus;
};

const nextStatus: Partial<Record<InvoiceStatus, { to: InvoiceStatus; label: string }>> = {
  draft: { to: "sent", label: "Mark sent" },
  sent: { to: "paid", label: "Mark paid" },
};

export function InvoiceTable({
  invoices,
  admin = false,
  today,
  processing = [],
}: {
  invoices: Invoice[];
  admin?: boolean;
  today?: string;
  /** Invoice numbers with an online payment on its way (src/lib/data/online-pay.ts). */
  processing?: string[];
}) {
  if (invoices.length === 0) return <Empty>No invoices yet.</Empty>;
  return (
    <div className="p-scroll" tabIndex={0} role="region" aria-label="Invoices">
      <table className="p-table">
        <thead>
          <tr>
            <th scope="col">Invoice</th>
            <th scope="col" className="p-issued">Issued</th>
            <th scope="col">Due</th>
            <th scope="col">Amount</th>
            <th scope="col">Status</th>
            <th scope="col">
              <span className="sr-only">{admin ? "Change status" : "PDF"}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {invoices.map((inv) => {
            const status = invoiceState(inv, today, processing);
            const next = admin ? nextStatus[inv.status] : undefined;
            return (
              <tr key={inv.id}>
                <th scope="row">
                  <b>{inv.number}</b>
                  {inv.description && <small>{inv.description}</small>}
                </th>
                <td className="p-issued">{formatDate(inv.issuedOn)}</td>
                <td>{formatDate(inv.dueOn)}</td>
                <td>
                  {formatMoney(inv.amountCents)}
                  {isPartPaid(inv) && <small>{formatMoney(inv.amountCents - inv.paidCents!)} left</small>}
                </td>
                <td>
                  <Tag tone={status.tone}>{status.label}</Tag>
                </td>
                <td>
                  {next && (
                    <form action={setInvoiceStatusAction}>
                      <input type="hidden" name="invoiceId" value={inv.id} />
                      <input type="hidden" name="status" value={next.to} />
                      <button type="submit" className="cursor-pointer text-[13px] font-medium text-accent hover:underline">
                        {next.label}
                      </button>
                    </form>
                  )}
                  {!admin && (
                    <Link href={`/portal/billing/invoice/${encodeURIComponent(inv.number)}`} className="p-pdf" aria-label={`Invoice ${inv.number}, print or save as PDF`}>
                      PDF
                    </Link>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
