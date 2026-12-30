import { richHtml, signatureHtml, signatureText, type Signature } from "@/lib/email/layout";
import { escHtml, parseRich, richText } from "@/lib/email/rich";
import { sendMail } from "@/lib/email/send";
import { TEST_TO as TEAM_INBOX } from "./automation-admin";
import { assertAdmin, type Viewer } from "./viewer";

// An estimate or invoice emailed from LMS Dash's Send button (lms-dash docs/invoices.md). Dash
// drafts the words, the person reads and edits them there, then Dash hands the email and the PDF
// here because the portal holds hello@'s mail login. It goes out word for word as approved: a plain
// letter from hello@, no template around it, with the sender's signature under it. The formatted
// message (fonts, sizes, bold...) comes as editor HTML and goes through the same checks as edited
// email wording (rich.ts), so nothing else in it reaches the client. Dash logs the send; nothing is
// recorded here.

export type DocumentEmail = {
  to: string[];
  cc?: string[];
  subject: string;
  /** Plain text. Used as the email when html is missing. */
  message: string;
  /** The message as the Send window's editor made it. */
  html?: string;
  signature?: Signature;
  attachment: { filename: string; contentBase64: string };
};

const LETTER = "font:400 15px/1.55 Arial,Helvetica,sans-serif;color:#0E120F";

/** 8 MB of PDF is far past any estimate; Gmail's own limit is 25 MB. */
export const MAX_ATTACHMENT_BYTES = 8 * 1024 * 1024;

/** The typed message as mail HTML: paragraphs split on blank lines, line breaks kept, nothing else. */
export function letterHtml(message: string): string {
  const paras = message
    .replace(/\r\n/g, "\n")
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => `<p style="margin:0 0 14px">${escHtml(p).replace(/\n/g, "<br>")}</p>`);
  return `<div style="${LETTER}">${paras.join("")}</div>`;
}

/** The email's html and text parts: the formatted message if there is one, then the signature. */
export function letter(mail: Pick<DocumentEmail, "message" | "html" | "signature">): { html: string; text: string } {
  const blocks = mail.html ? parseRich(mail.html) : [];
  if (mail.html && !blocks.length) throw new Error("The message is empty.");
  const body = blocks.length ? `<div style="${LETTER}">${richHtml(blocks)}</div>` : letterHtml(mail.message);
  const text = blocks.length ? richText(blocks) : mail.message;
  if (!mail.signature) return { html: body, text };
  return { html: `${body}\n${signatureHtml(mail.signature)}`, text: `${text}\n\n${signatureText(mail.signature)}` };
}

export async function sendDocumentEmail(viewer: Viewer, mail: DocumentEmail) {
  assertAdmin(viewer);
  const content = Buffer.from(mail.attachment.contentBase64, "base64");
  if (!content.length) throw new Error("The PDF is empty.");
  if (content.length > MAX_ATTACHMENT_BYTES) throw new Error("The PDF is too big to email.");
  if (content.subarray(0, 5).toString("latin1") !== "%PDF-") throw new Error("The attachment is not a PDF.");
  await sendMail({
    to: mail.to,
    cc: mail.cc,
    subject: mail.subject,
    ...letter(mail),
    attachments: [{ filename: mail.attachment.filename, content, contentType: "application/pdf" }],
  });
  return { sent: true, to: mail.to, cc: mail.cc ?? [], subject: mail.subject };
}

/** A plain note to our own inbox (a website quote request). The recipient is fixed, so it can never reach a client. */
export async function sendTeamEmail(viewer: Viewer, note: { subject: string; message: string; replyTo?: string }) {
  assertAdmin(viewer);
  const subject = note.subject.replace(/\s+/g, " ");
  await sendMail({ to: [TEAM_INBOX], replyTo: note.replyTo, subject, html: letterHtml(note.message), text: note.message });
  return { sent: true, to: TEAM_INBOX, subject };
}
