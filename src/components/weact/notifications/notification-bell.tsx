"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Bell } from "lucide-react";
import { toast } from "sonner";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { NotificationPanel } from "@/components/weact/notifications/notification-panel";
import { createClient } from "@/lib/supabase/client";
import {
  notificationBadge,
  notificationHref,
  type NotificationItem,
  type NotificationType,
} from "@/lib/notifications";
import {
  emitNotificationEvent,
  onNotificationEvent,
} from "@/lib/notification-events";
import {
  loadNotificationBell,
  markAllNotificationsRead,
  setNotificationRead,
} from "@/app/(_authenticated)/notifications/actions";
import { useMediaQuery } from "@/lib/use-media-query";
import { cn } from "@/lib/utils";

type RealtimeNotificationRow = {
  id: string;
  type: NotificationType;
  task_id: string | null;
  comment_id: string | null;
  project_id: string | null;
  milestone_id: string | null;
  approval_request_id: string | null;
  approval_step_id: string | null;
  letter_id: string | null;
  disposition_id: string | null;
  actor_id: string | null;
  title: string;
  body: string;
  read_at: string | null;
  created_at: string;
};

function BellButton({
  unreadCount,
  tone,
  ...props
}: {
  unreadCount: number;
  tone: "sidebar" | "header";
} & React.ComponentProps<"button">) {
  const badge = notificationBadge(unreadCount);

  return (
    <button
      type="button"
      aria-label={
        unreadCount > 0
          ? `Notifikasi, ${unreadCount} belum dibaca`
          : "Notifikasi"
      }
      className={cn(
        "relative inline-flex size-10 shrink-0 items-center justify-center rounded-md transition-colors focus-visible:outline-2 focus-visible:outline-offset-2",
        tone === "sidebar"
          ? "text-sidebar-foreground/80 hover:bg-sidebar-accent/60 hover:text-sidebar-foreground focus-visible:outline-sidebar-ring"
          : "text-foreground hover:bg-muted focus-visible:outline-ring",
      )}
      {...props}
    >
      <Bell className="size-5" aria-hidden="true" />
      {unreadCount > 0 ? (
        <span
          className="absolute -top-0.5 -right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] leading-none font-semibold text-white"
          aria-hidden="true"
        >
          {badge}
        </span>
      ) : null}
    </button>
  );
}

