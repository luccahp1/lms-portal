// Dev only: a demo agency with three clients, covering what the portal has to show.
//   Northridge Plumbing  paid up, on autopay, every kind of data. Dana can also open the second one.
//   Byron Bakery         owes two invoices, one past due.
//   Fresh Start Fitness  a new client whose site is being made.
// Logins (password demo-password): admin@demo.test, client@demo.test (Dana), marco@demo.test,
// bakery@demo.test, new@demo.test

import { db, pool } from "@/db";
import {
  actionItems, agencies, aiAnswers, aiQuestions, autopay, clientAccess, clients, files, invoices, keywordRanks, keywords, messages, monthlyNotes,
  monthlyReports, payments, plannedWork, requestComments, requests, siteStats, users, workLog, type StatRow,
} from "@/db/schema";
import { hashPassword } from "@/lib/auth/crypto";
import { today } from "@/lib/format";
import { buildSnapshot } from "@/lib/monthly-report";
import { shiftMonth } from "@/lib/reports";
import { storeFile } from "@/lib/storage";

const DAY = 86_400_000;
const now = today();
const daysAgo = (n: number) => new Date(new Date(`${now}T12:00:00Z`).getTime() - n * DAY).toISOString().slice(0, 10);
const at = (n: number) => new Date(Date.now() - n * DAY);
const month = now.slice(0, 7);

/** 150 days of visits that climb slowly, with calls and quote requests among them. */
function stats(): StatRow[] {
  const rows: StatRow[] = [];
  const add = (day: string, kind: string, n: number, page = "/", source = "", detail = "") => n > 0 && rows.push({ day, kind, page, source, detail, n });
  for (let i = 150; i >= 0; i--) {
    const day = daysAgo(i);
    const visits = Math.round(22 + (150 - i) * 0.16 + 9 * Math.sin(i * 1.3) + (i % 7 < 2 ? -6 : 4));
    add(day, "visit", Math.round(visits * 0.62), "/", "google.com");
    add(day, "visit", Math.round(visits * 0.24));
    add(day, "visit", Math.round(visits * 0.09), "/", "facebook.com");
    add(day, "visit", i % 3 === 0 ? 1 : 0, "/", "chatgpt.com");
    add(day, "view", visits, "/");
    add(day, "view", Math.round(visits * 0.45), "/drain-cleaning/");
    add(day, "view", Math.round(visits * 0.3), "/contact/");
    add(day, "view", i < 11 ? Math.round(visits * 0.35) : 0, "/water-heater-repair/");
    add(day, "call", i % 2 === 0 ? (i < 30 ? 2 : 1) : 0, "/contact/", "google.com");
    add(day, "quote", i % 3 === 0 ? 1 : 0, "/contact/", "google.com", i % 2 ? "Drain cleaning" : "Water heater");
    add(day, "email", i % 15 === 0 ? 1 : 0, "/contact/");
  }
  return rows;
}

