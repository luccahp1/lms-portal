// Send one of every client email, filled with made-up numbers, to one address (docs/client-emails.md).
// For checking how they look; it reads no client data and records nothing.
//
//   npx tsx scripts/mail-catcher.ts 2525 .mail      (in another terminal)
//   SMTP_HOST=127.0.0.1 SMTP_PORT=2525 npx tsx scripts/email-samples.ts you@example.com
//
// With the real SMTP settings from .env (npx tsx --env-file=.env ...) it sends them for real, so
// only ever give it your own address.
import { sendMail, smtpConfig } from "@/lib/email/send";
import { autopayFailedEmail, billingEmail, dueSoonEmail, reportEmail, updateEmail } from "@/lib/email/messages";

const to = process.argv[2];
if (!to || !to.includes("@")) throw new Error("Usage: email-samples.ts <your address>");
if (!smtpConfig()) throw new Error("Set SMTP_HOST (and SMTP_PORT) first.");

const portal = (process.env.APP_URL || "https://portal.londonmarketingsolutions.ca").replace(/\/+$/, "");
const billingUrl = `${portal}/portal/billing`;
const names = ["Sam Rossi"];
const monthly = { number: "LMS-0012", description: "Monthly services, December 2026", dueOn: "2026-12-16", leftCents: 36500 };

const samples = [
  billingEmail({
    names,
    month: "2026-12",
    today: "2026-12-01",
    lines: [monthly, { number: "LMS-0009", description: "Trailer photo shoot", dueOn: "2026-11-20", leftCents: 15000 }],
    owingCents: 51500,
    payInstructions: "You can also pay by e-Transfer to evankoza.marketingsolutions@gmail.com.",
    billingUrl,
  }),
  billingEmail({ names, month: "2026-12", today: "2026-12-01", lines: [{ ...monthly, leftCents: 34675, autopayOn: "2026-12-15" }], owingCents: 34675, autopayLabel: "Visa ending 4242", billingUrl }),
  dueSoonEmail({ names, invoice: { ...monthly, amountCents: 36500, leftCents: 16500 }, billingUrl }),
  dueSoonEmail({ names, invoice: { ...monthly, amountCents: 34675, leftCents: 34675 }, autopay: { on: "2026-12-15", label: "Visa ending 4242" }, billingUrl }),
  autopayFailedEmail({ names, invoice: { ...monthly, leftCents: 34675 }, label: "Visa ending 4242", problem: "Your card was declined.", billingUrl }),
  reportEmail({
    names,
    month: "2026-11",
    highlights: [
      "50 visits to your website, 25% more than October.",
      "Your website brought in 3 leads: 2 phone calls and 1 quote request.",
      'You\'re #1 on Google for "maple rental london".',
      "We made 4 updates to your site and listings.",
    ],
    reportUrl: `${portal}/portal/reports?month=2026-11`,
  }),
  updateEmail({
    names,
    title: "New in your portal: autopay and email reminders",
    summary: ["Pay automatically and save 5% on your monthly fee.", "Emails when your invoice or monthly report is ready."],
    sections: [
      { heading: "New", items: ["Autopay: save a card or bank account once and each invoice is paid the day before it's due.", "Your monthly report is ready on the 1st."] },
      { heading: "Fixed", items: ["Times in the portal show in London, Ontario time."] },
    ],
    changelogUrl: "https://londonmarketingsolutions.ca/updates.html",
    portalUrl: `${portal}/portal`,
  }),
];

async function main() {
  for (const m of samples) {
    await sendMail({ to: [to!], ...m });
    console.log(`sent: ${m.subject}`);
  }
}

void main();
