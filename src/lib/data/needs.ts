import { and, eq, gt, isNotNull, or } from "drizzle-orm";
import { cache } from "react";
import { db } from "@/db";
import { files, requests } from "@/db/schema";
import { formatDate, lines, today } from "@/lib/format";
import { notifyDash, notifyDashActivity } from "@/lib/webhook";
import { ForbiddenError, NotFoundError, resolveClientId, type Viewer } from "./viewer";
import { listTodos, setTodoStatus } from "./todos";

// "Needs you": everything waiting on the client in one list. Open to-dos, requests put up for
// review and files waiting for their OK, plus the ones they finished today so the list can show
// "2 of 3 done". Home shows it, and the nav badges count it.

export type NeedKind = "approve" | "todo" | "file";

export type Need = {
  id: string;
  kind: NeedKind;
  title: string;
  detail: string;
  /** Where to look at it first. Null for a to-do: its steps are in the list itself. */
  href: string | null;
  steps: string[];
  link: { url: string; label: string } | null;
  done: boolean;
  /** Whether this viewer may answer it: not in "View as client". */
  actionable: boolean;
};

/** How long after an approval it can be taken back. The toast offers Undo for 4 seconds. */
export const UNDO_WINDOW_MS = 60_000;

export const listNeedsYou = cache(async function listNeedsYou(viewer: Viewer, clientId?: string): Promise<Need[]> {
  const id = await resolveClientId(viewer, clientId);
  // Two days back is always enough to hold all of today, whatever the time zone does.
  const recent = new Date(Date.now() - 48 * 60 * 60 * 1000);
  const day = today();
  const isToday = (d: Date | null) => Boolean(d && formatDate(d) === formatDate(day));
  const [todos, toApprove, toOk] = await Promise.all([
    listTodos(viewer, clientId),
    db
      .select({ id: requests.id, title: requests.title, status: requests.status, updatedAt: requests.updatedAt, approvedAt: requests.approvedAt })
      .from(requests)
      .where(and(eq(requests.clientId, id), or(eq(requests.status, "review"), and(eq(requests.status, "done"), gt(requests.approvedAt, recent)))))
      .orderBy(requests.createdAt),
    db
      .select({ id: files.id, name: files.name, folder: files.folder, approval: files.approval, createdAt: files.createdAt, respondedAt: files.respondedAt })
      .from(files)
      .where(and(eq(files.clientId, id), or(eq(files.approval, "pending"), and(isNotNull(files.respondedAt), gt(files.respondedAt, recent)))))
      .orderBy(files.createdAt),
  ]);
  const actionable = viewer.role === "client" && !viewer.previewBy;
  const base = { steps: [] as string[], link: null, actionable };
  return [
    ...toApprove
      .filter((r) => r.status === "review" || isToday(r.approvedAt))
      .map((r): Need => ({
        ...base,
        id: r.id,
        kind: "approve",
        title: r.title,
        detail: r.status === "done" ? "Request" : `Request · ready for you to look over since ${formatDate(r.updatedAt)}`,
        href: `/portal/requests/${r.id}`,
        done: r.status === "done",
      })),
    ...todos
      .filter((t) => t.status === "open" || isToday(t.doneAt))
      .sort((a, b) => a.sort - b.sort || a.createdAt.getTime() - b.createdAt.getTime())
      .map((t): Need => ({
        ...base,
        id: t.id,
        kind: "todo",
        title: t.title,
        detail: [t.why, t.dueOn && `${t.dueOn < day ? "was due" : "by"} ${formatDate(t.dueOn)}`].filter(Boolean).join(" · "),
        href: null,
        steps: lines(t.steps),
        link: t.linkUrl ? { url: t.linkUrl, label: t.linkLabel || "Open" } : null,
        done: t.status === "done",
      })),
    ...toOk
      .filter((f) => f.approval === "pending" || isToday(f.respondedAt))
      .map((f): Need => ({
        ...base,
        id: f.id,
        kind: "file",
        title: `Approve ${f.name}`,
        detail: `File · added ${formatDate(f.createdAt)}`,
        href: `/portal/files#file-${f.id}`,
        done: f.approval !== "pending",
      })),
  ];
});

export function openNeeds(needs: Need[], kind?: NeedKind) {
  return needs.filter((n) => !n.done && (!kind || n.kind === kind)).length;
}

/** Take back an answer given a moment ago. A to-do can always be reopened; an approval only within UNDO_WINDOW_MS. */
export async function undoNeed(viewer: Viewer, kind: NeedKind, itemId: string) {
  const clientId = await resolveClientId(viewer);
  if (viewer.role !== "client" || viewer.previewBy) throw new ForbiddenError();
  if (kind === "todo") return setTodoStatus(viewer, itemId, "open");
  const since = new Date(Date.now() - UNDO_WINDOW_MS);
  if (kind === "approve") {
    const [row] = await db
      .update(requests)
      .set({ status: "review", approvedAt: null, updatedAt: new Date() })
      .where(and(eq(requests.id, itemId), eq(requests.clientId, clientId), eq(requests.status, "done"), gt(requests.approvedAt, since)))
      .returning();
    if (!row) throw new NotFoundError("Too late to undo");
    notifyDash("request.updated", row, viewer);
    return;
  }
  const [row] = await db
    .update(files)
    .set({ approval: "pending", respondedAt: null })
    .where(and(eq(files.id, itemId), eq(files.clientId, clientId), gt(files.respondedAt, since)))
    .returning();
  if (!row) throw new NotFoundError("Too late to undo");
  notifyDashActivity("file.reopened", clientId, { name: row.name, by: viewer.name });
}
