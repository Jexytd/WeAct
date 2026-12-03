import { cn } from "@/lib/utils";
import { STATUS_LABELS, type TaskStatus } from "@/lib/roles";

const STATUS_STYLES: Record<TaskStatus, string> = {
  todo: "bg-status-todo text-status-todo-foreground",
  in_progress: "bg-status-progress text-status-progress-foreground",
  on_hold: "bg-status-hold text-status-hold-foreground",
  completed: "bg-status-done text-status-done-foreground",
};

export function StatusBadge({
  status,
  overdue = false,
  className,
}: {
  status: TaskStatus;
  overdue?: boolean;
  className?: string;
}) {
  const style = overdue
    ? "bg-status-overdue text-status-overdue-foreground"
    : STATUS_STYLES[status];

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-[4px] px-2 py-0.5 text-xs font-medium whitespace-nowrap",
        style,
        className,
      )}
    >
      {overdue ? "Terlambat" : STATUS_LABELS[status]}
    </span>
  );
}
