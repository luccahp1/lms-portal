import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { callTool } from "@/lib/mcp/protocol";
import { letter, letterHtml } from "@/lib/data/document-emails";
import { sanitizeRich } from "@/lib/email/rich";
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

  it("sends the formatted message with the sender's signature", async () => {
    const { admin } = await makeAgency();
    const html = '<p>Hi <b>Renato</b>,</p><p><font face="Georgia">Attached</font> is <i>estimate</i> <u>LMS-0007</u>.</p>';
    const out = (await callTool(admin, "send_document_email", mail({ html, signature: { name: "Lucca Prada", role: "Co-founder", phone: "226 386 6570" } }))) as { isError?: boolean };
    expect(out.isError).toBeFalsy();
    const got = catcher.messages[0]!;
    expect(got.text).toContain("Attached is estimate LMS-0007.");
    expect(got.text.replace(/\r\n/g, "\n")).toContain("Lucca Prada\nCo-founder, London Marketing Solutions\n226 386 6570 · hello@londonmarketingsolutions.ca");
    expect(got.html).toContain("<strong");
    expect(got.html).toContain("font-family:Georgia, 'Times New Roman', serif");
    expect(got.html).toContain("Lucca Prada");
    expect(got.html).toContain('href="tel:+12263866570"');
  });

  it("keeps only the fonts on the list and drops anything unsafe", () => {
    expect(sanitizeRich('<p><span style="font-family: &quot;Courier New&quot;, monospace">x</span></p>')).toContain("font-family:'Courier New', Courier, monospace");
    expect(sanitizeRich('<p><font face="Comic Sans MS">x</font></p>')).toBe("<p>x</p>");
    expect(sanitizeRich('<p><span style="font-family: x;background:url(javascript:1)">x</span><script>alert(1)</script></p>')).toBe("<p>x</p>");
    const { html, text } = letter({ message: "plain", html: '<p><img src=x onerror=alert(1)>Hi</p>' });
    expect(html).not.toMatch(/img|onerror/);
    expect(text).toBe("Hi");
    expect(() => letter({ message: "plain", html: "<p> </p>" })).toThrow(/empty/);
  });

  it("keeps paragraphs and line breaks and escapes the rest", () => {
    const html = letterHtml("Hi <b>you</b>,\n\nLine one\nLine two");
    expect(html).toContain("Hi &lt;b&gt;you&lt;/b&gt;,</p>");
    expect(html).toContain("Line one<br>Line two");
  });
});

describe("send_team_email", () => {
  const note = { subject: "Quote request: Lee Plumbing", message: "Sam Lee asked for a quote.\n\nPhone: 519 555 0100", replyTo: "sam@leeplumbing.test" };

  it("goes to hello@ only and answers to the person who asked", async () => {
    const { admin } = await makeAgency();
    const out = (await callTool(admin, "send_team_email", { ...note, to: ["owner@client.test"] })) as { isError?: boolean };
    expect(out.isError).toBeFalsy();
    expect(catcher.messages).toHaveLength(1);
    expect(catcher.messages[0]!.to).toEqual(["hello@londonmarketingsolutions.ca"]);
    expect(catcher.messages[0]!.raw).toMatch(/Reply-To: sam@leeplumbing\.test/i);
    expect(catcher.messages[0]!.text).toContain("519 555 0100");
  });

  it("refuses a client login", async () => {
    const { clientA } = await makeAgency();
    expect(JSON.stringify(await callTool(clientA.viewer, "send_team_email", note))).toMatch(/isError|admin|Forbidden/i);
    expect(catcher.messages).toHaveLength(0);
  });
});
