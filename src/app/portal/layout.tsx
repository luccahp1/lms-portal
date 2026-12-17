import { AppShell } from "@/components/AppShell";
import { requireClient } from "@/lib/auth/session";
import { getAgency, getClient } from "@/lib/data/clients";
import { listRequests } from "@/lib/data/requests";
import { listFiles } from "@/lib/data/files";
import { countOpenTodos } from "@/lib/data/todos";
import { LiveRefresh } from "@/components/LiveRefresh";
import { listPayments } from "@/lib/data/payments";
import { PaymentNotice } from "@/components/features/PaymentNotice";
import { settledAccess } from "@/lib/data/settled";
import { listNotifications } from "@/lib/data/notifications";
import { NotificationBell } from "@/components/NotificationBell";
import { listCompanies } from "@/lib/data/companies";
import { CompanySwitcher } from "@/components/CompanySwitcher";

function PreviewBanner({ clientName, personName }: { clientName: string; personName: string }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-[12px] border border-warn/30 bg-warn-bg px-4 py-3 text-[14px] text-warn">
      <span>
        <strong>Preview</strong> of {clientName}, seen as {personName}. Forms are switched off, so nothing you click
        here changes anything.
      </span>
      {/* A plain link, not <Link>: the route handler clears the cookie and redirects. */}
      <a href="/portal/exit-preview" className="font-semibold whitespace-nowrap underline">
        Exit preview
      </a>
    </div>
  );
}

export default async function PortalLayout({ children }: { children: React.ReactNode }) {
  const viewer = await requireClient();
  const [agency, client, requests, files, todoCount, payments, settled, bell, companies] = await Promise.all([
    getAgency(viewer),
    getClient(viewer),
    listRequests(viewer),
    listFiles(viewer),
    countOpenTodos(viewer),
    listPayments(viewer),
    settledAccess(viewer),
    listNotifications(viewer),
    listCompanies(viewer),
  ]);
  const notice = <PaymentNotice payments={payments.filter((p) => !p.seenAt)} />;

  return (
    <AppShell
      agencyName={agency.name}
      subtitle="Client portal"
      identity={{ title: client.name, detail: viewer.name }}
      dashboardUrl={client.dashboardUrl}
      switcher={
        companies.length > 1 && (
          <CompanySwitcher companies={companies.map(({ id, name, current }) => ({ id, name, current }))} person={viewer.name} />
        )
      }
      bell={
        <NotificationBell
          items={bell.items.map((n) => ({ ...n, createdAt: n.createdAt.toISOString() }))}
          unread={bell.unread}
          canMark={!viewer.previewBy}
        />
      }
      nav={[
        { href: "/portal", label: "Overview", icon: "home", exact: true },
        { href: "/portal/project", label: "Your project", icon: "project" },
        { href: "/portal/todos", label: "To-dos", icon: "todos", badge: todoCount },
        { href: "/portal/reports", label: "Monthly reports", icon: "reports" },
        { href: "/portal/rankings", label: "Rankings", icon: "rankings" },
        { href: "/portal/requests", label: "Requests", icon: "requests", badge: requests.filter((r) => r.status === "review").length },
        { href: "/portal/messages", label: "Messages", icon: "messages" },
        { href: "/portal/files", label: "Files & approvals", icon: "files", badge: files.filter((f) => f.approval === "pending").length },
        { href: "/portal/brand", label: "Brand", icon: "brand" },
        { href: "/portal/billing", label: "Billing", icon: "billing" },
        { href: "/portal/invoicing", label: "Invoicing", icon: "invoicing", locked: !settled.enabled },
      ]}
      banner={viewer.previewBy && <PreviewBanner clientName={client.name} personName={viewer.name} />}
    >
      <LiveRefresh />
      {viewer.previewBy ? (
        // Look, don't touch: every form and button in the preview is disabled.
        <fieldset disabled className="contents">
          {notice}
          {children}
        </fieldset>
      ) : (
        <>
          {notice}
          {children}
        </>
      )}
    </AppShell>
  );
}
