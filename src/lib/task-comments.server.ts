import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import {
  TASK_ATTACHMENT_BUCKET,
  type MentionPerson,
  type TaskActivityItem,
  type TaskCommentItem,
} from "@/lib/task-comments";
import type { TaskActivityType } from "@/lib/task-comment-text";

type Client = SupabaseClient<Database>;

function first<T>(value: T | T[] | null | undefined): T | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

type CommentQueryRow = {
  id: string;
  body: string;
  created_at: string;
  edited: boolean;
  author:
    | {
        id: string;
        full_name: string;
        position: { title: string } | { title: string }[] | null;
      }
    | {
        id: string;
        full_name: string;
        position: { title: string } | { title: string }[] | null;
      }[]
    | null;
  mentions:
    | {
        user_id: string;
        user: { id: string; full_name: string } | { id: string; full_name: string }[] | null;
      }[]
    | null;
  attachments:
    | {
        id: string;
        file_path: string;
        file_name: string;
        size: number;
        mime_type: string;
      }[]
    | null;
};

type ActivityQueryRow = {
  id: number;
  type: string;
  old_value: string | null;
  new_value: string | null;
  created_at: string;
  actor:
    | { id: string; full_name: string }
    | { id: string; full_name: string }[]
    | null;
};

export async function fetchTaskComments(
  supabase: Client,
  taskId: string,
): Promise<TaskCommentItem[]> {
  const { data, error } = await supabase
    .from("task_comments")
    .select(
      `id, body, created_at, edited,
       author:profiles!task_comments_author_id_fkey(
         id, full_name,
         position:positions!profiles_position_id_fkey(title)
       ),
       mentions:task_comment_mentions(
         user_id,
         user:profiles!task_comment_mentions_user_id_fkey(id, full_name)
       ),
       attachments:task_comment_attachments(
         id, file_path, file_name, size, mime_type
       )`,
    )
    .eq("task_id", taskId)
    .order("created_at", { ascending: true });

  if (error) {
    throw new Error(`fetchTaskComments: ${error.message}`);
  }

  const rows = (data ?? []) as unknown as CommentQueryRow[];
  const paths = [
    ...new Set(
      rows.flatMap((row) =>
        (row.attachments ?? []).map((attachment) => attachment.file_path),
      ),
    ),
  ];

  const signedByPath = new Map<string, string>();

  if (paths.length > 0) {
    const { data: signed, error: signedError } = await supabase.storage
      .from(TASK_ATTACHMENT_BUCKET)
      .createSignedUrls(paths, 60 * 60);

    if (signedError) {
      console.error(
        "fetchTaskComments: failed to sign attachments",
        signedError.message,
      );
    } else {
      for (const item of signed ?? []) {
        if (item.path && item.signedUrl) {
          signedByPath.set(item.path, item.signedUrl);
        }
      }
    }
  }

  return rows.map((row) => {
    const author = first(row.author);
    const position = author ? first(author.position) : null;

    return {
      id: row.id,
      body: row.body,
      created_at: row.created_at,
      edited: row.edited,
      author: {
        id: author?.id ?? "",
        full_name: author?.full_name ?? "Pengguna tidak dikenal",
        position_title: position?.title ?? null,
      },
      mentions: (row.mentions ?? [])
        .map((mention) => {
          const user = first(mention.user);
          return user
            ? { id: user.id, full_name: user.full_name }
            : null;
        })
        .filter((mention): mention is { id: string; full_name: string } =>
          mention !== null,
        ),
      attachments: (row.attachments ?? [])
        .map((attachment) => {
          const signedUrl = signedByPath.get(attachment.file_path);
          const downloadUrl = signedUrl
            ? `${signedUrl}${signedUrl.includes("?") ? "&" : "?"}download=${encodeURIComponent(attachment.file_name)}`
            : null;

          return {
            id: attachment.id,
            file_name: attachment.file_name,
            size: Number(attachment.size),
            mime_type: attachment.mime_type,
            url: downloadUrl,
          };
        })
        .sort((a, b) => a.file_name.localeCompare(b.file_name, "id")),
    };
  });
}

export async function fetchTaskActivity(
  supabase: Client,
  taskId: string,
): Promise<TaskActivityItem[]> {
  const { data, error } = await supabase
    .from("task_activity")
    .select(
      `id, type, old_value, new_value, created_at,
       actor:profiles!task_activity_actor_id_fkey(id, full_name)`,
    )
    .eq("task_id", taskId)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false });

  if (error) {
    throw new Error(`fetchTaskActivity: ${error.message}`);
  }

  const rows = (data ?? []) as unknown as ActivityQueryRow[];

  return rows.map((row) => {
    const actor = first(row.actor);

    return {
      id: row.id,
      type: row.type as TaskActivityType,
      old_value: row.old_value,
      new_value: row.new_value,
      created_at: row.created_at,
      actor: actor ? { id: actor.id, full_name: actor.full_name } : null,
    };
  });
}

export async function fetchMentionCandidates(
  supabase: Client,
  taskId: string,
): Promise<MentionPerson[]> {
  const { data, error } = await supabase.rpc("task_mention_candidates", {
    target_task: taskId,
  });

  if (error) {
    throw new Error(`fetchMentionCandidates: ${error.message}`);
  }

  return (data ?? []).map((row) => ({
    id: row.id,
    full_name: row.full_name,
    position_title: row.position_title ?? null,
  }));
}
