import { cn } from "@/lib/utils";
import {
  PROJECT_STATUS_LABELS,
  type MilestoneStatus,
  type ProjectStatus,
} from "@/lib/projects";

const PROJECT_STATUS_STYLES: Record<ProjectStatus, string> = {
  planning: "bg-status-todo text-status-todo-foreground",
  active: "bg-status-progress text-status-progress-foreground",
  on_hold: "bg-status-hold text-status-hold-foreground",
  completed: "bg-status-done text-status-done-foreground",
  cancelled: "bg-status-overdue text-status-overdue-foreground",
};

export function ProjectStatusBadge({
  status,
  className,
}: {
  status: ProjectStatus;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium whitespace-nowrap",
        PROJECT_STATUS_STYLES[status],
        className,
      )}
    >
      {PROJECT_STATUS_LABELS[status]}
    </span>
  );
}

export function MilestoneStatusBadge({
  status,
  overdue = false,
}: {
  status: MilestoneStatus;
  overdue?: boolean;
}) {
  if (overdue) {
    return (
      <span className="inline-flex items-center rounded-md bg-status-overdue px-2 py-0.5 text-xs font-medium whitespace-nowrap text-status-overdue-foreground">
        Melewati jadwal
      </span>
    );
  }

  return (
    <span
      className={cn(
        "inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium whitespace-nowrap",
        status === "done"
          ? "bg-status-done text-status-done-foreground"
          : "bg-status-progress text-status-progress-foreground",
      )}
    >
      {status === "done" ? "Selesai" : "Berjalan"}
    </span>
  );
}
