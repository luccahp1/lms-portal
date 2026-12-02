// A local fake mail server for checking client emails without sending any (docs/client-emails.md).
// It accepts everything, delivers nothing, and keeps each message; with a folder it also saves
// <n>.eml and <n>.html there to open in a browser.
//
//   npx tsx scripts/mail-catcher.ts [port=2525] [folder]
//   then run the portal with SMTP_HOST=127.0.0.1 SMTP_PORT=2525
//
// The tests start it on a free port (tests/emails.test.ts).
import net from "node:net";
import fs from "node:fs";
import path from "node:path";

export type CaughtMail = { from: string; to: string[]; raw: string; subject: string; html: string; text: string };

function decodePart(body: string, encoding: string): string {
  if (/base64/i.test(encoding)) return Buffer.from(body.replace(/\s+/g, ""), "base64").toString("utf8");
  if (/quoted-printable/i.test(encoding)) {
    const bytes = body.replace(/=\r?\n/g, "").replace(/=([0-9A-F]{2})/gi, (_, h: string) => String.fromCharCode(parseInt(h, 16)));
    return Buffer.from(bytes, "latin1").toString("utf8");
  }
  return body;
}

/** The text/html and text/plain parts and the subject of a message as nodemailer writes it. */
export function parseMail(raw: string): { subject: string; html: string; text: string } {
  const head = raw.split(/\r?\n\r?\n/)[0] ?? "";
  const subjectLine = /^Subject: (.*(?:\r?\n[ \t].*)*)/im.exec(head)?.[1] ?? "";
  const subject = subjectLine
    .replace(/\r?\n[ \t]/g, " ")
    .replace(/=\?utf-8\?([QB])\?(.*?)\?=\s*/gi, (_, enc: string, s: string) =>
      enc.toUpperCase() === "B" ? Buffer.from(s, "base64").toString("utf8") : decodePart(s.replace(/_/g, " "), "quoted-printable"),
    )
    .trim();
  const part = (type: string) => {
    const re = new RegExp(`Content-Type: ${type}[^\\r\\n]*(?:\\r?\\n[^\\r\\n]+)*\\r?\\n\\r?\\n([\\s\\S]*?)(?=\\r?\\n--|$)`, "i");
    const m = re.exec(raw);
    if (!m) return "";
    const headers = raw.slice(m.index, m.index + m[0].length - m[1]!.length);
    const enc = /Content-Transfer-Encoding: (\S+)/i.exec(headers)?.[1] ?? "7bit";
    return decodePart(m[1]!, enc);
  };
  return { subject, html: part("text/html"), text: part("text/plain") };
}

export function startCatcher(opts: { port?: number; dir?: string; quiet?: boolean } = {}) {
  const messages: CaughtMail[] = [];
  if (opts.dir) fs.mkdirSync(opts.dir, { recursive: true });
  const server = net.createServer((socket) => {
    let buf = "";
    let inData = false;
    let data = "";
    let authStep = 0;
    let from = "";
    let to: string[] = [];
    const say = (line: string) => socket.write(line + "\r\n");
    say("220 mail-catcher ready");
    socket.on("data", (chunk) => {
      buf += chunk.toString("latin1");
      for (;;) {
        if (inData) {
          const end = buf.indexOf("\r\n.\r\n");
          if (end < 0) return;
          data = buf.slice(0, end).replace(/\r\n\.\./g, "\r\n.");
          buf = buf.slice(end + 5);
          inData = false;
          const raw = Buffer.from(data, "latin1").toString("utf8");
          const mail = { from, to, raw, ...parseMail(raw) };
          messages.push(mail);
          if (opts.dir) {
            const n = String(messages.length).padStart(3, "0");
            fs.writeFileSync(path.join(opts.dir, `${n}.eml`), raw);
            fs.writeFileSync(path.join(opts.dir, `${n}.html`), mail.html || `<pre>${mail.text}</pre>`);
          }
          if (!opts.quiet) console.log(`caught: "${mail.subject}" to ${to.join(", ")}`);
          to = [];
          say("250 OK caught");
          continue;
        }
        const nl = buf.indexOf("\r\n");
        if (nl < 0) return;
        const line = buf.slice(0, nl);
        buf = buf.slice(nl + 2);
        const cmd = line.slice(0, 4).toUpperCase();
        if (authStep) {
          authStep = authStep === 1 ? 2 : 0;
          say(authStep ? "334 UGFzc3dvcmQ6" : "235 OK");
        } else if (cmd === "EHLO" || cmd === "HELO") {
          say("250-mail-catcher");
          say("250-AUTH PLAIN LOGIN");
          say("250 8BITMIME");
        } else if (cmd === "AUTH") {
          if (/^AUTH LOGIN\s*$/i.test(line)) {
            authStep = 1;
            say("334 VXNlcm5hbWU6");
          } else if (/^AUTH LOGIN /i.test(line)) {
            authStep = 2;
            say("334 UGFzc3dvcmQ6");
          } else say("235 OK");
        } else if (cmd === "MAIL") {
          from = /<(.*)>/.exec(line)?.[1] ?? "";
          say("250 OK");
        } else if (cmd === "RCPT") {
          to.push(/<(.*)>/.exec(line)?.[1] ?? "");
          say("250 OK");
        } else if (cmd === "DATA") {
          inData = true;
          say("354 go ahead");
        } else if (cmd === "QUIT") {
          say("221 bye");
          socket.end();
          return;
        } else say("250 OK");
      }
    });
    socket.on("error", () => {});
  });
  const ready = new Promise<number>((resolve) => server.listen(opts.port ?? 0, "127.0.0.1", () => resolve((server.address() as net.AddressInfo).port)));
  return { ready, messages, close: () => new Promise<void>((r) => server.close(() => r())) };
}

if (process.argv[1] && path.basename(process.argv[1]).startsWith("mail-catcher")) {
  const port = Number(process.argv[2] || 2525);
  const dir = process.argv[3] ? path.resolve(process.argv[3]) : undefined;
  void startCatcher({ port, dir }).ready.then((p) => console.log(`mail catcher on 127.0.0.1:${p}${dir ? `, saving to ${dir}` : ""}`));
}
