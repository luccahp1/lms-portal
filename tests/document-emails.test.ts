import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { callTool } from "@/lib/mcp/protocol";
import { letterHtml } from "@/lib/data/document-emails";
import { startCatcher } from "../scripts/mail-catcher";
import { makeAgency, resetDb } from "./helpers";

/** LMS Dash's Send button: an estimate or invoice PDF emailed from hello@ as the person approved it. */

const catcher = startCatcher({ quiet: true });
const PDF = Buffer.from("%PDF-1.4\n1 0 obj << >> endobj\n%%EOF\n").toString("base64");

beforeAll(async () => {
  process.env.SMTP_HOST = "127.0.0.1";
  process.env.SMTP_PORT = String(await catcher.ready);
  process.env.SMTP_USER = "hello@londonmarketingsolutions.ca";
  process.env.SMTP_PASS = "not-a-real-password";
});

afterAll(async () => {
  await catcher.close();
  delete process.env.SMTP_HOST;
});

beforeEach(async () => {
  await resetDb();
  catcher.messages.length = 0;
});

const mail = (over: object = {}) => ({
  to: ["owner@client.test"],
  cc: ["evan@client.test"],
  subject: "Estimate LMS-0007 from London Marketing Solutions",
  message: "Hi Renato,\n\nAttached is estimate LMS-0007.\nIt comes to $1,000.\n\nThanks,\nLucca",
  attachment: { filename: "Estimate LMS-0007 Maple Rental.pdf", contentBase64: PDF },
  ...over,
});

describe("send_document_email", () => {
  it("sends the approved words from hello@ with the PDF attached", async () => {
    const { admin } = await makeAgency();
    const out = (await callTool(admin, "send_document_email", mail())) as { content: { text: string }[]; isError?: boolean };
    expect(out.isError).toBeFalsy();
    expect(JSON.parse(out.content[0]!.text)).toMatchObject({ sent: true, to: ["owner@client.test"] });
    expect(catcher.messages).toHaveLength(1);
    const got = catcher.messages[0]!;
    expect(got.to).toEqual(expect.arrayContaining(["owner@client.test", "evan@client.test"]));
    expect(got.from).toContain("hello@londonmarketingsolutions.ca");
    expect(got.subject).toBe("Estimate LMS-0007 from London Marketing Solutions");
    expect(got.text).toContain("Attached is estimate LMS-0007.");
    expect(got.raw.replace(/\r?\n[ \t]+/g, " ")).toMatch(/Content-Disposition: attachment;\s*filename="?Estimate LMS-0007 Maple Rental\.pdf/);
    expect(got.raw).toMatch(/Content-Type: application\/pdf/);
  });

  it("refuses a client login, a file that is not a PDF, and a bad address", async () => {
    const { clientA, admin } = await makeAgency();
    expect(JSON.stringify(await callTool(clientA.viewer, "send_document_email", mail()))).toMatch(/isError|admin|Forbidden/i);
    const notPdf = Buffer.from("hello").toString("base64");
    expect(JSON.stringify(await callTool(admin, "send_document_email", mail({ attachment: { filename: "x.pdf", contentBase64: notPdf } })))).toContain("not a PDF");
    expect(JSON.stringify(await callTool(admin, "send_document_email", mail({ to: ["nope"] })))).toMatch(/isError|email/i);
    expect(catcher.messages).toHaveLength(0);
  });

  it("keeps paragraphs and line breaks and escapes the rest", () => {
    const html = letterHtml("Hi <b>you</b>,\n\nLine one\nLine two");
    expect(html).toContain("Hi &lt;b&gt;you&lt;/b&gt;,</p>");
    expect(html).toContain("Line one<br>Line two");
  });
});
