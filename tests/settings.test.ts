import { beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { sessions, users } from "@/db/schema";
import { hashPassword, verifyPassword } from "@/lib/auth/crypto";
import { resetLoginThrottle } from "@/lib/auth/login";
import { changePassword } from "@/lib/auth/password";
import { BadUrlError, getClient, reviewSite, updateClient, updateCompany } from "@/lib/data/clients";
import { grantClientAccess, listLogins } from "@/lib/data/companies";
import { reviewTarget } from "@/lib/data/review";
import { ForbiddenError } from "@/lib/data/viewer";
import { makeAgency, resetDb } from "./helpers";

let t: Awaited<ReturnType<typeof makeAgency>>;
beforeEach(async () => {
  await resetDb();
  resetLoginThrottle();
  t = await makeAgency();
});

describe("company details", () => {
  const input = { name: "Maple Co", website: "maple.example", phone: "519 555 0100", billingEmail: "Books@Maple.example" };

  it("saves what the client typed, tidied, and says what changed", async () => {
    expect(await updateCompany(t.clientA.viewer, input)).toEqual(["name", "website", "phone", "billing email"]);
    expect(await getClient(t.clientA.viewer)).toMatchObject({ name: "Maple Co", websiteUrl: "https://maple.example/", phone: "519 555 0100", billingEmail: "books@maple.example" });
    expect(await updateCompany(t.clientA.viewer, { ...input, website: "https://maple.example/" })).toEqual([]);
    expect((await getClient(t.clientB.viewer)).phone).toBe("");
  });

  it("refuses an address that is not a website, a preview and an admin", async () => {
    for (const website of ["javascript:alert(1)", "https://user:pw@maple.example", "not a site"]) {
      await expect(updateCompany(t.clientA.viewer, { ...input, website })).rejects.toBeInstanceOf(BadUrlError);
    }
    await expect(updateCompany({ ...t.clientA.viewer, previewBy: "Admin" }, input)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(updateCompany(t.admin, input)).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("never makes our server open an address the client typed", async () => {
    const id = t.clientA.client.id;
    await updateCompany(t.clientA.viewer, { ...input, website: "http://10.0.0.1" });
    expect(reviewSite(await getClient(t.clientA.viewer))).toBeNull();
    expect((await reviewTarget(id))!.siteUrl).toBeNull();

    // With a site we set ourselves, that one stays.
    const b = t.clientB.client.id;
    await updateClient(t.admin, b, { name: "B", websiteUrl: "https://b.example" });
    expect((await reviewTarget(b))!.siteUrl).toBe("https://b.example");
    await updateCompany(t.clientB.viewer, { ...input, website: "http://10.0.0.1" });
    expect((await reviewTarget(b))!.siteUrl).toBe("https://b.example");
  });
});

describe("people and logins", () => {
  it("lists who can open this company, and nobody else's people", async () => {
    await grantClientAccess(t.admin, t.clientA.client.id, { userId: t.clientB.viewer.userId });
    expect(await listLogins(t.clientA.viewer)).toEqual([
      { name: "Owner", email: t.clientA.viewer.email, you: true },
      { name: "Owner", email: t.clientB.viewer.email, you: false },
    ]);
    expect(await listLogins(t.clientB.viewer)).toHaveLength(1);
  });
});

describe("change password", () => {
  const hashOf = async (id: string) => (await db.select().from(users).where(eq(users.id, id)))[0]!.passwordHash!;
  const signIn = (id: string, userId: string) => db.insert(sessions).values({ id, userId, expiresAt: new Date(Date.now() + 60_000) });

  it("needs the current password, then signs out every other browser of that person only", async () => {
    const me = t.clientA.viewer;
    await db.update(users).set({ passwordHash: await hashPassword("old password") }).where(eq(users.id, me.userId));
    await signIn("this", me.userId);
    await signIn("phone", me.userId);
    await signIn("someone-else", t.clientB.viewer.userId);

    expect(await changePassword(me, "this", { current: "wrong", next: "new password", address: "a" })).toEqual({ ok: false, reason: "mismatch" });
    expect(await verifyPassword("old password", await hashOf(me.userId))).toBe(true);

    expect((await changePassword(me, "this", { current: "old password", next: "new password", address: "a" })).ok).toBe(true);
    expect(await verifyPassword("new password", await hashOf(me.userId))).toBe(true);
    expect((await db.select().from(sessions)).map((s) => s.id).sort()).toEqual(["someone-else", "this"]);
  });

  it("limits wrong tries, and is off in a preview", async () => {
    const me = t.clientA.viewer;
    const attempt = () => changePassword(me, "this", { current: "wrong", next: "new password", address: "a" });
    for (let i = 0; i < 10; i++) await attempt();
    expect(await attempt()).toEqual({ ok: false, reason: "throttled" });
    await expect(changePassword({ ...me, previewBy: "Admin" }, "this", { current: "x", next: "y", address: "b" })).rejects.toBeInstanceOf(ForbiddenError);
  });
});
