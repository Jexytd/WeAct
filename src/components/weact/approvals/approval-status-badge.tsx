import { cn } from "@/lib/utils";
import {
  APPROVAL_STATUS_LABELS,
  APPROVAL_STEP_STATUS_LABELS,
  type ApprovalStatus,
  type ApprovalStepStatus,
} from "@/lib/approvals";

const STATUS_STYLES: Record<ApprovalStatus, string> = {
  draft: "bg-status-todo text-status-todo-foreground",
  pending: "bg-status-progress text-status-progress-foreground",
  revision: "bg-status-hold text-status-hold-foreground",
  approved: "bg-status-done text-status-done-foreground",
  rejected: "bg-status-overdue text-status-overdue-foreground",
  cancelled: "bg-muted text-muted-foreground",
};

const STEP_STATUS_STYLES: Record<ApprovalStepStatus, string> = {
  waiting: "bg-muted text-muted-foreground",
  pending: "bg-status-progress text-status-progress-foreground",
  approved: "bg-status-done text-status-done-foreground",
  rejected: "bg-status-overdue text-status-overdue-foreground",
  revision: "bg-status-hold text-status-hold-foreground",
  skipped: "bg-muted text-muted-foreground",
  cancelled: "bg-muted text-muted-foreground",
};

export function ApprovalStatusBadge({
  status,
  className,
}: {
  status: ApprovalStatus;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-[4px] px-2 py-0.5 text-xs font-medium whitespace-nowrap",
        STATUS_STYLES[status],
        className,
      )}
    >
      {APPROVAL_STATUS_LABELS[status]}
    </span>
  );
}

export function ApprovalStepStatusBadge({
  status,
  className,
}: {
  status: ApprovalStepStatus;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-[4px] px-2 py-0.5 text-[11px] font-medium whitespace-nowrap",
        STEP_STATUS_STYLES[status],
        className,
      )}
    >
      {APPROVAL_STEP_STATUS_LABELS[status]}
    </span>
  );
}
