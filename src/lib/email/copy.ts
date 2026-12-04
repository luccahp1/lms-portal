// The words in each client email, field by field (docs/client-emails.md, "Editing the wording").
// The defaults here are the built-in wording; LMS Dash's Automations editor can replace any field
// for the agency (email_templates), and "Reset to default" brings these back. The numbers, the
// invoice table, the report highlights and the button links always come from the data: only the
// words around them change. Pure, so the editor, the tests and the senders share it.
import { parseRich, placeholderProblems, richProblems, sanitizeLine, sanitizeRich } from "./rich";

export const TEMPLATE_KINDS = ["billing", "due_soon", "due_soon_autopay", "autopay_failed", "report", "update"] as const;
export type TemplateKind = (typeof TEMPLATE_KINDS)[number];

/** line: one line of plain text. label: a button's words. rich: paragraphs, lists, headings, formatting. */
export type FieldType = "line" | "label" | "rich";

export type FieldSpec = { key: string; label: string; type: FieldType; when?: string; small?: boolean; required?: boolean };
/** Data the email draws itself, shown in the editor where it sits. */
export type FixedItem = { fixed: string; label: string };
export type LayoutItem = FieldSpec | FixedItem;

export type Placeholder = { name: string; about: string };

export type KindSpec = {
  kind: TemplateKind;
  name: string;
  /** Which automation switch sends it (null: only sent by hand). */
  automation: "billing" | "due_soon" | "autopay_failed" | "report" | null;
  about: string;
  placeholders: Placeholder[];
  /** Subject, preheader and kicker first, then the body in the order it reads, then the footer. */
  fields: LayoutItem[];
  defaults: Record<string, string>;
};

export type Copy = Record<string, string>;

const FOOTER = "You're getting this because you have a London Marketing Solutions client portal account. Questions? Just reply to this email.";

const P = {
  first_name: { name: "first_name", about: "The client's first name, or \"there\" when several people get it" },
  client_name: { name: "client_name", about: "The business name" },
  month: { name: "month", about: "Month name, e.g. December" },
  month_year: { name: "month_year", about: "Month and year, e.g. December 2026" },
  amount: { name: "amount", about: "The amount, e.g. $365.00" },
  due_date: { name: "due_date", about: "Due date, e.g. Dec 16, 2026" },
  autopay_date: { name: "autopay_date", about: "The day autopay charges, e.g. Dec 15, 2026" },
  card: { name: "card", about: "The saved card or bank account, e.g. Visa ending 4242" },
  invoice_number: { name: "invoice_number", about: "Invoice number, e.g. LMS-0012" },
  invoice: { name: "invoice", about: "\"invoice LMS-0012 (Monthly services)\"" },
  invoice_description: { name: "invoice_description", about: "What the invoice is for" },
} satisfies Record<string, Placeholder>;

const line = (key: string, label: string, extra: Partial<FieldSpec> = {}): FieldSpec => ({ key, label, type: "line", required: true, ...extra });
const rich = (key: string, label: string, extra: Partial<FieldSpec> = {}): FieldSpec => ({ key, label, type: "rich", ...extra });
const button = (key: string, label: string, when?: string): FieldSpec => ({ key, label, type: "label", required: true, ...(when ? { when } : {}) });

