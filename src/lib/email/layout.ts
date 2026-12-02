// The LMS email look (lms-brand, "print / white paper"): a dark band with the jay and the name, a
// green rule under it, dark ink on white, square corners, one dark button with a green edge.
// Tables and inline styles only, since mail apps ignore most CSS. Every email also has a plain text
// part built from the same blocks.

export type Block =
  | { p: string }
  | { small: string }
  | { h: string }
  | { list: string[] }
  | { rows: { label: string; sub?: string; value: string; strong?: boolean }[] }
  | { button: { label: string; href: string } }
  | { rule: true };

export type EmailContent = {
  /** Shown after the subject in the inbox list. */
  preheader: string;
  kicker: string;
  title: string;
  blocks: Block[];
  /** Why they got it, under the signature. */
  footer: string;
};

const INK = "#0E120F";
const INK2 = "#4A564D";
const FOREST = "#5CBF8D";
const FOREST_DEEP = "#1B4332";
const TINT = "#E6F2EA";
const LINE = "#C9D6CD";
const BAND = "#080B09";
const SANS = "Inter, 'Segoe UI', Helvetica, Arial, sans-serif";
const HEAD = "'Bricolage Grotesque', Inter, 'Segoe UI', Helvetica, Arial, sans-serif";
const MONO = "'Departure Mono', 'JetBrains Mono', Consolas, 'Courier New', monospace";
const SITE = "https://londonmarketingsolutions.ca";

export function esc(s: string) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function blockHtml(b: Block): string {
  if ("p" in b) return `<p style="margin:0 0 16px;font:400 15px/1.6 ${SANS};color:${INK}">${esc(b.p)}</p>`;
  if ("small" in b) return `<p style="margin:0 0 16px;font:400 13px/1.55 ${SANS};color:${INK2}">${esc(b.small)}</p>`;
  if ("h" in b) return `<p style="margin:24px 0 10px;font:600 11px/1.4 ${MONO};letter-spacing:.14em;text-transform:uppercase;color:${FOREST_DEEP}">${esc(b.h)}</p>`;
  if ("rule" in b) return `<div style="height:1px;background:${LINE};margin:8px 0 20px;line-height:1px;font-size:1px">&nbsp;</div>`;
  if ("list" in b) {
    const items = b.list
      .map(
        (t) =>
          `<tr><td valign="top" style="width:18px;padding:0 0 8px;font:700 14px/1.6 ${MONO};color:${FOREST}">+</td><td style="padding:0 0 8px;font:400 15px/1.6 ${SANS};color:${INK}">${esc(t)}</td></tr>`,
      )
      .join("");
    return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 16px;width:100%">${items}</table>`;
  }
  if ("rows" in b) {
    const rows = b.rows
      .map((r) => {
        const weight = r.strong ? 700 : 400;
        const bg = r.strong ? `background:${TINT};` : "";
        const sub = r.sub ? `<br><span style="font:400 12px/1.5 ${SANS};color:${INK2}">${esc(r.sub)}</span>` : "";
        return `<tr><td style="${bg}padding:10px 12px;border-top:1px solid ${LINE};font:${weight} 14px/1.45 ${SANS};color:${INK}">${esc(r.label)}${sub}</td><td align="right" style="${bg}padding:10px 12px;border-top:1px solid ${LINE};font:${weight} 14px/1.45 ${SANS};color:${INK};white-space:nowrap">${esc(r.value)}</td></tr>`;
      })
      .join("");
    return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 20px;width:100%;border-bottom:1px solid ${LINE};border-collapse:collapse">${rows}</table>`;
  }
  const { label, href } = b.button;
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 24px"><tr><td style="background:${BAND};border:1px solid ${BAND};box-shadow:4px 4px 0 ${FOREST}"><a href="${esc(href)}" style="display:inline-block;padding:13px 22px;font:700 13px/1 ${MONO};letter-spacing:.12em;text-transform:uppercase;color:#F3F6F2;text-decoration:none">${esc(label)}</a></td></tr></table>`;
}

function blockText(b: Block): string {
  if ("p" in b) return b.p;
  if ("small" in b) return b.small;
  if ("h" in b) return b.h.toUpperCase();
  if ("rule" in b) return "----";
  if ("list" in b) return b.list.map((t) => `+ ${t}`).join("\n");
  if ("rows" in b) return b.rows.map((r) => `${r.label}${r.sub ? ` (${r.sub})` : ""}: ${r.value}`).join("\n");
  return `${b.button.label}: ${b.button.href}`;
}

const SIGN_OFF = ["Lucca and Evan", "London Marketing Solutions", "226 378 5926 · hello@londonmarketingsolutions.ca"];

export function renderEmail(c: EmailContent): { html: string; text: string } {
  const body = c.blocks.map(blockHtml).join("\n");
  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light">
<title>${esc(c.title)}</title>
</head>
<body style="margin:0;padding:0;background:#EEF2EF">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(c.preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#EEF2EF">
<tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;background:#FFFFFF;border:1px solid ${LINE}">
<tr><td style="background:${BAND};padding:18px 28px">
<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
<td style="padding-right:12px"><img src="${SITE}/assets/img/mark-on-dark-104.png" width="39" height="40" alt="" style="display:block;border:0"></td>
<td style="font:800 17px/1.2 ${HEAD};letter-spacing:-.02em;color:#F3F6F2">London Marketing Solutions</td>
</tr></table>
</td></tr>
<tr><td style="height:3px;background:${FOREST};line-height:3px;font-size:3px">&nbsp;</td></tr>
<tr><td style="padding:30px 28px 8px">
<p style="margin:0 0 8px;font:600 11px/1.4 ${MONO};letter-spacing:.16em;text-transform:uppercase;color:${FOREST_DEEP}">${esc(c.kicker)}</p>
<h1 style="margin:0 0 20px;font:800 26px/1.2 ${HEAD};letter-spacing:-.02em;color:${INK}">${esc(c.title)}</h1>
${body}
<p style="margin:8px 0 24px;font:400 15px/1.6 ${SANS};color:${INK}">${SIGN_OFF.map((l, i) => (i === 0 ? esc(l) : `<span style="color:${INK2};font-size:13px">${esc(l)}</span>`)).join("<br>")}</p>
</td></tr>
<tr><td style="padding:16px 28px 22px;border-top:1px solid ${LINE};font:400 12px/1.55 ${SANS};color:${INK2}">${esc(c.footer)}<br>London Marketing Solutions Ltd. · London, Ontario · <a href="${SITE}" style="color:${FOREST_DEEP}">londonmarketingsolutions.ca</a></td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;
  const text = [c.title, "", ...c.blocks.map(blockText).flatMap((t) => [t, ""]), ...SIGN_OFF, "", c.footer, "London Marketing Solutions Ltd., London, Ontario"].join("\n");
  return { html, text };
}
