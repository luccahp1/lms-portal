import { Panel, Tag } from "@/components/portal";

export type ConnectedAccount = { name: string; detail: string; connected: boolean };

/**
 * Settings > Connected accounts: Google Search Console and Business Profile. Nothing fills it yet
 * (ROADMAP.md), so it stays hidden until there is an account to show.
 */
export function ConnectedAccounts({ accounts }: { accounts: ConnectedAccount[] }) {
  if (accounts.length === 0) return null;
  return (
    <Panel id="ca" title="Connected accounts" sub="Access you’ve given us, so your results come straight from Google.">
      <ul className="p-list">
        {accounts.map((a) => (
          <li key={a.name}>
            <span className="p-list__m">
              <b>{a.name}</b>
              <small>{a.detail}</small>
            </span>
            <Tag tone={a.connected ? "good" : "mute"}>{a.connected ? "Connected" : "Not connected"}</Tag>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
