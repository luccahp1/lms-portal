// What each client email says (docs/client-emails.md). Pure: data in, subject + html + text out,
// so tests can check the wording without a database or a mail server. The words come from
// copy.ts (the defaults) or the agency's edited copy from LMS Dash's Automations tab; the numbers,
// tables and links always come from the data passed in.
import { formatDate, formatMoney, formatMonthKey } from "@/lib/format";
import { renderEmail, type Block } from "./layout";
import { withDefaults, type Copy, type TemplateKind } from "./copy";
import { fillLine, fillRich, joinRich, parseRich, sanitizeLine, type RichBlock, type Vars } from "./rich";

type Row = Extract<Block, { rows: unknown }>["rows"][number];

export type Rendered = { subject: string; html: string; text: string };

/** "Sam" for one person, "there" otherwise ("Hi {first_name},"). */
export function firstName(names: string[]) {
  const first = names.length === 1 ? names[0]!.trim().split(/\s+/)[0] : "";
  return first && first.toLowerCase() !== "owner" ? first : "there";
}

/** "Hi Sam," for one person, "Hi there," otherwise. */
export function greeting(names: string[]) {
  return `Hi ${firstName(names)},`;
}

function monthName(month: string) {
  return formatMonthKey(month).split(" ")[0]!;
}

/** The kind's words with these values filled in. Throws if a placeholder has no value. */
function words(kind: TemplateKind, copy: Copy | null | undefined, vars: Vars) {
  const c = withDefaults(kind, copy);
  return {
    line: (key: string) => fillLine(sanitizeLine(c[key] ?? ""), vars),
    rich: (key: string): RichBlock[] => fillRich(parseRich(c[key] ?? ""), vars),
  };
}

function done(subject: string, c: Parameters<typeof renderEmail>[0]): Rendered {
  return { subject, ...renderEmail(c) };
}

const r = (rich: RichBlock[], small = false): Block => (small ? { rich, small } : { rich });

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
  clientName?: string;
  copy?: Copy | null;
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

  const autoOn = auto.map((l) => l.autopayOn!).sort()[0];
  const newest = [...input.lines].sort((a, b) => a.dueOn.localeCompare(b.dueOn)).pop();
  const w = words("billing", input.copy, {
    first_name: firstName(input.names),
    client_name: input.clientName ?? "",
    month: m,
    month_year: formatMonthKey(input.month),
    amount: formatMoney(input.owingCents),
    due_date: formatDate(nextDue ?? toPay[0]?.dueOn ?? input.lines[0]?.dueOn ?? input.today),
    autopay_date: autoOn ? formatDate(autoOn) : "",
    card: input.autopayLabel || "your saved payment method",
    invoice_number: newest?.number ?? "",
    overdue_count: String(overdue.length),
    autopay_invoices: auto.length === 1 ? "invoice " + auto[0]!.number : `${auto.length} of these`,
  });

  const blocks: Block[] = [r(w.rich("greeting")), r(w.rich("intro")), { rows }];
  if (!toPay.length) {
    blocks.push(r(w.rich("all_autopay")));
  } else {
    if (auto.length) blocks.push(r(w.rich("some_autopay")));
    const when = overdue.length ? joinRich(w.rich(overdue.length === 1 ? "past_due_one" : "past_due_many"), nextDue ? w.rich("rest_due") : []) : w.rich("pay_by");
    blocks.push(r(joinRich(when, w.rich("pay_how"))));
    if (input.payInstructions?.trim()) blocks.push({ small: input.payInstructions.trim() });
  }
  blocks.push({ button: { label: w.line(toPay.length ? "button_pay" : "button_view"), href: input.billingUrl } });

  return done(w.line(toPay.length ? "subject" : "subject_autopay"), {
    preheader: w.line(toPay.length ? (overdue.length ? "preheader_overdue" : "preheader") : "preheader_autopay"),
    kicker: w.line("kicker"),
    title: w.line("title"),
    blocks,
    footer: w.line("footer"),
  });
}

/* ── Due soon: 3 days before the due date, still unpaid ──────────────── */

