// Save emails as drafts in SMTP_USER's Gmail over IMAP, with the same app password the portal
// sends with. Nothing is sent: scripts/email-samples.ts --drafts and the Automations editor's
// "Save as Gmail draft" use it to put an email in front of Lucca. Each draft is addressed to
// SMTP_USER itself, never to a client.
import { connect, type TLSSocket } from "node:tls";
import MailComposer from "nodemailer/lib/mail-composer";
import { smtpConfig } from "./send";
import type { Rendered } from "./messages";

const IMAP_HOST = process.env.IMAP_HOST?.trim() || "imap.gmail.com";
const IMAP_PORT = Number(process.env.IMAP_PORT || 993);

/** One email as the raw message a draft is made of, addressed to SMTP_USER. */
export async function draftMessage(mail: Rendered): Promise<Buffer> {
  const cfg = smtpConfig();
  if (!cfg) throw new Error("SMTP_HOST is not set, so there's no Gmail to save drafts in.");
  return new MailComposer({ from: cfg.from, replyTo: cfg.replyTo, to: cfg.user, subject: mail.subject, html: mail.html, text: mail.text }).compile().build();
}

/** Minimal IMAP client: log in and APPEND each message to Gmail's Drafts folder. */
export async function saveDrafts(messages: Buffer[]): Promise<void> {
  const cfg = smtpConfig();
  if (!cfg?.user) throw new Error("SMTP_USER is not set, so there's no Gmail to save drafts in.");
  const sock: TLSSocket = connect({ host: IMAP_HOST, port: IMAP_PORT, servername: IMAP_HOST });
  let buf = "";
  let waiter: (() => void) | null = null;
  let failed: Error | null = null;
  let fail: ((e: Error) => void) | null = null;
  sock.setEncoding("utf8");
  sock.setTimeout(30_000, () => sock.destroy(new Error("The mail server stopped answering.")));
  sock.on("data", (d: string) => {
    buf += d;
    waiter?.();
  });
  sock.on("error", (e) => {
    failed = e;
    fail?.(e);
  });
  // Wait until a line matching `re` arrives; returns everything read up to it.
  const until = (re: RegExp) =>
    new Promise<string>((resolve, reject) => {
      if (failed) return reject(failed);
      fail = reject;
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

  try {
    await until(/^\* OK[^\r\n]*\r\n/m);
    sock.write(`a1 LOGIN ${q(cfg.user)} ${q(cfg.pass)}\r\n`);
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
  } finally {
    sock.end();
  }
}
