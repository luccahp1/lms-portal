// Edited email wording (docs/client-emails.md, "Editing the wording"). LMS Dash's Automations
// editor sends HTML from a contenteditable box; nothing from it reaches an email unchecked. It is
// parsed into a small tree that only knows what the editor can make (paragraphs, two heading sizes,
// bullet lists, bold, italic, underline, links, text colour, size and font, alignment), serialized back
// to one canonical form for storage, and drawn with inline styles by layout.ts at send time.
// Placeholders such as {amount} live in the text and are filled from the data when it's sent.

export type Inline =
  | { text: string }
  | { br: true }
  | { tag: "strong" | "em" | "u"; kids: Inline[] }
  | { tag: "a"; href: string; kids: Inline[] }
  | { tag: "span"; color?: string; size?: number; font?: FontKey; kids: Inline[] };

export type RichBlock = { t: "p" | "h2" | "h3"; align?: "left" | "center" | "right"; kids: Inline[] } | { t: "ul"; items: Inline[][] };

export type Vars = Record<string, string>;

type Raw = { tag: string; attrs: Record<string, string>; kids: (Raw | string)[] };

const VOID = new Set(["br", "img", "hr", "input", "meta", "link", "wbr", "col", "area", "base", "source", "track", "embed"]);
const DROP = new Set(["script", "style", "head", "title", "iframe", "object", "noscript", "template", "svg", "math", "select", "textarea", "button"]);
const BLOCK = new Set(["p", "div", "h1", "h2", "h3", "h4", "h5", "h6", "ul", "ol", "li", "blockquote", "section", "article", "header", "footer", "pre", "table", "tr", "td", "th", "tbody", "thead"]);
const FONT_SIZES: Record<string, number> = { "1": 11, "2": 13, "3": 15, "4": 18, "5": 22, "6": 28, "7": 34 };
/** Fonts the editor offers: ones every mail app has, so the client sees what was picked. */
export const FONTS = {
  arial: { label: "Arial", stack: "Arial, Helvetica, sans-serif" },
  verdana: { label: "Verdana", stack: "Verdana, Geneva, sans-serif" },
  trebuchet: { label: "Trebuchet MS", stack: "'Trebuchet MS', Helvetica, sans-serif" },
  georgia: { label: "Georgia", stack: "Georgia, 'Times New Roman', serif" },
  times: { label: "Times New Roman", stack: "'Times New Roman', Times, serif" },
  courier: { label: "Courier New", stack: "'Courier New', Courier, monospace" },
} as const;
export type FontKey = keyof typeof FONTS;

/** A face or font-family value to one of FONTS by its first family name, else nothing. */
export function cleanFont(v: string | undefined): FontKey | undefined {
  const first = (v ?? "").split(",")[0]!.trim().replace(/^['"]|['"]$/g, "").toLowerCase();
  if (!first) return undefined;
  return (Object.keys(FONTS) as FontKey[]).find((k) => FONTS[k].label.toLowerCase() === first);
}

export const MIN_SIZE = 11;
export const MAX_SIZE = 36;

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", "#39": "'" };

function decode(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+\d*);/gi, (m, e: string) => {
    const k = e.toLowerCase();
    if (k.startsWith("#x")) return safeChar(parseInt(k.slice(2), 16), m);
    if (k.startsWith("#")) return safeChar(parseInt(k.slice(1), 10), m);
    return ENTITIES[k] ?? m;
  });
}

function safeChar(code: number, fallback: string) {
  if (!Number.isFinite(code) || code <= 0 || code > 0x10ffff) return fallback;
  return code === 0xa0 ? " " : String.fromCodePoint(code);
}

export function escHtml(s: string) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function parseAttrs(s: string): Record<string, string> {
  const out: Record<string, string> = {};
  const re = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*(?:=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(s))) out[m[1]!.toLowerCase()] = decode(m[2] ?? m[3] ?? m[4] ?? "");
  return out;
}

