"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Bell, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { EmptyState } from "@/components/weact/empty-state";
import { NotificationListItem } from "@/components/weact/notifications/notification-list-item";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  deleteNotification,
  loadNotifications,
  setNotificationRead,
} from "@/app/(_authenticated)/notifications/actions";
import {
  emitNotificationEvent,
  onNotificationEvent,
} from "@/lib/notification-events";
import {
  groupNotifications,
  NOTIFICATION_LABELS,
  NOTIFICATION_TYPES,
  notificationHref,
  type NotificationItem,
  type NotificationReadFilter,
  type NotificationType,
} from "@/lib/notifications";

type TypeFilter = NotificationType | "all";

export function NotificationsPage({
  initialItems,
  initialHasMore,
  initialUnreadCount,
}: {
  initialItems: NotificationItem[];
  initialHasMore: boolean;
  initialUnreadCount: number;
}) {
  const router = useRouter();
  const [items, setItems] = useState(initialItems);
  const [hasMore, setHasMore] = useState(initialHasMore);
  const [unreadCount, setUnreadCount] = useState(initialUnreadCount);
  const [filter, setFilter] = useState<NotificationReadFilter>("all");
  const [type, setType] = useState<TypeFilter>("all");
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const requestId = useRef(0);

  useEffect(
    () =>
      onNotificationEvent((detail) => {
        if (detail.source !== "bell") return;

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
        }
      }),
    [],
  );

  async function reload(nextFilter: NotificationReadFilter, nextType: TypeFilter) {
    const id = ++requestId.current;
    setLoading(true);

    const result = await loadNotifications({
      filter: nextFilter,
      type: nextType === "all" ? null : nextType,
      offset: 0,
    });

    if (id !== requestId.current) return;

    setLoading(false);

    if (!result.ok) {
      toast.error(result.error);
      return;
    }

    setItems(result.items);
    setHasMore(result.hasMore);
  }

  function changeFilter(value: string) {
    const next = value as NotificationReadFilter;
    setFilter(next);
    void reload(next, type);
  }

  function changeType(value: string) {
    const next = value as TypeFilter;
    setType(next);
    void reload(filter, next);
  }

  async function loadMore() {
    if (loadingMore || !hasMore) return;

    const id = requestId.current;
    setLoadingMore(true);
    const result = await loadNotifications({
      filter,
      type: type === "all" ? null : type,
      offset: items.length,
    });

    if (id !== requestId.current) {
      setLoadingMore(false);
      return;
    }

    setLoadingMore(false);

    if (!result.ok) {
      toast.error(result.error);
      return;
    }

    setItems((current) => {
      const known = new Set(current.map((item) => item.id));
      return [...current, ...result.items.filter((item) => !known.has(item.id))];
    });
    setHasMore(result.hasMore);
  }

  function updateRead(id: string, readAt: string | null) {
    setItems((current) =>
      current.map((item) =>
        item.id === id ? { ...item, read_at: readAt } : item,
      ),
    );
  }

  function handleSelect(item: NotificationItem) {
    if (item.read_at === null) {
      const optimistic = new Date().toISOString();

      updateRead(item.id, optimistic);
      setUnreadCount((count) => Math.max(0, count - 1));
      emitNotificationEvent({
        kind: "read",
        id: item.id,
        read_at: optimistic,
        was_unread: true,
        source: "page",
      });

      void setNotificationRead(item.id, true).then((result) => {
        if (result.ok) {
          if (result.read_at) updateRead(item.id, result.read_at);
          return;
        }

        updateRead(item.id, null);
        setUnreadCount((count) => count + 1);
        emitNotificationEvent({
          kind: "read",
          id: item.id,
          read_at: null,
          was_unread: false,
          source: "page",
        });
        toast.error(result.error);
      });
    }

    router.push(notificationHref(item));
  }

  function handleToggleRead(item: NotificationItem, read: boolean) {
    const optimistic = read ? new Date().toISOString() : null;

    updateRead(item.id, optimistic);
    setUnreadCount((count) =>
      read ? Math.max(0, count - 1) : count + 1,
    );
    emitNotificationEvent({
      kind: "read",
      id: item.id,
      read_at: optimistic,
      was_unread: item.read_at === null,
      source: "page",
    });

    void setNotificationRead(item.id, read).then((result) => {
      if (result.ok) {
        if (result.read_at !== optimistic) {
          updateRead(item.id, result.read_at);
        }
        return;
      }

      updateRead(item.id, item.read_at);
      setUnreadCount((count) =>
        read ? count + 1 : Math.max(0, count - 1),
      );
      emitNotificationEvent({
        kind: "read",
        id: item.id,
        read_at: item.read_at,
        was_unread: !read,
        source: "page",
      });
      toast.error(result.error);
    });
  }

  function handleDelete(item: NotificationItem) {
    const wasUnread = item.read_at === null;
    const previousItems = items;
    const previousCount = unreadCount;

    setItems((current) => current.filter((entry) => entry.id !== item.id));
    if (wasUnread) {
      setUnreadCount((count) => Math.max(0, count - 1));
    }

    void deleteNotification(item.id).then((result) => {
      if (result.ok) {
        emitNotificationEvent({
          kind: "deleted",
          id: item.id,
          was_unread: wasUnread,
          source: "page",
        });
        return;
      }

      setItems(previousItems);
      setUnreadCount(previousCount);
      toast.error(result.error);
    });
  }

  const groups = groupNotifications(items);

  return (
    <div className="space-y-5">
      <header className="rule-double pb-4">
        <h1 className="text-2xl font-semibold text-foreground">Notifikasi</h1>
      </header>

      <div className="flex flex-wrap items-end justify-between gap-3">
        <Tabs value={filter} onValueChange={changeFilter}>
          <TabsList variant="line" className="h-auto gap-4 p-0">
            <TabsTrigger
              value="all"
              className="flex-none px-0 pb-2 text-[13px]"
            >
              Semua
            </TabsTrigger>
            <TabsTrigger
              value="unread"
              className="flex-none px-0 pb-2 text-[13px]"
            >
              Belum dibaca
            </TabsTrigger>
          </TabsList>
        </Tabs>

        <Select value={type} onValueChange={changeType}>
          <SelectTrigger size="sm" className="w-[10.5rem]" aria-label="Jenis notifikasi">
            <SelectValue>
              {type === "all" ? "Semua jenis" : NOTIFICATION_LABELS[type]}
            </SelectValue>
          </SelectTrigger>
          <SelectContent align="end">
            <SelectItem value="all">Semua jenis</SelectItem>
            {NOTIFICATION_TYPES.map((value) => (
              <SelectItem key={value} value={value}>
                {NOTIFICATION_LABELS[value]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {loading ? (
        <div className="flex items-center justify-center rounded-lg border border-border bg-card px-6 py-16 text-sm text-muted-foreground">
          <Loader2
            className="mr-2 size-4 animate-spin"
            aria-hidden="true"
          />
          Memuat notifikasi...
        </div>
      ) : items.length === 0 ? (
        <EmptyState
          icon={<Bell className="size-8" aria-hidden="true" />}
          title="Belum ada notifikasi."
        />
      ) : (
        <div className="space-y-6">
          {groups.map((group) => (
            <section key={group.key} aria-labelledby={`grup-${group.key}`}>
              <h2
                id={`grup-${group.key}`}
                className="mb-2 text-xs font-medium text-muted-foreground"
              >
                {group.label}
              </h2>
              <div className="divide-y divide-border/70 overflow-hidden rounded-lg border border-border bg-card">
                {group.items.map((item) => (
                  <NotificationListItem
                    key={item.id}
                    item={item}
                    onSelect={() => handleSelect(item)}
                    onToggleRead={(read) => handleToggleRead(item, read)}
                    onDelete={() => handleDelete(item)}
                  />
                ))}
              </div>
            </section>
          ))}

          {hasMore ? (
            <div className="flex justify-center">
              <Button
                type="button"
                variant="outline"
                onClick={() => void loadMore()}
                disabled={loadingMore}
              >
                {loadingMore ? (
                  <>
                    <Loader2
                      className="size-4 animate-spin"
                      aria-hidden="true"
                    />
                    Memuat...
                  </>
                ) : (
                  "Muat lebih banyak"
                )}
              </Button>
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}