export function NotificationBell({
  userId,
  initialItems,
  initialUnreadCount,
  tone = "header",
}: {
  userId: string;
  initialItems: NotificationItem[];
  initialUnreadCount: number;
  tone?: "sidebar" | "header";
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState(initialItems);
  const [unreadCount, setUnreadCount] = useState(initialUnreadCount);
  const knownIds = useRef(new Set(initialItems.map((item) => item.id)));
  const changedSinceMount = useRef(false);
  const sheet = useMediaQuery("(max-width: 639px)");

  useEffect(() => {
    let cancelled = false;

    void loadNotificationBell().then((result) => {
      if (cancelled || !result.ok || changedSinceMount.current) return;
      setItems(result.items);
      setUnreadCount(result.unreadCount);
      knownIds.current = new Set(result.items.map((item) => item.id));
    });

    return () => {
      cancelled = true;
    };
  }, [userId]);

  useEffect(() => {
    const supabase = createClient();
    let cancelled = false;
    let channel: ReturnType<typeof supabase.channel> | null = null;

    async function subscribe() {
      // Realtime captures the token when the channel joins, so make sure the
      // browser client has hydrated its session from cookies first.
      await supabase.auth.getSession();
      await supabase.realtime.setAuth();
      if (cancelled) return;

      channel = supabase
        .channel(
          `notifications-${userId}-${Math.random().toString(36).slice(2, 10)}`,
        )
        .on(
          "postgres_changes",
          {
            event: "INSERT",
            schema: "public",
            table: "notifications",
            filter: `user_id=eq.${userId}`,
          },
          (payload) => {
            const row = payload.new as RealtimeNotificationRow;

            if (knownIds.current.has(row.id)) return;
            knownIds.current.add(row.id);
            changedSinceMount.current = true;

            const item: NotificationItem = {
              id: row.id,
              type: row.type,
              task_id: row.task_id,
              comment_id: row.comment_id,
              project_id: row.project_id,
              milestone_id: row.milestone_id,
              approval_request_id: row.approval_request_id,
              approval_step_id: row.approval_step_id,
              letter_id: row.letter_id,
              disposition_id: row.disposition_id,
              actor_id: row.actor_id,
              title: row.title,
              body: row.body,
              read_at: row.read_at,
              created_at: row.created_at,
              actor: null,
            };

            setItems((current) =>
              [item, ...current.filter((entry) => entry.id !== item.id)].slice(
                0,
                12,
              ),
            );
            setUnreadCount((count) => count + 1);

            toast(item.title, {
              position: "bottom-right",
              duration: 4000,
              closeButton: false,
            });

            if (row.actor_id) {
              void supabase
                .from("profiles")
                .select("id, full_name")
                .eq("id", row.actor_id)
                .maybeSingle()
                .then(({ data }) => {
                  if (!data) return;
                  setItems((current) =>
                    current.map((entry) =>
                      entry.id === item.id
                        ? {
                            ...entry,
                            actor: {
                              id: data.id,
                              full_name: data.full_name,
                            },
                          }
                        : entry,
                    ),
                  );
                });
            }
          },
        )
        .subscribe();
    }

    void subscribe();

    return () => {
      cancelled = true;
      if (channel) void supabase.removeChannel(channel);
    };
  }, [userId]);

  useEffect(
    () =>
      onNotificationEvent((detail) => {
        if (detail.source !== "page") return;
        changedSinceMount.current = true;

        if (detail.kind === "read") {
          setItems((current) =>
            current.map((item) =>
              item.id === detail.id
                ? { ...item, read_at: detail.read_at }
                : item,
            ),
          );

          if (detail.read_at !== null && detail.was_unread) {
            setUnreadCount((count) => Math.max(0, count - 1));
          } else if (detail.read_at === null && !detail.was_unread) {
            setUnreadCount((count) => count + 1);
          }
        } else if (detail.kind === "all-read") {
          setItems((current) =>
            current.map((item) =>
              item.read_at ? item : { ...item, read_at: detail.read_at },
            ),
          );
          setUnreadCount(0);
        } else if (detail.kind === "deleted") {
          setItems((current) =>
            current.filter((item) => item.id !== detail.id),
          );
          if (detail.was_unread) {
            setUnreadCount((count) => Math.max(0, count - 1));
          }
        }
      }),
    [],
  );

  function handleSelect(item: NotificationItem) {
    changedSinceMount.current = true;
    setOpen(false);

    if (item.read_at === null) {
      const optimistic = new Date().toISOString();

      setItems((current) =>
        current.map((entry) =>
          entry.id === item.id ? { ...entry, read_at: optimistic } : entry,
        ),
      );
      setUnreadCount((count) => Math.max(0, count - 1));
      emitNotificationEvent({
        kind: "read",
        id: item.id,
        read_at: optimistic,
        was_unread: true,
        source: "bell",
      });

      void setNotificationRead(item.id, true).then((result) => {
        if (result.ok) {
          if (result.read_at) {
            setItems((current) =>
              current.map((entry) =>
                entry.id === item.id
                  ? { ...entry, read_at: result.read_at }
                  : entry,
              ),
            );
          }
          return;
        }

        setItems((current) =>
          current.map((entry) =>
            entry.id === item.id ? { ...entry, read_at: null } : entry,
          ),
        );
        setUnreadCount((count) => count + 1);
        emitNotificationEvent({
          kind: "read",
          id: item.id,
          read_at: null,
          was_unread: false,
          source: "bell",
        });
        toast.error(result.error);
      });
    }

    router.push(notificationHref(item));
  }

  async function handleMarkAll() {
    if (unreadCount === 0) return;

    changedSinceMount.current = true;
    const previousItems = items;
    const previousCount = unreadCount;
    const readAt = new Date().toISOString();

    setItems((current) =>
      current.map((item) =>
        item.read_at ? item : { ...item, read_at: readAt },
      ),
    );
    setUnreadCount(0);
    emitNotificationEvent({
      kind: "all-read",
      read_at: readAt,
      source: "bell",
    });

    const result = await markAllNotificationsRead();

    if (!result.ok) {
      setItems(previousItems);
      setUnreadCount(previousCount);

      // The page may have already applied the all-read event, so restore the
      // notifications that were unread before the request.
      for (const entry of previousItems) {
        if (entry.read_at !== null) continue;
        emitNotificationEvent({
          kind: "read",
          id: entry.id,
          read_at: null,
          was_unread: false,
          source: "bell",
        });
      }

      toast.error(result.error);
    }
  }

  const button = (
    <BellButton
      unreadCount={unreadCount}
      tone={tone}
      onClick={sheet ? () => setOpen((value) => !value) : undefined}
    />
  );

  if (sheet) {
    return (
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetTrigger asChild>{button}</SheetTrigger>
        <SheetContent
          side="bottom"
          className="h-[85svh] max-h-[85svh] gap-0 p-0"
        >
          <SheetTitle className="sr-only">Panel notifikasi</SheetTitle>
          <SheetDescription className="sr-only">
            Daftar notifikasi terbaru Anda.
          </SheetDescription>
          <NotificationPanel
            sheet
            items={items}
            unreadCount={unreadCount}
            onSelect={handleSelect}
            onMarkAll={() => void handleMarkAll()}
            onClose={() => setOpen(false)}
          />
        </SheetContent>
      </Sheet>
    );
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>{button}</PopoverTrigger>
      <PopoverContent
        align={tone === "sidebar" ? "start" : "end"}
        side="bottom"
        sideOffset={8}
        className="w-[380px] max-w-[calc(100vw-2rem)] gap-0 p-0"
      >
        <NotificationPanel
          items={items}
          unreadCount={unreadCount}
          onSelect={handleSelect}
          onMarkAll={() => void handleMarkAll()}
          onClose={() => setOpen(false)}
        />
      </PopoverContent>
    </Popover>
  );
}
