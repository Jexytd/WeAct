import type { Metadata } from "next";
import { requireProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import {
  NOTIFICATION_PAGE_SIZE,
  fetchNotifications,
  fetchUnreadNotificationCount,
} from "@/lib/notifications.server";
import { NotificationsPage } from "@/components/weact/notifications/notifications-page";

export const metadata: Metadata = {
  title: "Notifikasi",
};

export default async function NotificationsRoute() {
  await requireProfile();
  const supabase = await createClient();

  const [rows, unreadCount] = await Promise.all([
    fetchNotifications(supabase, { limit: NOTIFICATION_PAGE_SIZE + 1 }),
    fetchUnreadNotificationCount(supabase),
  ]);

  return (
    <NotificationsPage
      initialItems={rows.slice(0, NOTIFICATION_PAGE_SIZE)}
      initialHasMore={rows.length > NOTIFICATION_PAGE_SIZE}
      initialUnreadCount={unreadCount}
    />
  );
}
