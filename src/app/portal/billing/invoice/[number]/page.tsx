import Link from "next/link";
import { notFound } from "next/navigation";
import { requireClient } from "@/lib/auth/session";
import { getAgency, getClient } from "@/lib/data/clients";
import { getInvoice, leftOn } from "@/lib/data/invoices";
import { clientPayState } from "@/lib/data/online-pay";
import { NotFoundError } from "@/lib/data/viewer";
import { formatDate, formatMoney, today } from "@/lib/format";
import { KitHead } from "@/components/kit";
import { Tag } from "@/components/portal";
import { invoiceState } from "@/lib/billing";
import { PrintButton } from "@/components/features/PrintButton";

export const metadata = { title: "Invoice" };

/** One invoice on a page of its own, to print or save as a PDF. */
export default async function InvoicePage({ params }: { params: Promise<{ number: string }> }) {
  const viewer = await requireClient();
  const number = decodeURIComponent((await params).number);
  const [agency, client, pay, inv] = await Promise.all([
    getAgency(viewer),
    getClient(viewer),
    clientPayState(viewer),
    getInvoice(viewer, number).catch((err) => {
      if (err instanceof NotFoundError) notFound();
      throw err;
    }),
  ]);
  const status = invoiceState(inv, today(), pay.covered);
  const left = leftOn(inv);
  return (
    <>
      <div className="print:hidden">
        <Link href="/portal/billing#invoices" className="p-link">
          <span aria-hidden="true">←</span> Billing
        </Link>
        <KitHead title={`Invoice ${inv.number}`} actions={<PrintButton label="Print or save as PDF" />} />
      </div>
      <section className="p-card p-paper">
        <header>
          <div>
            <h2 className="p-h2">{agency.name}</h2>
            <p className="p-sub">Invoice {inv.number}</p>
          </div>
          <Tag tone={status.tone}>{status.label}</Tag>
        </header>
        <dl>
          <div>
            <dt>Billed to</dt>
            <dd>{client.name}</dd>
          </div>
          <div>
            <dt>Issued</dt>
            <dd>{formatDate(inv.issuedOn)}</dd>
          </div>
          <div>
            <dt>Due</dt>
            <dd>{formatDate(inv.dueOn)}</dd>
          </div>
        </dl>
        <table className="p-table">
          <thead>
            <tr>
              <th scope="col">Description</th>
              <th scope="col">Amount</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row">{inv.description || `Invoice ${inv.number}`}</th>
              <td>{formatMoney(inv.amountCents)}</td>
            </tr>
            <tr>
              <th scope="row">Paid</th>
              <td>{formatMoney(inv.amountCents - left)}</td>
            </tr>
            <tr>
              <th scope="row">
                <b>Left to pay</b>
              </th>
              <td>
                <b>{formatMoney(left)}</b>
              </td>
            </tr>
          </tbody>
        </table>
        {left > 0 && agency.paymentInstructions && (
          <p className="p-note">
            <b>How to pay:</b> {agency.paymentInstructions}
          </p>
        )}
        <p className="p-sub">A copy for your records, as of {formatDate(today())}. Amounts are in Canadian dollars.</p>
      </section>
    </>
  );
}
