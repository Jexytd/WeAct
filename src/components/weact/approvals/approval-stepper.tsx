import {
  Check,
  Circle,
  RotateCcw,
  SkipForward,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  APPROVER_TYPE_LABELS,
  type ApprovalStepItem,
  type ApprovalStepStatus,
} from "@/lib/approvals";
import { formatDateTime } from "@/lib/format";
import { ApprovalStepStatusBadge } from "@/components/weact/approvals/approval-status-badge";

const STEP_ICON_STYLES: Record<ApprovalStepStatus, string> = {
  waiting: "border-border bg-card text-muted-foreground",
  pending: "border-primary bg-primary text-primary-foreground",
  approved: "border-status-done bg-status-done text-status-done-foreground",
  rejected:
    "border-status-overdue bg-status-overdue text-status-overdue-foreground",
  revision: "border-status-hold bg-status-hold text-status-hold-foreground",
  skipped: "border-border bg-muted text-muted-foreground",
  cancelled: "border-border bg-muted text-muted-foreground",
};

function StepIcon({ status }: { status: ApprovalStepStatus }) {
  if (status === "approved") return <Check className="size-3.5" aria-hidden="true" />;
  if (status === "rejected") return <X className="size-3.5" aria-hidden="true" />;
  if (status === "revision")
    return <RotateCcw className="size-3.5" aria-hidden="true" />;
  if (status === "skipped")
    return <SkipForward className="size-3.5" aria-hidden="true" />;
  return <Circle className="size-2 fill-current" aria-hidden="true" />;
}

export function ApprovalStepper({
  steps,
  emptyMessage = "Alur ini belum memiliki tahap.",
}: {
  steps: ApprovalStepItem[];
  emptyMessage?: string;
}) {
  if (steps.length === 0) {
    return (
      <p className="px-4 py-5 text-sm text-muted-foreground">{emptyMessage}</p>
    );
  }

  return (
    <ol className="px-4 py-4">
      {steps.map((step, index) => {
        const last = index === steps.length - 1;
        const active = step.status === "pending";

        return (
          <li
            key={step.id}
            aria-current={active ? "step" : undefined}
            className="relative flex gap-3 pb-5 last:pb-0"
          >
            {!last ? (
              <span
                aria-hidden="true"
                className="absolute top-7 bottom-0 left-3.5 w-px bg-border"
              />
            ) : null}

            <span
              className={cn(
                "relative z-10 flex size-7 shrink-0 items-center justify-center rounded-full border",
                STEP_ICON_STYLES[step.status],
              )}
            >
              <StepIcon status={step.status} />
            </span>

            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
                <div className="min-w-0">
                  <p className="text-xs text-muted-foreground tnum">
                    Tahap {step.step_order}
                  </p>
                  <h3 className="text-sm leading-snug font-medium break-words text-foreground">
                    {step.name}
                  </h3>
                </div>
                <ApprovalStepStatusBadge status={step.status} />
              </div>

              <div className="mt-1.5">
                <p className="text-sm text-foreground">
                  {step.approver_name ?? "Pengguna"}
                </p>
                <p className="text-xs text-muted-foreground">
                  {[
                    APPROVER_TYPE_LABELS[step.approver_type],
                    step.approver_position,
                    step.approver_unit_name,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              </div>

              <p className="mt-1 text-xs text-muted-foreground tnum">
                {step.decided_at
                  ? `Diputuskan ${formatDateTime(step.decided_at)}`
                  : step.activated_at
                    ? `Diaktifkan ${formatDateTime(step.activated_at)}`
                    : "Belum diaktifkan"}
              </p>

              {step.note ? (
                <p className="mt-2 rounded-md border border-border bg-muted/40 px-2.5 py-1.5 text-xs whitespace-pre-line text-foreground">
                  {step.note}
                </p>
              ) : null}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
