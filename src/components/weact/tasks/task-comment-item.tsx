"use client";

import { Fragment, useState } from "react";
import {
  MoreHorizontal,
  Paperclip,
  Pencil,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { InitialAvatar } from "@/components/weact/initial-avatar";
import { SaveAttachmentDialog } from "@/components/weact/documents/save-attachment-dialog";
import { formatDateTime, formatRelative } from "@/lib/format";
import {
  deleteTaskComment,
  logTaskAttachmentAccess,
  updateTaskComment,
} from "@/app/(_authenticated)/tugas/comment-actions";
import type { CommentAttachmentDraft, TaskCommentItem } from "@/lib/task-comments";
import {
  formatFileSize,
  splitCommentBody,
} from "@/lib/task-comment-text";

type TaskCommentRowProps = {
  comment: TaskCommentItem;
  taskId: string;
  currentUserId: string;
  canModerate: boolean;
  onChanged: () => void;
};

export function TaskCommentRow({
  comment,
  taskId,
  currentUserId,
  canModerate,
  onChanged,
}: TaskCommentRowProps) {
  const canEdit = comment.author.id === currentUserId;
  const canDelete = canEdit || canModerate;

  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(comment.body);
  const [saving, setSaving] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  const [confirmOpen, setConfirmOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  function startEditing() {
    setDraft(comment.body);
    setEditError(null);
    setEditing(true);
  }

  function cancelEditing() {
    setEditing(false);
    setDraft(comment.body);
    setEditError(null);
  }

  async function save() {
    if (saving) return;

    setSaving(true);
    setEditError(null);

    const result = await updateTaskComment({
      commentId: comment.id,
      body: draft,
      mentionIds: comment.mentions
        .filter((mention) => draft.includes(`@${mention.full_name}`))
        .map((mention) => mention.id),
    });

    if (!result.ok) {
      setEditError(result.error);
      setSaving(false);
      return;
    }

    setSaving(false);
    setEditing(false);
    onChanged();
  }

  async function remove() {
    if (deleting) return;

    setDeleting(true);
    setDeleteError(null);

    const result = await deleteTaskComment(comment.id);

    if (!result.ok) {
      setDeleteError(result.error);
      setDeleting(false);
      return;
    }

    setDeleting(false);
    setConfirmOpen(false);
    onChanged();
  }

  return (
    <article
      id={`komentar-${comment.id}`}
      className="group/comment flex scroll-mt-24 gap-3"
    >
      <InitialAvatar
        name={comment.author.full_name}
        className="size-8 rounded-md text-xs"
      />

      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
              <span className="text-sm font-semibold text-foreground">
                {comment.author.full_name}
              </span>
              <span
                className="min-w-0 text-xs text-muted-foreground"
                title={formatDateTime(comment.created_at)}
                suppressHydrationWarning
              >
                {comment.author.position_title
                  ? `${comment.author.position_title} · `
                  : ""}
                {formatRelative(comment.created_at)}
                {comment.edited ? " · (diedit)" : ""}
              </span>
            </div>
          </div>

          {canEdit || canDelete ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  className="shrink-0 text-muted-foreground opacity-100 [@media(hover:hover)]:opacity-0 group-hover/comment:opacity-100 group-focus-within/comment:opacity-100"
                  aria-label={`Aksi untuk komentar ${comment.author.full_name}`}
                >
                  <MoreHorizontal className="size-4" aria-hidden="true" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-44">
                {canEdit ? (
                  <DropdownMenuItem onSelect={startEditing}>
                    <Pencil aria-hidden="true" />
                    Ubah
                  </DropdownMenuItem>
                ) : null}
                {canEdit && canDelete ? <DropdownMenuSeparator /> : null}
                {canDelete ? (
                  <DropdownMenuItem
                    variant="destructive"
                    onSelect={() => {
                      setDeleteError(null);
                      setConfirmOpen(true);
                    }}
                  >
                    <Trash2 aria-hidden="true" />
                    Hapus
                  </DropdownMenuItem>
                ) : null}
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null}
        </div>

        {editing ? (
          <div className="mt-1.5">
            <Textarea
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              rows={3}
              aria-label="Ubah komentar"
              className="text-sm leading-[1.5]"
            />
            {editError ? (
              <p className="mt-1.5 text-xs text-destructive" role="alert">
                {editError}
              </p>
            ) : null}
            <div className="mt-2 flex items-center gap-2">
              <Button
                type="button"
                size="sm"
                className="h-7"
                disabled={saving || draft.trim().length === 0}
                onClick={() => void save()}
              >
                {saving ? "Menyimpan…" : "Simpan"}
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7"
                disabled={saving}
                onClick={cancelEditing}
              >
                Batal
              </Button>
            </div>
          </div>
        ) : (
          <CommentBody body={comment.body} mentions={comment.mentions} />
        )}

        {comment.attachments.length > 0 ? (
          <ul className="mt-2 flex flex-wrap gap-2">
            {comment.attachments.map((attachment) => (
              <li key={attachment.id}>
                <AttachmentChip
                  id={attachment.id}
                  taskId={taskId}
                  name={attachment.file_name}
                  size={attachment.size}
                  url={attachment.url}
                />
              </li>
            ))}
          </ul>
        ) : null}
      </div>

      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Hapus komentar</AlertDialogTitle>
            <AlertDialogDescription>
              Hapus komentar ini? Tindakan ini tidak bisa dibatalkan.
            </AlertDialogDescription>
          </AlertDialogHeader>
          {deleteError ? (
            <p className="text-xs text-destructive" role="alert">
              {deleteError}
            </p>
          ) : null}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Batal</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={deleting}
              onClick={(event) => {
                event.preventDefault();
                void remove();
              }}
            >
              {deleting ? "Menghapus…" : "Hapus"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </article>
  );
}

export type PendingComment = {
  id: string;
  body: string;
  createdAt: string;
  mentionIds: string[];
  mentionNames: string[];
  attachments: CommentAttachmentDraft[];
  status: "sending" | "failed";
  error: string | null;
};

type PendingTaskCommentProps = {
  pending: PendingComment;
  authorName: string;
  onRetry: () => void;
};

export function PendingTaskComment({
  pending,
  authorName,
  onRetry,
}: PendingTaskCommentProps) {
  return (
    <article className="flex gap-3 opacity-60">
      <InitialAvatar name={authorName} className="size-8 rounded-md text-xs" />

      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <span className="text-sm font-semibold text-foreground">
            {authorName}
          </span>
          <span
            className="text-xs text-muted-foreground"
            title={formatDateTime(pending.createdAt)}
          >
            {pending.status === "sending" ? "Mengirim…" : "Belum terkirim"}
          </span>
        </div>

        <CommentBody
          body={pending.body}
          mentions={pending.mentionNames.map((name) => ({ id: name, full_name: name }))}
        />

        {pending.attachments.length > 0 ? (
          <ul className="mt-2 flex flex-wrap gap-2">
            {pending.attachments.map((attachment) => (
              <li key={attachment.path}>
                <AttachmentChip
                  name={attachment.file_name}
                  size={attachment.size}
                  url={null}
                />
              </li>
            ))}
          </ul>
        ) : null}

        {pending.status === "failed" ? (
          <p className="mt-1.5 text-xs text-destructive" role="alert">
            Gagal terkirim ·{" "}
            <button
              type="button"
              onClick={onRetry}
              className="font-medium underline underline-offset-4"
            >
              Coba lagi
            </button>
            {pending.error ? (
              <span className="mt-0.5 block text-muted-foreground">
                {pending.error}
              </span>
            ) : null}
          </p>
        ) : null}
      </div>
    </article>
  );
}

function CommentBody({
  body,
  mentions,
}: {
  body: string;
  mentions: { id: string; full_name: string }[];
}) {
  const segments = splitCommentBody(
    body,
    mentions.map((mention) => mention.full_name),
  );

  return (
    <p className="mt-1.5 text-sm leading-[1.5] break-words whitespace-pre-line text-foreground">
      {segments.map((segment, index) => {
        if (segment.type === "mention") {
          return (
            <span key={index} className="font-semibold text-primary">
              {segment.value}
            </span>
          );
        }

        if (segment.type === "link") {
          return (
            <a
              key={index}
              href={segment.href}
              target="_blank"
              rel="noopener noreferrer"
              className="text-primary underline underline-offset-4 break-words hover:text-primary/80"
            >
              {segment.value}
            </a>
          );
        }

        return <Fragment key={index}>{segment.value}</Fragment>;
      })}
    </p>
  );
}

function AttachmentChip({
  id,
  taskId,
  name,
  size,
  url,
}: {
  id?: string;
  taskId?: string;
  name: string;
  size: number;
  url: string | null;
}) {
  const [saveOpen, setSaveOpen] = useState(false);

  const content = (
    <>
      <Paperclip
        className="size-4 shrink-0 text-muted-foreground"
        aria-hidden="true"
      />
      <span className="truncate">{name}</span>
      <span className="shrink-0 text-muted-foreground tnum">
        {formatFileSize(size)}
      </span>
    </>
  );

  const className =
    "inline-flex max-w-full items-center gap-1.5 rounded-md border border-border bg-background px-2 py-1 text-xs";

  if (!url) {
    return <span className={className}>{content}</span>;
  }

  return (
    <span className="inline-flex max-w-full items-stretch overflow-hidden rounded-md border border-border bg-background text-xs">
      <a
        href={url}
        download={name}
        onClick={() => {
          if (id && taskId) {
            void logTaskAttachmentAccess({
              taskId,
              attachmentId: id,
              fileName: name,
            });
          }
        }}
        className="inline-flex min-w-0 items-center gap-1.5 px-2 py-1 hover:bg-muted"
      >
        {content}
      </a>
      {id && taskId ? (
        <>
          <button
            type="button"
            onClick={() => setSaveOpen(true)}
            title="Simpan ke Dokumen"
            aria-label={`Simpan ${name} ke Dokumen`}
            className="shrink-0 border-l border-border px-2 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            Simpan ke Dokumen
          </button>
          {saveOpen ? (
            <SaveAttachmentDialog
              open
              onOpenChange={setSaveOpen}
              taskId={taskId}
              attachmentId={id}
              attachmentName={name}
            />
          ) : null}
        </>
      ) : null}
    </span>
  );
}
