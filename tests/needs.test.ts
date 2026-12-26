import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { db, pool } from "@/db";
import { files, requests } from "@/db/schema";
import { ForbiddenError, NotFoundError, type Viewer } from "@/lib/data/viewer";
import * as companies from "@/lib/data/companies";
import * as filesData from "@/lib/data/files";
import * as messagesData from "@/lib/data/messages";
import { listNeedsYou, openNeeds, undoNeed, UNDO_WINDOW_MS } from "@/lib/data/needs";
import { previewViewer } from "@/lib/data/preview";
import * as requestsData from "@/lib/data/requests";
import { listTeam, teamNames } from "@/lib/data/team";
import * as todosData from "@/lib/data/todos";
import { makeAgency, resetDb } from "./helpers";

beforeEach(resetDb);
afterAll(() => pool.end());

/** One of each kind waiting on this client. */
async function seed(admin: Viewer, client: { id: string }) {
  const requestId = await requestsData.createRequest(admin, { title: "New headline", details: "" }, client.id);
  await requestsData.setRequestStatus(admin, requestId, "review");
  const todoId = await todosData.saveTodo(admin, client.id, { title: "Send photos", why: "For the new page", steps: "Pick three\nSend them", dueOn: "2099-01-05" });
  const [file] = await db
    .insert(files)
    .values({ agencyId: admin.agencyId, clientId: client.id, name: "graphic.png", storageKey: "x", mimeType: "image/png", sizeBytes: 1, approval: "pending" })
    .returning();
  return { requestId, todoId, fileId: file!.id };
}

describe("needs you", () => {
  it("merges requests to approve, open to-dos and files to OK, and only this client's", async () => {
    const { admin, clientA, clientB } = await makeAgency();
    const ids = await seed(admin, clientA.client);
    // Not waiting on them: a request still in progress and a plain file.
    await requestsData.createRequest(clientA.viewer, { title: "Mine", details: "" });
    await db.insert(files).values({ agencyId: admin.agencyId, clientId: clientA.client.id, name: "plain.pdf", storageKey: "y", mimeType: "application/pdf", sizeBytes: 1 });

    const needs = await listNeedsYou(clientA.viewer);
    expect(needs.map((n) => [n.kind, n.id, n.done, n.actionable])).toEqual([
      ["approve", ids.requestId, false, true],
      ["todo", ids.todoId, false, true],
      ["file", ids.fileId, false, true],
    ]);
    expect(needs[0]!.href).toBe(`/portal/requests/${ids.requestId}`);
    expect(needs[1]).toMatchObject({ steps: ["Pick three", "Send them"], detail: "For the new page · by Jan 5, 2099" });
    expect(openNeeds(needs)).toBe(3);
    expect(openNeeds(needs, "file")).toBe(1);

    expect(await listNeedsYou(clientB.viewer)).toEqual([]);
    await expect(listNeedsYou(clientB.viewer, clientA.client.id)).rejects.toBeInstanceOf(NotFoundError);
  });

  it("keeps what they finished today as done, and undo opens it again", async () => {
    const { admin, clientA } = await makeAgency();
    const ids = await seed(admin, clientA.client);
    await requestsData.approveRequest(clientA.viewer, ids.requestId);
    await todosData.setTodoStatus(clientA.viewer, ids.todoId, "done");
    await filesData.respondToFile(clientA.viewer, ids.fileId, "approved");
    const needs = await listNeedsYou(clientA.viewer);
    expect(needs.map((n) => n.done)).toEqual([true, true, true]);
    expect(openNeeds(needs)).toBe(0);

    await undoNeed(clientA.viewer, "approve", ids.requestId);
    await undoNeed(clientA.viewer, "todo", ids.todoId);
    await undoNeed(clientA.viewer, "file", ids.fileId);
    expect(openNeeds(await listNeedsYou(clientA.viewer))).toBe(3);
    // And it can be answered again after an undo.
    await requestsData.approveRequest(clientA.viewer, ids.requestId);
  });

  it("refuses an undo that is late, someone else's, a preview's, or of something we closed", async () => {
    const { admin, clientA, clientB } = await makeAgency();
    const ids = await seed(admin, clientA.client);
    await requestsData.approveRequest(clientA.viewer, ids.requestId);
    await filesData.respondToFile(clientA.viewer, ids.fileId, "approved");
    for (const [kind, id] of [["approve", ids.requestId], ["file", ids.fileId], ["todo", ids.todoId]] as const) {
      await expect(undoNeed(clientB.viewer, kind, id)).rejects.toBeInstanceOf(NotFoundError);
      await expect(undoNeed(await previewViewer(admin, clientA.client.id), kind, id)).rejects.toBeInstanceOf(ForbiddenError);
    }
    const late = new Date(Date.now() - UNDO_WINDOW_MS - 1000);
    await db.update(requests).set({ approvedAt: late }).where(eq(requests.id, ids.requestId));
    await db.update(files).set({ respondedAt: late }).where(eq(files.id, ids.fileId));
    await expect(undoNeed(clientA.viewer, "approve", ids.requestId)).rejects.toBeInstanceOf(NotFoundError);
    await expect(undoNeed(clientA.viewer, "file", ids.fileId)).rejects.toBeInstanceOf(NotFoundError);

    // A request the agency marked done was never approved by them, so there is nothing to undo.
    await requestsData.setRequestStatus(admin, ids.requestId, "review");
    await requestsData.setRequestStatus(admin, ids.requestId, "done");
    await expect(undoNeed(clientA.viewer, "approve", ids.requestId)).rejects.toBeInstanceOf(NotFoundError);
  });

  it("shows a preview the list, without letting it answer", async () => {
    const { admin, clientA } = await makeAgency();
    await seed(admin, clientA.client);
    const needs = await listNeedsYou(await previewViewer(admin, clientA.client.id));
    expect(needs).toHaveLength(3);
    expect(needs.every((n) => !n.actionable)).toBe(true);
  });
});