export const KINDS: Record<TemplateKind, KindSpec> = {
  billing: {
    kind: "billing",
    name: "Monthly invoice",
    automation: "billing",
    about: "From 8 am once the month's invoice is sent in LMS Dash (normally the 1st). Lists everything still owing.",
    placeholders: [
      P.first_name,
      P.client_name,
      P.month,
      P.month_year,
      { name: "amount", about: "Total on the account, e.g. $515.00" },
      { name: "due_date", about: "The next due date of what they pay themselves" },
      P.autopay_date,
      P.card,
      { name: "invoice_number", about: "The newest invoice's number" },
      { name: "overdue_count", about: "How many invoices are past due" },
      { name: "autopay_invoices", about: "\"invoice LMS-0012\" or \"2 of these\": what autopay pays" },
    ],
    fields: [
      line("subject", "Subject", { when: "Something to pay" }),
      line("subject_autopay", "Subject", { when: "Everything is on autopay" }),
      line("preheader", "Preview line", { when: "Nothing past due", required: false }),
      line("preheader_overdue", "Preview line", { when: "Something past due", required: false }),
      line("preheader_autopay", "Preview line", { when: "Everything is on autopay", required: false }),
      line("kicker", "Small heading", { required: false }),
      line("title", "Title"),
      rich("greeting", "Greeting"),
      rich("intro", "Opening"),
      { fixed: "invoice_table", label: "Invoice table: each invoice, what's left, the total" },
      rich("all_autopay", "Everything on autopay", { when: "Everything is on autopay" }),
      rich("some_autopay", "Some on autopay", { when: "Autopay pays some, the rest is theirs to pay" }),
      rich("pay_by", "When to pay", { when: "Nothing past due" }),
      rich("past_due_one", "Past due", { when: "One invoice past due" }),
      rich("past_due_many", "Past due", { when: "Several invoices past due" }),
      rich("rest_due", "The rest", { when: "Past due, and more due later" }),
      rich("pay_how", "How to pay", { when: "Something to pay" }),
      { fixed: "pay_instructions", label: "Payment instructions from portal settings (e-Transfer etc.)" },
      button("button_pay", "Button", "Something to pay"),
      button("button_view", "Button", "Everything is on autopay"),
      line("footer", "Footer"),
    ],
    defaults: {
      subject: "Your {month} invoice from London Marketing Solutions",
      subject_autopay: "Your {month} invoice (paid by autopay)",
      preheader: "{amount} due {due_date}.",
      preheader_overdue: "{amount} on your account, some of it past due.",
      preheader_autopay: "Autopay pays it on {autopay_date}.",
      kicker: "Billing · {month_year}",
      title: "Your {month} invoice is ready",
      greeting: "Hi {first_name},",
      intro: "Your {month} invoice is ready in your client portal. Here's what's on your account.",
      all_autopay: "You're on autopay, so there's nothing to do. We'll charge {card} on {autopay_date}, the day before it's due.",
      some_autopay: "Autopay will pay {autopay_invoices} for you. The rest needs paying yourself.",
      pay_by: "Please pay by {due_date}.",
      past_due_one: "One invoice is past due, so please pay it as soon as you can.",
      past_due_many: "{overdue_count} invoices are past due, so please pay them as soon as you can.",
      rest_due: "The rest is due {due_date}.",
      pay_how: "The Pay button on your Billing page takes a card or a bank debit.",
      button_pay: "Pay in the portal",
      button_view: "View billing",
      footer: FOOTER,
    },
  },
  due_soon: {
    kind: "due_soon",
    name: "Invoice reminder",
    automation: "due_soon",
    about: "3 days before an invoice is due, if something is still left on it and autopay won't pay it.",
    placeholders: [
      P.first_name,
      P.client_name,
      P.invoice_number,
      P.invoice,
      P.invoice_description,
      { name: "amount", about: "What's left to pay" },
      { name: "invoice_total", about: "The invoice's full amount" },
      { name: "paid_so_far", about: "What they've paid on it already" },
      P.due_date,
    ],
    fields: [
      line("subject", "Subject"),
      line("preheader", "Preview line", { required: false }),
      line("kicker", "Small heading", { required: false }),
      line("title", "Title"),
      rich("greeting", "Greeting"),
      rich("intro", "Opening"),
      rich("part_paid", "Part paid", { when: "They've paid some of it" }),
      { fixed: "invoice_table", label: "Invoice table: the invoice, paid so far, left to pay" },
      button("button_pay", "Button"),
      rich("note", "Small print", { small: true }),
      line("footer", "Footer"),
    ],
    defaults: {
      subject: "Reminder: invoice {invoice_number} is due {due_date}",
      preheader: "{amount} left to pay.",
      kicker: "Billing · reminder",
      title: "Invoice {invoice_number} is due {due_date}",
      greeting: "Hi {first_name},",
      intro: "A quick reminder that {invoice} is due in 3 days, on {due_date}.",
      part_paid: "Thanks for the {paid_so_far} paid so far.",
      button_pay: "Pay now",
      note: "Already paid? Thank you, you can ignore this. An e-Transfer can take a day to show up on your account.",
      footer: FOOTER,
    },
  },
  due_soon_autopay: {
    kind: "due_soon_autopay",
    name: "Invoice reminder, autopay",
    automation: "due_soon",
    about: "Instead of the reminder, 3 days before an invoice autopay will pay: a heads-up that the charge is coming.",
    placeholders: [P.first_name, P.client_name, P.invoice_number, P.invoice, P.invoice_description, { name: "amount", about: "What autopay will charge" }, P.due_date, P.autopay_date, P.card],
    fields: [
      line("subject", "Subject"),
      line("preheader", "Preview line", { required: false }),
      line("kicker", "Small heading", { required: false }),
      line("title", "Title"),
      rich("greeting", "Greeting"),
      rich("intro", "Opening"),
      { fixed: "invoice_table", label: "Invoice table: the invoice and what autopay will charge" },
      rich("change", "Changing the card"),
      button("button_view", "Button"),
      line("footer", "Footer"),
    ],
    defaults: {
      subject: "Autopay will pay invoice {invoice_number} on {autopay_date}",
      preheader: "{amount} to {card}. Nothing to do.",
      kicker: "Billing · autopay",
      title: "Autopay pays invoice {invoice_number} on {autopay_date}",
      greeting: "Hi {first_name},",
      intro: "A heads-up: we'll charge {amount} to {card} on {autopay_date} for {invoice}. There's nothing to do on your end.",
      change: "Want it on a different card or bank account? Change it on your Billing page before then.",
      button_view: "View billing",
      footer: FOOTER,
    },
  },
  autopay_failed: {
    kind: "autopay_failed",
    name: "Autopay couldn't pay",
    automation: "autopay_failed",
    about: "The first run after an automatic charge fails, with Stripe's reason. Autopay doesn't retry, so the client pays it.",
    placeholders: [
      P.first_name,
      P.client_name,
      P.invoice_number,
      P.invoice_description,
      { name: "amount", about: "What autopay tried to charge" },
      P.card,
      { name: "reason", about: "Stripe's reason, e.g. your card was declined" },
      P.due_date,
    ],
    fields: [
      line("subject", "Subject"),
      line("preheader", "Preview line", { required: false }),
      line("kicker", "Small heading", { required: false }),
      line("title", "Title"),
      rich("greeting", "Greeting"),
      rich("intro", "What happened", { when: "Stripe gave a reason" }),
      rich("intro_no_reason", "What happened", { when: "No reason from Stripe" }),
      { fixed: "invoice_table", label: "Invoice table: the invoice and what's left" },
      rich("next", "What to do"),
      button("button_pay", "Button"),
      line("footer", "Footer"),
    ],
    defaults: {
      subject: "Autopay couldn't pay invoice {invoice_number}",
      preheader: "Please pay {amount} from your Billing page.",
      kicker: "Billing · autopay",
      title: "Autopay couldn't pay invoice {invoice_number}",
      greeting: "Hi {first_name},",
      intro: "We tried to charge {amount} to {card} for invoice {invoice_number}, but it didn't go through: {reason}.",
      intro_no_reason: "We tried to charge {amount} to {card} for invoice {invoice_number}, but it didn't go through.",
      next: "Please pay it from your Billing page. Autopay doesn't try the same invoice again, so it's worth checking the card or bank account on file before next month.",
      button_pay: "Pay now",
      footer: FOOTER,
    },
  },
  report: {
    kind: "report",
    name: "Monthly report ready",
    automation: "report",
    about: "From 8 am once last month's report is published (normally the 1st), with its highlights.",
    placeholders: [P.first_name, P.client_name, P.month, P.month_year, { name: "first_highlight", about: "The report's first highlight" }],
    fields: [
      line("subject", "Subject"),
      line("preheader", "Preview line", { when: "The report has highlights", required: false }),
      line("preheader_empty", "Preview line", { when: "No highlights", required: false }),
      line("kicker", "Small heading", { required: false }),
      line("title", "Title"),
      rich("greeting", "Greeting"),
      rich("intro", "Opening"),
      { fixed: "highlights", label: "The report's highlights, as bullets" },
      button("button_report", "Button"),
      rich("note", "Small print", { small: true }),
      line("footer", "Footer"),
    ],
    defaults: {
      subject: "Your {month} report is ready",
      preheader: "{first_highlight}",
      preheader_empty: "How your website did in {month}.",
      kicker: "Monthly report · {month_year}",
      title: "Your {month} report",
      greeting: "Hi {first_name},",
      intro: "Your {month} report is ready. Here's the short version.",
      button_report: "Read the full report",
      note: "The full report has your website numbers, where visitors came from, your Google rankings and what we worked on. You can save it as a PDF from there.",
      footer: FOOTER,
    },
  },
  update: {
    kind: "update",
    name: "Portal update announcement",
    automation: null,
    about: "Only by hand (MCP announce_portal_update, after Lucca's yes). Never automatic.",
    placeholders: [P.first_name, { name: "title", about: "The announcement's title" }, { name: "first_summary", about: "The first line of the short version" }],
    fields: [
      line("subject", "Subject"),
      line("preheader", "Preview line", { required: false }),
      line("kicker", "Small heading", { required: false }),
      line("title", "Title"),
      rich("greeting", "Greeting"),
      rich("intro", "Opening"),
      { fixed: "summary", label: "The short version, as bullets (written per announcement)" },
      button("button_portal", "Button"),
      { fixed: "sections", label: "The long version: New, Changed, Fixed (written per announcement)" },
      rich("outro", "Closing"),
      button("button_changelog", "Button"),
      line("footer", "Footer"),
    ],
    defaults: {
      subject: "{title}",
      preheader: "{first_summary}",
      kicker: "New in your portal",
      title: "{title}",
      greeting: "Hi {first_name},",
      intro: "We've made some changes to your client portal. The short version:",
      button_portal: "Open your portal",
      outro: "Every update we've made, with dates, is on our updates page.",
      button_changelog: "See all updates",
      footer: "You're getting this because you have a London Marketing Solutions client portal account. Rather not get update emails? Reply and we'll take you off the list.",
    },
  },
};

