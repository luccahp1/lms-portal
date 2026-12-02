// What each client email says (docs/client-emails.md). Pure: data in, subject + html + text out,
// so tests can check the wording without a database or a mail server.
import { formatDate, formatMoney, formatMonthKey } from "@/lib/format";
import { renderEmail, type Block, type EmailContent } from "./layout";

type Row = Extract<Block, { rows: unknown }>["rows"][number];

export type Rendered = { subject: string; html: string; text: string };

const ACCOUNT_FOOTER = "You're getting this because you have a London Marketing Solutions client portal account. Questions? Just reply to this email.";

function done(subject: string, c: EmailContent): Rendered {
  return { subject, ...renderEmail(c) };
}

/** "Hi Sam," for one person, "Hi there," otherwise. */
export function greeting(names: string[]) {
  const first = names.length === 1 ? names[0]!.trim().split(/\s+/)[0] : "";
  return `Hi ${first && first.toLowerCase() !== "owner" ? first : "there"},`;
}

function monthName(month: string) {
  return formatMonthKey(month).split(" ")[0]!;
}

/* ── Billing: the month's invoice is out ─────────────────────────────── */

export type BillingLine = {
  number: string;
  description: string;
  dueOn: string;
  leftCents: number;
  /** Set when autopay will pay this one: the day it charges. */
  autopayOn?: string | null;
};

export function billingEmail(input: {
  names: string[];
  month: string; // YYYY-MM
  today: string;
  lines: BillingLine[];
  owingCents: number;
  autopayLabel?: string | null;
  payInstructions?: string;
  billingUrl: string;
}): Rendered {
  const m = monthName(input.month);
  const auto = input.lines.filter((l) => l.autopayOn);
  const toPay = input.lines.filter((l) => !l.autopayOn);
  const nextDue = toPay.map((l) => l.dueOn).filter((d) => d >= input.today).sort()[0];
  const overdue = toPay.filter((l) => l.dueOn < input.today);

  const rows: Row[] = input.lines.map((l) => ({
    label: l.description || `Invoice ${l.number}`,
    sub: `${l.number} · ${l.autopayOn ? `autopay ${formatDate(l.autopayOn)}` : l.dueOn < input.today ? `was due ${formatDate(l.dueOn)}` : `due ${formatDate(l.dueOn)}`}`,
    value: formatMoney(l.leftCents),
  }));
  rows.push({ label: "Total", value: formatMoney(input.owingCents), strong: true });

  const blocks: Block[] = [{ p: greeting(input.names) }, { p: `Your ${m} invoice is ready in your client portal. Here's what's on your account.` }, { rows }];
  if (!toPay.length) {
    const on = auto.map((l) => l.autopayOn!).sort()[0]!;
    blocks.push({ p: `You're on autopay, so there's nothing to do. We'll charge ${input.autopayLabel || "your saved payment method"} on ${formatDate(on)}, the day before it's due.` });
  } else {
    if (auto.length) blocks.push({ p: `Autopay will pay ${auto.length === 1 ? "invoice " + auto[0]!.number : auto.length + " of these"} for you. The rest needs paying yourself.` });
    const when = overdue.length
      ? `${overdue.length === 1 ? "One invoice is" : overdue.length + " invoices are"} past due, so please pay ${overdue.length === 1 ? "it" : "them"} as soon as you can.${nextDue ? ` The rest is due ${formatDate(nextDue)}.` : ""}`
      : `Please pay by ${formatDate(nextDue!)}.`;
    blocks.push({ p: `${when} The Pay button on your Billing page takes a card or a bank debit.` });
    if (input.payInstructions?.trim()) blocks.push({ small: input.payInstructions.trim() });
  }
  blocks.push({ button: { label: toPay.length ? "Pay in the portal" : "View billing", href: input.billingUrl } });

  const subject = toPay.length ? `Your ${m} invoice from London Marketing Solutions` : `Your ${m} invoice (paid by autopay)`;
  return done(subject, {
    preheader: toPay.length ? (overdue.length ? `${formatMoney(input.owingCents)} on your account, some of it past due.` : `${formatMoney(input.owingCents)} due ${formatDate(nextDue!)}.`) : `Autopay pays it on ${formatDate(auto.map((l) => l.autopayOn!).sort()[0]!)}.`,
    kicker: `Billing · ${formatMonthKey(input.month)}`,
    title: `Your ${m} invoice is ready`,
    blocks,
    footer: ACCOUNT_FOOTER,
  });
}

/* ── Due soon: 3 days before the due date, still unpaid ──────────────── */

