import { requireClient } from "@/lib/auth/session";
import { getClient } from "@/lib/data/clients";
import { listLogins } from "@/lib/data/companies";
import { getEmailPrefs } from "@/lib/data/email-prefs";
import { getSimpleView } from "@/lib/data/profile";
import { initials } from "@/lib/format";
import { KitHead } from "@/components/kit";
import { Panel } from "@/components/portal";
import { ButtonLink } from "@/components/ui";
import { SimpleSwitch } from "@/components/SimpleSwitch";
import { ConnectedAccounts, type ConnectedAccount } from "@/components/features/ConnectedAccounts";
import { CompanyForm, EmailSwitches, PasswordForm } from "@/components/features/SettingsForms";

export const metadata = { title: "Settings" };

export default async function SettingsPage() {
  const viewer = await requireClient();
  const [client, people, prefs, simple] = await Promise.all([getClient(viewer), listLogins(viewer), getEmailPrefs(viewer), getSimpleView(viewer)]);
  const readOnly = Boolean(viewer.previewBy);
  const accounts: ConnectedAccount[] = [];
  const sections = [
    ["co", "Company"],
    ["pp", "People & logins"],
    ["em", "Emails"],
    ...(accounts.length ? [["ca", "Connected accounts"]] : []),
    ["bz", "Your business answers"],
    ["sc", "Sign-in & display"],
  ];
  return (
    <>
      <KitHead title="Settings" sub="Your company details, who can log in, and which emails you get." />
      <div className="p-settings">
        <nav aria-label="Settings sections">
          {sections.map(([id, label]) => (
            <a key={id} href={`#${id}`}>
              {label}
            </a>
          ))}
        </nav>
        <div>
          <Panel id="co" title="Company">
            <CompanyForm
              company={{ name: client.name, website: client.websiteUrl ?? "", phone: client.phone, billingEmail: client.billingEmail }}
            />
          </Panel>

          <Panel id="pp" title="People & logins">
            <ul className="p-list">
              {people.map((p) => (
                <li key={p.email}>
                  <span className="p-face" aria-hidden="true">
                    {initials(p.name)}
                  </span>
                  <span className="p-list__m">
                    <b>{p.name}</b>
                    <small>{p.email}</small>
                  </span>
                  <span className="p-sub">{p.you ? "You · full access" : "Full access"}</span>
                </li>
              ))}
            </ul>
            <p className="p-sub mt-2">Need to add or remove someone? Send us a message and we’ll set it up.</p>
          </Panel>

          <Panel id="em" title="Email me when…">
            <EmailSwitches prefs={prefs} disabled={readOnly} />
            <p className="p-sub mt-2">These are just for you. If an automatic payment fails, we always email you.</p>
          </Panel>

          <ConnectedAccounts accounts={accounts} />

          <Panel id="bz" title="Your business answers" end={<ButtonLink href="/portal/project" variant="secondary">View or change</ButtonLink>}>
            <p className="p-note">Services, areas you serve and hours: what you told us when we started. Change them any time.</p>
          </Panel>

          <Panel id="sc" title="Sign-in & display">
            <div className="flex flex-col gap-3">
              <SimpleSwitch on={simple} disabled={readOnly} />
              <PasswordForm />
            </div>
          </Panel>
        </div>
      </div>
    </>
  );
}
