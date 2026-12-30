import { z } from "zod";
import { invoiceStatus, plannedStatus, requestStatus } from "@/db/schema";
import { assertAdmin, type Viewer } from "@/lib/data/viewer";
import * as clientsData from "@/lib/data/clients";
import * as companiesData from "@/lib/data/companies";
import * as dashboardSso from "@/lib/data/dashboard-sso";
import * as settledData from "@/lib/data/settled";
import * as requestsData from "@/lib/data/requests";
import * as messagesData from "@/lib/data/messages";
import * as filesData from "@/lib/data/files";
import * as updatesData from "@/lib/data/updates";
import * as monthlyReportsData from "@/lib/data/monthly-reports";
import * as emailsData from "@/lib/data/emails";
import * as automationsData from "@/lib/data/automations";
import * as automationAdmin from "@/lib/data/automation-admin";
import * as documentEmails from "@/lib/data/document-emails";
import * as invoicesData from "@/lib/data/invoices";
import * as paymentsData from "@/lib/data/payments";
import * as plannedData from "@/lib/data/planned";
import * as onlinePayData from "@/lib/data/online-pay";
import * as autopayData from "@/lib/data/autopay";
import * as signupsData from "@/lib/data/signups";
import * as statsData from "@/lib/data/stats";
import * as rankingsData from "@/lib/data/rankings";
import * as todosData from "@/lib/data/todos";
import * as notificationsData from "@/lib/data/notifications";
import { fetchStoredFile, signedDownloadUrl } from "@/lib/storage";
import { createPreviewLink } from "@/lib/data/preview";
import { redeemSsoLink } from "@/lib/data/sso";
import * as intakeData from "@/lib/data/intake";
import * as reviewData from "@/lib/data/review";
import { INTAKE_QUESTIONS, STAGES } from "@/lib/intake";
import { CUSTOM_DESIGN, designName, findTemplate, TEMPLATES } from "@/lib/templates";
import { TEMPLATE_KINDS } from "@/lib/email/copy";

// Everything an agency admin can do in the portal, as MCP tools.
// Each tool calls the same data-layer function the admin pages use, so tenant
// isolation and role checks are enforced in one place (src/lib/data).

export type Tool = {
  name: string;
  description: string;
  input: z.ZodObject;
  /** Changes nothing. Read-only tools skip the page revalidation after the call. */
  readOnly?: boolean;
  /** Deletes or removes something that cannot be brought back. */
  destructive?: boolean;
  run: (viewer: Viewer, args: never) => Promise<unknown>;
};

function tool<S extends z.ZodObject>(def: {
  name: string;
  description: string;
  input: S;
  readOnly?: boolean;
  destructive?: boolean;
  run: (viewer: Viewer, args: z.infer<S>) => Promise<unknown>;
}): Tool {
  return def as Tool;
}

const uuid = z.string().uuid();
const clientId = uuid.describe("Client id, from list_clients");
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD");
const MAX_READ_BYTES = 10 * 1024 * 1024;
const TEXT_MIME = /^(text\/|application\/(json|xml|javascript|csv))/;

function appUrl() {
  return process.env.APP_URL || "http://localhost:3000";
}

const noInput = z.object({});
const templateKind = z.enum(TEMPLATE_KINDS).describe("Which email");

/** Opens the portal as this client sees it. Works in a browser logged in as an admin, not over MCP. */
function previewUrl(clientId: string) {
  return `${appUrl()}/admin/clients/${clientId}/preview`;
}

// Returned by new_client_guide. docs/adding-a-client.md is the long version.
const NEW_CLIENT_STEPS = [
  "The whole journey, with the team's checklist, is LMS Dash's Pipeline (lms-dash docs/onboarding.md). These are the portal's steps in it.",
  "1. Check get_overview first so you don't add the client twice, then create_client with the business name (website and plan when known).",
  "2. create_start_link { clientId, contactName }. Give the url to the user to send to the client themselves (nothing is emailed). On it the client picks one of the site designs (list_site_templates), answers the intake questions and creates their own portal login. No sign-up approval is needed.",
  "3. get_intake shows the design they picked, their note and their answers. If they picked in a meeting instead, record it with save_intake.",
  "4. set_client_stage as the project moves: discovery, design, build, review, launched. The client sees a project card with the next thing to do until it is launched. LMS Dash pushes this by itself for linked clients.",
  "5. While building, set_review_source to the preview build's address. The client's Request website changes button then opens that build with comment, edit-text and draw tools. Clear it at launch so it falls back to the live site.",
  "6. Change notes arrive as an ordinary request (get_request returns changeNotes). Tick each one with set_change_note_done as it is fixed, then set_request_status review so the client can check and approve.",
  "7. Fill the portal before telling them it is ready: save_todo for anything only they can do, upsert_monthly_note, add_work_log, real invoices. Check with the previewUrl first.",
  "Messages, comments, files, to-dos and non-draft invoices are visible to the client, so confirm wording with the user first. Someone locked out: create_password_reset_link. The old way still works: the agency sign-up link plus approve_signup.",
];

