import { requireClient } from "@/lib/auth/session";
import { getSimpleView } from "@/lib/data/profile";
import { HomeFull } from "./HomeFull";
import { HomeSimple } from "./HomeSimple";

export default async function PortalHome() {
  const viewer = await requireClient();
  return (await getSimpleView(viewer)) ? <HomeSimple viewer={viewer} /> : <HomeFull viewer={viewer} />;
}
