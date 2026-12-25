import type { PlannedStatus } from "@/lib/data/planned";
import type { TagTone } from "@/components/portal";

export const PLANNED_LABEL: Record<PlannedStatus, { label: string; tone: TagTone }> = {
  in_progress: { label: "In progress", tone: "amber" },
  scheduled: { label: "Scheduled", tone: "jay" },
  waiting_client: { label: "Waiting on you", tone: "coral" },
};
