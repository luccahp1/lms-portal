import type { Viewer } from "@/lib/data/viewer";
import { isInlineImage, listFiles } from "@/lib/data/files";
import { Panel } from "@/components/portal";
import { FileList } from "@/components/features/FileList";

type BrandFile = Awaited<ReturnType<typeof listFiles>>[number];

function kindOf(f: BrandFile) {
  const n = f.name.toLowerCase();
  if (n.includes("business-card") || n.includes("business card")) return "card";
  if (n.includes("logo")) return "logo";
  return "other";
}

function Preview({ file }: { file: BrandFile }) {
  return (
    <figure className="flex flex-col gap-2">
      {/* Served by /files/<id>?view=1 after the same access check as downloads. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={`/files/${file.id}?view=1`}
        alt={file.name}
        className="h-44 w-full rounded-lg border border-line bg-[repeating-conic-gradient(#f1f1f4_0%_25%,#fff_0%_50%)] bg-[length:16px_16px] object-contain shadow-sm"
      />
      <figcaption className="text-[13px] text-muted">{file.name.replace(/\.[a-z0-9]+$/i, "").replace(/[-_]/g, " ")}</figcaption>
    </figure>
  );
}

export async function BrandKit({ viewer }: { viewer: Viewer }) {
  const files = await listFiles(viewer, undefined, "brand");
  const groups = { card: [] as BrandFile[], logo: [] as BrandFile[], other: [] as BrandFile[] };
  // Front before back, then by name.
  const order = (n: string) => n.toLowerCase().replace("front", "0").replace("back", "1");
  for (const f of [...files].sort((a, b) => order(a.name).localeCompare(order(b.name)))) groups[kindOf(f)].push(f);
  const images = (list: BrandFile[]) => list.filter((f) => isInlineImage(f.mimeType));

  const parts = [
    { title: "Logos", files: groups.logo, cols: "sm:grid-cols-3", note: null },
    {
      title: "Business card",
      files: groups.card,
      cols: "sm:grid-cols-2",
      note: "The print-ready files are below. Send them to any printer, or ask us to reorder for you.",
    },
    { title: "Other brand files", files: groups.other, cols: "sm:grid-cols-3", note: null },
  ].filter((p) => p.files.length > 0);

  return (
    <Panel id="brand" title="Brand kit">
      {parts.length === 0 && <p className="p-note">Your brand files will appear here once they’re ready.</p>}
      {parts.map((p) => (
        <div key={p.title} className="p-brand">
          <h3>{p.title}</h3>
          {images(p.files).length > 0 && (
            <div className={`grid gap-5 ${p.cols}`}>
              {images(p.files).map((f) => (
                <Preview key={f.id} file={f} />
              ))}
            </div>
          )}
          {p.note && <p className="p-sub">{p.note}</p>}
          <FileList files={p.files} viewerRole="client" />
        </div>
      ))}
    </Panel>
  );
}
