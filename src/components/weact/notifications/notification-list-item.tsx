"use client";

import {
  CalendarClock,
  Check,
  Circle,
  Clock,
  MoreHorizontal,
  Trash2,
  TriangleAlert,
} from "lucide-react";
import { InitialAvatar } from "@/components/weact/initial-avatar";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { formatDateTime, formatRelative } from "@/lib/format";
import {
  isDeadlineNotification,
  type NotificationItem,
} from "@/lib/notifications";
import { cn } from "@/lib/utils";

function DeadlineIcon({ type }: { type: NotificationItem["type"] }) {
  const Icon =
    type === "overdue"
      ? TriangleAlert
      : type === "due_today"
        ? CalendarClock
        : Clock;

  return (
    <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground">
      <Icon className="size-4" aria-hidden="true" />
    </span>
  );
}

export function NotificationListItem({
  item,
  onSelect,
  onToggleRead,
  onDelete,
}: {
  item: NotificationItem;
  onSelect: () => void;
  onToggleRead?: (read: boolean) => void;
  onDelete?: () => void;
}) {
  const unread = item.read_at === null;
  const hasMenu = Boolean(onToggleRead || onDelete);

  return (
    <div
      className={cn(
        "group relative flex min-h-16 items-start gap-3 px-4 py-3 transition-colors",
        unread ? "bg-secondary hover:bg-secondary/75" : "hover:bg-muted/50",
      )}
    >
      <button
        type="button"
        onClick={onSelect}
        aria-label={`${item.title} — ${unread ? "belum dibaca" : "sudah dibaca"}`}
        className="flex min-w-0 flex-1 items-start gap-3 rounded-sm text-left outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
      >
        {isDeadlineNotification(item.type) ? (
          <DeadlineIcon type={item.type} />
        ) : (
          <InitialAvatar
            name={item.actor?.full_name ?? "WeAct"}
            className="size-8 rounded-md text-xs"
          />
        )}

        <span className="min-w-0 flex-1">
          <span className="flex items-start gap-2">
            <span className="min-w-0 flex-1 text-[13px] leading-snug font-semibold text-foreground">
              {item.title}
            </span>
            {unread ? (
              <span
                className="mt-1 size-2 shrink-0 rounded-full bg-primary"
                aria-hidden="true"
              />
            ) : null}
          </span>
          <span className="mt-0.5 line-clamp-2 text-[13px] leading-snug text-muted-foreground">
            {item.body}
          </span>
          <span
            className="mt-1 block text-xs text-muted-foreground"
            title={formatDateTime(item.created_at)}
            suppressHydrationWarning
          >
            {formatRelative(item.created_at)}
          </span>
        </span>
      </button>

      {hasMenu ? (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="size-8 shrink-0 text-muted-foreground"
              aria-label={`Aksi untuk notifikasi ${item.title}`}
            >
              <MoreHorizontal className="size-4" aria-hidden="true" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-48">
            {onToggleRead ? (
              <DropdownMenuItem onSelect={() => onToggleRead(unread)}>
                {unread ? (
                  <Check aria-hidden="true" />
                ) : (
                  <Circle aria-hidden="true" />
                )}
                {unread ? "Tandai dibaca" : "Tandai belum dibaca"}
              </DropdownMenuItem>
            ) : null}
            {onToggleRead && onDelete ? <DropdownMenuSeparator /> : null}
            {onDelete ? (
              <DropdownMenuItem
                variant="destructive"
                onSelect={() => onDelete()}
              >
                <Trash2 aria-hidden="true" />
                Hapus
              </DropdownMenuItem>
            ) : null}
          </DropdownMenuContent>
        </DropdownMenu>
      ) : null}
    </div>
  );
}
