import { cn } from "@/lib/utils";
import { PRIORITY_LABELS, type TaskPriority } from "@/lib/roles";

const PRIORITY_STYLES: Record<TaskPriority, string> = {
  low: "text-muted-foreground",
  medium: "text-foreground",
  high: "text-[#8a6428]",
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
        priority === "medium" || priority === "high" || priority === "urgent"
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