export const tools: Tool[] = [
  // ---- Overview ----
  tool({
    name: "get_overview",
    description:
      "Start here. Who you are acting as, the agency, its sign-up link for new clients, every client, pending sign-ups and open requests.",
    input: noInput,
    readOnly: true,
    run: async (viewer) => {
      const [agency, clients, pendingSignups, openRequests] = await Promise.all([
        clientsData.getAgency(viewer),
        clientsData.listClients(viewer),
        signupsData.listPendingSignups(viewer),
        requestsData.listAgencyOpenRequests(viewer),
      ]);
      return {
        actingAs: { name: viewer.name, email: viewer.email, role: viewer.role },
        agency: { id: agency.id, name: agency.name, signUpLink: `${appUrl()}/join/${agency.joinCode}` },
        clients: clients.map((c) => ({ id: c.id, name: c.name, websiteUrl: c.websiteUrl, planName: c.planName, previewUrl: previewUrl(c.id) })),
        pendingSignups,
        openRequests,
      };
    },
  }),

  // ---- Clients ----
  tool({
    name: "list_clients",
    description: "All clients of the agency.",
    input: noInput,
    readOnly: true,
    run: (viewer) => clientsData.listClients(viewer),
  }),
  tool({
    name: "get_client",
    description: "One client: details, the people who can log in, and its latest monthly update.",
    input: z.object({ clientId }),
    readOnly: true,
    run: async (viewer, { clientId }) => ({
      client: await clientsData.getClient(viewer, clientId),
      users: await clientsData.listClientUsers(viewer, clientId),
      latestNote: await updatesData.getLatestNote(viewer, clientId),
      previewUrl: previewUrl(clientId),
    }),
  }),
  tool({
    name: "new_client_guide",
    description: "Read this before onboarding a new client: the steps in order, with the live sign-up link.",
    input: noInput,
    readOnly: true,
    run: async (viewer) => {
      const agency = await clientsData.getAgency(viewer);
      return { signUpLink: `${appUrl()}/join/${agency.joinCode}`, steps: NEW_CLIENT_STEPS };
    },
  }),
  tool({
    name: "create_client",
    description: "Add a client. Its owner joins later through the agency sign-up link and is approved into it.",
    input: z.object({
      name: z.string().trim().min(1).max(200),
      websiteUrl: z.string().trim().max(500).optional(),
      planName: z.string().trim().max(200).optional(),
    }),
    run: async (viewer, input) => {
      const client = await clientsData.createClient(viewer, input);
      return { ...client, previewUrl: previewUrl(client.id) };
    },
  }),
  tool({
    name: "update_client",
    description: "Change a client's name, website or plan. Omitted website/plan are cleared, so pass the current values to keep them.",
    input: z.object({
      clientId,
      name: z.string().trim().min(1).max(200),
      websiteUrl: z.string().trim().max(500).optional(),
      planName: z.string().trim().max(200).optional(),
    }),
    run: async (viewer, { clientId, ...input }) => {
      await clientsData.updateClient(viewer, clientId, input);
      return clientsData.getClient(viewer, clientId);
    },
  }),
  tool({
    name: "set_client_dashboard",
    description:
      "Link a client to their own job dashboard (leads, estimates, invoices, FieldKit). Their portal then shows an 'Open your dashboard' button. Pass an https:// address, or an empty string to remove the button.",
    input: z.object({ clientId, dashboardUrl: z.string().trim().max(500) }),
    run: async (viewer, { clientId, dashboardUrl }) => ({
      dashboardUrl: await clientsData.setClientDashboard(viewer, clientId, dashboardUrl),
    }),
  }),
  tool({
    name: "set_client_dashboard_sign_in",
    description:
      "Turn one-click sign-in from a client's portal into their job dashboard on or off. On returns a new secret, shown once: put it in that dashboard's .env.local as OE_PORTAL_SSO_SECRET. Turning it on again replaces the old secret. Off makes 'Open your dashboard' open the dashboard's own login.",
    input: z.object({ clientId, enabled: z.boolean() }),
    run: async (viewer, { clientId, enabled }) => {
      if (!enabled) {
        await dashboardSso.clearDashboardSsoSecret(viewer, clientId);
        return { enabled: false };
      }
      return { enabled: true, secret: await dashboardSso.rotateDashboardSsoSecret(viewer, clientId) };
    },
  }),
  tool({
    name: "set_client_invoicing",
    description:
      "Switch the Invoicing add-on (Settled: invoices that mark themselves paid from e-Transfers, Stripe and bank statements) on or off for a client. The first time it is switched on, their Settled business is made, with their first portal user as the owner. Off locks the page again but keeps everything in it. The client needs a portal login first.",
    input: z.object({ clientId, enabled: z.boolean() }),
    run: async (viewer, { clientId, enabled }) => settledData.setSettledEnabled(viewer, clientId, enabled),
  }),
  tool({
    name: "create_password_reset_link",
    description: "One-time link (valid 14 days) that lets a client user set a new password. Give it to them yourself; nothing is emailed.",
    input: z.object({ userId: uuid.describe("Client user id, from get_client") }),
    run: async (viewer, { userId }) => ({
      resetUrl: `${appUrl()}/reset/${await clientsData.createPasswordResetLink(viewer, userId)}`,
    }),
  }),
  tool({
    name: "remove_client_user",
    description:
      "Take away a client user's portal access. Their messages and requests stay. With clientId, when that client is an extra company for the login (share_client_login), only that company is taken away and the login stays.",
    input: z.object({ userId: uuid, clientId: uuid.optional() }),
    destructive: true,
    run: async (viewer, { userId, clientId }) => {
      await clientsData.removeClientUser(viewer, userId, clientId);
      return { removed: userId, ...(clientId && { fromClient: clientId }) };
    },
  }),
  tool({
    name: "share_client_login",
    description:
      "Let an existing client login (same owner) also open another client. No new login or link: they switch companies from the top right of the portal. Their first client stays the one they land on. Give userId or email.",
    input: z
      .object({ clientId: uuid, userId: uuid.optional(), email: z.string().trim().email().max(320).optional() })
      .refine((v) => !!v.userId !== !!v.email, "Give exactly one of userId or email"),
    run: (viewer, { clientId, ...who }) => companiesData.grantClientAccess(viewer, clientId, who),
  }),

  // ---- Sign-ups ----
  tool({
    name: "list_pending_signups",
    description: "People who signed up through the agency link and are waiting for approval.",
    input: noInput,
    readOnly: true,
    run: (viewer) => signupsData.listPendingSignups(viewer),
  }),
  tool({
    name: "approve_signup",
    description: "Approve a sign-up into an existing client (clientId) or a new client (newClientName). Give exactly one.",
    input: z
      .object({
        userId: uuid,
        clientId: clientId.optional(),
        newClientName: z.string().trim().min(1).max(200).optional(),
      })
      .refine((v) => Boolean(v.clientId) !== Boolean(v.newClientName), "Give either clientId or newClientName"),
    run: async (viewer, { userId, clientId, newClientName }) => ({
      clientId: await signupsData.approveSignup(viewer, userId, clientId ? { clientId } : { newClientName: newClientName! }),
    }),
  }),
  tool({
    name: "reject_signup",
    description: "Reject a pending sign-up and delete that account.",
    input: z.object({ userId: uuid }),
    destructive: true,
    run: async (viewer, { userId }) => {
      await signupsData.rejectSignup(viewer, userId);
      return { rejected: userId };
    },
  }),

  // ---- Monthly updates & work log ----
  tool({
    name: "list_monthly_notes",
    description: "A client's monthly updates, newest first.",
    input: z.object({ clientId }),
    readOnly: true,
    run: (viewer, { clientId }) => updatesData.listNotes(viewer, clientId),
  }),
  tool({
    name: "upsert_monthly_note",
    description: "Write a client's monthly update (wins, what we are working on, next month). Replaces that month's note if one exists.",
    input: z.object({
      clientId,
      month: z.string().regex(/^\d{4}-\d{2}$/, "Use YYYY-MM"),
      wins: z.string().trim().max(5000).default(""),
      workingOn: z.string().trim().max(5000).default(""),
      nextMonth: z.string().trim().max(5000).default(""),
    }),
    run: async (viewer, { clientId, ...input }) => {
      await updatesData.upsertNote(viewer, clientId, input);
      return updatesData.getLatestNote(viewer, clientId);
    },
  }),
  tool({
    name: "monthly_report_status",
    description:
      "Whether each client's monthly report for last month is out. Reports publish by themselves on the 1st (hourly job in the portal); use this to check.",
    input: noInput,
    readOnly: true,
    run: (viewer) => monthlyReportsData.reportStatus(viewer),
  }),
  tool({
    name: "list_monthly_reports",
    description: "A client's published monthly reports (frozen numbers and highlights), newest first.",
    input: z.object({ clientId }),
    readOnly: true,
    run: (viewer, { clientId }) => monthlyReportsData.listReports(viewer, clientId),
  }),
  tool({
    name: "publish_monthly_report",
    description:
      "Publish a client's monthly report for a month now (the client sees it on Overview and Reports). replace: rebuild one that is already out, e.g. after fixing rankings or the work log.",
    input: z.object({
      clientId,
      month: z.string().regex(/^\d{4}-\d{2}$/, "Use YYYY-MM"),
      replace: z.boolean().default(false),
    }),
    run: (viewer, { clientId, month, replace }) => monthlyReportsData.publishReport(viewer, clientId, month, replace),
  }),
  tool({
    name: "client_email_status",
    description:
      "Client emails (docs/client-emails.md): whether sending is set up, what the hourly job would send right now (dueNow), and recent sends with their status. The job sends the monthly invoice email, the reminder 3 days before an invoice is due and the monthly report email by itself from 8 am Toronto time.",
    input: z.object({ clientId: clientId.optional(), limit: z.number().int().min(1).max(200).default(50) }),
    readOnly: true,
    run: (viewer, args) => emailsData.emailStatus(viewer, args),
  }),
  tool({
    name: "check_mail_login",
    description: "Sign in to the mail server with the portal's SMTP settings and hang up, sending nothing. Use after changing the app password.",
    input: noInput,
    readOnly: true,
    run: (viewer) => emailsData.checkMailLogin(viewer),
  }),
  tool({
    name: "send_due_client_emails",
    description:
      "Send now what client_email_status lists as dueNow with switchedOn true (the Automations switches in LMS Dash), without waiting for the hourly job or 8 am. These go to real clients: check dueNow with Lucca first. Each email still goes only once.",
    input: noInput,
    run: (viewer) => emailsData.sendDueEmails(viewer),
  }),
  tool({
    name: "automation_status",
    description:
      "The Automations switches LMS Dash shows (docs/client-emails.md, Switches): the main 'send client emails automatically', one per scheduled email (billing, due_soon, autopay_failed, report) and autopay charging. Each with on/off, who changed it and when, what holds it (CLIENT_EMAILS=off or AUTOPAY=off in .env, the main switch) and wouldGo: what it would send or charge right now if on. Also sendingNow (what goes this hour as things are) and which email templates are edited.",
    input: noInput,
    readOnly: true,
    run: (viewer) => automationAdmin.automationStatus(viewer),
  }),
  tool({
    name: "set_automation",
    description:
      "Turn an Automations switch on or off: client_emails (main), billing, due_soon, autopay_failed, report, autopay. Turning one on lets the hourly job send those emails to real clients (or, for autopay, charge saved cards), so only on Lucca's say-so. by: who flipped it (shown in Dash).",
    input: z.object({
      key: z.enum(automationsData.AUTOMATIONS.map((a) => a.key) as [automationsData.AutomationKey, ...automationsData.AutomationKey[]]),
      on: z.boolean(),
      by: z.string().trim().max(120).optional().describe("Who changed it, e.g. Lucca"),
    }),
    run: (viewer, { key, on, by }) => automationsData.setAutomation(viewer, key, on, by),
  }),
  tool({
    name: "list_email_templates",
    description: "Every client email's wording template (billing, due_soon, due_soon_autopay, autopay_failed, report, update): whether it's edited and by whom.",
    input: noInput,
    readOnly: true,
    run: (viewer) => automationsData.listTemplates(viewer),
  }),
  tool({
    name: "get_email_template",
    description:
      "One client email's words for the editor: its fields in the order they read (subject, preview line, title, each paragraph with when it shows, button labels, footer), the data items between them, the placeholders it can use, the current words and the defaults.",
    input: z.object({ kind: templateKind }),
    readOnly: true,
    run: (viewer, { kind }) => automationsData.getTemplate(viewer, kind),
  }),
  tool({
    name: "save_email_template",
    description:
      "Save edited words for a client email. fields: field key -> text (rich fields as HTML: paragraphs, h2/h3, bullet lists, bold, italic, underline, links, colour, size, alignment; cleaned to email-safe HTML). Placeholders are {name} from get_email_template; an unknown or broken placeholder, or an empty subject or button, stops the save with the reasons. The hourly job uses the saved words from its next run.",
    input: z.object({ kind: templateKind, fields: z.record(z.string(), z.string().max(20_000)), by: z.string().trim().max(120).optional() }),
    run: (viewer, { kind, fields, by }) => automationsData.saveTemplate(viewer, kind, fields, by),
  }),
  tool({
    name: "reset_email_template",
    description: "Back to the built-in wording for a client email (src/lib/email/copy.ts).",
    input: z.object({ kind: templateKind }),
    run: (viewer, { kind }) => automationsData.resetTemplate(viewer, kind),
  }),
  tool({
    name: "preview_email_template",
    description:
      "Draw a client email with the real layout: with the given unsaved fields (or the saved words), and sample numbers or a real client's (clientId). Returns subject, html, text, who it would go to, or errors when the words have a problem. Sends nothing.",
    input: z.object({ kind: templateKind, fields: z.record(z.string(), z.string().max(20_000)).optional(), clientId: clientId.optional() }),
    readOnly: true,
    run: (viewer, { kind, fields, clientId }) => automationAdmin.previewTemplate(viewer, kind, { fields, clientId }),
  }),
  tool({
    name: "send_test_email",
    description: "Send one copy of a client email to hello@londonmarketingsolutions.ca only (never a client), subject marked [Test], with the given unsaved fields or the saved words. Records nothing in email_sends.",
    input: z.object({ kind: templateKind, fields: z.record(z.string(), z.string().max(20_000)).optional(), clientId: clientId.optional() }),
    run: (viewer, { kind, fields, clientId }) => automationAdmin.sendTestEmail(viewer, kind, { fields, clientId }),
  }),
  tool({
    name: "save_email_draft",
    description: "Save a client email as a draft in hello@'s Gmail (addressed to hello@), with the given unsaved fields or the saved words. Sends nothing, records nothing.",
    input: z.object({ kind: templateKind, fields: z.record(z.string(), z.string().max(20_000)).optional(), clientId: clientId.optional() }),
    run: (viewer, { kind, fields, clientId }) => automationAdmin.saveTemplateDraft(viewer, kind, { fields, clientId }),
  }),
  tool({
    name: "send_document_email",
    description:
      "Email an estimate or invoice PDF from hello@londonmarketingsolutions.ca, word for word as given, with the sender's signature. LMS Dash's Send button calls this after a person approved the preview; don't call it yourself unless Lucca approved the exact wording and recipients.",
    input: z.object({
      to: z.array(z.string().trim().email()).min(1).max(10),
      cc: z.array(z.string().trim().email()).max(10).optional(),
      subject: z.string().trim().min(1).max(200),
      message: z.string().trim().min(1).max(20_000).describe("Plain text; the email itself when html is missing"),
      html: z.string().max(100_000).optional().describe("The message as formatted in Dash's editor; checked like edited email wording"),
      signature: z
        .object({ name: z.string().trim().min(1).max(80), role: z.string().trim().max(80).optional(), phone: z.string().trim().max(30).optional() })
        .optional()
        .describe("The sender's signature, drawn under the message"),
      attachment: z.object({
        filename: z.string().trim().regex(/^[^\\/:*?"<>|\r\n]{1,120}\.pdf$/i, "A .pdf file name"),
        contentBase64: z.string().min(8),
      }),
    }),
    run: (viewer, mail) => documentEmails.sendDocumentEmail(viewer, mail),
  }),
  tool({
    name: "send_team_email",
    description:
      "A plain note to our own inbox, hello@londonmarketingsolutions.ca, and nowhere else. LMS Dash uses it when someone sends the website's quote form. replyTo is the person who wrote, so Reply answers them.",
    input: z.object({
      subject: z.string().trim().min(1).max(200),
      message: z.string().trim().min(1).max(20_000).describe("Plain text"),
      replyTo: z.string().trim().email().optional(),
    }),
    run: (viewer, note) => documentEmails.sendTeamEmail(viewer, note),
  }),
  tool({
    name: "set_client_update_emails",
    description: "Turn 'new in your portal' announcement emails on or off for a client (e.g. they replied asking to stop). Billing and report emails are not affected.",
    input: z.object({ clientId, on: z.boolean() }),
    run: (viewer, { clientId, on }) => emailsData.setUpdateEmails(viewer, clientId, on),
  }),
  tool({
    name: "announce_portal_update",
    description:
      "Email clients about new portal features. Only when Lucca asks (e.g. 'let the clients know about the new updates'); never on your own. Steps: 1) add the release to the Updates page in lms-website (updates.html, newest first, id = release) and push; 2) call this without send to get the preview and the recipient list; 3) optionally testTo hello@londonmarketingsolutions.ca for a real copy; 4) show Lucca the preview and wait for his yes; 5) call with send: true. Each client gets a release once; clients with update emails off are skipped. Write it for business owners, short and plain, no em dashes.",
    input: z.object({
      release: z.string().regex(/^[a-z0-9-]{4,60}$/, "Lower case letters, digits and dashes, e.g. 2026-12-02").describe("Matches the release's id on the Updates page, usually its date"),
      title: z.string().trim().min(5).max(120).describe("Subject and heading, e.g. 'New in your portal: autopay and email reminders'"),
      summary: z.array(z.string().trim().min(3).max(200)).min(1).max(5).describe("The short version, one line each"),
      sections: z
        .array(z.object({ heading: z.string().trim().min(2).max(40).describe("New, Changed or Fixed"), items: z.array(z.string().trim().min(3).max(400)).min(1).max(12) }))
        .min(1)
        .max(4)
        .describe("The long version"),
      changelogUrl: z.string().url().optional().describe("Defaults to https://londonmarketingsolutions.ca/updates.html#<release>"),
      clientIds: z.array(uuid).optional().describe("Only these clients (default: all with update emails on)"),
      testTo: z.string().email().optional().describe("Send one copy here only and record nothing"),
      send: z.boolean().default(false).describe("true sends to clients. Only after Lucca approved the preview."),
    }),
    run: (viewer, { send, testTo, clientIds, ...a }) => emailsData.announceUpdate(viewer, a, { send, testTo, clientIds }),
  }),
  tool({
    name: "list_work_log",
    description: "The 'What we did for you' entries for a client, newest first.",
    input: z.object({ clientId, limit: z.number().int().min(1).max(200).default(50) }),
    readOnly: true,
    run: (viewer, { clientId, limit }) => updatesData.listWorkLog(viewer, clientId, limit),
  }),
  tool({
    name: "add_work_log",
    description: "Log a piece of work done for a client.",
    input: z.object({
      clientId,
      title: z.string().trim().min(1).max(300),
      tag: z.string().trim().min(1).max(40).describe("Short category, e.g. SEO, Website, Ads"),
      doneOn: isoDate,
    }),
    run: async (viewer, { clientId, ...input }) => {
      await updatesData.addWorkLog(viewer, clientId, input);
      return { added: input.title };
    },
  }),
  tool({
    name: "list_planned_work",
    description: "What is planned for a client (\"Coming up\" on their Work page and Home), still to be done.",
    input: z.object({ clientId }),
    readOnly: true,
    run: (viewer, { clientId }) => plannedData.listPlanned(viewer, clientId),
  }),
  tool({
    name: "create_planned_work",
    description: "Add something to a client's \"Coming up\" list. The client sees it, so confirm the wording first.",
    input: z.object({
      clientId,
      title: z.string().trim().min(1).max(200),
      note: z.string().trim().max(500).default(""),
      status: z.enum(plannedStatus.enumValues).default("scheduled").describe("waiting_client = we need something from them before we can go on"),
      whenLabel: z.string().trim().max(40).default("").describe('Loose timing, e.g. "This week" or "January"'),
      sort: z.number().int().min(0).max(1000).default(0),
    }),
    run: (viewer, { clientId, ...input }) => plannedData.createPlanned(viewer, clientId, input),
  }),
  tool({
    name: "update_planned_work",
    description: "Change something on a client's \"Coming up\" list. Only the fields given change.",
    input: z.object({
      plannedId: uuid,
      title: z.string().trim().min(1).max(200).optional(),
      note: z.string().trim().max(500).optional(),
      status: z.enum(plannedStatus.enumValues).optional(),
      whenLabel: z.string().trim().max(40).optional(),
      sort: z.number().int().min(0).max(1000).optional(),
    }),
    run: (viewer, { plannedId, ...input }) => plannedData.updatePlanned(viewer, plannedId, input),
  }),
  tool({
    name: "complete_planned_work",
    description: "Planned work is finished: takes it off \"Coming up\" and adds it to the client's work log, which shows in their bell.",
    input: z.object({
      plannedId: uuid,
      tag: z.string().trim().min(1).max(40).describe("Work log category, e.g. SEO, Website, Ads"),
      doneOn: isoDate.optional(),
    }),
    run: (viewer, { plannedId, ...log }) => plannedData.completePlanned(viewer, plannedId, log),
  }),
  tool({
    name: "delete_planned_work",
    description: "Take something off a client's \"Coming up\" list without doing it.",
    input: z.object({ plannedId: uuid }),
    destructive: true,
    run: async (viewer, { plannedId }) => {
      await plannedData.deletePlanned(viewer, plannedId);
      return { deleted: plannedId };
    },
  }),
  tool({
    name: "set_home_summary",
    description:
      "The \"What this means\" line under the last-30-days numbers on a client's Home: one or two plain sentences. Empty hides it, and it hides itself after 45 days, so write a new one each month. The client sees it, so confirm the wording first.",
    input: z.object({ clientId, text: z.string().trim().max(400) }),
    run: async (viewer, { clientId, text }) => {
      await clientsData.setHomeSummary(viewer, clientId, text);
      return { clientId, homeSummary: text };
    },
  }),
  tool({
    name: "delete_work_log",
    description: "Delete a work log entry.",
    input: z.object({ entryId: uuid }),
    destructive: true,
    run: async (viewer, { entryId }) => {
      await updatesData.deleteWorkLog(viewer, entryId);
      return { deleted: entryId };
    },
  }),

  // ---- Requests ----
  tool({
    name: "list_open_requests",
    description: "Requests that are not done, across every client. The admin inbox.",
    input: noInput,
    readOnly: true,
    run: (viewer) => requestsData.listAgencyOpenRequests(viewer),
  }),
  tool({
    name: "list_requests",
    description: "All of one client's requests, including done ones.",
    input: z.object({ clientId }),
    readOnly: true,
    run: (viewer, { clientId }) => requestsData.listRequests(viewer, clientId),
  }),
  tool({
    name: "get_request",
    description: "A request with its details, its comment thread, and changeNotes: what the client marked on their site when it came from Request website changes.",
    input: z.object({ requestId: uuid }),
    readOnly: true,
    run: (viewer, { requestId }) => requestsData.getRequest(viewer, requestId),
  }),
  tool({
    name: "create_request",
    description: "Open a request on a client's behalf.",
    input: z.object({ clientId, title: z.string().trim().min(1).max(200), details: z.string().trim().max(5000).default("") }),
    run: async (viewer, { clientId, ...input }) => ({ requestId: await requestsData.createRequest(viewer, input, clientId) }),
  }),
  tool({
    name: "comment_on_request",
    description: "Add a comment to a request. The client sees it.",
    input: z.object({ requestId: uuid, body: z.string().trim().min(1).max(5000) }),
    run: async (viewer, { requestId, body }) => {
      await requestsData.addRequestComment(viewer, requestId, body);
      return { commented: requestId };
    },
  }),
  tool({
    name: "set_request_status",
    description: "Move a request along. 'review' asks the client to approve it; they mark it done by approving.",
    input: z.object({ requestId: uuid, status: z.enum(requestStatus.enumValues) }),
    run: async (viewer, { requestId, status }) => {
      await requestsData.setRequestStatus(viewer, requestId, status);
      return { requestId, status };
    },
  }),

  // ---- Messages ----
  tool({
    name: "list_messages",
    description: "The message thread with a client, oldest first.",
    input: z.object({ clientId }),
    readOnly: true,
    run: (viewer, { clientId }) => messagesData.listMessages(viewer, clientId),
  }),
  tool({
    name: "send_message",
    description: "Send a message to a client. It appears in their portal under your name.",
    input: z.object({ clientId, body: z.string().trim().min(1).max(5000) }),
    run: async (viewer, { clientId, body }) => {
      await messagesData.sendMessage(viewer, body, clientId);
      return { sent: true };
    },
  }),

  // ---- Notifications (the bell in the client's portal) ----
  tool({
    name: "list_client_notifications",
    description:
      "What is in a client's notifications bell, newest first: invoices, payments, bill reminders, replies, " +
      "to-dos, reports. Most are made by the portal as things happen; notify_client adds one by hand.",
    input: z.object({ clientId, limit: z.number().int().min(1).max(100).optional() }),
    readOnly: true,
    run: async (viewer, { clientId, limit }) => (await notificationsData.listNotifications(viewer, clientId, limit)).items,
  }),
  tool({
    name: "notify_client",
    description:
      "Put a notification in a client's bell (they see it in the portal, top right, and it glows). For news " +
      "that isn't already automatic, e.g. 'Your new logo is ready'. href is where clicking it goes: a portal path " +
      "such as /portal/files, /portal/billing, /portal/messages, /portal/requests/<id>, /portal#needs-you (their to-dos and approvals), /portal/results. Visible " +
      "to the client: confirm the wording with Lucca first.",
    input: z.object({
      clientId,
      title: z.string().trim().min(1).max(160),
      body: z.string().trim().max(240).optional(),
      href: z.string().trim().regex(/^\/portal(\/|$|\?|#)/, "href must be a portal path starting with /portal").optional(),
    }),
    run: async (viewer, { clientId, title, body, href }) => {
      await notificationsData.postClientNotification(viewer, clientId, { title, body, href });
      return { notified: true };
    },
  }),

  // ---- Files ----
  tool({
    name: "list_files",
    description: "A client's files with their approval state.",
    input: z.object({ clientId }),
    readOnly: true,
    run: (viewer, { clientId }) => filesData.listFiles(viewer, clientId),
  }),
  tool({
    name: "read_file",
    description: "Download a file's contents. Text files come back as text, everything else as base64. Up to 10 MB.",
    input: z.object({ fileId: uuid }),
    readOnly: true,
    run: async (viewer, { fileId }) => {
      const file = await filesData.getFile(viewer, fileId);
      if (file.sizeBytes > MAX_READ_BYTES) throw new Error("File is over 10 MB; download it from the portal instead");
      const data = await fetchStoredFile(file.storageKey);
      const isText = TEXT_MIME.test(file.mimeType);
      return {
        name: file.name,
        mimeType: file.mimeType,
        encoding: isText ? "utf-8" : "base64",
        content: data.toString(isText ? "utf-8" : "base64"),
      };
    },
  }),
  tool({
    name: "upload_file",
    description:
      "Upload a file to a client (max 25 MB). Pass text for plain text files or contentBase64 for anything else. needsApproval asks the client to approve it.",
    input: z
      .object({
        clientId,
        name: z.string().trim().min(1).max(255),
        mimeType: z.string().trim().max(200).default("application/octet-stream"),
        text: z.string().optional(),
        contentBase64: z.string().optional(),
        needsApproval: z.boolean().default(false),
        folder: z.enum(filesData.FOLDERS).default("").describe("'brand' puts it in the client's Brand kit (business card, logos)"),
      })
      .refine((v) => (v.text === undefined) !== (v.contentBase64 === undefined), "Give either text or contentBase64"),
    run: async (viewer, { clientId, name, mimeType, text, contentBase64, needsApproval, folder }) => {
      const data = text !== undefined ? Buffer.from(text, "utf-8") : Buffer.from(contentBase64!, "base64");
      await filesData.uploadFile(viewer, { name, mimeType, data, needsApproval, folder }, clientId);
      return { uploaded: name, sizeBytes: data.length };
    },
  }),
  tool({
    name: "delete_file",
    description: "Delete a file from the portal and from storage.",
    input: z.object({ fileId: uuid }),
    destructive: true,
    run: async (viewer, { fileId }) => {
      await filesData.deleteFile(viewer, fileId);
      return { deleted: fileId };
    },
  }),

  // ---- Invoices ----
  tool({
    name: "list_invoices",
    description: "A client's invoices, including drafts. amountCents is in cents.",
    input: z.object({ clientId }),
    readOnly: true,
    run: (viewer, { clientId }) => invoicesData.listInvoices(viewer, clientId),
  }),
  tool({
    name: "create_invoice",
    description: "Add an invoice for a client to view. Drafts are hidden from the client. Amount is in dollars.",
    input: z.object({
      clientId,
      number: z.string().trim().min(1).max(50),
      description: z.string().trim().max(500).default(""),
      amount: z.number().positive(),
      issuedOn: isoDate,
      dueOn: isoDate,
      status: z.enum(invoiceStatus.enumValues).default("draft"),
    }),
    run: async (viewer, { clientId, amount, ...rest }) => {
      await invoicesData.createInvoice(viewer, clientId, { ...rest, amountCents: Math.round(amount * 100) });
      return { created: rest.number };
    },
  }),
  tool({
    name: "set_invoice_status",
    description: "Mark an invoice draft, sent or paid.",
    input: z.object({ invoiceId: uuid, status: z.enum(invoiceStatus.enumValues) }),
    run: async (viewer, { invoiceId, status }) => {
      await invoicesData.setInvoiceStatus(viewer, invoiceId, status);
      return { invoiceId, status };
    },
  }),
  tool({
    name: "upsert_invoice",
    description:
      "Create or update an invoice by its number (LMS Dash uses this to keep the portal in step). Drafts are hidden from the client; only 'sent' counts toward the balance they owe, less paidCents (the part already paid). Amounts are in cents. Invoices come from LMS Dash: change one there, not here, or Dash's next resync (every 10 minutes) puts its own copy back.",
    input: z.object({
      clientId,
      number: z.string().trim().min(1).max(50),
      description: z.string().trim().max(500).default(""),
      amountCents: z.number().int().min(0),
      paidCents: z.number().int().min(0).default(0),
      issuedOn: isoDate,
      dueOn: isoDate,
      status: z.enum(invoiceStatus.enumValues),
    }),
    run: async (viewer, { clientId, ...input }) => invoicesData.upsertInvoice(viewer, clientId, input),
  }),
  tool({
    name: "delete_invoice",
    description:
      "Remove one of a client's invoices by its number (LMS Dash uses this when an invoice is deleted, renumbered or moved to another client there). Invoices come from LMS Dash: delete it there, not here, or the next sync puts it back.",
    input: z.object({ clientId, number: z.string().trim().min(1).max(50) }),
    destructive: true,
    run: async (viewer, { clientId, number }) => ({ deleted: await invoicesData.deleteInvoiceByNumber(viewer, clientId, number), number }),
  }),
  tool({
    name: "sync_payments",
    description:
      "Replace a client's payments with this set (LMS Dash uses this; payments not listed are removed). Each new payment shows the client a 'Payment received' notice until they dismiss it. Also sets their monthly amount (null: no monthly services), credit (paid beyond what is owed) and whether their Billing page shows the late-fee notice (lateFees). Amounts are in cents; ref is the payment's id in LMS Dash, or the Stripe payment intent (pi_...) for a payment made online in the portal, which marks that online payment recorded.",
    input: z.object({
      clientId,
      monthlyCents: z.number().int().min(0).nullable(),
      creditCents: z.number().int().min(0).default(0),
      lateFees: z.boolean().optional().describe("false: never show this client a late fee. Left out: unchanged"),
      payments: z
        .array(
          z.object({
            ref: z.string().trim().min(1).max(64),
            amountCents: z.number().int().positive(),
            paidOn: isoDate,
            note: z.string().trim().max(500).default(""),
          }),
        )
        .max(2000),
    }),
    run: async (viewer, { clientId, monthlyCents, creditCents, lateFees, payments }) => ({
      payments: (await paymentsData.syncPayments(viewer, clientId, { monthlyCents, creditCents, lateFees }, payments)).length,
    }),
  }),
  tool({
    name: "list_online_payments",
    description:
      "Payments clients made online from their Billing page (Stripe), newest first, after asking Stripe about any still waiting. LMS Dash imports the paid ones (pending: true) as real payments with ref = the Stripe payment intent, then sends them back with sync_payments. status: processing (bank debit clearing), paid, failed (debit bounced), held (money in but not passed on: see problem, refund in Stripe), open/expired (pages not paid, only with all: true). kind 'invoice' pays one invoice's unpaid part; 'balance' pays everything owed and Dash allocates it.",
    input: z.object({
      clientId: clientId.optional(),
      pending: z.boolean().default(false).describe("Only paid ones Dash has not recorded yet"),
      all: z.boolean().default(false).describe("Include pages that were opened and never paid"),
      limit: z.number().int().min(1).max(500).default(200),
    }),
    run: async (viewer, args) => onlinePayData.listOnlinePayments(viewer, args),
  }),
  tool({
    name: "list_autopay",
    description:
      "Clients' autopay (a card or bank account saved with Stripe, charged automatically the day before each invoice is due). status: active (charging), verifying (bank account being confirmed), setting_up (Stripe page open), off. LMS Dash takes 5% off the monthly invoice of each client with status active when it starts that invoice.",
    input: z.object({ clientId: clientId.optional() }),
    run: async (viewer, args) => autopayData.listAutopay(viewer, args),
  }),
  tool({
    name: "turn_off_autopay",
    description: "Turn a client's autopay off and remove their saved card or bank account from Stripe. Their 5% discount ends from the next monthly invoice.",
    input: z.object({ clientId }),
    run: async (viewer, { clientId: cid }) => autopayData.turnOffAutopay(viewer, cid),
  }),
  tool({
    name: "run_autopay",
    description:
      "Charge now whatever autopay would charge on its next hourly run: each sent invoice with something left on it whose autopay day (the day before it is due) has come, for clients with autopay on. Never charges an invoice twice. Returns what it charged.",
    input: z.object({ clientId: clientId.optional() }),
    run: async (viewer, { clientId: cid }) => {
      assertAdmin(viewer);
      return autopayData.runAutopay(new Date(), { agencyId: viewer.agencyId, clientId: cid });
    },
  }),
  tool({
    name: "set_payment_instructions",
    description: "How clients pay, shown on every client's Billing page (e.g. the e-Transfer address).",
    input: z.object({ text: z.string().trim().max(1000) }),
    run: async (viewer, { text }) => {
      await clientsData.setPaymentInstructions(viewer, text);
      return { paymentInstructions: text };
    },
  }),

  // ---- Logins ----
  tool({
    name: "create_client_user",
    description:
      "Give someone a login to a client's portal without the sign-up step. Returns a one-time link (14 days) where they choose their own password. Nothing is emailed: send the link yourself.",
    input: z.object({ clientId, email: z.string().trim().email().max(320), name: z.string().trim().min(1).max(200) }),
    run: async (viewer, { clientId, ...input }) => {
      const { userId, token } = await clientsData.createClientUser(viewer, clientId, input);
      return { userId, setPasswordUrl: `${appUrl()}/reset/${token}` };
    },
  }),

  // ---- Requests: sync and clean-up ----
  tool({
    name: "list_request_activity",
    description:
      "Requests across all clients that changed after `since` (ISO time; omit for all), newest first, with client name, details and the comment thread. LMS Dash resyncs tickets with this.",
    input: z.object({ since: z.string().datetime({ offset: true }).optional(), limit: z.number().int().min(1).max(500).default(200) }),
    readOnly: true,
    run: (viewer, { since, limit }) => requestsData.listRequestActivity(viewer, since ? new Date(since) : undefined, limit),
  }),
  tool({
    name: "delete_request",
    description: "Delete a request and its comments. For test tickets and spam; close real ones with set_request_status done.",
    input: z.object({ requestId: uuid }),
    destructive: true,
    run: async (viewer, { requestId }) => {
      await requestsData.deleteRequest(viewer, requestId);
      return { deleted: requestId };
    },
  }),

  // ---- Results: site stats, rankings, AI answers ----
  tool({
    name: "set_stats_source",
    description:
      "Connect a client's website analytics: the site's stats URL (https://<domain>/api/stats) and its bearer token. Fetched right away, then hourly. Pass an empty statsUrl to disconnect. Omit statsToken to keep the stored one.",
    input: z.object({ clientId, statsUrl: z.string().trim().max(500), statsToken: z.string().trim().max(500).optional() }),
    run: async (viewer, { clientId, ...input }) => {
      await statsData.setStatsSource(viewer, clientId, input);
      const stats = await statsData.getSiteStats(viewer, clientId);
      return { connected: stats.connected, rows: stats.rows.length, since: stats.since, fetchedAt: stats.fetchedAt, error: stats.error };
    },
  }),
  tool({
    name: "get_site_stats",
    description: "The stored copy of a client's site counts (refreshed hourly): raw rows plus when it was fetched and any error.",
    input: z.object({ clientId }),
    readOnly: true,
    run: (viewer, { clientId }) => statsData.getSiteStats(viewer, clientId),
  }),
  tool({
    name: "sync_rankings",
    description:
      "Replace a client's tracked Google searches and monthly positions with this set (searches not listed are removed). positions maps YYYY-MM to a position, 0 = not found in the first 3 pages.",
    input: z.object({
      clientId,
      keywords: z
        .array(
          z.object({
            keyword: z.string().trim().min(1).max(200),
            priority: z.string().trim().max(40).optional(),
            positions: z.record(z.string().regex(/^\d{4}-\d{2}$/), z.number().int().min(0).max(100)),
          }),
        )
        .max(300),
    }),
    run: async (viewer, { clientId, keywords }) => ({ keywords: (await rankingsData.syncRankings(viewer, clientId, keywords)).length }),
  }),
  tool({
    name: "list_rankings",
    description: "A client's tracked searches with their monthly positions (0 = not found).",
    input: z.object({ clientId }),
    readOnly: true,
    run: (viewer, { clientId }) => rankingsData.listRankings(viewer, clientId),
  }),
  tool({
    name: "sync_ai_answers",
    description:
      "Replace a client's AI answer checks with this set. results maps YYYY-MM to { engine: 'yes' (named) | 'cited' (site cited) | 'no' (not named) }, engines like ChatGPT, Gemini, Perplexity, Google AI, Copilot, Claude.",
    input: z.object({
      clientId,
      questions: z
        .array(
          z.object({
            question: z.string().trim().min(1).max(500),
            results: z.record(z.string().regex(/^\d{4}-\d{2}$/), z.record(z.string().max(40), z.enum(rankingsData.AI_RESULTS))),
          }),
        )
        .max(200),
    }),
    run: async (viewer, { clientId, questions }) => ({ questions: (await rankingsData.syncAiAnswers(viewer, clientId, questions)).length }),
  }),

  // ---- LMS Dash: the client's portal tab ----
  tool({
    name: "get_client_portal",
    description:
      "Everything LMS Dash's portal tab shows for one client in one call: details, logins, monthly notes, work log, messages, files, to-dos and the analytics connection.",
    input: z.object({ clientId }),
    readOnly: true,
    run: async (viewer, { clientId }) => {
      const [client, users, notes, workLog, messages, files, todos, stats, source, intake, startLink] = await Promise.all([
        clientsData.getClient(viewer, clientId),
        clientsData.listClientUsers(viewer, clientId),
        updatesData.listNotes(viewer, clientId),
        updatesData.listWorkLog(viewer, clientId, 100),
        messagesData.listMessages(viewer, clientId),
        filesData.listFiles(viewer, clientId),
        todosData.listTodos(viewer, clientId),
        statsData.getSiteStats(viewer, clientId),
        statsData.getStatsSource(viewer, clientId),
        intakeData.getIntake(viewer, clientId),
        intakeData.getStartLinkState(viewer, clientId),
      ]);
      return {
        client,
        intake: {
          ...intake,
          templateName: designName(intake.templateSlug),
          questions: INTAKE_QUESTIONS.map((q) => ({ key: q.key, label: q.label, answer: intake.answers[q.key] ?? "" })),
        },
        startLink,
        users,
        notes,
        workLog,
        messages: messages.slice(-100),
        files,
        todos,
        analytics: { ...source, connected: stats.connected, rows: stats.rows.length, since: stats.since, fetchedAt: stats.fetchedAt, error: stats.error },
      };
    },
  }),
  tool({
    name: "create_preview_link",
    description:
      "A one-time link (2 minutes) that opens this client's portal read-only, as they see it, for an hour. For View as client from LMS Dash. Optional userId picks which of their logins.",
    input: z.object({ clientId, userId: uuid.optional() }),
    run: async (viewer, { clientId, userId }) => ({ url: `${appUrl()}/preview/${await createPreviewLink(viewer, clientId, userId)}` }),
  }),
  tool({
    name: "redeem_sso_link",
    description:
      "For LMS Dash's one login: swaps the one-time token the portal handed an agency admin at sign-in (2 minutes, works once) for that admin's email and name. Fails for anything else.",
    input: z.object({ token: z.string().regex(/^[A-Za-z0-9_-]{20,100}$/) }),
    run: async (viewer, { token }) => {
      const who = await redeemSsoLink(viewer, token);
      if (!who) throw new Error("That sign-in link has expired or was already used.");
      return who;
    },
  }),
  tool({
    name: "file_download_url",
    description: "A 5-minute download link for a client file. url is null when files are on local disk; use read_file then.",
    input: z.object({ fileId: uuid }),
    readOnly: true,
    run: async (viewer, { fileId }) => {
      const file = await filesData.getFile(viewer, fileId);
      return { name: file.name, mimeType: file.mimeType, sizeBytes: file.sizeBytes, url: await signedDownloadUrl(file.storageKey, file.name) };
    },
  }),

  // ---- Onboarding: the start link, the design pick, the intake answers, the project stage ----
  tool({
    name: "list_site_templates",
    description: "The website designs a new client picks from, with a link to each. Add ?name=&phone=&city= to a link to show a business's own details on it.",
    input: noInput,
    readOnly: true,
    run: async () => ({
      galleryUrl: `${appUrl()}/templates`,
      templates: TEMPLATES.map((t) => ({ slug: t.slug, name: t.name, fits: t.fits, blurb: t.blurb, url: `${appUrl()}/templates/${t.slug}` })),
    }),
  }),
  tool({
    name: "create_start_link",
    description:
      "A personal start link for a new client (30 days): they pick a site design, answer the intake questions and create their own portal login, with no approval step. Replaces any unused earlier link. Send it to them yourself; nothing is emailed.",
    input: z.object({ clientId, contactName: z.string().trim().max(200).optional() }),
    run: async (viewer, { clientId, contactName }) => {
      const { token, expiresAt } = await intakeData.createStartLink(viewer, clientId, contactName);
      return { url: `${appUrl()}/start/${token}`, expiresAt };
    },
  }),
  tool({
    name: "get_intake",
    description: "What a new client told us: the design they picked, their note about it, their answers to the intake questions, and whether their start link was used.",
    input: z.object({ clientId }),
    readOnly: true,
    run: async (viewer, { clientId }) => {
      const [intake, startLink] = await Promise.all([intakeData.getIntake(viewer, clientId), intakeData.getStartLinkState(viewer, clientId)]);
      const template = findTemplate(intake.templateSlug);
      return {
        ...intake,
        template: template
          ? { slug: template.slug, name: template.name, url: `${appUrl()}/templates/${template.slug}` }
          : intake.templateSlug === CUSTOM_DESIGN.slug
            ? { slug: CUSTOM_DESIGN.slug, name: CUSTOM_DESIGN.name, url: null }
            : null,
        questions: INTAKE_QUESTIONS.map((q) => ({ key: q.key, label: q.label, answer: intake.answers[q.key] ?? "" })),
        startLink,
      };
    },
  }),
  tool({
    name: "save_intake",
    description:
      "Record a design pick or intake answers for a client, e.g. when they chose in a meeting. answers replaces all answers, so pass the full set (keys from get_intake's questions).",
    input: z.object({
      clientId,
      templateSlug: z
        .string()
        .max(40)
        .optional()
        .describe('A slug from list_site_templates, or "custom" when we build the site for them (its address is the review source, set_review_source)'),
      templateNote: z.string().max(2000).optional(),
      answers: z.record(z.string(), z.string().max(2000)).optional(),
    }),
    run: async (viewer, { clientId, ...patch }) => intakeData.saveIntake(viewer, patch, clientId),
  }),
  tool({
    name: "set_client_stage",
    description: `Where a client's website project stands: ${STAGES.join(", ")}, or "" to hide the project card. The client sees it on their Overview. LMS Dash pushes this for linked clients.`,
    input: z.object({ clientId, stage: z.enum(["", ...STAGES]) }),
    run: async (viewer, { clientId, stage }) => {
      await clientsData.setStage(viewer, clientId, stage);
      return { clientId, stage };
    },
  }),
  tool({
    name: "set_review_source",
    description:
      "The address the client's Request website changes button loads: the preview build while we are building. An empty url clears it, and the tool falls back to the client's live website.",
    input: z.object({ clientId, url: z.string().trim().max(500) }),
    run: async (viewer, { clientId, url }) => ({ reviewUrl: await clientsData.setReviewSource(viewer, clientId, url) }),
  }),
  tool({
    name: "set_change_note_done",
    description: "Tick (or untick) one change note of a request made with Request website changes. The client sees the tick. Note ids come from get_request's changeNotes.",
    input: z.object({ noteId: uuid, done: z.boolean() }),
    run: async (viewer, { noteId, done }) => ({ noteId, done, ...(await reviewData.setNoteDone(viewer, noteId, done)) }),
  }),

  // ---- To-dos for the client ----
  tool({
    name: "list_todos",
    description: "The things a client has to do themselves (open first), with their steps.",
    input: z.object({ clientId }),
    readOnly: true,
    run: (viewer, { clientId }) => todosData.listTodos(viewer, clientId),
  }),
  tool({
    name: "save_todo",
    description:
      "Add a to-do for the client, or edit one (pass todoId). steps: one step per line. The client sees it under Needs you on their Home, so confirm the wording first.",
    input: z.object({
      clientId,
      todoId: uuid.optional(),
      title: z.string().trim().min(1).max(200),
      why: z.string().trim().max(2000).default(""),
      steps: z.string().trim().max(8000).default(""),
      linkUrl: z.string().trim().max(500).optional(),
      linkLabel: z.string().trim().max(60).optional(),
      dueOn: isoDate.optional(),
      sort: z.number().int().min(0).max(1000).default(0),
    }),
    run: async (viewer, { clientId, todoId, ...input }) => ({ todoId: await todosData.saveTodo(viewer, clientId, input, todoId) }),
  }),
  tool({
    name: "set_todo_status",
    description: "Mark a client's to-do done, or reopen it.",
    input: z.object({ todoId: uuid, status: z.enum(["open", "done"]) }),
    run: async (viewer, { todoId, status }) => {
      await todosData.setTodoStatus(viewer, todoId, status);
      return { todoId, status };
    },
  }),
  tool({
    name: "delete_todo",
    description: "Delete a client's to-do.",
    input: z.object({ todoId: uuid }),
    destructive: true,
    run: async (viewer, { todoId }) => {
      await todosData.deleteTodo(viewer, todoId);
      return { deleted: todoId };
    },
  }),
];
