import Link from "next/link";
import { requireClient } from "@/lib/auth/session";
import { listReports } from "@/lib/data/monthly-reports";
import { getSiteStats } from "@/lib/data/stats";
import { formatMonthKey, today } from "@/lib/format";
import { defaultReportMonth, reportMonths } from "@/lib/reports";
import { PageTabs } from "@/components/PageTabs";
import { KitHead } from "@/components/kit";
import { MonthPicker } from "@/components/features/MonthPicker";
import { PrintButton } from "@/components/features/PrintButton";
import { AiTab } from "./AiTab";
import { RankingsTab } from "./RankingsTab";
import { ReportTab } from "./ReportTab";

export const metadata = { title: "Results" };

const TABS = [
  { id: "report", label: "Monthly report", href: "/portal/results" },
  { id: "rankings", label: "Rankings", href: "/portal/results?tab=rankings" },
  { id: "ai", label: "AI answers", href: "/portal/results?tab=ai" },
];

export default async function ResultsPage({ searchParams }: { searchParams: Promise<{ tab?: string; month?: string }> }) {
  const viewer = await requireClient();
  const { tab, month: asked } = await searchParams;
  const current = tab === "rankings" || tab === "ai" ? tab : "report";
  if (current !== "report") {
    return (
      <>
        <Head />
        <PageTabs label="Results" current={current} tabs={TABS} />
        {current === "rankings" ? <RankingsTab viewer={viewer} /> : <AiTab viewer={viewer} />}
      </>
    );
  }

  const [stats, reports] = await Promise.all([getSiteStats(viewer), listReports(viewer)]);
  const now = today();
  const months = [...new Set([...reportMonths(stats.since, now), ...reports.map((r) => r.month)])].sort().reverse();
  const month = asked && months.includes(asked) ? asked : defaultReportMonth(months, now);
  return (
    <>
      <Head actions={<PrintButton />} />
      <PageTabs label="Results" current={current} tabs={TABS}>
        {viewer.previewBy ? (
          // Form controls are off in "View as client", links are not.
          <span className="p-month">
            {months.slice(0, 6).map((m) => (
              <Link key={m} href={`/portal/results?month=${m}`} aria-current={m === month ? "page" : undefined}>
                {formatMonthKey(m).slice(0, 3)}
              </Link>
            ))}
          </span>
        ) : (
          <MonthPicker month={month} months={months.map((m) => ({ value: m, label: formatMonthKey(m) }))} />
        )}
      </PageTabs>
      <ReportTab viewer={viewer} month={month} stats={stats} report={reports.find((r) => r.month === month)} />
    </>
  );
}

function Head({ actions }: { actions?: React.ReactNode }) {
  return <KitHead title="Results" sub="How your website is doing, month by month." actions={actions} />;
}