describe("unread messages", () => {
  it("counts the agency's messages since this person last read them, per company", async () => {
    const { admin, clientA, clientB } = await makeAgency();
    await messagesData.sendMessage(admin, "one", clientA.client.id);
    await messagesData.sendMessage(admin, "two", clientA.client.id);
    await messagesData.sendMessage(clientA.viewer, "mine");
    expect(await messagesData.countUnreadMessages(clientA.viewer)).toBe(2);
    expect(await messagesData.countUnreadMessages(clientB.viewer)).toBe(0);

    // A preview changes nothing.
    await messagesData.markMessagesSeen(await previewViewer(admin, clientA.client.id));
    expect(await messagesData.countUnreadMessages(clientA.viewer)).toBe(2);
    await messagesData.markMessagesSeen(clientA.viewer);
    expect(await messagesData.countUnreadMessages(clientA.viewer)).toBe(0);

    // The same person's other company keeps its own marker.
    await companies.grantClientAccess(admin, clientB.client.id, { email: clientA.viewer.email });
    await messagesData.sendMessage(admin, "for b", clientB.client.id);
    expect(await messagesData.countUnreadMessages({ ...clientA.viewer, clientId: clientB.client.id })).toBe(1);
    expect(await messagesData.countUnreadMessages(clientA.viewer)).toBe(0);
  });
});

describe("the team card", () => {
  it("lists only this agency's people, by first name", async () => {
    const one = await makeAgency();
    await makeAgency();
    expect(await listTeam(one.clientA.viewer)).toEqual(["Admin"]);
    expect(teamNames(["Lucca", "Evan"])).toBe("Lucca and Evan");
    expect(teamNames(["Ann", "Bo", "Cy"])).toBe("Ann, Bo and Cy");
    expect(teamNames([])).toBe("us");
  });
});
