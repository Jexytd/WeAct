"use server";

import { z } from "zod";
import { requireProfile } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import {
  TASK_ATTACHMENT_BUCKET,
  createTaskCommentSchema,
  updateTaskCommentSchema,
  type ActivityLoadResult,
  type CommentActionResult,
  type CommentsLoadResult,
  type CreateTaskCommentInput,
  type UpdateTaskCommentInput,
} from "@/lib/task-comments";
import {
  fetchMentionCandidates,
  fetchTaskActivity,
  fetchTaskComments,
} from "@/lib/task-comments.server";

const uuid = z.uuid("Data yang dikirim tidak valid.");

type DbError = { code?: string; message: string } | null;

function describeCommentError(error: DbError, fallback: string) {
  if (!error) return fallback;

  if (
    error.code === "42501" ||
    error.message.includes("row-level security")
  ) {
    return "Anda tidak berwenang mengubah diskusi ini.";
  }

  if (error.code === "23514" && error.message.includes("body")) {
    return "Komentar harus 1 sampai 2000 karakter.";
  }

  if (error.code === "23505") {
    return "Data ini sudah tercatat.";
  }

  return fallback;
}

async function canViewTask(
  supabase: Awaited<ReturnType<typeof createClient>>,
  taskId: string,
) {
  const { data, error } = await supabase.rpc("can_view_task", {
    target_task: taskId,
  });

  return !error && data === true;
}

/**
 * Keeps only mentions of people who can see the task, and only when the full
 * "@Nama" token is still present in the body. Returns null when the candidate
 * list cannot be read.
 */
async function resolveMentionIds(
  supabase: Awaited<ReturnType<typeof createClient>>,
  taskId: string,
  body: string,
  mentionIds: string[],
) {
  if (mentionIds.length === 0) return [] as string[];

  let people;

  try {
    people = await fetchMentionCandidates(supabase, taskId);
  } catch (error) {
    console.error(
      "resolveMentionIds: failed to load candidates",
      error instanceof Error ? error.message : error,
    );
    return null;
  }

  const wanted = new Set(mentionIds);

  return people
    .filter(
      (person) =>
        wanted.has(person.id) && body.includes(`@${person.full_name}`),
    )
    .map((person) => person.id);
}

function validAttachmentPaths(
  taskId: string,
  attachments: CreateTaskCommentInput["attachments"],
) {
  const prefix = `${taskId}/`;
  const paths = new Set<string>();

  for (const attachment of attachments) {
    if (
      !attachment.path.startsWith(prefix) ||
      attachment.path.includes("\\") ||
      attachment.path.split("/").includes("..") ||
      paths.has(attachment.path)
    ) {
      return false;
    }

    paths.add(attachment.path);
  }

  return true;
}

async function removeUploadedFiles(paths: string[]) {
  const unique = [...new Set(paths)];
  if (unique.length === 0) return;

  try {
    const admin = createAdminClient();
    const { error } = await admin.storage
      .from(TASK_ATTACHMENT_BUCKET)
      .remove(unique);

    if (error) {
      console.error("removeUploadedFiles: failed", error.message);
    }
  } catch (error) {
    console.error(
      "removeUploadedFiles: failed",
      error instanceof Error ? error.message : error,
    );
  }
}

async function discardComment(commentId: string, paths: string[]) {
  try {
    const admin = createAdminClient();
    await admin.from("task_comments").delete().eq("id", commentId);
  } catch (error) {
    console.error(
      "discardComment: failed",
      error instanceof Error ? error.message : error,
    );
  }

  await removeUploadedFiles(paths);
}

export async function logTaskAttachmentAccess(input: {
  taskId: string;
  attachmentId: string;
  fileName: string;
}): Promise<void> {
  if (
    !uuid.safeParse(input.taskId).success ||
    !uuid.safeParse(input.attachmentId).success
  ) {
    return;
  }

  await requireProfile();
  const supabase = await createClient();

  const { data: task } = await supabase
    .from("tasks")
    .select("unit_id")
    .eq("id", input.taskId)
    .maybeSingle();

  const { error } = await supabase.rpc("log_event", {
    p_action: "file_access",
    p_entity_type: "task",
    p_entity_id: input.taskId,
    p_unit_id: task?.unit_id ?? undefined,
    p_changed_fields: ["file_access"],
    p_new_values: {
      attachment_id: input.attachmentId,
      file_name: input.fileName,
    },
  });

  if (error) {
    console.error("logTaskAttachmentAccess: failed", error.message);
  }
}

export async function loadTaskComments(
  taskId: string,
): Promise<CommentsLoadResult> {
  if (!uuid.safeParse(taskId).success) {
    return { ok: false, error: "Tugas tidak valid." };
  }

  await requireProfile();
  const supabase = await createClient();

  if (!(await canViewTask(supabase, taskId))) {
    return { ok: false, error: "Anda tidak berwenang melihat diskusi ini." };
  }

  try {
    return { ok: true, comments: await fetchTaskComments(supabase, taskId) };
  } catch (error) {
    console.error(
      "loadTaskComments: failed",
      error instanceof Error ? error.message : error,
    );
    return { ok: false, error: "Komentar belum dapat dimuat. Coba lagi." };
  }
}