/** HTML text to a loose tree. Never throws; anything it doesn't understand is dropped later. */
function parseRaw(html: string): Raw {
  const root: Raw = { tag: "#root", attrs: {}, kids: [] };
  const stack: Raw[] = [root];
  let skip = 0;
  const re = /<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<![^>]*>|<\?[^>]*>|<(\/?)([a-zA-Z][a-zA-Z0-9]*)((?:"[^"]*"|'[^']*'|[^'">])*)>|([^<]+)|</g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) {
    const [all, close, rawTag, attrs, text] = m;
    if (text !== undefined || all === "<") {
      if (!skip) stack[stack.length - 1]!.kids.push(decode(text ?? "<"));
      continue;
    }
    if (!rawTag) continue; // comment, doctype, CDATA
    const tag = rawTag.toLowerCase();
    if (DROP.has(tag)) {
      if (close) skip = Math.max(0, skip - 1);
      else if (!/\/\s*$/.test(attrs ?? "")) skip++;
      continue;
    }
    if (skip) continue;
    if (close) {
      const at = stack.map((n) => n.tag).lastIndexOf(tag);
      if (at > 0) stack.length = at;
      continue;
    }
    const node: Raw = { tag, attrs: parseAttrs(attrs ?? ""), kids: [] };
    stack[stack.length - 1]!.kids.push(node);
    if (!VOID.has(tag) && !/\/\s*$/.test(attrs ?? "")) stack.push(node);
  }
  return root;
}

const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;

function cleanColor(v: string | undefined): string | undefined {
  if (!v) return undefined;
  const s = v.trim().toLowerCase();
  if (HEX.test(s)) return s.length === 4 ? `#${s[1]}${s[1]}${s[2]}${s[2]}${s[3]}${s[3]}`.toUpperCase() : s.toUpperCase();
  const rgb = /^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*(?:,\s*[\d.]+\s*)?\)$/.exec(s);
  if (rgb) return `#${rgb.slice(1, 4).map((n) => Math.min(255, Number(n)).toString(16).padStart(2, "0")).join("")}`.toUpperCase();
  return undefined;
}

function cleanSize(v: string | undefined): number | undefined {
  if (!v) return undefined;
  const px = /^(\d+(?:\.\d+)?)px$/.exec(v.trim());
  if (px) return Math.round(Math.min(MAX_SIZE, Math.max(MIN_SIZE, Number(px[1]))));
  const named: Record<string, number> = { small: 13, medium: 15, large: 18, "x-large": 22, "xx-large": 28, "xxx-large": 34 };
  return named[v.trim()];
}

function styleOf(raw: Raw): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of (raw.attrs.style ?? "").split(";")) {
    const i = part.indexOf(":");
    if (i > 0) out[part.slice(0, i).trim().toLowerCase()] = part.slice(i + 1).trim();
  }
  return out;
}

function alignOf(raw: Raw): "left" | "center" | "right" | undefined {
  const a = (styleOf(raw)["text-align"] ?? raw.attrs.align ?? "").toLowerCase();
  return a === "center" || a === "right" ? a : a === "left" ? undefined : undefined;
}

/** A link target the email may carry: web, mail, or one of the email's own *_url placeholders. */
export function cleanHref(v: string | undefined): string | null {
  const s = (v ?? "").trim();
  if (/^https?:\/\/[^\s"<>]+$/i.test(s) || /^mailto:[^\s"<>]+$/i.test(s) || /^\{[a-z_]+_url\}$/.test(s)) return s;
  return null;
}

function inlineOf(nodes: (Raw | string)[]): Inline[] {
  const out: Inline[] = [];
  for (const n of nodes) {
    if (typeof n === "string") {
      const t = n.replace(/[\t\r\n]+/g, " ");
      if (t) out.push({ text: t });
      continue;
    }
    const kids = () => inlineOf(n.kids);
    const st = styleOf(n);
    const wrap = (k: Inline[]): Inline[] => {
      // execCommand with styleWithCSS writes bold / italic / underline as span styles.
      let r = k;
      if (/^(bold|[6-9]00)$/.test(st["font-weight"] ?? "")) r = [{ tag: "strong", kids: r }];
      if ((st["font-style"] ?? "") === "italic") r = [{ tag: "em", kids: r }];
      if ((st["text-decoration"] ?? st["text-decoration-line"] ?? "").includes("underline")) r = [{ tag: "u", kids: r }];
      const color = cleanColor(st.color ?? n.attrs.color);
      const size = cleanSize(st["font-size"]) ?? (n.tag === "font" ? FONT_SIZES[n.attrs.size ?? ""] : undefined);
      const font = cleanFont(st["font-family"] ?? (n.tag === "font" ? n.attrs.face : undefined));
      if (color || size || font) r = [{ tag: "span", ...(color ? { color } : {}), ...(size ? { size } : {}), ...(font ? { font } : {}), kids: r }];
      return r;
    };
    switch (n.tag) {
      case "br":
        out.push({ br: true });
        break;
      case "b":
      case "strong":
        out.push({ tag: "strong", kids: kids() });
        break;
      case "i":
      case "em":
        out.push({ tag: "em", kids: kids() });
        break;
      case "u":
        out.push({ tag: "u", kids: kids() });
        break;
      case "a": {
        const href = cleanHref(n.attrs.href);
        if (href) out.push({ tag: "a", href, kids: kids() });
        else out.push(...kids());
        break;
      }
      case "span":
      case "font":
        // A placeholder chip from the editor is a span holding just "{name}".
        out.push(...wrap(kids()));
        break;
      default:
        if (BLOCK.has(n.tag)) out.push(...kids(), { br: true });
        else out.push(...kids());
    }
  }
  return out;
}