export function dueSoonEmail(input: {
  names: string[];
  invoice: { number: string; description: string; dueOn: string; amountCents: number; leftCents: number };
  /** Autopay will pay it: the day and the saved method. */
  autopay?: { on: string; label: string } | null;
  billingUrl: string;
  clientName?: string;
  /** The words: the reminder's, or the autopay heads-up's when autopay is set. */
  copy?: Copy | null;
}): Rendered {
  const { invoice: i } = input;
  const partPaid = i.leftCents < i.amountCents;
  const rows: Row[] = [
    { label: i.description || `Invoice ${i.number}`, sub: `${i.number} · due ${formatDate(i.dueOn)}`, value: formatMoney(i.amountCents) },
    ...(partPaid ? [{ label: "Paid so far", value: `-${formatMoney(i.amountCents - i.leftCents)}` }] : []),
    { label: input.autopay ? "Autopay will charge" : "Left to pay", value: formatMoney(i.leftCents), strong: true },
  ];
  const vars: Vars = {
    first_name: firstName(input.names),
    client_name: input.clientName ?? "",
    invoice_number: i.number,
    invoice: i.description ? `invoice ${i.number} (${i.description})` : `invoice ${i.number}`,
    invoice_description: i.description,
    amount: formatMoney(i.leftCents),
    invoice_total: formatMoney(i.amountCents),
    paid_so_far: formatMoney(i.amountCents - i.leftCents),
    due_date: formatDate(i.dueOn),
  };

  if (input.autopay) {
    const w = words("due_soon_autopay", input.copy, { ...vars, autopay_date: formatDate(input.autopay.on), card: input.autopay.label });
    return done(w.line("subject"), {
      preheader: w.line("preheader"),
      kicker: w.line("kicker"),
      title: w.line("title"),
      blocks: [r(w.rich("greeting")), r(w.rich("intro")), { rows }, r(w.rich("change")), { button: { label: w.line("button_view"), href: input.billingUrl } }],
      footer: w.line("footer"),
    });
  }

  const w = words("due_soon", input.copy, vars);
  return done(w.line("subject"), {
    preheader: w.line("preheader"),
    kicker: w.line("kicker"),
    title: w.line("title"),
    blocks: [
      r(w.rich("greeting")),
      r(joinRich(w.rich("intro"), partPaid ? w.rich("part_paid") : [])),
      { rows },
      { button: { label: w.line("button_pay"), href: input.billingUrl } },
      r(w.rich("note"), true),
    ],
    footer: w.line("footer"),
  });
}

/* ── Autopay couldn't charge ─────────────────────────────────────────── */

export function autopayFailedEmail(input: {
  names: string[];
  invoice: { number: string; description: string; dueOn: string; leftCents: number };
  label: string;
  problem: string;
  billingUrl: string;
  clientName?: string;
  copy?: Copy | null;
}): Rendered {
  const { invoice: i } = input;
  const raw = input.problem.trim().replace(/\.$/, "");
  // Stripe's reasons are sentences ("Your card was declined"); after a colon they read lower case.
  const why = /^[A-Z][a-z]/.test(raw) ? raw[0]!.toLowerCase() + raw.slice(1) : raw;
  const w = words("autopay_failed", input.copy, {
    first_name: firstName(input.names),
    client_name: input.clientName ?? "",
    invoice_number: i.number,
    invoice_description: i.description,
    amount: formatMoney(i.leftCents),
    card: input.label,
    reason: why,
    due_date: formatDate(i.dueOn),
  });
  return done(w.line("subject"), {
    preheader: w.line("preheader"),
    kicker: w.line("kicker"),
    title: w.line("title"),
    blocks: [
      r(w.rich("greeting")),
      r(w.rich(why ? "intro" : "intro_no_reason")),
      { rows: [{ label: i.description || `Invoice ${i.number}`, sub: `${i.number} · due ${formatDate(i.dueOn)}`, value: formatMoney(i.leftCents), strong: true }] },
      r(w.rich("next")),
      { button: { label: w.line("button_pay"), href: input.billingUrl } },
    ],
    footer: w.line("footer"),
  });
}

/* ── Monthly report ready ────────────────────────────────────────────── */

export function reportEmail(input: { names: string[]; month: string; highlights: string[]; reportUrl: string; clientName?: string; copy?: Copy | null }): Rendered {
  const m = monthName(input.month);
  const w = words("report", input.copy, {
    first_name: firstName(input.names),
    client_name: input.clientName ?? "",
    month: m,
    month_year: formatMonthKey(input.month),
    first_highlight: input.highlights[0] ?? "",
  });
  const blocks: Block[] = [r(w.rich("greeting")), r(w.rich("intro"))];
  if (input.highlights.length) blocks.push({ list: input.highlights });
  blocks.push({ button: { label: w.line("button_report"), href: input.reportUrl } }, r(w.rich("note"), true));
  return done(w.line("subject"), {
    preheader: w.line(input.highlights.length ? "preheader" : "preheader_empty"),
    kicker: w.line("kicker"),
    title: w.line("title"),
    blocks,
    footer: w.line("footer"),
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
  copy?: Copy | null;
}): Rendered {
  const w = words("update", input.copy, { first_name: firstName(input.names), title: input.title, first_summary: input.summary[0] ?? "" });
  const blocks: Block[] = [
    r(w.rich("greeting")),
    r(w.rich("intro")),
    { list: input.summary },
    { button: { label: w.line("button_portal"), href: input.portalUrl } },
    { rule: true },
  ];
  for (const s of input.sections) blocks.push({ h: s.heading }, { list: s.items });
  blocks.push(r(w.rich("outro")), { button: { label: w.line("button_changelog"), href: input.changelogUrl } });
  return done(w.line("subject"), {
    preheader: w.line("preheader"),
    kicker: w.line("kicker"),
    title: w.line("title"),
    blocks,
    footer: w.line("footer"),
  });
}
