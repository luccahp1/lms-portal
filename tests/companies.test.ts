import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { db, pool } from "@/db";
import { sessions, users } from "@/db/schema";
import { NotFoundError } from "@/lib/data/viewer";
import * as companies from "@/lib/data/companies";
import * as clientsData from "@/lib/data/clients";
import * as messagesData from "@/lib/data/messages";
import { previewViewer } from "@/lib/data/preview";
import { makeAgency, resetDb } from "./helpers";

beforeEach(resetDb);
afterAll(() => pool.end());

async function sessionFor(userId: string) {
  const id = `s-${Math.random()}`;
  await db.insert(sessions).values({ id, userId, expiresAt: new Date(Date.now() + 60_000) });
  return id;
}

describe("one login, more than one company", () => {
  it("lands on the home company and switches to a shared one", async () => {
    const { admin, clientA, clientB } = await makeAgency();
    await companies.grantClientAccess(admin, clientB.client.id, { email: clientA.viewer.email });
    const sid = await sessionFor(clientA.viewer.userId);

    const start = (await companies.viewerForSession(sid))!;
    expect(start.clientId).toBe(clientA.client.id);
    const list = await companies.listCompanies(start);
    expect(list.map((c) => [c.id, c.home, c.current])).toEqual([
      [clientA.client.id, true, true],
      [clientB.client.id, false, false],
    ]);

    await companies.switchCompany(start, sid, clientB.client.id);
    const onB = (await companies.viewerForSession(sid))!;
    expect(onB.clientId).toBe(clientB.client.id);
    // Everything that reads viewer.clientId follows the switch.
    await messagesData.sendMessage(clientB.viewer, "for B");
    expect((await messagesData.listMessages(onB)).map((m) => m.body)).toEqual(["for B"]);

    // A new login starts on the home company again.
    const fresh = (await companies.viewerForSession(await sessionFor(clientA.viewer.userId)))!;
    expect(fresh.clientId).toBe(clientA.client.id);

    await companies.switchCompany(onB, sid, clientA.client.id);
    expect((await companies.viewerForSession(sid))!.clientId).toBe(clientA.client.id);
  });

  it("refuses a company the login was not given", async () => {
    const { clientA, clientB } = await makeAgency();
    const sid = await sessionFor(clientA.viewer.userId);
    const me = (await companies.viewerForSession(sid))!;
    expect(await companies.listCompanies(me)).toHaveLength(1);
    await expect(companies.switchCompany(me, sid, clientB.client.id)).rejects.toBeInstanceOf(NotFoundError);
    // Writing the column by hand without an access row does nothing either.
    await db.update(sessions).set({ activeClientId: clientB.client.id }).where(eq(sessions.id, sid));
    expect((await companies.viewerForSession(sid))!.clientId).toBe(clientA.client.id);
  });

  it("taking the company away sends an open session back home and keeps the login", async () => {
    const { admin, clientA, clientB } = await makeAgency();
    await companies.grantClientAccess(admin, clientB.client.id, { userId: clientA.viewer.userId });
    const sid = await sessionFor(clientA.viewer.userId);
    await companies.switchCompany((await companies.viewerForSession(sid))!, sid, clientB.client.id);

    const onB = await clientsData.listClientUsers(admin, clientB.client.id);
    expect(onB.find((u) => u.id === clientA.viewer.userId)?.shared).toBe(true);
    await clientsData.removeClientUser(admin, clientA.viewer.userId, clientB.client.id);

    expect((await companies.viewerForSession(sid))!.clientId).toBe(clientA.client.id);
    expect(await db.select().from(users).where(eq(users.id, clientA.viewer.userId))).toHaveLength(1);
    expect((await clientsData.listClientUsers(admin, clientB.client.id)).map((u) => u.id)).not.toContain(clientA.viewer.userId);
  });

  it("counts the shared login as a person on the second company", async () => {
    const { admin, clientA, clientB } = await makeAgency();
    await companies.grantClientAccess(admin, clientB.client.id, { email: clientA.viewer.email });
    const logins = await companies.loginsByClient([clientB.client.id]);
    expect(logins.get(clientB.client.id)!.map((p) => p.userId)).toEqual([clientB.viewer.userId, clientA.viewer.userId]);
    const seen = await previewViewer(admin, clientB.client.id, clientA.viewer.userId);
    expect(seen.userId).toBe(clientA.viewer.userId);
    expect(seen.clientId).toBe(clientB.client.id);
  });

  it("only links client logins of the same agency", async () => {
    const one = await makeAgency();
    const two = await makeAgency();
    await expect(
      companies.grantClientAccess(one.admin, one.clientB.client.id, { email: two.clientA.viewer.email }),
    ).rejects.toBeInstanceOf(companies.NotAClientLoginError);
    await expect(
      companies.grantClientAccess(one.admin, one.clientB.client.id, { email: one.admin.email }),
    ).rejects.toBeInstanceOf(companies.NotAClientLoginError);
  });
});
