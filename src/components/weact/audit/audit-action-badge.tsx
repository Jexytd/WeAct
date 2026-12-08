import {
  Download,
  FileDown,
  KeyRound,
  LogIn,
  LogOut,
  Pencil,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  auditActionLabel,
  auditActionTone,
  type AuditAction,
} from "@/lib/audit";

const ACTION_ICONS: Record<AuditAction, LucideIcon> = {
  create: Plus,
  update: Pencil,
  delete: Trash2,
  role_change: ShieldAlert,
  login: LogIn,
  login_failed: ShieldAlert,
  logout: LogOut,
  file_access: FileDown,
  export: Download,
  integrity_check: ShieldCheck,
  access_request: KeyRound,
};

const TONE_STYLES = {
  success: "bg-status-done text-status-done-foreground",
  info: "bg-status-progress text-status-progress-foreground",
  destructive: "bg-status-overdue text-status-overdue-foreground",
  warning: "bg-status-hold text-status-hold-foreground",
  neutral: "bg-muted text-muted-foreground",
} as const;

export function AuditActionBadge({
  action,
  className,
}: {
  action: string;
  className?: string;
}) {
  const Icon = ACTION_ICONS[action as AuditAction] ?? ShieldCheck;

  return (
    <span
      className={cn(
        "inline-flex h-6 items-center gap-1.5 rounded-md px-2 text-xs font-medium whitespace-nowrap",
        TONE_STYLES[auditActionTone(action)],
        className,
      )}
    >
      <Icon className="size-4 shrink-0" aria-hidden="true" />
      {auditActionLabel(action)}
    </span>
  );
}
