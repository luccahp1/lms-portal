import { requireClient } from "@/lib/auth/session";
import { getAgency } from "@/lib/data/clients";
import { countUnreadMessages, listMessages } from "@/lib/data/messages";
import { PageHeader } from "@/components/ui";
import { MessagesSeen } from "@/components/features/MessagesSeen";
import { MessageThread } from "@/components/features/MessageThread";

export const metadata = { title: "Messages" };

export default async function MessagesPage() {
  const viewer = await requireClient();
  const [agency, messages, unread] = await Promise.all([getAgency(viewer), listMessages(viewer), countUnreadMessages(viewer)]);
  return (
    <>
      <PageHeader title="Messages" subtitle={`Talk to your team at ${agency.name}.`} />
      {!viewer.previewBy && <MessagesSeen unread={unread} />}
      <MessageThread messages={messages} viewerId={viewer.userId} />
    </>
  );
}
