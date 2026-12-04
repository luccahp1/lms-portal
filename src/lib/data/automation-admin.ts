/**
 * What LMS Dash's Automations tab asks for (docs/client-emails.md): the switches with what each
 * would do right now, and the editor's preview, test email and Gmail draft. None of these send to a
 * client or write to email_sends: a test goes to hello@ only, a draft goes to hello@'s Drafts.
 */
import { stripeConfig } from "@/lib/stripe";
import { draftMessage, saveDrafts } from "@/lib/email/drafts";
import { sendMail, smtpConfig } from "@/lib/email/send";
import { AUTOMATIONS, checkTemplate, copiesFor, emailAllowed, listTemplates, switchesFor, TemplateError } from "./automations";
import { planAutopay } from "./autopay";
import { planClientEmails, previewEmail, SEND_FROM_HOUR } from "./emails";
import { resolveClientId, assertAdmin, type Viewer } from "./viewer";
import { TIME_ZONE } from "@/lib/format";

/** Where "Send me a test" goes. Never a client. */
export const TEST_TO = "hello@londonmarketingsolutions.ca";

/** The switches, who last changed each, what's holding them, and what would go out right now if on. */
export async function automationStatus(viewer: Viewer) {
  assertAdmin(viewer);
  const [switches, planned, charges, templates] = await Promise.all([
    switchesFor(viewer.agencyId),
    planClientEmails(new Date(), { agencyId: viewer.agencyId }),
    planAutopay(viewer),
    listTemplates(viewer),
  ]);
  const env = {
    production: process.env.NODE_ENV === "production",
    clientEmailsOff: process.env.CLIENT_EMAILS === "off",
    autopayOff: process.env.AUTOPAY === "off",
    smtp: !!smtpConfig(),
    stripe: !!stripeConfig(),
  };
  const emailHold = env.clientEmailsOff ? "CLIENT_EMAILS=off in the server's .env" : !env.smtp ? "SMTP_HOST is not set" : !env.production ? "not the production server" : null;
  const list = AUTOMATIONS.map((a) => {
    const s = switches[a.key];
    let wouldGo: { client: string; clientId: string; what: string; to: string[] }[] = [];
    let heldBy: string | null = null;
    if (a.key === "autopay") {
      wouldGo = charges.map((c) => ({ client: c.client, clientId: c.clientId, what: `Charge invoice ${c.invoice}, $${(c.amountCents / 100).toFixed(2)}, to ${c.method || "the saved method"}`, to: [] }));
      heldBy = env.autopayOff ? "AUTOPAY=off in the server's .env" : !env.stripe ? "Stripe is not set up" : !env.production ? "not the production server" : null;
    } else {
      const mine = a.key === "client_emails" ? planned : planned.filter((p) => p.kind === a.key);
      wouldGo = mine.map((p) => ({ client: p.client, clientId: p.clientId, what: p.mail.subject, to: p.to }));
      heldBy = emailHold ?? (a.key !== "client_emails" && !switches.client_emails.on ? "the main switch is off" : null);
    }
    return { key: a.key, label: a.label, about: a.about, on: s.on, changedBy: s.changedBy, changedAt: s.changedAt, heldBy, wouldGo };
  });
  return {
    env,
    sendsFrom: `${SEND_FROM_HOUR}:00 ${TIME_ZONE}`,
    switches: list,
    // What the hourly job would actually send this hour with the switches as they are.
    sendingNow: planned.filter((p) => !emailHold && emailAllowed(switches, p.kind)).map((p) => ({ client: p.client, kind: p.kind, subject: p.mail.subject, to: p.to })),
    templates,
  };
}

type DraftOpts = { fields?: Record<string, unknown>; clientId?: string };

/** The words to draw: the edited fields given (checked), else what's saved, else the defaults. */
async function wordsFor(viewer: Viewer, kind: string, fields?: Record<string, unknown>) {
  if (fields) return checkTemplate(kind, fields);
  const { kind: k } = checkTemplate(kind, {});
  return { kind: k, copy: (await copiesFor(viewer.agencyId))[k] ?? null };
}

/**
 * The email drawn by the real layout, with sample numbers or a real client's. Problems with the
 * edited words come back as `errors` (nothing drawn), so the editor can show them while typing.
 */
export async function previewTemplate(viewer: Viewer, kind: string, opts: DraftOpts = {}) {
  assertAdmin(viewer);
  try {
    const { kind: k, copy } = await wordsFor(viewer, kind, opts.fields);
    const cid = opts.clientId ? await resolveClientId(viewer, opts.clientId) : undefined;
    const p = await previewEmail(viewer.agencyId, k, copy, cid);
    return { ok: true as const, subject: p.mail.subject, html: p.mail.html, text: p.mail.text, to: p.to, client: p.client, source: p.source, note: p.note };
  } catch (err) {
    if (err instanceof TemplateError) return { ok: false as const, errors: err.errors };
    if (err instanceof Error && /has no value in this email/.test(err.message)) return { ok: false as const, errors: [err.message] };
    throw err;
  }
}

async function drawn(viewer: Viewer, kind: string, opts: DraftOpts) {
  const got = await previewTemplate(viewer, kind, opts);
  if (!got.ok) throw new TemplateError(got.errors);
  return got;
}

/** One copy to hello@ only, subject marked [Test]. Records nothing in email_sends. */
export async function sendTestEmail(viewer: Viewer, kind: string, opts: DraftOpts = {}) {
  const got = await drawn(viewer, kind, opts);
  const subject = `[Test] ${got.subject}`;
  await sendMail({ to: [TEST_TO], subject, html: got.html, text: got.text });
  return { sentTo: TEST_TO, subject, source: got.source, note: got.note };
}

/** Save it as a draft in hello@'s Gmail (addressed to hello@). Sends nothing, records nothing. */
export async function saveTemplateDraft(viewer: Viewer, kind: string, opts: DraftOpts = {}) {
  const got = await drawn(viewer, kind, opts);
  await saveDrafts([await draftMessage(got)]);
  return { savedTo: `${smtpConfig()!.user} Drafts`, subject: got.subject, source: got.source, note: got.note };
}