export async function loadTaskActivity(
  taskId: string,
): Promise<ActivityLoadResult> {
  if (!uuid.safeParse(taskId).success) {
    return { ok: false, error: "Tugas tidak valid." };
  }

  await requireProfile();
  const supabase = await createClient();

  if (!(await canViewTask(supabase, taskId))) {
    return { ok: false, error: "Anda tidak berwenang melihat diskusi ini." };
  }

  try {
    return { ok: true, activity: await fetchTaskActivity(supabase, taskId) };
  } catch (error) {
    console.error(
      "loadTaskActivity: failed",
      error instanceof Error ? error.message : error,
    );
    return { ok: false, error: "Aktivitas belum dapat dimuat. Coba lagi." };
  }
}

export async function createTaskComment(
  input: CreateTaskCommentInput,
): Promise<CommentActionResult> {
  const parsed = createTaskCommentSchema.safeParse(input);

  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Komentar tidak valid.",
    };
  }

  const profile = await requireProfile();
  const supabase = await createClient();
  const { taskId, attachments } = parsed.data;

  if (!(await canViewTask(supabase, taskId))) {
    return { ok: false, error: "Anda tidak berwenang menulis di tugas ini." };
  }

  if (!validAttachmentPaths(taskId, attachments)) {
    return { ok: false, error: "Lampiran tidak valid." };
  }

  const paths = attachments.map((attachment) => attachment.path);
  const mentionIds = await resolveMentionIds(
    supabase,
    taskId,
    parsed.data.body,
    parsed.data.mentionIds,
  );

  if (mentionIds === null) {
    return {
      ok: false,
      error: "Peserta yang ditandai belum dapat diperiksa. Coba lagi.",
    };
  }

  const { data: comment, error } = await supabase
    .from("task_comments")
    .insert({
      task_id: taskId,
      author_id: profile.id,
      body: parsed.data.body,
    })
    .select("id")
    .single();

  if (error || !comment) {
    console.error("createTaskComment: failed to insert", error?.message);
    await removeUploadedFiles(paths);
    return {
      ok: false,
      error: describeCommentError(error, "Komentar gagal dikirim. Coba lagi."),
    };
  }

  if (mentionIds.length > 0) {
    const { error: mentionError } = await supabase
      .from("task_comment_mentions")
      .insert(
        mentionIds.map((userId) => ({
          comment_id: comment.id,
          user_id: userId,
        })),
      );

    if (mentionError) {
      console.error(
        "createTaskComment: failed to insert mentions",
        mentionError.message,
      );
      await discardComment(comment.id, paths);
      return {
        ok: false,
        error: describeCommentError(
          mentionError,
          "Mention gagal disimpan. Coba lagi.",
        ),
      };
    }
  }

  if (attachments.length > 0) {
    const { error: attachmentError } = await supabase
      .from("task_comment_attachments")
      .insert(
        attachments.map((attachment) => ({
          comment_id: comment.id,
          file_path: attachment.path,
          file_name: attachment.file_name,
          size: attachment.size,
          mime_type: attachment.mime_type,
        })),
      );

    if (attachmentError) {
      console.error(
        "createTaskComment: failed to insert attachments",
        attachmentError.message,
      );
      await discardComment(comment.id, paths);
      return {
        ok: false,
        error: describeCommentError(
          attachmentError,
          "Lampiran gagal disimpan. Coba lagi.",
        ),
      };
    }
  }

  return { ok: true };
}

