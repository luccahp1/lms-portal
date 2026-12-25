import { requireClient } from "@/lib/auth/session";
import { listWorkLog } from "@/lib/data/updates";
import { Card } from "@/components/ui";
import { PageTabs } from "@/components/PageTabs";
import { WorkLogList } from "@/components/features/WorkLogList";
import { RequestsTab } from "./RequestsTab";

export const metadata = { title: "Work" };

export default async function WorkPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const viewer = await requireClient();
  const { tab } = await searchParams;
  const current = tab === "requests" ? tab : "done";
  return (
    <>
      <PageTabs
        label="Work"
        current={current}
        tabs={[
          { id: "done", label: "What we did", href: "/portal/work" },
          { id: "requests", label: "Requests", href: "/portal/work?tab=requests" },
        ]}
      />
      {current === "requests" ? (
        <RequestsTab viewer={viewer} />
      ) : (
        <Card>
          <WorkLogList entries={await listWorkLog(viewer, undefined, 200)} />
        </Card>
      )}
    </>
  );
}
