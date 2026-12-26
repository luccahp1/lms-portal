import { deleteFileAction } from "@/app/actions";
import { fileApprovalLabel, formatBytes, formatDate } from "@/lib/format";
import { Empty, Pill } from "@/components/ui";
import type { listFiles } from "@/lib/data/files";

export type FileRow = Awaited<ReturnType<typeof listFiles>>[number];

export function fileKind(name: string) {
  const ext = name.includes(".") ? name.split(".").pop()! : "";
  return ext.slice(0, 4).toUpperCase() || "FILE";
}

export function FileList({ files, viewerRole }: { files: FileRow[]; viewerRole: "agency_admin" | "client" }) {
  const admin = viewerRole === "agency_admin";
  if (files.length === 0) return <Empty>No files yet.</Empty>;
  return (
    <ul className="p-list p-files">
      {files.map((f) => {
        const approval = fileApprovalLabel[f.approval];
        const by = f.uploadedByRole === "client" && !admin ? "you" : (f.uploadedByName ?? "former user");
        return (
          // A file waiting for an answer has its own card on the client's page, which holds the anchor.
          <li key={f.id} id={f.approval === "pending" ? undefined : `file-${f.id}`}>
            <span className="p-ext" aria-hidden="true">
              {fileKind(f.name)}
            </span>
            <span className="p-list__m">
              <b>{f.name}</b>
              <small>
                Added by {by} · {formatDate(f.createdAt)} · {formatBytes(f.sizeBytes)}
              </small>
            </span>
            {approval && <Pill tone={approval.tone}>{approval.label}</Pill>}
            {admin && f.folder === "brand" && <Pill tone="info">Brand kit</Pill>}
            <a href={`/files/${f.id}`} className="p-dl" aria-label={`Download ${f.name}`} title="Download">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <path d="M12 3v12m0 0l-5-5m5 5l5-5M5 21h14" />
              </svg>
            </a>
            {admin && (
              <form action={deleteFileAction}>
                <input type="hidden" name="fileId" value={f.id} />
                <button type="submit" className="cursor-pointer text-xs text-muted hover:text-bad" aria-label={`Delete ${f.name}`}>
                  Delete
                </button>
              </form>
            )}
          </li>
        );
      })}
    </ul>
  );
}
