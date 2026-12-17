import { escHtml } from "@/lib/email/rich";
import { sendMail } from "@/lib/email/send";
import { assertAdmin, type Viewer } from "./viewer";

// An estimate or invoice emailed from LMS Dash's Send button (lms-dash docs/invoices.md). Dash
// drafts the words, the person reads and edits them there, then Dash hands the email and the PDF
// here because the portal holds hello@'s mail login. It goes out word for word as approved: a plain
// letter from hello@, no template around it. Dash logs the send; nothing is recorded here.

export type DocumentEmail = {
  to: string[];
  cc?: string[];
  subject: string;
  message: string;
  attachment: { filename: string; contentBase64: string };
};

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
  return `<div style="font:400 15px/1.55 Arial,Helvetica,sans-serif;color:#0E120F">${paras.join("")}</div>`;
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
    text: mail.message,
    html: letterHtml(mail.message),
    attachments: [{ filename: mail.attachment.filename, content, contentType: "application/pdf" }],
  });
  return { sent: true, to: mail.to, cc: mail.cc ?? [], subject: mail.subject };
}
