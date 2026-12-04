// One of every client email, filled with made-up numbers, for checking how they look
// (docs/client-emails.md). It records nothing in email_sends.
//
//   npx tsx scripts/mail-catcher.ts 2525 .mail      (in another terminal)
//   SMTP_HOST=127.0.0.1 SMTP_PORT=2525 npx tsx scripts/email-samples.ts you@example.com
//
// With the real SMTP settings from .env (npx tsx --env-file=.env ...) it sends them for real, so
// only ever give it your own address.
//
//   npx tsx --env-file=.env scripts/email-samples.ts --drafts
//
// sends nothing: it saves the samples, plus every email the hourly job would send right now with
// the real client data, as drafts in SMTP_USER's Gmail (IMAP, the same app password). Each draft
// is addressed to SMTP_USER itself; the real recipients are printed.
import { sendMail, smtpConfig } from "@/lib/email/send";
import { draftMessage, saveDrafts } from "@/lib/email/drafts";
import { allSamples } from "@/lib/email/samples";

const drafts = process.argv[2] === "--drafts";
const to = process.argv[2];
if (!drafts && (!to || !to.includes("@"))) throw new Error("Usage: email-samples.ts <your address> | --drafts");
if (!smtpConfig()) throw new Error("Set SMTP_HOST (and SMTP_PORT) first.");

const portal = (process.env.APP_URL || "https://portal.londonmarketingsolutions.ca").replace(/\/+$/, "");
const samples = allSamples(portal);

async function main() {
  if (!drafts) {
    for (const m of samples) {
      await sendMail({ to: [to!], ...m });
      console.log(`sent: ${m.subject}`);
    }
    return;
  }
  // Imported here so the plain samples run without a database.
  const { planClientEmails } = await import("@/lib/data/emails");
  const planned = await planClientEmails(new Date());
  const all = [
    ...planned.map((p) => ({ mail: p.mail, note: `real, would go to ${p.to.join(", ")} (${p.client}, ${p.kind} ${p.key})` })),
    ...samples.map((mail) => ({ mail, note: "sample, made-up numbers" })),
  ];
  await saveDrafts(await Promise.all(all.map(({ mail }) => draftMessage(mail))));
  for (const { mail, note } of all) console.log(`draft: ${mail.subject}  [${note}]`);
  process.exit(0);
}

void main();
