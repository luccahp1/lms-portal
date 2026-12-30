import nodemailer, { type Transporter } from "nodemailer";

// Sending mail as hello@londonmarketingsolutions.ca (docs/client-emails.md). The company domain is
// on Google Workspace, so production signs in to smtp.gmail.com as hello@ with an app password and
// Google signs the message for the domain. Tests and local checks point SMTP_HOST at a local catcher
// (scripts/mail-catcher.ts) instead. With no SMTP_HOST set nothing is sent.

export type Attachment = { filename: string; content: Buffer; contentType?: string };
export type Mail = { to: string[]; cc?: string[]; replyTo?: string; subject: string; html: string; text: string; attachments?: Attachment[] };

export const DEFAULT_FROM = "London Marketing Solutions <hello@londonmarketingsolutions.ca>";

export type SmtpConfig = { host: string; port: number; secure: boolean; user: string; pass: string; from: string; replyTo: string };

export function smtpConfig(): SmtpConfig | null {
  const host = process.env.SMTP_HOST?.trim();
  if (!host) return null;
  const port = Number(process.env.SMTP_PORT || 465);
  return {
    host,
    port,
    // 465 is TLS from the first byte (Gmail); anything else starts plain and upgrades if it can.
    secure: process.env.SMTP_SECURE ? process.env.SMTP_SECURE === "true" : port === 465,
    user: process.env.SMTP_USER?.trim() ?? "",
    pass: process.env.SMTP_PASS ?? "",
    from: process.env.MAIL_FROM?.trim() || DEFAULT_FROM,
    replyTo: process.env.MAIL_REPLY_TO?.trim() || "hello@londonmarketingsolutions.ca",
  };
}

let cached: { key: string; t: Transporter } | null = null;

function transport(cfg: SmtpConfig): Transporter {
  const key = `${cfg.host}:${cfg.port}:${cfg.user}`;
  if (cached?.key !== key) {
    cached = {
      key,
      t: nodemailer.createTransport({
        host: cfg.host,
        port: cfg.port,
        secure: cfg.secure,
        auth: cfg.user ? { user: cfg.user, pass: cfg.pass } : undefined,
        connectionTimeout: 20_000,
        socketTimeout: 30_000,
      }),
    };
  }
  return cached.t;
}

/** Send one email. Throws with the server's reason if it isn't accepted; never retries by itself. */
export async function sendMail(mail: Mail): Promise<void> {
  const cfg = smtpConfig();
  if (!cfg) throw new Error("SMTP_HOST is not set, so the portal can't send email.");
  if (!mail.to.length) throw new Error("No one to send to.");
  await transport(cfg).sendMail({
    from: cfg.from,
    replyTo: mail.replyTo || cfg.replyTo,
    to: mail.to,
    cc: mail.cc?.length ? mail.cc : undefined,
    subject: mail.subject,
    html: mail.html,
    text: mail.text,
    attachments: mail.attachments,
  });
}

/** Sign in to the mail server and hang up, sending nothing. For checking an app password. */
export async function verifySmtp(): Promise<{ ok: true } | { ok: false; error: string }> {
  const cfg = smtpConfig();
  if (!cfg) return { ok: false, error: "SMTP_HOST is not set." };
  try {
    await transport(cfg).verify();
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}