export function isTemplateKind(k: string): k is TemplateKind {
  return (TEMPLATE_KINDS as readonly string[]).includes(k);
}

export function fieldSpecs(kind: TemplateKind): FieldSpec[] {
  return KINDS[kind].fields.filter((f): f is FieldSpec => "key" in f);
}

const MAX_LINE = 200;
const MAX_LABEL = 40;
const MAX_RICH = 20_000;

/**
 * Check and clean an edited set of fields. Returns the canonical copy to store, or the problems as
 * sentences for the editor (an unknown or misspelled placeholder, an empty subject, ...). Fields not
 * given keep their default.
 */
export function cleanCopy(kind: TemplateKind, fields: Record<string, unknown>): { ok: true; copy: Copy } | { ok: false; errors: string[] } {
  const spec = KINDS[kind];
  const specs = fieldSpecs(kind);
  const allowed = spec.placeholders.map((p) => p.name);
  const errors: string[] = [];
  const copy: Copy = {};
  for (const key of Object.keys(fields)) {
    if (!specs.some((f) => f.key === key)) errors.push(`"${key}" isn't part of the ${spec.name} email.`);
  }
  for (const f of specs) {
    const raw = fields[f.key];
    const value = raw === undefined || raw === null ? spec.defaults[f.key] ?? "" : String(raw);
    const where = `${f.label}${f.when ? ` (${f.when.toLowerCase()})` : ""}`;
    if (f.type === "rich") {
      if (value.length > MAX_RICH) errors.push(`${where} is too long.`);
      const clean = sanitizeRich(value);
      errors.push(...richProblems(parseRich(clean), allowed, where));
      copy[f.key] = clean;
    } else {
      const clean = sanitizeLine(value);
      const max = f.type === "label" ? MAX_LABEL : MAX_LINE;
      if (f.required && !clean) errors.push(`${where} can't be empty.`);
      if (clean.length > max) errors.push(`${where} is longer than ${max} characters.`);
      errors.push(...placeholderProblems(clean, allowed, where));
      copy[f.key] = clean;
    }
  }
  return errors.length ? { ok: false, errors } : { ok: true, copy };
}

/** The defaults with a stored copy laid over them (a field added later gets its default). */
export function withDefaults(kind: TemplateKind, stored?: Copy | null): Copy {
  const out: Copy = { ...KINDS[kind].defaults };
  for (const f of fieldSpecs(kind)) {
    if (!(f.key in out)) out[f.key] = "";
    if (stored && typeof stored[f.key] === "string") out[f.key] = stored[f.key]!;
  }
  return out;
}
