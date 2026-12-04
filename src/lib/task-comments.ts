import { z } from "zod";
import type { TaskActivityType } from "@/lib/task-comment-text";

export const TASK_ATTACHMENT_BUCKET = "task-attachments";
export const MAX_COMMENT_LENGTH = 2000;
export const MAX_ATTACHMENT_SIZE = 10 * 1024 * 1024;
export const MAX_ATTACHMENTS = 5;

export const ATTACHMENT_MIME_TYPES = [
  "image/png",
  "image/jpeg",
  "image/webp",
  "application/pdf",
  "text/plain",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
] as const;

export const ATTACHMENT_ACCEPT =
  ".pdf,.doc,.docx,.xls,.xlsx,.png,.jpg,.jpeg,.webp,.txt";

export const commentBodySchema = z
  .string({ error: "Komentar belum ditulis." })
  .trim()
  .min(1, "Komentar belum ditulis.")
  .max(MAX_COMMENT_LENGTH, "Komentar maksimal 2000 karakter.");

export const commentAttachmentDraftSchema = z.object({
  path: z.string().trim().min(1).max(500),
  file_name: z.string().trim().min(1).max(200),
  size: z
    .number({ error: "Ukuran berkas tidak valid." })
    .int()
    .min(0)
    .max(MAX_ATTACHMENT_SIZE, "Ukuran berkas maksimal 10 MB."),
  mime_type: z.string().trim().min(1).max(160),
});

export const createTaskCommentSchema = z.object({
  taskId: z.uuid("Tugas tidak valid."),
  body: commentBodySchema,
  mentionIds: z.array(z.uuid("Peserta tidak valid.")).max(50).default([]),
  attachments: z
    .array(commentAttachmentDraftSchema)
    .max(MAX_ATTACHMENTS, "Maksimal 5 lampiran per komentar.")
    .default([]),
});

export const updateTaskCommentSchema = z.object({
  commentId: z.uuid("Komentar tidak valid."),
  body: commentBodySchema,
  mentionIds: z.array(z.uuid("Peserta tidak valid.")).max(50).default([]),
});

export type CommentAttachmentDraft = z.infer<
  typeof commentAttachmentDraftSchema
>;
export type CreateTaskCommentInput = z.infer<typeof createTaskCommentSchema>;
export type UpdateTaskCommentInput = z.infer<typeof updateTaskCommentSchema>;

export type CommentAuthor = {
  id: string;
  full_name: string;
  position_title: string | null;
};

export type CommentMention = {
  id: string;
  full_name: string;
};

export type CommentAttachmentItem = {
  id: string;
  file_name: string;
  size: number;
  mime_type: string;
  url: string | null;
};

export type TaskCommentItem = {
  id: string;
  body: string;
  created_at: string;
  edited: boolean;
  author: CommentAuthor;
  mentions: CommentMention[];
  attachments: CommentAttachmentItem[];
};

export type TaskActivityItem = {
  id: number;
  type: TaskActivityType;
  old_value: string | null;
  new_value: string | null;
  created_at: string;
  actor: { id: string; full_name: string } | null;
};

export type MentionPerson = {
  id: string;
  full_name: string;
  position_title: string | null;
};

export type CommentActionResult = { ok: true } | { ok: false; error: string };

export type CommentsLoadResult =
  | { ok: true; comments: TaskCommentItem[] }
  | { ok: false; error: string };

export type ActivityLoadResult =
  | { ok: true; activity: TaskActivityItem[] }
  | { ok: false; error: string };