function hasContent(k: Inline[]): boolean {
  return k.some((n) => ("text" in n ? n.text.trim() !== "" : "kids" in n ? hasContent(n.kids) : false));
}

/** Trim leading/trailing spaces and line breaks of a paragraph. */
function trimInline(k: Inline[]): Inline[] {
  const out = [...k];
  while (out.length && "br" in out[0]!) out.shift();
  while (out.length && "br" in out[out.length - 1]!) out.pop();
  const first = out[0];
  if (first && "text" in first) out[0] = { text: first.text.replace(/^\s+/, "") };
  const last = out[out.length - 1];
  if (last && "text" in last) out[out.length - 1] = { text: last.text.replace(/\s+$/, "") };
  return out.filter((n) => !("text" in n) || n.text !== "");
}

/** Editor HTML (or plain text) to the block tree. Unknown tags are unwrapped, unsafe ones dropped. */
export function parseRich(html: string): RichBlock[] {
  const root = parseRaw(html);
  const out: RichBlock[] = [];
  let loose: (Raw | string)[] = [];
  const flush = () => {
    const kids = trimInline(inlineOf(loose));
    loose = [];
    if (hasContent(kids)) out.push({ t: "p", kids });
  };
  const block = (n: Raw) => {
    const t = n.tag;
    if (t === "ul" || t === "ol") {
      const items = n.kids
        .map((k) => (typeof k !== "string" && k.tag === "li" ? trimInline(inlineOf(k.kids)) : trimInline(inlineOf([k]))))
        .filter(hasContent);
      if (items.length) out.push({ t: "ul", items });
      return;
    }
    // A block holding other blocks (a div around paragraphs): walk into it.
    if (n.kids.some((k) => typeof k !== "string" && BLOCK.has(k.tag) && k.tag !== "li")) {
      walk(n.kids);
      return;
    }
    const kids = trimInline(inlineOf(n.kids));
    if (!hasContent(kids)) return;
    const level = t === "h1" || t === "h2" ? "h2" : /^h[3-6]$/.test(t) ? "h3" : "p";
    const align = alignOf(n);
    out.push({ t: level, ...(align ? { align } : {}), kids });
  };
  const walk = (nodes: (Raw | string)[]) => {
    for (const n of nodes) {
      if (typeof n !== "string" && BLOCK.has(n.tag)) {
        flush();
        block(n);
      } else loose.push(n);
    }
    flush();
  };
  walk(root.kids);
  return out;
}

/* ── canonical form (what's stored and what the editor loads) ───────── */

function inlineHtml(k: Inline[]): string {
  return k
    .map((n) => {
      if ("text" in n) return escHtml(n.text);
      if ("br" in n) return "<br>";
      if (n.tag === "a") return `<a href="${escHtml(n.href)}">${inlineHtml(n.kids)}</a>`;
      if (n.tag === "span") {
        return `<span style="${spanStyle(n)}">${inlineHtml(n.kids)}</span>`;
      }
      return `<${n.tag}>${inlineHtml(n.kids)}</${n.tag}>`;
    })
    .join("");
}

/** A span's inline style; `lh` adds a line height for big text in mail apps. */
export function spanStyle(n: Extract<Inline, { tag: "span" }>, lh = false): string {
  return [
    n.color ? `color:${n.color}` : "",
    n.size ? `font-size:${n.size}px${lh ? ";line-height:1.35" : ""}` : "",
    n.font ? `font-family:${FONTS[n.font].stack}` : "",
  ]
    .filter(Boolean)
    .join(";");
}

export function serializeRich(blocks: RichBlock[]): string {
  return blocks
    .map((b) => (b.t === "ul" ? `<ul>${b.items.map((i) => `<li>${inlineHtml(i)}</li>`).join("")}</ul>` : `<${b.t}${b.align ? ` style="text-align:${b.align}"` : ""}>${inlineHtml(b.kids)}</${b.t}>`))
    .join("");
}

export function sanitizeRich(html: string): string {
  return serializeRich(parseRich(html));
}

