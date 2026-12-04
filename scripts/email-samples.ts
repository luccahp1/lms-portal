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
import { connect, type TLSSocket } from "node:tls";
import MailComposer from "nodemailer/lib/mail-composer";
import { sendMail, smtpConfig } from "@/lib/email/send";
import { autopayFailedEmail, billingEmail, dueSoonEmail, reportEmail, updateEmail, type Rendered } from "@/lib/email/messages";

const drafts = process.argv[2] === "--drafts";
const to = process.argv[2];
if (!drafts && (!to || !to.includes("@"))) throw new Error("Usage: email-samples.ts <your address> | --drafts");
const cfg = smtpConfig();
if (!cfg) throw new Error("Set SMTP_HOST (and SMTP_PORT) first.");

const portal = (process.env.APP_URL || "https://portal.londonmarketingsolutions.ca").replace(/\/+$/, "");
const billingUrl = `${portal}/portal/billing`;
const names = ["Sam Rossi"];
const monthly = { number: "LMS-0012", description: "Monthly services, December 2026", dueOn: "2026-12-16", leftCents: 36500 };

const samples: Rendered[] = [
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

/** Minimal IMAP client: log in and APPEND each message to Gmail's Drafts folder. */
async function saveDrafts(messages: Buffer[]) {
  const sock: TLSSocket = connect({ host: "imap.gmail.com", port: 993, servername: "imap.gmail.com" });
  let buf = "";
  let waiter: (() => void) | null = null;
  sock.setEncoding("utf8");
  sock.on("data", (d: string) => {
    buf += d;
    waiter?.();
  });
  sock.on("error", (e) => {
    throw e;
  });
  // Wait until a line matching `re` arrives; returns everything read up to it.
  const until = (re: RegExp) =>
    new Promise<string>((resolve) => {
      const check = () => {
        const m = re.exec(buf);
        if (!m) return;
        const got = buf.slice(0, m.index + m[0].length);
        buf = buf.slice(m.index + m[0].length);
        waiter = null;
        resolve(got);
      };
      waiter = check;
      check();
    });
  const ok = async (tag: string) => {
    const got = await until(new RegExp(`^${tag} (OK|NO|BAD)[^\\r\\n]*\\r\\n`, "m"));
    if (!new RegExp(`^${tag} OK`, "m").test(got)) throw new Error(`IMAP ${tag}: ${got.trim().split("\r\n").pop()}`);
  };
  const q = (s: string) => `"${s.replace(/(["\\])/g, "\\$1")}"`;

  await until(/^\* OK[^\r\n]*\r\n/m);
  sock.write(`a1 LOGIN ${q(cfg!.user)} ${q(cfg!.pass)}\r\n`);
  await ok("a1");
  let n = 2;
  for (const raw of messages) {
    const tag = `a${n++}`;
    sock.write(`${tag} APPEND "[Gmail]/Drafts" (\\Draft) {${raw.length}}\r\n`);
    await until(/^\+[^\r\n]*\r\n/m);
    sock.write(raw);
    sock.write("\r\n");
    await ok(tag);
  }
  sock.write(`a${n} LOGOUT\r\n`);
  sock.end();
}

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
  const raws = await Promise.all(
    all.map(({ mail }) => new MailComposer({ from: cfg!.from, replyTo: cfg!.replyTo, to: cfg!.user, subject: mail.subject, html: mail.html, text: mail.text }).compile().build()),
  );
  await saveDrafts(raws);
  for (const { mail, note } of all) console.log(`draft: ${mail.subject}  [${note}]`);
  process.exit(0);
}

void main();
