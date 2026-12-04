"use server";

import { z } from "zod";
import { requireProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import {
  NOTIFICATION_TYPES,
  type NotificationItem,
  type NotificationReadFilter,
  type NotificationType,
} from "@/lib/notifications";
import {
  NOTIFICATION_PAGE_SIZE,
  fetchNotificationBootstrap,
  fetchNotifications,
} from "@/lib/notifications.server";

const uuid = z.uuid("Data yang dikirim tidak valid.");

const loadSchema = z.object({
  filter: z.enum(["all", "unread"]).default("all"),
  type: z.enum(NOTIFICATION_TYPES).nullable().default(null),
  offset: z.number().int().min(0).max(100_000).default(0),
});

const readSchema = z.object({
  id: uuid,
  read: z.boolean(),
});

const preferenceSchema = z.object({
  type: z.enum(NOTIFICATION_TYPES),
  channel: z.enum(["in_app", "email"]),
  value: z.boolean(),
});

export type NotificationsLoadResult =
  | {
      ok: true;
      items: NotificationItem[];
      hasMore: boolean;
    }
  | { ok: false; error: string };

export type NotificationActionResult =
  | { ok: true }
  | { ok: false; error: string };

export type NotificationReadResult =
  | { ok: true; read_at: string | null }
  | { ok: false; error: string };

export type NotificationBellResult =
  | { ok: true; items: NotificationItem[]; unreadCount: number }
  | { ok: false; error: string };

export async function loadNotifications(input: {
  filter?: NotificationReadFilter;
  type?: NotificationType | null;
  offset?: number;
}): Promise<NotificationsLoadResult> {
  const parsed = loadSchema.safeParse(input);

  if (!parsed.success) {
    return { ok: false, error: "Filter notifikasi tidak valid." };
  }

  await requireProfile();
  const supabase = await createClient();
  const { filter, type, offset } = parsed.data;

  try {
    const rows = await fetchNotifications(supabase, {
      filter,
      type,
      offset,
      limit: NOTIFICATION_PAGE_SIZE + 1,
    });

    return {
      ok: true,
      items: rows.slice(0, NOTIFICATION_PAGE_SIZE),
      hasMore: rows.length > NOTIFICATION_PAGE_SIZE,
    };
  } catch (error) {
    console.error(
      "loadNotifications: failed",
      error instanceof Error ? error.message : error,
    );
    return { ok: false, error: "Notifikasi belum dapat dimuat. Coba lagi." };
  }
}

export async function loadNotificationBell(): Promise<NotificationBellResult> {
  await requireProfile();
  const supabase = await createClient();

  try {
    const data = await fetchNotificationBootstrap(supabase);
    return { ok: true, ...data };
  } catch (error) {
    console.error(
      "loadNotificationBell: failed",
      error instanceof Error ? error.message : error,
    );
    return { ok: false, error: "Notifikasi belum dapat dimuat." };
  }
}

export async function setNotificationRead(
  id: string,
  read: boolean,
): Promise<NotificationReadResult> {
  const parsed = readSchema.safeParse({ id, read });

  if (!parsed.success) {
    return { ok: false, error: "Notifikasi tidak valid." };
  }

  await requireProfile();
  const supabase = await createClient();
  const readAt = parsed.data.read ? new Date().toISOString() : null;

  const { data, error } = await supabase
    .from("notifications")
    .update({ read_at: readAt })
    .eq("id", parsed.data.id)
    .select("id, read_at")
    .maybeSingle();

  if (error) {
    console.error("setNotificationRead: failed", error.message);
    return { ok: false, error: "Notifikasi gagal diperbarui. Coba lagi." };
  }

  if (!data) {
    return { ok: false, error: "Notifikasi tidak ditemukan." };
  }

  return { ok: true, read_at: data.read_at };
}

export async function markAllNotificationsRead(): Promise<NotificationActionResult> {
  await requireProfile();
  const supabase = await createClient();
  const readAt = new Date().toISOString();

  const { error } = await supabase
    .from("notifications")
    .update({ read_at: readAt })
    .is("read_at", null);

  if (error) {
    console.error("markAllNotificationsRead: failed", error.message);
    return {
      ok: false,
      error: "Notifikasi belum dapat ditandai dibaca. Coba lagi.",
    };
  }

  return { ok: true };
}

export async function deleteNotification(
  id: string,
): Promise<NotificationActionResult> {
  if (!uuid.safeParse(id).success) {
    return { ok: false, error: "Notifikasi tidak valid." };
  }

  await requireProfile();
  const supabase = await createClient();

  const { error } = await supabase.from("notifications").delete().eq("id", id);

  if (error) {
    console.error("deleteNotification: failed", error.message);
    return { ok: false, error: "Notifikasi gagal dihapus. Coba lagi." };
  }

  return { ok: true };
}

export async function updateNotificationPreference(input: {
  type: NotificationType;
  channel: "in_app" | "email";
  value: boolean;
}): Promise<NotificationActionResult> {
  const parsed = preferenceSchema.safeParse(input);

  if (!parsed.success) {
    return { ok: false, error: "Pengaturan notifikasi tidak valid." };
  }

  const profile = await requireProfile();
  const supabase = await createClient();
  const { type, channel, value } = parsed.data;
  const patch = channel === "in_app" ? { in_app: value } : { email: value };

  const { error } = await supabase.from("notification_preferences").upsert(
    {
      user_id: profile.id,
      type,
      ...patch,
    },
    { onConflict: "user_id,type" },
  );

  if (error) {
    console.error("updateNotificationPreference: failed", error.message);
    return {
      ok: false,
      error: "Pengaturan gagal disimpan. Coba lagi.",
    };
  }

  return { ok: true };
}