async function main() {
  if (process.env.NODE_ENV === "production") throw new Error("Refusing to seed demo data in production");
  const passwordHash = await hashPassword("demo-password");
  const [agency] = await db.insert(agencies).values({ name: "Demo Agency", paymentInstructions: "Pay by e-Transfer to pay@demo.test" }).returning();
  const agencyId = agency!.id;
  const person = async (name: string, email: string, clientId?: string) =>
    (await db.insert(users).values({ agencyId, clientId, role: clientId ? "client" : "agency_admin", name, email, passwordHash }).returning())[0]!;
  const alex = await person("Alex Admin", "admin@demo.test");
  const evan = await person("Eve Editor", "eve@demo.test");

  // ---- Northridge Plumbing: everything ----
  const [plumbing] = await db
    .insert(clients)
    .values({
      agencyId, name: "Northridge Plumbing", websiteUrl: "https://example.com", planName: "Website Care", monthlyCents: 34900,
      statsUrl: "https://stats.demo.invalid/counts", statsToken: "demo", dashboardUrl: "https://jobs.demo.invalid", stage: "launched",
      homeSummary: "more people are finding you on Google and picking up the phone. Most of the new calls came from the water heater page.",
      homeSummaryAt: new Date(),
    })
    .returning();
  const ids = { agencyId, clientId: plumbing!.id };
  const dana = await person("Dana Reyes", "client@demo.test", plumbing!.id);
  await person("Marco Reyes", "marco@demo.test", plumbing!.id);

  const rows = stats();
  await db.insert(siteStats).values({ ...ids, rows, since: daysAgo(150), fetchedAt: new Date() });
  const searches: [string, number[]][] = [
    ["drain cleaning london on", [5, 3, 2, 2]],
    ["plumber london ontario", [14, 9, 7, 4]],
    ["emergency plumber london", [0, 16, 9, 7]],
    ["sump pump installation london", [12, 11, 9, 8]],
    ["water heater repair london", [0, 0, 16, 11]],
    ["bathroom plumbing renovation london", [22, 18, 17, 19]],
  ];
  const months = [3, 2, 1, 0].map((n) => shiftMonth(month, -n));
  for (const [i, [keyword, positions]] of searches.entries()) {
    const [k] = await db.insert(keywords).values({ ...ids, keyword, sort: i }).returning();
    await db.insert(keywordRanks).values(positions.map((position, m) => ({ keywordId: k!.id, month: months[m]!, position })));
  }
  const questions: [string, string, string][] = [
    ["Who is a good emergency plumber in London, Ontario?", "yes", "cited"],
    ["Best drain cleaning company in London ON", "yes", "no"],
    ["Who fixes water heaters near Byron?", "no", "no"],
  ];
  for (const [i, [question, chatgpt, gemini]] of questions.entries()) {
    const [q] = await db.insert(aiQuestions).values({ ...ids, question, sort: i }).returning();
    await db.insert(aiAnswers).values([
      { questionId: q!.id, month, engine: "ChatGPT", result: chatgpt },
      { questionId: q!.id, month, engine: "Gemini", result: gemini },
    ]);
  }
  const work = [
    { title: "New page: water heater repair", tag: "Content", doneOn: daysAgo(10) },
    { title: "Gallery loads in 0.9s, down from 2.1s", tag: "Fix", doneOn: daysAgo(14) },
    { title: "Holiday hours on Google", tag: "Update", doneOn: daysAgo(18) },
    { title: "Reviews section on the contact page", tag: "Design", doneOn: daysAgo(31) },
    { title: "Fixed the quote form on phones", tag: "Fix", doneOn: daysAgo(37) },
  ];
  await db.insert(workLog).values(work.map((w) => ({ ...ids, ...w })));
  await db.insert(monthlyNotes).values({
    ...ids, month: `${month}-01`, authorId: alex.id,
    wins: "Water heater page went live\nGallery loads twice as fast", workingOn: "Review requests to recent customers", nextMonth: "A page about frozen pipes",
  });
  await db.insert(plannedWork).values([
    { ...ids, title: "Review requests to your recent customers", note: "We’re setting up the text message", status: "in_progress", whenLabel: "This week" },
    { ...ids, title: "Frozen pipes page", note: "Ready for the cold snap", status: "scheduled", whenLabel: "January" },
    { ...ids, title: "Photos on your Google profile", note: "Needs the 3 job photos from you", status: "waiting_client", whenLabel: "Once we have them" },
  ]);
  const report = shiftMonth(month, -1);
  const history = await Promise.all(searches.map(async ([keyword, p]) => ({ keyword, history: p.map((position, m) => ({ month: months[m]!, position })) })));
  await db.insert(monthlyReports).values({
    ...ids, month: `${report}-01`, publishedAt: new Date(`${month}-01T13:00:00Z`),
    data: buildSnapshot({ month: report, stats: { connected: true, since: daysAgo(150), rows }, rankings: history, ai: [], work: work.filter((w) => w.doneOn.startsWith(report)) }),
  });

  const [headline] = await db
    .insert(requests)
    .values([
      { ...ids, title: "Pick a new homepage headline", details: "Two options are on the preview page.", status: "review", createdById: alex.id, createdAt: at(12), updatedAt: at(9) },
      { ...ids, title: "Add the weekend emergency line to the header", status: "in_progress", createdById: dana.id, createdAt: at(9) },
      { ...ids, title: "Swap the team photo on the About page", status: "done", createdById: dana.id, createdAt: at(28), updatedAt: at(22) },
    ])
    .returning();
  await db.insert(requestComments).values({ agencyId, requestId: headline!.id, authorId: alex.id, body: "Two options are up. Pick whichever sounds most like you." });
  await db.insert(actionItems).values([
    { ...ids, title: "Send us 3 photos of recent jobs", why: "For the water heater page", steps: "Pick three photos from your phone\nUpload them under Files, or reply to our email", dueOn: daysAgo(-6) },
    { ...ids, title: "Confirm your Google verification code", why: "So your profile shows up on Maps", steps: "Open the link\nType in the code from the postcard", linkUrl: "https://business.google.com", linkLabel: "Open Google", status: "done", doneAt: at(20), sort: 1 },
  ]);
  await db.insert(messages).values([
    { ...ids, authorId: alex.id, body: "Two headline options are up for you under Needs you. Pick whichever sounds most like you, and we will publish it the same day.", createdAt: at(9) },
    { ...ids, authorId: dana.id, body: "Will do. Can we also mention we do emergency calls on weekends?", createdAt: at(8.9) },
    { ...ids, authorId: evan.id, body: 'Good call. I added "24/7, weekends included" to the second option.', createdAt: at(8.2) },
  ]);

  // A tiny picture, so previews have something real to draw.
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAYAAACNMs+9AAAAFUlEQVR42mNk+M9Qz0AEYBxVSF+FABJADveWkH6oAAAAAElFTkSuQmCC", "base64");
  const file = async (name: string, mimeType: string, data: Buffer, extra: Partial<typeof files.$inferInsert> = {}) =>
    db.insert(files).values({ ...ids, uploadedById: alex.id, name, mimeType, sizeBytes: data.length, storageKey: await storeFile(agencyId, ids.clientId, data, mimeType), ...extra });
  await file("December social graphic.png", "image/png", png, { approval: "pending", createdAt: at(8) });
  await file("Service agreement.pdf", "application/pdf", Buffer.from("%PDF-1.4 demo"), { createdAt: at(60) });
  await file("logo-dark.png", "image/png", png, { folder: "brand" });
  await file("logo-dark.svg", "image/svg+xml", Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'/>"), { folder: "brand" });
  await file("business-card-front.png", "image/png", png, { folder: "brand" });
  await file("business-card-print.pdf", "application/pdf", Buffer.from("%PDF-1.4 demo"), { folder: "brand" });

  for (let n = 0; n < 5; n++) {
    const m = shiftMonth(month, -n);
    const amountCents = n < 3 ? 33155 : 34900;
    await db.insert(invoices).values({ ...ids, number: `LMS-00${42 - n * 4}`, description: "Website Care", amountCents, paidCents: amountCents, issuedOn: `${m}-01`, dueOn: `${m}-15`, status: "paid" });
    await db.insert(payments).values({ ...ids, ref: `demo-${n}`, amountCents, paidOn: `${m}-14`, note: `LMS-00${42 - n * 4}`, seenAt: new Date() });
  }
  await db.insert(autopay).values({ ...ids, status: "active", label: "Visa ending 4417", methodType: "card", customerId: "cus_demo", paymentMethodId: "pm_demo", activeSince: at(80) });

  // ---- Byron Bakery: owes money ----
  const [bakery] = await db.insert(clients).values({ agencyId, name: "Byron Bakery", planName: "Website Care", monthlyCents: 15000, creditCents: 0 }).returning();
  await person("Bea Baker", "bakery@demo.test", bakery!.id);
  await db.insert(clientAccess).values({ userId: dana.id, clientId: bakery!.id });
  await db.insert(invoices).values([
    { agencyId, clientId: bakery!.id, number: "LMS-0041", description: "Website Care", amountCents: 15000, issuedOn: `${month}-01`, dueOn: daysAgo(-7), status: "sent" },
    { agencyId, clientId: bakery!.id, number: "LMS-0037", description: "Website Care", amountCents: 15000, paidCents: 5000, issuedOn: daysAgo(55), dueOn: daysAgo(41), status: "sent" },
  ]);
  await db.insert(payments).values({ agencyId, clientId: bakery!.id, ref: "demo-bakery", amountCents: 5000, paidOn: daysAgo(40), note: "LMS-0037" });

  // ---- Fresh Start Fitness: onboarding ----
  const [fitness] = await db.insert(clients).values({ agencyId, name: "Fresh Start Fitness", stage: "design" }).returning();
  await person("Noor New", "new@demo.test", fitness!.id);
  await db.insert(actionItems).values({ agencyId, clientId: fitness!.id, title: "Send us your logo", why: "So the design matches your brand" });

  console.log("Seeded. Sign in as client@demo.test, bakery@demo.test, new@demo.test or admin@demo.test, password demo-password.");
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