export async function updateTaskComment(
  input: UpdateTaskCommentInput,
): Promise<CommentActionResult> {
  const parsed = updateTaskCommentSchema.safeParse(input);

  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Komentar tidak valid.",
    };
  }

  const profile = await requireProfile();
  const supabase = await createClient();

  const { data: comment, error: readError } = await supabase
    .from("task_comments")
    .select("id, task_id, author_id")
    .eq("id", parsed.data.commentId)
    .maybeSingle();

  if (readError) {
    console.error("updateTaskComment: failed to read", readError.message);
    return { ok: false, error: "Komentar belum dapat dibaca. Coba lagi." };
  }

  if (!comment) {
    return { ok: false, error: "Komentar tidak ditemukan." };
  }

  if (comment.author_id !== profile.id) {
    return { ok: false, error: "Hanya penulis yang dapat mengubah komentar." };
  }

  const mentionIds = await resolveMentionIds(
    supabase,
    comment.task_id,
    parsed.data.body,
    parsed.data.mentionIds,
  );

  if (mentionIds === null) {
    return {
      ok: false,
      error: "Peserta yang ditandai belum dapat diperiksa. Coba lagi.",
    };
  }

  const { data: updated, error } = await supabase
    .from("task_comments")
    .update({ body: parsed.data.body })
    .eq("id", comment.id)
    .select("id")
    .maybeSingle();

  if (error || !updated) {
    console.error("updateTaskComment: failed to update", error?.message);
    return {
      ok: false,
      error: describeCommentError(error, "Komentar gagal disimpan. Coba lagi."),
    };
  }

  const { data: existing, error: existingError } = await supabase
    .from("task_comment_mentions")
    .select("user_id")
    .eq("comment_id", comment.id);

  if (existingError) {
    console.error(
      "updateTaskComment: failed to read mentions",
      existingError.message,
    );
    return { ok: false, error: "Mention gagal diperbarui. Coba lagi." };
  }

  const before = new Set((existing ?? []).map((row) => row.user_id));
  const after = new Set(mentionIds);
  const toRemove = [...before].filter((id) => !after.has(id));
  const toAdd = [...after].filter((id) => !before.has(id));

  if (toRemove.length > 0) {
    const { error: removeError } = await supabase
      .from("task_comment_mentions")
      .delete()
      .eq("comment_id", comment.id)
      .in("user_id", toRemove);

    if (removeError) {
      console.error(
        "updateTaskComment: failed to remove mentions",
        removeError.message,
      );
      return { ok: false, error: "Mention gagal diperbarui. Coba lagi." };
    }
  }

  if (toAdd.length > 0) {
    const { error: addError } = await supabase
      .from("task_comment_mentions")
      .insert(
        toAdd.map((userId) => ({
          comment_id: comment.id,
          user_id: userId,
        })),
      );

    if (addError) {
      console.error(
        "updateTaskComment: failed to add mentions",
        addError.message,
      );
      return { ok: false, error: "Mention gagal diperbarui. Coba lagi." };
    }
  }

  return { ok: true };
}

/** Removes a file that was uploaded but never saved to a comment. */
export async function deleteCommentAttachmentDraft(
  taskId: string,
  filePath: string,
): Promise<CommentActionResult> {
  if (!uuid.safeParse(taskId).success) {
    return { ok: false, error: "Tugas tidak valid." };
  }

  if (
    !filePath.startsWith(`${taskId}/`) ||
    filePath.includes("\\") ||
    filePath.split("/").includes("..")
  ) {
    return { ok: false, error: "Lampiran tidak valid." };
  }

  await requireProfile();
  const supabase = await createClient();

  if (!(await canViewTask(supabase, taskId))) {
    return { ok: false, error: "Anda tidak berwenang menghapus lampiran ini." };
  }

  const { data: used, error: usedError } = await supabase
    .from("task_comment_attachments")
    .select("id")
    .eq("file_path", filePath)
    .maybeSingle();

  if (usedError) {
    console.error(
      "deleteCommentAttachmentDraft: failed to check usage",
      usedError.message,
    );
    return { ok: false, error: "Lampiran belum dapat diperiksa. Coba lagi." };
  }

  if (used) {
    return {
      ok: false,
      error: "Lampiran sudah terpasang pada komentar dan tidak dapat dibatalkan.",
    };
  }

  try {
    const admin = createAdminClient();
    const { error } = await admin.storage
      .from(TASK_ATTACHMENT_BUCKET)
      .remove([filePath]);

    if (error) {
      console.error(
        "deleteCommentAttachmentDraft: failed to remove",
        error.message,
      );
      return { ok: false, error: "Lampiran gagal dihapus. Coba lagi." };
    }
  } catch (error) {
    console.error(
      "deleteCommentAttachmentDraft: failed",
      error instanceof Error ? error.message : error,
    );
    return { ok: false, error: "Lampiran gagal dihapus. Coba lagi." };
  }

  return { ok: true };
}

export async function deleteTaskComment(
  commentId: string,
): Promise<CommentActionResult> {
  if (!uuid.safeParse(commentId).success) {
    return { ok: false, error: "Komentar tidak valid." };
  }

  await requireProfile();
  const supabase = await createClient();

  const { data: comment, error: readError } = await supabase
    .from("task_comments")
    .select(
      "id, task_id, attachments:task_comment_attachments(file_path)",
    )
    .eq("id", commentId)
    .maybeSingle();

  if (readError) {
    console.error("deleteTaskComment: failed to read", readError.message);
    return { ok: false, error: "Komentar belum dapat dibaca. Coba lagi." };
  }

  if (!comment) {
    return { ok: false, error: "Komentar tidak ditemukan." };
  }

  const { data: deleted, error } = await supabase
    .from("task_comments")
    .delete()
    .eq("id", commentId)
    .select("id")
    .maybeSingle();

  if (error || !deleted) {
    console.error("deleteTaskComment: failed to delete", error?.message);
    return {
      ok: false,
      error: "Komentar tidak dapat dihapus. Muat ulang halaman.",
    };
  }

  const attachments = (comment.attachments ?? []) as {
    file_path: string;
  }[];
  await removeUploadedFiles(attachments.map((item) => item.file_path));

  return { ok: true };
}
