import {
  pgTable,
  pgEnum,
  uuid,
  text,
  timestamp,
  integer,
  date,
  index,
  uniqueIndex,
  jsonb,
  primaryKey,
  boolean,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import type { ReportSnapshot } from "@/lib/monthly-report";

// Tenancy: every row belongs to an agency. Client-owned rows also carry client_id.
// All reads/writes go through src/lib/data, which always filters by these columns.

export const userRole = pgEnum("user_role", ["agency_admin", "client"]);
// Self sign-ups start pending until an agency admin links them to a client.
export const userStatus = pgEnum("user_status", ["pending", "active"]);
export const requestStatus = pgEnum("request_status", ["received", "in_progress", "review", "done"]);
export const fileApproval = pgEnum("file_approval", ["none", "pending", "approved", "changes_requested"]);
export const invoiceStatus = pgEnum("invoice_status", ["draft", "sent", "paid"]);
export const actionStatus = pgEnum("action_status", ["open", "done"]);

const id = () => uuid("id").primaryKey().defaultRandom();
const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();

export const agencies = pgTable("agencies", {
  id: id(),
  name: text("name").notNull(),
  accentColor: text("accent_color").notNull().default("#5160E0"),
  // Secret part of the agency's public sign-up link: /join/<joinCode>
  // Shown on the client's Billing page, e.g. "Pay by e-Transfer to ...".
  paymentInstructions: text("payment_instructions").notNull().default(""),
  joinCode: text("join_code")
    .notNull()
    .unique()
    .default(sql`replace(gen_random_uuid()::text, '-', '')`),
  createdAt: createdAt(),
});

export const clients = pgTable(
  "clients",
  {
    id: id(),
    agencyId: uuid("agency_id").notNull().references(() => agencies.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    websiteUrl: text("website_url"),
    planName: text("plan_name"),
    // What the client pays each month, in cents (set by LMS Dash with sync_payments). Null: no
    // monthly services. Shown on their Billing page with the next invoice and due dates.
    monthlyCents: integer("monthly_cents"),
    // Paid beyond what is owed, kept for the next invoice (also from sync_payments).
    creditCents: integer("credit_cents").notNull().default(0),
    // Whether their Billing page shows the late-fee notice (2% a month after 30 days). Set by
    // LMS Dash with sync_payments; off for clients we've agreed not to charge it.
    lateFees: boolean("late_fees").notNull().default(true),
    // The client's own site answers GET <statsUrl>?from=&to= with anonymous visit counts
    // (see docs/analytics.md). The token is a secret: never send it to a client page.
    statsUrl: text("stats_url"),
    statsToken: text("stats_token"),
    // What "Request website changes" loads: the preview build while we are building, the
    // live site otherwise. Null falls back to websiteUrl.
    reviewUrl: text("review_url"),
    // Where the project stands, pushed from LMS Dash: discovery, design, build, review,
    // launched. "" for clients from before onboarding existed (no project card shown).
    stage: text("stage").notNull().default(""),
    // The client's own job dashboard (a separate installation per company), when they have
    // one. Shown to the client as "Open your dashboard". Always https; set by an admin only.
    dashboardUrl: text("dashboard_url"),
    // sha256 of the secret that dashboard presents when it redeems a sign-in token (docs/sso.md,
    // "Into a client's dashboard"). Null: the link opens the dashboard's own login. Never selected
    // for a page.
    dashboardSsoSecretHash: text("dashboard_sso_secret_hash"),
    // Settled invoicing (docs/settled.md): a paid add-on. Off shows the client a locked Invoicing
    // page; on, the portal shows their Settled business, which lives in the Settled engine
    // (SETTLED_URL). settledApiKey is that business's owner key: a secret, never selected for a
    // page and never sent to a browser (the portal calls Settled for them).
    settledEnabled: boolean("settled_enabled").notNull().default(false),
    settledOrgId: text("settled_org_id"),
    settledApiKey: text("settled_api_key"),
    // Whether the client gets "new in your portal" announcement emails (docs/client-emails.md).
    // Billing and report emails don't check this: they are about the client's own account.
    updateEmails: boolean("update_emails").notNull().default(true),
    // Contact details the client keeps up to date themselves (portal Settings).
    phone: text("phone").notNull().default(""),
    billingEmail: text("billing_email").notNull().default(""),
    // "What this means" under the numbers on their Home, written by us (set_home_summary). Hidden
    // when empty, and once homeSummaryAt is too old to still describe the last 30 days.
    homeSummary: text("home_summary").notNull().default(""),
    homeSummaryAt: timestamp("home_summary_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [index("clients_agency_idx").on(t.agencyId)],
);

export const users = pgTable(
  "users",
  {
    id: id(),
    agencyId: uuid("agency_id").notNull().references(() => agencies.id, { onDelete: "cascade" }),
    // Set for active client users; null while a sign-up is pending.
    clientId: uuid("client_id").references(() => clients.id, { onDelete: "cascade" }),
    role: userRole("role").notNull(),
    status: userStatus("status").notNull().default("active"),
    email: text("email").notNull(),
    name: text("name").notNull(),
    // Business name the person typed when signing up, to help the admin match them.
    signupBusiness: text("signup_business"),
    // Null only for a bootstrap admin who hasn't used their setup link yet.
    passwordHash: text("password_hash"),
    // When this person last opened the notifications bell. Newer notifications make it glow.
    notificationsSeenAt: timestamp("notifications_seen_at", { withTimezone: true }),
    // Simple view: fewer pages and bigger type. Per login, whichever company they are looking at.
    simpleView: boolean("simple_view").notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("users_email_idx").on(t.email)],
);

export const sessions = pgTable("sessions", {
  // sha256 of the cookie token; the raw token is never stored.
  id: text("id").primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  // The company this session is looking at, for a login with more than one (client_access).
  // Null means the user's own client (users.client_id), which is where every login starts.
  activeClientId: uuid("active_client_id").references(() => clients.id, { onDelete: "set null" }),
});

// More companies for one client login: an owner of two businesses keeps one login and switches
// between them from the top bar (src/lib/data/companies.ts). users.client_id stays their home
// company; each row here adds one more.
export const clientAccess = pgTable(
  "client_access",
  {
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    clientId: uuid("client_id").notNull().references(() => clients.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.clientId] }), index("client_access_client_idx").on(t.clientId)],
);

// "View as client" opened from LMS Dash: a one-time link (minutes) that becomes a
// preview-only session for one client. It can render /portal pages for that client and
// nothing else: no admin pages, no server actions. Both store only sha256 of the token.
export const previewLinks = pgTable("preview_links", {
  tokenHash: text("token_hash").primaryKey(),
  adminId: uuid("admin_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  clientId: uuid("client_id").notNull().references(() => clients.id, { onDelete: "cascade" }),
  asUserId: uuid("as_user_id").references(() => users.id, { onDelete: "cascade" }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  usedAt: timestamp("used_at", { withTimezone: true }),
});

export const previewSessions = pgTable("preview_sessions", {
  id: text("id").primaryKey(),
  adminId: uuid("admin_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  clientId: uuid("client_id").notNull().references(() => clients.id, { onDelete: "cascade" }),
  asUserId: uuid("as_user_id").references(() => users.id, { onDelete: "cascade" }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
});

// One login for LMS Dash: an agency admin who signs in here is sent to Dash with a one-time
// token (2 minutes). Dash redeems it over MCP (redeem_sso_link). Only sha256 of the token is kept.
export const ssoLinks = pgTable("sso_links", {
  tokenHash: text("token_hash").primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  usedAt: timestamp("used_at", { withTimezone: true }),
});

// One-time tokens that sign a client user in to their own job dashboard. Same rules as
// sso_links: 2 minutes, once, only the hash stored. Bound to the client, so only that client's
// dashboard (holding that client's secret) can redeem one.
export const dashboardSsoLinks = pgTable("dashboard_sso_links", {
  tokenHash: text("token_hash").primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  clientId: uuid("client_id").notNull().references(() => clients.id, { onDelete: "cascade" }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  usedAt: timestamp("used_at", { withTimezone: true }),
});

export const invites = pgTable("invites", {
  tokenHash: text("token_hash").primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  usedAt: timestamp("used_at", { withTimezone: true }),
  createdAt: createdAt(),
});

// Bearer tokens for the MCP endpoint (/api/mcp). Agency admins only.
export const apiTokens = pgTable("api_tokens", {
  // sha256 of the raw token; the raw token is shown once when created.
  tokenHash: text("token_hash").primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  label: text("label").notNull(),
  lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
  createdAt: createdAt(),
});

export const monthlyNotes = pgTable(
  "monthly_notes",
  {
    id: id(),
    agencyId: uuid("agency_id").notNull().references(() => agencies.id, { onDelete: "cascade" }),
    clientId: uuid("client_id").notNull().references(() => clients.id, { onDelete: "cascade" }),
    // First day of the month the note covers.
    month: date("month").notNull(),
    wins: text("wins").notNull().default(""),
    workingOn: text("working_on").notNull().default(""),
    nextMonth: text("next_month").notNull().default(""),
    authorId: uuid("author_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("monthly_notes_client_month_idx").on(t.clientId, t.month)],
);

// The report a client gets on the 1st for the month that just ended: a frozen snapshot of
// that month's numbers (src/lib/monthly-report.ts). Published by the hourly job in
// src/instrumentation-node.ts; emailed_at is for the client email job.
export const monthlyReports = pgTable(
  "monthly_reports",
  {
    id: id(),
    agencyId: uuid("agency_id").notNull().references(() => agencies.id, { onDelete: "cascade" }),
    clientId: uuid("client_id").notNull().references(() => clients.id, { onDelete: "cascade" }),
    // First day of the month the report covers.
    month: date("month").notNull(),
    data: jsonb("data").$type<ReportSnapshot>().notNull(),
    publishedAt: timestamp("published_at", { withTimezone: true }).notNull().defaultNow(),
    emailedAt: timestamp("emailed_at", { withTimezone: true }),
  },
  (t) => [uniqueIndex("monthly_reports_client_month_idx").on(t.clientId, t.month)],
);

export const workLog = pgTable(
  "work_log",
  {
    id: id(),
    agencyId: uuid("agency_id").notNull().references(() => agencies.id, { onDelete: "cascade" }),
    clientId: uuid("client_id").notNull().references(() => clients.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    tag: text("tag").notNull().default("Update"),
    doneOn: date("done_on").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("work_log_client_idx").on(t.clientId, t.doneOn)],
);

export const requests = pgTable(
  "requests",
  {
    id: id(),
    agencyId: uuid("agency_id").notNull().references(() => agencies.id, { onDelete: "cascade" }),
    clientId: uuid("client_id").notNull().references(() => clients.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    details: text("details").notNull().default(""),
    status: requestStatus("status").notNull().default("received"),
    createdById: uuid("created_by_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    // When the client approved it. Undo works for a short while after this (src/lib/data/needs.ts).
    approvedAt: timestamp("approved_at", { withTimezone: true }),
  },
  (t) => [index("requests_client_idx").on(t.clientId, t.createdAt)],
);

export const requestComments = pgTable(
  "request_comments",
  {
    id: id(),
    agencyId: uuid("agency_id").notNull().references(() => agencies.id, { onDelete: "cascade" }),
    requestId: uuid("request_id").notNull().references(() => requests.id, { onDelete: "cascade" }),
    authorId: uuid("author_id").references(() => users.id, { onDelete: "set null" }),
    body: text("body").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("request_comments_request_idx").on(t.requestId, t.createdAt)],
);

export const messages = pgTable(
  "messages",
  {
    id: id(),
    agencyId: uuid("agency_id").notNull().references(() => agencies.id, { onDelete: "cascade" }),
    clientId: uuid("client_id").notNull().references(() => clients.id, { onDelete: "cascade" }),
    authorId: uuid("author_id").references(() => users.id, { onDelete: "set null" }),
    body: text("body").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("messages_client_idx").on(t.clientId, t.createdAt)],
);

// Up to when each person has read a company's messages: agency messages newer than this are unread.
// Per person and company, so an owner of two businesses keeps the two apart.
export const messageReads = pgTable(
  "message_reads",
  {
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    clientId: uuid("client_id").notNull().references(() => clients.id, { onDelete: "cascade" }),
    seenAt: timestamp("seen_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.clientId] })],
);

export const files = pgTable(
  "files",
  {
    id: id(),
    agencyId: uuid("agency_id").notNull().references(() => agencies.id, { onDelete: "cascade" }),
    clientId: uuid("client_id").notNull().references(() => clients.id, { onDelete: "cascade" }),
    uploadedById: uuid("uploaded_by_id").references(() => users.id, { onDelete: "set null" }),
    name: text("name").notNull(),
    storageKey: text("storage_key").notNull(),
    mimeType: text("mime_type").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    approval: fileApproval("approval").notNull().default("none"),
    // When the client approved it or asked for changes.
    respondedAt: timestamp("responded_at", { withTimezone: true }),
    // "" for ordinary files, "brand" for the client's brand kit (business card, logos).
    folder: text("folder").notNull().default(""),
    createdAt: createdAt(),
  },
  (t) => [index("files_client_idx").on(t.clientId, t.createdAt)],
);

export const invoices = pgTable(
  "invoices",
  {
    id: id(),
    agencyId: uuid("agency_id").notNull().references(() => agencies.id, { onDelete: "cascade" }),
    clientId: uuid("client_id").notNull().references(() => clients.id, { onDelete: "cascade" }),
    number: text("number").notNull(),
    description: text("description").notNull().default(""),
    amountCents: integer("amount_cents").notNull(),
    // How much of a sent invoice is covered by payments (LMS Dash works it out). A sent invoice
    // with paidCents > 0 is part paid; only amountCents - paidCents counts toward the balance.
    paidCents: integer("paid_cents").notNull().default(0),
    issuedOn: date("issued_on").notNull(),
    dueOn: date("due_on").notNull(),
    status: invoiceStatus("status").notNull().default("draft"),
    // The first time a client (not an admin previewing) opened Billing while this invoice was sent.
    // Kept by the portal; upsert_invoice from LMS Dash never touches it.
    viewedAt: timestamp("viewed_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    index("invoices_client_idx").on(t.clientId, t.issuedOn),
    uniqueIndex("invoices_agency_number_idx").on(t.agencyId, t.number),
  ],
);

// Payments recorded in LMS Dash, replaced as a set by sync_payments. ref is Dash's payment id.
// seenAt is when the client dismissed the "Payment received" notice; null shows it.
export const payments = pgTable(
  "payments",
  {
    id: id(),
    agencyId: uuid("agency_id").notNull().references(() => agencies.id, { onDelete: "cascade" }),
    clientId: uuid("client_id").notNull().references(() => clients.id, { onDelete: "cascade" }),
    ref: text("ref").notNull(),
    amountCents: integer("amount_cents").notNull(),
    paidOn: date("paid_on").notNull(),
    note: text("note").notNull().default(""),
    seenAt: timestamp("seen_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    index("payments_client_idx").on(t.clientId, t.paidOn),
    uniqueIndex("payments_agency_ref_idx").on(t.agencyId, t.ref),
  ],
);

// One Stripe Checkout page a client opened from Billing, and what became of it (src/lib/data/online-pay.ts).
// This is not a payment yet: LMS Dash owns payments. Once paid, Dash pulls it with list_online_payments,
// records a payment with ref = the payment intent id, and sends it back with sync_payments; that sets
// recordedAt. Until then the client sees "Received, processing".
//   kind      'invoice' (one invoice, its unpaid part) or 'balance' (everything owed; Dash allocates)
//   status    open: page made, not paid. processing: bank debit authorised, not cleared.
//             paid: money in. failed: the debit bounced (they can pay again). expired: page closed.
//             held: money in but not passed to Dash (wrong amount, invoice withdrawn or already paid):
//             problem says why, and it is refunded in Stripe by hand.
export const onlinePayments = pgTable(
  "online_payments",
  {
    id: id(),
    agencyId: uuid("agency_id").notNull().references(() => agencies.id, { onDelete: "cascade" }),
    clientId: uuid("client_id").notNull().references(() => clients.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(),
    invoiceNumbers: jsonb("invoice_numbers").$type<string[]>().notNull().default([]),
    amountCents: integer("amount_cents").notNull(),
    currency: text("currency").notNull().default("cad"),
    sessionId: text("session_id"),
    status: text("status").notNull().default("open"),
    method: text("method").notNull().default(""),
    ref: text("ref").notNull().default(""),
    problem: text("problem").notNull().default(""),
    // Set when autopay made this charge (no Checkout page): the one invoice it was for. Unique per
    // client, so an invoice is charged automatically at most once, whatever happens to the run.
    autoInvoice: text("auto_invoice"),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    paidAt: timestamp("paid_at", { withTimezone: true }),
    recordedAt: timestamp("recorded_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("online_payments_client_idx").on(t.clientId, t.createdAt),
    uniqueIndex("online_payments_session_idx").on(t.sessionId),
    uniqueIndex("online_payments_auto_idx").on(t.clientId, t.autoInvoice),
  ],
);

// Autopay: the client saved a card or bank account (PAD) with Stripe once, and the portal charges
// each sent invoice the day before it is due (the 15th for monthly ones). One row per client.
// Clients on autopay get 5% off their monthly fee; LMS Dash reads list_autopay when it starts the
// monthly invoice and adds the discount line. docs/autopay.md.
//   status   setting_up: Stripe's page is open. verifying: bank account waiting on Stripe to confirm it.
//            active: charging. off: turned off (by the client or an admin) or setup never finished.
//   label    what the client sees: "Visa ending 4242", "Bank account ending 6789".
export const autopay = pgTable("autopay", {
  clientId: uuid("client_id")
    .primaryKey()
    .references(() => clients.id, { onDelete: "cascade" }),
  agencyId: uuid("agency_id").notNull().references(() => agencies.id, { onDelete: "cascade" }),
  status: text("status").notNull().default("setting_up"),
  customerId: text("customer_id").notNull().default(""),
  sessionId: text("session_id"),
  setupIntentId: text("setup_intent_id"),
  paymentMethodId: text("payment_method_id").notNull().default(""),
  methodType: text("method_type").notNull().default(""),
  label: text("label").notNull().default(""),
  problem: text("problem").notNull().default(""),
  enabledBy: uuid("enabled_by").references(() => users.id, { onDelete: "set null" }),
  activeSince: timestamp("active_since", { withTimezone: true }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

// Stripe webhook deliveries already applied, by event id. Stripe can send one event more than once.
export const stripeEvents = pgTable("stripe_events", {
  id: text("id").primaryKey(),
  type: text("type").notNull(),
  paymentId: uuid("payment_id"),
  receivedAt: timestamp("received_at", { withTimezone: true }).notNull().defaultNow(),
});

// Last answer from the client's site stats endpoint, refreshed hourly (src/lib/stats).
export const siteStats = pgTable("site_stats", {
  clientId: uuid("client_id")
    .primaryKey()
    .references(() => clients.id, { onDelete: "cascade" }),
  agencyId: uuid("agency_id").notNull().references(() => agencies.id, { onDelete: "cascade" }),
  // Raw counter rows: { day, kind, page, source, detail, n }
  rows: jsonb("rows").$type<StatRow[]>().notNull().default([]),
  // First day the site has counts for.
  since: date("since"),
  fetchedAt: timestamp("fetched_at", { withTimezone: true }),
  error: text("error"),
});

export type StatRow = { day: string; kind: string; page: string; source: string; detail: string; n: number };

// Google rankings, kept in LMS Dash and pushed here with the sync_rankings tool.
export const keywords = pgTable(
  "keywords",
  {
    id: id(),
    agencyId: uuid("agency_id").notNull().references(() => agencies.id, { onDelete: "cascade" }),
    clientId: uuid("client_id").notNull().references(() => clients.id, { onDelete: "cascade" }),
    keyword: text("keyword").notNull(),
    priority: text("priority").notNull().default(""),
    sort: integer("sort").notNull().default(0),
  },
  (t) => [uniqueIndex("keywords_client_keyword_idx").on(t.clientId, t.keyword)],
);

export const keywordRanks = pgTable(
  "keyword_ranks",
  {
    keywordId: uuid("keyword_id").notNull().references(() => keywords.id, { onDelete: "cascade" }),
    // YYYY-MM
    month: text("month").notNull(),
    // 1..30, or 0 when not found in the first three pages.
    position: integer("position").notNull(),
  },
  (t) => [primaryKey({ columns: [t.keywordId, t.month] })],
);

// Whether AI assistants name the client, per question, engine and month. Pushed from LMS Dash.
export const aiQuestions = pgTable(
  "ai_questions",
  {
    id: id(),
    agencyId: uuid("agency_id").notNull().references(() => agencies.id, { onDelete: "cascade" }),
    clientId: uuid("client_id").notNull().references(() => clients.id, { onDelete: "cascade" }),
    question: text("question").notNull(),
    sort: integer("sort").notNull().default(0),
  },
  (t) => [uniqueIndex("ai_questions_client_question_idx").on(t.clientId, t.question)],
);

export const aiAnswers = pgTable(
  "ai_answers",
  {
    questionId: uuid("question_id").notNull().references(() => aiQuestions.id, { onDelete: "cascade" }),
    month: text("month").notNull(),
    engine: text("engine").notNull(),
    // yes = named, cited = site cited, no = not named
    result: text("result").notNull(),
  },
  (t) => [primaryKey({ columns: [t.questionId, t.month, t.engine] })],
);

// Things the client has to do themselves (verify Google, sign something), with steps.
export const actionItems = pgTable(
  "action_items",
  {
    id: id(),
    agencyId: uuid("agency_id").notNull().references(() => agencies.id, { onDelete: "cascade" }),
    clientId: uuid("client_id").notNull().references(() => clients.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    why: text("why").notNull().default(""),
    // One step per line.
    steps: text("steps").notNull().default(""),
    linkUrl: text("link_url"),
    linkLabel: text("link_label"),
    dueOn: date("due_on"),
    status: actionStatus("status").notNull().default("open"),
    doneAt: timestamp("done_at", { withTimezone: true }),
    doneById: uuid("done_by_id").references(() => users.id, { onDelete: "set null" }),
    sort: integer("sort").notNull().default(0),
    createdAt: createdAt(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("action_items_client_idx").on(t.clientId, t.status)],
);

// A new client's personal start link (/start/<token>): pick a design, answer the intake
// questions, create the first portal login. Only sha256 of the token is kept.
export const startLinks = pgTable(
  "start_links",
  {
    tokenHash: text("token_hash").primaryKey(),
    agencyId: uuid("agency_id").notNull().references(() => agencies.id, { onDelete: "cascade" }),
    clientId: uuid("client_id").notNull().references(() => clients.id, { onDelete: "cascade" }),
    // Who we talked to, to greet them and prefill the login form.
    contactName: text("contact_name").notNull().default(""),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    // Set once the login was created through this link. The link then only points at /login.
    claimedAt: timestamp("claimed_at", { withTimezone: true }),
    claimedById: uuid("claimed_by_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [index("start_links_client_idx").on(t.clientId)],
);

// What a new client told us: the design they picked and their answers. One per client.
export const intakes = pgTable("intakes", {
  clientId: uuid("client_id")
    .primaryKey()
    .references(() => clients.id, { onDelete: "cascade" }),
  agencyId: uuid("agency_id").notNull().references(() => agencies.id, { onDelete: "cascade" }),
  // A slug from src/lib/templates.ts.
  templateSlug: text("template_slug"),
  templateNote: text("template_note").notNull().default(""),
  // Question key (src/lib/intake.ts) to answer.
  answers: jsonb("answers").$type<Record<string, string>>().notNull().default({}),
  // When they pressed "Send to London Marketing Solutions". Answers stay editable after.
  submittedAt: timestamp("submitted_at", { withTimezone: true }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

// Where on a page a change note points. Pins and text edits sit on one element; a drawing's
// strokes are stored relative to the element under it, so they follow it when the page reflows.
export type NoteAnchor = {
  selector: string;
  tag: string;
  /** The element's own words, cut short, so the note still reads if the page changes. */
  text: string;
  /** Click point inside the element, 0..1 of its width and height. */
  rx: number;
  ry: number;
  /** The same point in page pixels when the note was made: the fallback if the element is gone. */
  docX: number;
  docY: number;
  /** Element size when the note was made (drawings scale with it). */
  w: number;
  h: number;
};

// One thing a client marked on their website (or on the design they picked) with
// "Request website changes". request_id is null while it is still in their draft; sending
// the draft creates one request and files every note under it.
export const changeNotes = pgTable(
  "change_notes",
  {
    id: id(),
    agencyId: uuid("agency_id").notNull().references(() => agencies.id, { onDelete: "cascade" }),
    clientId: uuid("client_id").notNull().references(() => clients.id, { onDelete: "cascade" }),
    requestId: uuid("request_id").references(() => requests.id, { onDelete: "cascade" }),
    authorId: uuid("author_id").references(() => users.id, { onDelete: "set null" }),
    // "site" = their website (review_url or website_url), "template" = the design they picked.
    source: text("source").notNull().default("site"),
    // pin (comment on a spot), text (wording changed in place), draw, page (about the whole page)
    kind: text("kind").notNull(),
    pagePath: text("page_path").notNull().default("/"),
    pageTitle: text("page_title").notNull().default(""),
    anchor: jsonb("anchor").$type<NoteAnchor | null>(),
    // Frame width when the note was made, so we know if it is about the phone layout.
    viewportW: integer("viewport_w").notNull().default(0),
    body: text("body").notNull().default(""),
    textBefore: text("text_before"),
    textAfter: text("text_after"),
    // Each stroke is x0,y0,x1,y1... as fractions of the anchor element's box.
    strokes: jsonb("strokes").$type<number[][] | null>(),
    fileId: uuid("file_id").references(() => files.id, { onDelete: "set null" }),
    doneAt: timestamp("done_at", { withTimezone: true }),
    doneById: uuid("done_by_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [index("change_notes_client_idx").on(t.clientId, t.requestId)],
);

// Every email the portal sends a client (docs/client-emails.md), one row per client, kind and key:
// billing (key YYYY-MM), due_soon (invoice number), report (YYYY-MM), update (release id). The row
// goes in before the send, so a rerun or a second process never sends the same one twice.
export const emailSends = pgTable(
  "email_sends",
  {
    id: id(),
    agencyId: uuid("agency_id").notNull().references(() => agencies.id, { onDelete: "cascade" }),
    clientId: uuid("client_id").notNull().references(() => clients.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(),
    key: text("key").notNull(),
    // sending (claimed, in progress or crashed mid-send: never retried), sent, failed (retried).
    status: text("status").notNull().default("sending"),
    recipients: jsonb("recipients").$type<string[]>().notNull().default([]),
    subject: text("subject").notNull().default(""),
    // What the email covered, e.g. the invoice numbers in a billing email.
    detail: jsonb("detail").$type<Record<string, unknown>>().notNull().default({}),
    error: text("error").notNull().default(""),
    attempts: integer("attempts").notNull().default(0),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("email_sends_client_kind_key_idx").on(t.clientId, t.kind, t.key)],
);

// "Coming up" on the client's Work page: what we have planned for them, written by us.
export const plannedStatus = pgEnum("planned_status", ["in_progress", "scheduled", "waiting_client"]);

export const plannedWork = pgTable(
  "planned_work",
  {
    id: id(),
    agencyId: uuid("agency_id").notNull().references(() => agencies.id, { onDelete: "cascade" }),
    clientId: uuid("client_id").notNull().references(() => clients.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    note: text("note").notNull().default(""),
    status: plannedStatus("status").notNull().default("scheduled"),
    // Loose on purpose: "This week", "January".
    whenLabel: text("when_label").notNull().default(""),
    sort: integer("sort").notNull().default(0),
    createdAt: createdAt(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    // Finished: off the list, and written to the work log.
    doneAt: timestamp("done_at", { withTimezone: true }),
  },
  (t) => [index("planned_work_client_idx").on(t.clientId, t.sort)],
);

// Which client emails a person switched off in Settings. No row = on.
export const emailPrefs = pgTable(
  "email_prefs",
  {
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    // A key from EMAIL_PREFS in src/lib/data/email-prefs.ts.
    kind: text("kind").notNull(),
    on: boolean("on").notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.kind] })],
);

export type User = typeof users.$inferSelect;
export type ChangeNote = typeof changeNotes.$inferSelect;
export type Client = typeof clients.$inferSelect;
export type Agency = typeof agencies.$inferSelect;
export type RequestStatus = (typeof requestStatus.enumValues)[number];
export type FileApproval = (typeof fileApproval.enumValues)[number];
export type InvoiceStatus = (typeof invoiceStatus.enumValues)[number];
export type ActionStatus = (typeof actionStatus.enumValues)[number];
export type ActionItem = typeof actionItems.$inferSelect;

// The Automations switches LMS Dash shows (docs/client-emails.md, "Switches"): one row per agency
// and switch. No row = off, so nothing changed when this shipped. CLIENT_EMAILS=off and AUTOPAY=off
// in .env still stop the hourly job above these.
export const automationSettings = pgTable(
  "automation_settings",
  {
    agencyId: uuid("agency_id").notNull().references(() => agencies.id, { onDelete: "cascade" }),
    key: text("key").notNull(),
    on: boolean("on").notNull().default(false),
    changedBy: text("changed_by").notNull().default(""),
    changedAt: timestamp("changed_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.agencyId, t.key] })],
);

// Edited wording of a client email (src/lib/email/copy.ts). No row = the built-in wording.
export const emailTemplates = pgTable(
  "email_templates",
  {
    agencyId: uuid("agency_id").notNull().references(() => agencies.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(),
    // Field key -> cleaned text (rich fields as canonical HTML from src/lib/email/rich.ts).
    copy: jsonb("copy").$type<Record<string, string>>().notNull().default({}),
    updatedBy: text("updated_by").notNull().default(""),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.agencyId, t.kind] })],
);

// The bell in the client portal's top bar (src/lib/data/notifications.ts): one row per thing a client
// should hear about (a new invoice, a payment, a reply, a reminder that a bill is due). Each client
// has their own list; their people share it but each has their own users.notifications_seen_at.
// key makes a notification happen once (a reminder per invoice and due date, a payment per ref).
export const notifications = pgTable(
  "notifications",
  {
    id: id(),
    agencyId: uuid("agency_id").notNull().references(() => agencies.id, { onDelete: "cascade" }),
    clientId: uuid("client_id").notNull().references(() => clients.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(),
    title: text("title").notNull(),
    body: text("body").notNull().default(""),
    // A path inside the portal, e.g. /portal/billing#pay-LMS-0006 or /portal/requests/<id>.
    href: text("href").notNull().default(""),
    key: text("key"),
    createdAt: createdAt(),
  },
  (t) => [
    index("notifications_client_idx").on(t.clientId, t.createdAt),
    uniqueIndex("notifications_client_key_idx").on(t.clientId, t.key),
  ],
);

export type Notification = typeof notifications.$inferSelect;
