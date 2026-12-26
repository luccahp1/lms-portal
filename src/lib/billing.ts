// Billing rules from the standard Website Services Agreement, the same for every client:
// monthly invoices go out on the 1st and are due in 15 days (the 16th); invoices unpaid after
// 30 days may be charged 2% a month. The FAQ text is shared with LMS Dash (src/kit/billing-faq.json,
// synced from lms-dash app/static/kit).
import faq from "@/kit/billing-faq.json";
import type { TagTone } from "@/components/portal";
import type { InvoiceStatus } from "@/db/schema";
import { formatMoney } from "@/lib/format";

export const INVOICE_DAY = 1;
export const DUE_DAY = 16;
export const LATE_AFTER_DAYS = 30;
export const LATE_RATE = 0.02;
// Autopay (docs/autopay.md): each invoice is charged this many days before it is due, so the
// monthly one (due the 16th) goes on the 15th. Clients on autopay get this much off the monthly fee.
export const AUTOPAY_DAYS_EARLY = 1;
export const AUTOPAY_DISCOUNT = 0.05;

/** The monthly fee with the autopay discount taken off, rounded to the cent. */
export function autopayMonthly(monthlyCents: number) {
  return monthlyCents - Math.round(monthlyCents * AUTOPAY_DISCOUNT);
}

/** The day autopay charges an invoice due on `dueOn`. */
export function autopayDay(dueOn: string) {
  const d = new Date(`${dueOn}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - AUTOPAY_DAYS_EARLY);
  return d.toISOString().slice(0, 10);
}

/** The next monthly invoice date (the next 1st after today) and the day it is due. */
export function nextMonthly(today: string) {
  const [y, m] = today.split("-").map(Number);
  const first = new Date(Date.UTC(y!, m!, INVOICE_DAY)); // m is 1-based, so this is next month
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  return { invoiceOn: iso(first), dueOn: iso(new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), DUE_DAY))) };
}

/** The next monthly invoice: what it comes to, when it goes out, and the day it is due or autopay pays it. */
export function nextInvoice(monthlyCents: number | null, autopayOn: boolean, today: string) {
  if (!monthlyCents) return null;
  const { invoiceOn, dueOn } = nextMonthly(today);
  return { cents: autopayOn ? autopayMonthly(monthlyCents) : monthlyCents, invoiceOn, dueOn, paysOn: autopayOn ? autopayDay(dueOn) : null };
}

function daysBetween(from: string, to: string) {
  return Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86_400_000);
}

/** Open invoices more than 30 days past due, with what 2% a month comes to. Nothing is charged. */
export function lateFees(open: { number: string; dueOn: string; leftCents: number }[], today: string) {
  const late = open.filter((i) => daysBetween(i.dueOn, today) > LATE_AFTER_DAYS);
  const cents = late.reduce((s, i) => s + i.leftCents, 0);
  return { late, cents, perMonthCents: Math.round(cents * LATE_RATE) };
}

type Standing = { number: string; status: InvoiceStatus; paidCents?: number; dueOn: string };

export const isPartPaid = (inv: Pick<Standing, "status" | "paidCents">) => inv.status === "sent" && (inv.paidCents ?? 0) > 0;

/** Where an invoice stands, in a word. */
export function invoiceState(
  inv: Standing,
  today?: string,
  processing: string[] = [],
): { label: string; tone: TagTone } {
  if (inv.status === "draft") return { label: "Draft", tone: "mute" };
  if (inv.status === "paid") return { label: "Paid", tone: "good" };
  if (processing.includes(inv.number)) return { label: "Processing", tone: "jay" };
  if (today && inv.dueOn < today) return { label: "Overdue", tone: "coral" };
  return isPartPaid(inv) ? { label: "Part paid", tone: "jay" } : { label: "Due", tone: "amber" };
}

export function faqItems(monthlyCents: number | null | undefined) {
  const monthly = monthlyCents ? `${formatMoney(monthlyCents)} a month` : "your monthly fee";
  return faq.items.map((i) => ({ q: i.q, a: i.a.replaceAll("{monthly}", monthly) }));
}
