import { cn } from "@/lib/utils";
import { PRIORITY_LABELS, type TaskPriority } from "@/lib/roles";

const PRIORITY_STYLES: Record<TaskPriority, string> = {
  low: "text-muted-foreground",
  normal: "text-foreground",
  high: "text-status-hold-foreground",
  urgent: "text-destructive",
};

export function PriorityLabel({
  priority,
  className,
}: {
  priority: TaskPriority;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "text-xs whitespace-nowrap",
        priority === "normal" || priority === "high" || priority === "urgent"
          ? "font-semibold"
          : "font-medium",
        PRIORITY_STYLES[priority],
        className,
      )}
    >
      {PRIORITY_LABELS[priority]}
    </span>
  );
}
