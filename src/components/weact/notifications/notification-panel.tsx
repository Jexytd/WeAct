"use client";

import { useState } from "react";
import Link from "next/link";
import { BellOff } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { NotificationListItem } from "@/components/weact/notifications/notification-list-item";
import type { NotificationItem } from "@/lib/notifications";
import { cn } from "@/lib/utils";

type PanelTab = "all" | "unread";

export function NotificationPanel({
  items,
  unreadCount,
  onSelect,
  onMarkAll,
  onClose,
  sheet = false,
}: {
  items: NotificationItem[];
  unreadCount: number;
  onSelect: (item: NotificationItem) => void;
  onMarkAll: () => void;
  onClose: () => void;
  sheet?: boolean;
}) {
  const [tab, setTab] = useState<PanelTab>("all");
  const unreadItems = items.filter((item) => item.read_at === null);
  const visible = tab === "all" ? items : unreadItems;

  return (
    <div
      className={cn(
        "flex min-h-0 flex-col",
        sheet ? "h-full" : "h-[480px] max-h-[calc(100dvh-8rem)]",
      )}
    >
      <div
        className={cn(
          "flex items-center justify-between gap-3 pt-3.5",
          sheet ? "pr-12 pl-4" : "px-4",
        )}
      >
        <h2 className="text-sm font-semibold text-foreground">Notifikasi</h2>
        <button
          type="button"
          onClick={onMarkAll}
          disabled={unreadCount === 0}
          className="text-[13px] font-medium text-primary transition-opacity hover:opacity-80 disabled:pointer-events-none disabled:opacity-45"
        >
          Tandai semua dibaca
        </button>
      </div>

      <Tabs
        value={tab}
        onValueChange={(value) => setTab(value as PanelTab)}
        className="mt-2 min-h-0 flex-1 gap-0"
      >
        <div className="border-b border-border px-4">
          <TabsList variant="line" className="h-auto gap-4 p-0">
            <TabsTrigger
              value="all"
              className="flex-none px-0 pb-2.5 text-[13px]"
            >
              Semua
            </TabsTrigger>
            <TabsTrigger
              value="unread"
              className="flex-none px-0 pb-2.5 text-[13px]"
            >
              Belum dibaca
            </TabsTrigger>
          </TabsList>
        </div>

        {(["all", "unread"] as const).map((value) => (
          <TabsContent
            key={value}
            value={value}
            forceMount
            className="min-h-0 flex-1 overflow-y-auto overscroll-contain data-[state=inactive]:hidden"
          >
            {visible.length === 0 ? (
              <div className="flex flex-col items-center justify-center px-6 py-10 text-center">
                <BellOff
                  className="size-8 text-muted-foreground"
                  aria-hidden="true"
                />
                <p className="mt-2 text-[13px] text-muted-foreground">
                  {tab === "unread"
                    ? "Tidak ada notifikasi belum dibaca."
                    : "Belum ada notifikasi."}
                </p>
              </div>
            ) : (
              <div className="divide-y divide-border/70">
                {visible.map((item) => (
                  <NotificationListItem
                    key={item.id}
                    item={item}
                    onSelect={() => onSelect(item)}
                  />
                ))}
              </div>
            )}
          </TabsContent>
        ))}
      </Tabs>

      <div className="border-t border-border p-2">
        <Link
          href="/notifications"
          onClick={onClose}
          className="flex min-h-10 items-center justify-center rounded-md text-[13px] font-medium text-foreground transition-colors hover:bg-muted"
        >
          Lihat semua notifikasi
        </Link>
      </div>
    </div>
  );
}
