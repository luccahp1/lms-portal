// Made-up numbers for every client email: scripts/email-samples.ts sends them to look at, and the
// Automations editor in LMS Dash previews edited wording with them. Pure.
import type { Copy, TemplateKind } from "./copy";
import { autopayFailedEmail, billingEmail, dueSoonEmail, reportEmail, updateEmail, type Rendered } from "./messages";

const MONTHLY = { number: "LMS-0012", description: "Monthly services, December 2026", dueOn: "2026-12-16", leftCents: 36500 };
const CARD = "Visa ending 4242";
export const SAMPLE_HIGHLIGHTS = [
  "50 visits to your website, 25% more than October.",
  "Your website brought in 3 leads: 2 phone calls and 1 quote request.",
  'You\'re #1 on Google for "maple rental london".',
  "We made 4 updates to your site and listings.",
];
export const SAMPLE_UPDATE = {
  title: "New in your portal: autopay and email reminders",
  summary: ["Pay automatically and save 5% on your monthly fee.", "Emails when your invoice or monthly report is ready."],
  sections: [
    { heading: "New", items: ["Autopay: save a card or bank account once and each invoice is paid the day before it's due.", "Your monthly report is ready on the 1st."] },
    { heading: "Fixed", items: ["Times in the portal show in London, Ontario time."] },
  ],
};

export type SampleOpts = { portal: string; names?: string[]; clientName?: string; copy?: Copy | null };

/** One sample of a kind, with the given words (default wording when copy is empty). */
export function sampleEmail(kind: TemplateKind, o: SampleOpts): Rendered {
  const names = o.names ?? ["Sam Rossi"];
  const billingUrl = `${o.portal}/portal/billing`;
  const base = { names, clientName: o.clientName ?? "Maple Rental", copy: o.copy };
  switch (kind) {
    case "billing":
      return billingEmail({
        ...base,
        month: "2026-12",
        today: "2026-12-01",
        lines: [MONTHLY, { number: "LMS-0009", description: "Trailer photo shoot", dueOn: "2026-11-20", leftCents: 15000 }],
        owingCents: 51500,
        payInstructions: "You can also pay by e-Transfer to evankoza.marketingsolutions@gmail.com.",
        billingUrl,
      });
    case "due_soon":
      return dueSoonEmail({ ...base, invoice: { ...MONTHLY, amountCents: 36500, leftCents: 16500 }, billingUrl });
    case "due_soon_autopay":
      return dueSoonEmail({ ...base, invoice: { ...MONTHLY, amountCents: 34675, leftCents: 34675 }, autopay: { on: "2026-12-15", label: CARD }, billingUrl });
    case "autopay_failed":
      return autopayFailedEmail({ ...base, invoice: { ...MONTHLY, leftCents: 34675 }, label: CARD, problem: "Your card was declined.", billingUrl });
    case "report":
      return reportEmail({ ...base, month: "2026-11", highlights: SAMPLE_HIGHLIGHTS, reportUrl: `${o.portal}/portal/reports?month=2026-11` });
    case "update":
      return updateEmail({ ...base, ...SAMPLE_UPDATE, changelogUrl: "https://londonmarketingsolutions.ca/updates.html", portalUrl: `${o.portal}/portal` });
  }
}

/** Every sample the samples script sends: each kind, plus the billing email on autopay. */
export function allSamples(portal: string): Rendered[] {
  const billingUrl = `${portal}/portal/billing`;
  return [
    sampleEmail("billing", { portal }),
    billingEmail({ names: ["Sam Rossi"], month: "2026-12", today: "2026-12-01", lines: [{ ...MONTHLY, leftCents: 34675, autopayOn: "2026-12-15" }], owingCents: 34675, autopayLabel: CARD, billingUrl }),
    sampleEmail("due_soon", { portal }),
    sampleEmail("due_soon_autopay", { portal }),
    sampleEmail("autopay_failed", { portal }),
    sampleEmail("report", { portal }),
    sampleEmail("update", { portal }),
  ];
}
