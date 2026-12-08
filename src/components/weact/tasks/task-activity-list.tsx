"use client";

import {
  CalendarDays,
  CircleDot,
  Flag,
  FolderMinus,
  FolderPlus,
  UserRound,
  type LucideIcon,
} from "lucide-react";
import { formatDateTime, formatLongDate, formatRelative } from "@/lib/format";
import { PRIORITY_LABELS, STATUS_LABELS } from "@/lib/roles";
import type { TaskActivityItem } from "@/lib/task-comments";
import {
  activitySentence,
  type TaskActivityType,
} from "@/lib/task-comment-text";

const ACTIVITY_ICONS: Record<TaskActivityType, LucideIcon> = {
  status: CircleDot,
  assignee: UserRound,
  due_date: CalendarDays,
  priority: Flag,
  folder_link: FolderPlus,
  folder_create_link: FolderPlus,
  folder_unlink: FolderMinus,
};

const COPY = {
  statusLabels: STATUS_LABELS as Record<string, string>,
  priorityLabels: PRIORITY_LABELS as Record<string, string>,
  formatDate: formatLongDate,
};

export function TaskActivityList({ items }: { items: TaskActivityItem[] }) {
  if (items.length === 0) {
    return (
      <p className="px-4 py-8 text-center text-sm text-muted-foreground">
        Belum ada aktivitas.
      </p>
    );
  }

  return (
    <ol className="space-y-3 px-4 py-4">
      {items.map((item) => {
        const Icon = ACTIVITY_ICONS[item.type] ?? CircleDot;

        return (
          <li key={item.id} className="flex items-start gap-2.5">
            <Icon
              className="mt-0.5 size-4 shrink-0 text-muted-foreground"
              aria-hidden="true"
            />
            <div className="min-w-0">
              <p className="text-[13px] leading-relaxed text-foreground">
                <span className="font-medium">
                  {item.actor?.full_name ?? "Sistem"}
                </span>{" "}
                {activitySentence(item.type, item.old_value, item.new_value, COPY)}
              </p>
              <p
                className="mt-0.5 text-xs text-muted-foreground"
                title={formatDateTime(item.created_at)}
                suppressHydrationWarning
              >
                {formatRelative(item.created_at)}
              </p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