export function dueSoonEmail(input: {
  names: string[];
  invoice: { number: string; description: string; dueOn: string; amountCents: number; leftCents: number };
  /** Autopay will pay it: the day and the saved method. */
  autopay?: { on: string; label: string } | null;
  billingUrl: string;
}): Rendered {
  const { invoice: i } = input;
  const what = i.description ? `invoice ${i.number} (${i.description})` : `invoice ${i.number}`;
  const partPaid = i.leftCents < i.amountCents;
  const rows: Row[] = [
    { label: i.description || `Invoice ${i.number}`, sub: `${i.number} · due ${formatDate(i.dueOn)}`, value: formatMoney(i.amountCents) },
    ...(partPaid ? [{ label: "Paid so far", value: `-${formatMoney(i.amountCents - i.leftCents)}` }] : []),
    { label: input.autopay ? "Autopay will charge" : "Left to pay", value: formatMoney(i.leftCents), strong: true },
  ];

  if (input.autopay) {
    return done(`Autopay will pay invoice ${i.number} on ${formatDate(input.autopay.on)}`, {
      preheader: `${formatMoney(i.leftCents)} to ${input.autopay.label}. Nothing to do.`,
      kicker: "Billing · autopay",
      title: `Autopay pays invoice ${i.number} on ${formatDate(input.autopay.on)}`,
      blocks: [
        { p: greeting(input.names) },
        { p: `A heads-up: we'll charge ${formatMoney(i.leftCents)} to ${input.autopay.label} on ${formatDate(input.autopay.on)} for ${what}. There's nothing to do on your end.` },
        { rows },
        { p: "Want it on a different card or bank account? Change it on your Billing page before then." },
        { button: { label: "View billing", href: input.billingUrl } },
      ],
      footer: ACCOUNT_FOOTER,
    });
  }

  return done(`Reminder: invoice ${i.number} is due ${formatDate(i.dueOn)}`, {
    preheader: `${formatMoney(i.leftCents)} left to pay.`,
    kicker: "Billing · reminder",
    title: `Invoice ${i.number} is due ${formatDate(i.dueOn)}`,
    blocks: [
      { p: greeting(input.names) },
      {
        p: `A quick reminder that ${what} is due in 3 days, on ${formatDate(i.dueOn)}.${partPaid ? ` Thanks for the ${formatMoney(i.amountCents - i.leftCents)} paid so far.` : ""}`,
      },
      { rows },
      { button: { label: "Pay now", href: input.billingUrl } },
      { small: "Already paid? Thank you, you can ignore this. An e-Transfer can take a day to show up on your account." },
    ],
    footer: ACCOUNT_FOOTER,
  });
}

/* ── Autopay couldn't charge ─────────────────────────────────────────── */

export function autopayFailedEmail(input: {
  names: string[];
  invoice: { number: string; description: string; dueOn: string; leftCents: number };
  label: string;
  problem: string;
  billingUrl: string;
}): Rendered {
  const { invoice: i } = input;
  const raw = input.problem.trim().replace(/\.$/, "");
  // Stripe's reasons are sentences ("Your card was declined"); after a colon they read lower case.
  const why = /^[A-Z][a-z]/.test(raw) ? raw[0]!.toLowerCase() + raw.slice(1) : raw;
  return done(`Autopay couldn't pay invoice ${i.number}`, {
    preheader: `Please pay ${formatMoney(i.leftCents)} from your Billing page.`,
    kicker: "Billing · autopay",
    title: `Autopay couldn't pay invoice ${i.number}`,
    blocks: [
      { p: greeting(input.names) },
      { p: `We tried to charge ${formatMoney(i.leftCents)} to ${input.label} for invoice ${i.number}, but it didn't go through${why ? `: ${why}` : ""}.` },
      { rows: [{ label: i.description || `Invoice ${i.number}`, sub: `${i.number} · due ${formatDate(i.dueOn)}`, value: formatMoney(i.leftCents), strong: true }] },
      { p: "Please pay it from your Billing page. Autopay doesn't try the same invoice again, so it's worth checking the card or bank account on file before next month." },
      { button: { label: "Pay now", href: input.billingUrl } },
    ],
    footer: ACCOUNT_FOOTER,
  });
}

/* ── Monthly report ready ────────────────────────────────────────────── */

export function reportEmail(input: { names: string[]; month: string; highlights: string[]; reportUrl: string }): Rendered {
  const m = monthName(input.month);
  const blocks: Block[] = [{ p: greeting(input.names) }, { p: `Your ${m} report is ready. Here's the short version.` }];
  if (input.highlights.length) blocks.push({ list: input.highlights });
  blocks.push(
    { button: { label: "Read the full report", href: input.reportUrl } },
    { small: "The full report has your website numbers, where visitors came from, your Google rankings and what we worked on. You can save it as a PDF from there." },
  );
  return done(`Your ${m} report is ready`, {
    preheader: input.highlights[0] ?? `How your website did in ${m}.`,
    kicker: `Monthly report · ${formatMonthKey(input.month)}`,
    title: `Your ${m} report`,
    blocks,
    footer: ACCOUNT_FOOTER,
  });
}

/* ── New in the portal (sent only when asked) ────────────────────────── */

export type UpdateSection = { heading: string; items: string[] };

export function updateEmail(input: {
  names: string[];
  title: string;
  summary: string[];
  sections: UpdateSection[];
  changelogUrl: string;
  portalUrl: string;
}): Rendered {
  const blocks: Block[] = [
    { p: greeting(input.names) },
    { p: "We've made some changes to your client portal. The short version:" },
    { list: input.summary },
    { button: { label: "Open your portal", href: input.portalUrl } },
    { rule: true },
  ];
  for (const s of input.sections) blocks.push({ h: s.heading }, { list: s.items });
  blocks.push({ p: "Every update we've made, with dates, is on our updates page." }, { button: { label: "See all updates", href: input.changelogUrl } });
  return done(input.title, {
    preheader: input.summary[0] ?? "",
    kicker: "New in your portal",
    title: input.title,
    blocks,
    footer: "You're getting this because you have a London Marketing Solutions client portal account. Rather not get update emails? Reply and we'll take you off the list.",
  });
}
