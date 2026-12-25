import { requireClient } from "@/lib/auth/session";
import { listFiles } from "@/lib/data/files";
import { PageHeader } from "@/components/ui";
import { FileList } from "@/components/features/FileList";
import { UploadForm } from "@/components/features/UploadForm";
import { BrandKit } from "./BrandKit";

export const metadata = { title: "Files" };

export default async function FilesPage() {
  const viewer = await requireClient();
  const files = await listFiles(viewer, undefined, "");
  return (
    <>
      <PageHeader title="Files" subtitle="Everything we’ve made for you, and anything waiting for your OK." />
      <UploadForm />
      <FileList files={files} viewerRole="client" />
      <BrandKit viewer={viewer} />
    </>
  );
}
