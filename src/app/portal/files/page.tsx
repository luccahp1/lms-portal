import { requireClient } from "@/lib/auth/session";
import { isInlineImage, listFiles } from "@/lib/data/files";
import { listNeedsYou } from "@/lib/data/needs";
import { formatBytes, formatDate } from "@/lib/format";
import { KitHead } from "@/components/kit";
import { Panel } from "@/components/portal";
import { FileList, fileKind } from "@/components/features/FileList";
import { FilesToApprove } from "@/components/features/FilesToApprove";
import { UploadForm } from "@/components/features/UploadForm";
import { BrandKit } from "./BrandKit";

export const metadata = { title: "Files" };

export default async function FilesPage() {
  const viewer = await requireClient();
  const [all, needs] = await Promise.all([listFiles(viewer), listNeedsYou(viewer)]);
  // Waiting for an answer, or approved today: the card stays to say so.
  const waiting = needs.flatMap((need) => {
    const file = need.kind === "file" && all.find((f) => f.id === need.id);
    if (!file || file.approval === "changes_requested") return [];
    return [
      {
        need,
        name: file.name,
        kind: fileKind(file.name),
        about: `Added ${formatDate(file.createdAt)} · ${fileKind(file.name)}, ${formatBytes(file.sizeBytes)}`,
        image: isInlineImage(file.mimeType),
      },
    ];
  });
  return (
    <>
      <KitHead title="Files" sub="Everything we’ve made for you, and anything waiting for your OK." />
      <FilesToApprove items={waiting} />
      <BrandKit viewer={viewer} />
      <Panel title="All files">
        <FileList files={all.filter((f) => f.folder === "")} viewerRole="client" />
      </Panel>
      <UploadForm />
    </>
  );
}
