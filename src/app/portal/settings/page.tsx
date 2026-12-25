import { requireClient } from "@/lib/auth/session";
import { getClient } from "@/lib/data/clients";
import { ButtonLink, Card, PageHeader } from "@/components/ui";

export const metadata = { title: "Settings" };

export default async function SettingsPage() {
  const viewer = await requireClient();
  const client = await getClient(viewer);
  return (
    <>
      <PageHeader title="Settings" subtitle={`${client.name}, signed in as ${viewer.name}.`} />
      <Card>
        <h2 className="p-h2">Your business answers</h2>
        <p className="text-ink-2">Services, areas you serve and hours: what you told us when we started. Change them any time.</p>
        <ButtonLink href="/portal/project" variant="secondary" className="self-start">
          View or change
        </ButtonLink>
      </Card>
    </>
  );
}
