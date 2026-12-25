import { AppShell } from "@/components/AppShell";
import { requireClient } from "@/lib/auth/session";
import { getAgency, getClient } from "@/lib/data/clients";
import { listNeedsYou, openNeeds } from "@/lib/data/needs";
import { countUnreadMessages } from "@/lib/data/messages";
import { listTeam } from "@/lib/data/team";
import { getSimpleView } from "@/lib/data/profile";
import { LiveRefresh } from "@/components/LiveRefresh";
import { listPayments } from "@/lib/data/payments";
import { PaymentNotice } from "@/components/features/PaymentNotice";
import { settledAccess } from "@/lib/data/settled";
import { listNotifications } from "@/lib/data/notifications";
import { NotificationBell } from "@/components/NotificationBell";
import { listCompanies } from "@/lib/data/companies";
import { CompanySwitcher } from "@/components/CompanySwitcher";
import { showProjectTracker } from "@/components/features/ProjectTracker";
import { TeamCard } from "@/components/features/Team";
import { SimpleSwitch } from "@/components/SimpleSwitch";
import { Toaster } from "@/components/Toast";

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
  const [agency, client, needs, unread, team, payments, settled, bell, companies, simple] = await Promise.all([
    getAgency(viewer),
    getClient(viewer),
    listNeedsYou(viewer),
    countUnreadMessages(viewer),
    listTeam(viewer),
    listPayments(viewer),
    settledAccess(viewer),
    listNotifications(viewer),
    listCompanies(viewer),
    getSimpleView(viewer),
  ]);
  const notice = <PaymentNotice payments={payments.filter((p) => !p.seenAt)} />;

  return (
    <AppShell
      agencyName={agency.name}
      subtitle="Client portal"
      identity={{ title: client.name, detail: `${viewer.name} · Settings`, href: "/portal/settings" }}
      view={simple ? "simple" : "full"}
      navFoot={<TeamCard team={team} />}
      account={
        companies.length > 1 && (
          <CompanySwitcher companies={companies.map(({ id, name, current }) => ({ id, name, current }))} person={viewer.name} />
        )
      }
      controls={
        <>
          <SimpleSwitch on={simple} disabled={Boolean(viewer.previewBy)} inHeader />
          <NotificationBell
            items={bell.items.map((n) => ({ ...n, createdAt: n.createdAt.toISOString() }))}
            unread={bell.unread}
            canMark={!viewer.previewBy}
          />
        </>
      }
      nav={[
        ...(showProjectTracker(client.stage) ? [{ items: [{ href: "/portal/project", label: "Your project" }] }] : []),
        {
          label: "Your portal",
          items: [
            { href: "/portal", label: "Home", exact: true, badge: openNeeds(needs) },
            ...(simple
              ? []
              : [
                  { href: "/portal/results", label: "Results" },
                  { href: "/portal/work", label: "Work", also: ["/portal/requests"], badge: openNeeds(needs, "approve") },
                ]),
            { href: "/portal/messages", label: "Messages", badge: unread },
            ...(simple ? [] : [{ href: "/portal/files", label: "Files", badge: openNeeds(needs, "file") }]),
            { href: "/portal/billing", label: "Billing" },
          ],
        },
        { label: "Account", items: [{ href: "/portal/settings", label: "Settings" }] },
        ...(simple
          ? []
          : [
              {
                label: "Your tools",
                items: [
                  // Another site, in a new tab. /sso/dashboard signs the client in there when it can.
                  ...(client.dashboardUrl ? [{ href: "/sso/dashboard", label: "Job dashboard", tag: "opens", newTab: true }] : []),
                  { href: "/portal/invoicing", label: "Invoicing", tag: "add-on", locked: !settled.enabled },
                ],
              },
            ]),
      ]}
      banner={viewer.previewBy && <PreviewBanner clientName={client.name} personName={viewer.name} />}
    >
      <LiveRefresh />
      <Toaster />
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
