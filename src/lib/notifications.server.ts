import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import {
  NOTIFICATION_TYPES,
  type NotificationItem,
  type NotificationPreferences,
  type NotificationReadFilter,
  type NotificationType,
} from "@/lib/notifications";

type Client = SupabaseClient<Database>;

export const NOTIFICATION_PANEL_LIMIT = 8;
export const NOTIFICATION_PAGE_SIZE = 20;

const NOTIFICATION_SELECT = `id, type, task_id, comment_id, project_id, milestone_id,
  approval_request_id, approval_step_id,
  letter_id, disposition_id, actor_id, title, body, read_at, created_at,
  actor:profiles!notifications_actor_id_fkey(id, full_name)`;

type ActorJoin =
  | { id: string; full_name: string }
  | { id: string; full_name: string }[]
  | null;

type NotificationQueryRow = {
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
  actor: ActorJoin;
};

function firstActor(actor: ActorJoin) {
  if (Array.isArray(actor)) return actor[0] ?? null;
  return actor;
}

export function mapNotificationRow(row: NotificationQueryRow): NotificationItem {
  const actor = firstActor(row.actor);

  return {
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
    actor: actor ? { id: actor.id, full_name: actor.full_name } : null,
  };
}

export async function fetchNotifications(
  supabase: Client,
  options: {
    filter?: NotificationReadFilter;
    type?: NotificationType | null;
    offset?: number;
    limit?: number;
  } = {},
): Promise<NotificationItem[]> {
  const { filter = "all", type = null, offset = 0, limit = NOTIFICATION_PAGE_SIZE } =
    options;

  let query = supabase
    .from("notifications")
    .select(NOTIFICATION_SELECT)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .range(offset, offset + limit - 1);

  if (filter === "unread") {
    query = query.is("read_at", null);
  }

  if (type) {
    query = query.eq("type", type);
  }

  const { data, error } = await query;

  if (error) {
    throw new Error(`fetchNotifications: ${error.message}`);
  }

  return ((data ?? []) as unknown as NotificationQueryRow[]).map(
    mapNotificationRow,
  );
}

export async function fetchUnreadNotificationCount(
  supabase: Client,
): Promise<number> {
  const { count, error } = await supabase
    .from("notifications")
    .select("id", { count: "exact", head: true })
    .is("read_at", null);

  if (error) {
    throw new Error(`fetchUnreadNotificationCount: ${error.message}`);
  }

  return count ?? 0;
}

export async function fetchNotificationBootstrap(supabase: Client): Promise<{
  items: NotificationItem[];
  unreadCount: number;
}> {
  const [items, unreadCount] = await Promise.all([
    fetchNotifications(supabase, { limit: NOTIFICATION_PANEL_LIMIT }),
    fetchUnreadNotificationCount(supabase),
  ]);

  return { items, unreadCount };
}

export function defaultNotificationPreferences(): NotificationPreferences {
  return Object.fromEntries(
    NOTIFICATION_TYPES.map((type) => [type, { in_app: true, email: false }]),
  ) as NotificationPreferences;
}

export async function fetchNotificationPreferences(
  supabase: Client,
): Promise<NotificationPreferences> {
  const preferences = defaultNotificationPreferences();

  const { data, error } = await supabase
    .from("notification_preferences")
    .select("type, in_app, email");

  if (error) {
    throw new Error(`fetchNotificationPreferences: ${error.message}`);
  }

  for (const row of data ?? []) {
    if (row.type in preferences) {
      preferences[row.type] = {
        in_app: row.in_app,
        email: row.email,
      };
    }
  }

  return preferences;
}
