import { requireClient } from "@/lib/auth/session";
import { PageTabs } from "@/components/PageTabs";
import { RankingsTab } from "./RankingsTab";
import { ReportTab } from "./ReportTab";

export const metadata = { title: "Results" };

export default async function ResultsPage({ searchParams }: { searchParams: Promise<{ tab?: string; month?: string }> }) {
  const viewer = await requireClient();
  const { tab, month } = await searchParams;
  const current = tab === "rankings" ? tab : "report";
  return (
    <>
      <PageTabs
        label="Results"
        current={current}
        tabs={[
          { id: "report", label: "Monthly report", href: "/portal/results" },
          { id: "rankings", label: "Rankings", href: "/portal/results?tab=rankings" },
        ]}
      />
      {current === "report" ? <ReportTab viewer={viewer} asked={month} /> : <RankingsTab viewer={viewer} />}
    </>
  );
}
