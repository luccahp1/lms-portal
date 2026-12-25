import { requireClient } from "@/lib/auth/session";
import { countUnreadMessages, listMessages } from "@/lib/data/messages";
import { listTeam, teamNames } from "@/lib/data/team";
import { KitHead } from "@/components/kit";
import { MessagesSeen } from "@/components/features/MessagesSeen";
import { MessageThread } from "@/components/features/MessageThread";

export const metadata = { title: "Messages" };

export default async function MessagesPage() {
  const viewer = await requireClient();
  const [team, messages, unread] = await Promise.all([listTeam(viewer), listMessages(viewer), countUnreadMessages(viewer)]);
  return (
    <>
      <KitHead title="Messages" sub={`Talk to ${teamNames(team)}. We usually reply the same day.`} />
      {!viewer.previewBy && <MessagesSeen unread={unread} />}
      <MessageThread messages={messages} viewerId={viewer.userId} />
    </>
  );
}