/** A one-line field (subject, title, button label): tags and line breaks become plain text. */
export function sanitizeLine(s: string): string {
  return decode(s.replace(/<br\s*\/?>/gi, " ").replace(/<[^>]*>/g, ""))
    .replace(/\s+/g, " ")
    .trim();
}

/* ── placeholders ───────────────────────────────────────────────────── */

function texts(blocks: RichBlock[]): string[] {
  const out: string[] = [];
  const walk = (k: Inline[]) => {
    for (const n of k) {
      if ("text" in n) out.push(n.text);
      else if ("kids" in n) {
        if (n.tag === "a") out.push(n.href);
        walk(n.kids);
      }
    }
  };
  for (const b of blocks) {
    if (b.t === "ul") b.items.forEach(walk);
    else walk(b.kids);
  }
  return out;
}

/**
 * What's wrong with the placeholders in one piece of text, as sentences for the editor. A
 * placeholder is {lower_case}; it must be one of `allowed`. A lone { or } is refused too, since it
 * is almost always a placeholder typed wrong, and sending it would show the client broken text.
 */
export function placeholderProblems(text: string, allowed: readonly string[], where: string): string[] {
  const out: string[] = [];
  const rest = text.replace(/\{([^{}]*)\}/g, (_m, name: string) => {
    if (!/^[a-z_]+$/.test(name)) out.push(`${where}: "{${name}}" isn't a placeholder. Placeholders look like {amount}; pick one from the menu.`);
    else if (!allowed.includes(name)) out.push(`${where}: {${name}} isn't available in this email. It has ${allowed.map((a) => `{${a}}`).join(", ")}.`);
    return "";
  });
  if (/[{}]/.test(rest)) out.push(`${where}: there's a { or } that isn't part of a placeholder. Use the placeholder menu, or remove it.`);
  return out;
}

export function richProblems(blocks: RichBlock[], allowed: readonly string[], where: string): string[] {
  return texts(blocks).flatMap((t) => placeholderProblems(t, allowed, where));
}

function fillText(s: string, vars: Vars): string {
  return s.replace(/\{([a-z_]+)\}/g, (_m, name: string) => {
    const v = vars[name];
    if (v === undefined) throw new Error(`{${name}} has no value in this email, so it was not sent.`);
    return v;
  });
}

export function fillLine(s: string, vars: Vars): string {
  return fillText(s, vars);
}

/** The same tree with every placeholder replaced by its value (as text, so values never become markup). */
export function fillRich(blocks: RichBlock[], vars: Vars): RichBlock[] {
  const walk = (k: Inline[]): Inline[] =>
    k.map((n) => {
      if ("text" in n) return { text: fillText(n.text, vars) };
      if ("br" in n) return n;
      if (n.tag === "a") {
        const href = cleanHref(fillText(n.href, vars));
        return href ? { ...n, href, kids: walk(n.kids) } : { tag: "u" as const, kids: walk(n.kids) };
      }
      return { ...n, kids: walk(n.kids) };
    });
  return blocks.map((b) => (b.t === "ul" ? { t: "ul", items: b.items.map(walk) } : { ...b, kids: walk(b.kids) }));
}

/**
 * Several sentence fields as one paragraph, the way the default wording runs them together
 * ("One invoice is past due ... The rest is due Dec 16."). If any of them has more than one
 * paragraph (or a list), they stay separate blocks instead.
 */
export function joinRich(...docs: RichBlock[][]): RichBlock[] {
  const used = docs.filter((d) => d.length);
  if (used.length > 1 && used.every((d) => d.length === 1 && d[0]!.t === "p")) {
    const first = used[0]![0] as Extract<RichBlock, { kids: Inline[] }>;
    const kids: Inline[] = [];
    used.forEach((d, i) => {
      if (i) kids.push({ text: " " });
      kids.push(...(d[0] as Extract<RichBlock, { kids: Inline[] }>).kids);
    });
    return [{ ...first, kids }];
  }
  return used.flat();
}

export function inlineText(k: Inline[]): string {
  return k
    .map((n) => {
      if ("text" in n) return n.text;
      if ("br" in n) return "\n";
      const inner = inlineText(n.kids);
      return n.tag === "a" && n.href !== inner && !n.href.startsWith("mailto:") ? `${inner} (${n.href})` : inner;
    })
    .join("");
}

export function richText(blocks: RichBlock[]): string {
  return blocks
    .map((b) => (b.t === "ul" ? b.items.map((i) => `+ ${inlineText(i)}`).join("\n") : b.t === "h3" ? inlineText(b.kids).toUpperCase() : inlineText(b.kids)))
    .join("\n\n");
}
