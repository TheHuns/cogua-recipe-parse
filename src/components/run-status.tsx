import type { RunViewStatus } from "@/client/run-view";
import { Tag, type TagTone } from "@/components/ui/tag";

const STATUSES: Record<RunViewStatus, { label: string; tone: TagTone }> = {
  running: { label: "Running", tone: "neutral" },
  done: { label: "Done", tone: "good" },
  needs_review: { label: "Needs a look", tone: "warning" },
  interrupted: { label: "Interrupted", tone: "bad" },
};

export function RunStatus({ status }: { status: RunViewStatus }) {
  const { label, tone } = STATUSES[status];
  return <Tag tone={tone}>{label}</Tag>;
}
