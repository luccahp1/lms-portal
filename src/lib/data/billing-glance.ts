import { autopayDay, nextInvoice } from "@/lib/billing";
import { today } from "@/lib/format";
import { getAutopay } from "./autopay";
import { balance, listInvoices } from "./invoices";
import { clientPayState } from "./online-pay";
import type { Viewer } from "./viewer";

/** What Home says about money: what is owed, what is already on its way, and what comes next. */
export async function billingGlance(viewer: Viewer, client: { monthlyCents: number | null; creditCents: number }) {
  const [invoices, auto, pay] = await Promise.all([listInvoices(viewer), getAutopay(viewer), clientPayState(viewer)]);
  const now = today();
  const owed = balance(invoices, now, client.creditCents);
  const autopayOn = auto.status === "active";
  const unpaid = owed.open.filter((i) => !pay.covered.includes(i.number));
  const paysOn = unpaid.length > 0 && autopayOn && unpaid.every((i) => autopayDay(i.dueOn) >= now) ? autopayDay(unpaid[0]!.dueOn) : null;
  return {
    owed,
    autopayOn,
    /** Every open invoice has a payment on the way, so there is nothing to do. */
    processing: owed.open.length > 0 && unpaid.length === 0,
    /** The day autopay takes care of what is open. Null when they have to pay something themselves. */
    paysOn,
    next: nextInvoice(client.monthlyCents, autopayOn, now),
  };
}
