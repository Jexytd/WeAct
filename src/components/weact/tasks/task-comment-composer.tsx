"use client";

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import { Paperclip, Send, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover";
import { Textarea } from "@/components/ui/textarea";
import { InitialAvatar } from "@/components/weact/initial-avatar";
import { createClient } from "@/lib/supabase/client";
import {
  ATTACHMENT_ACCEPT,
  MAX_ATTACHMENTS,
  MAX_ATTACHMENT_SIZE,
  TASK_ATTACHMENT_BUCKET,
  type CommentAttachmentDraft,
  type MentionPerson,
} from "@/lib/task-comments";
import {
  applyMention,
  findMentionQuery,
  formatFileSize,
  sanitizeFileName,
  type MentionQuery,
} from "@/lib/task-comment-text";
import { deleteCommentAttachmentDraft } from "@/app/(_authenticated)/tugas/comment-actions";

const EXTENSION_MIME: Record<string, string> = {
  pdf: "application/pdf",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  txt: "text/plain",
};

const ALLOWED_MIME = new Set(Object.values(EXTENSION_MIME));

function resolveMime(file: File) {
  if (file.type && ALLOWED_MIME.has(file.type)) return file.type;
  const extension = file.name.split(".").pop()?.toLowerCase() ?? "";
  return EXTENSION_MIME[extension] ?? null;
}

function resizeTextarea(element: HTMLTextAreaElement | null) {
  if (!element) return;
  element.style.height = "auto";
  element.style.height = `${Math.min(element.scrollHeight, 144)}px`;
}

type ComposerPayload = {
  body: string;
  mentionIds: string[];
  attachments: CommentAttachmentDraft[];
};

type TaskCommentComposerProps = {
  taskId: string;
  candidates: MentionPerson[];
  onSend: (payload: ComposerPayload) => void;
};

export function TaskCommentComposer({
  taskId,
  candidates,
  onSend,
}: TaskCommentComposerProps) {
  const [value, setValue] = useState("");
  const [mention, setMention] = useState<MentionQuery | null>(null);
  const [mentionIds, setMentionIds] = useState<string[]>([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [attachments, setAttachments] = useState<CommentAttachmentDraft[]>([]);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const appliedMentionRef = useRef<{ start: number; token: string } | null>(
    null,
  );

  const matches = useMemo(() => {
    if (!mention) return [];
    const needle = mention.query.trim().toLowerCase();

    return candidates
      .filter(
        (person) =>
          needle.length === 0 ||
          person.full_name.toLowerCase().includes(needle),
      )
      .slice(0, 6);
  }, [candidates, mention]);

  useEffect(() => {
    resizeTextarea(textareaRef.current);
  }, [value]);

  function readMention(next: string, caret: number) {
    const found = findMentionQuery(next, caret);
    const applied = appliedMentionRef.current;

    if (
      found &&
      applied &&
      found.start === applied.start &&
      next.startsWith(applied.token, applied.start)
    ) {
      return null;
    }

    return found;
  }

  function syncMention() {
    const element = textareaRef.current;
    if (!element) return;

    setMention(readMention(value, element.selectionStart ?? value.length));
  }

  function handleChange(next: string) {
    setValue(next);
    setMentionIds((current) =>
      current.filter((id) => {
        const person = candidates.find((item) => item.id === id);
        return person ? next.includes(`@${person.full_name}`) : false;
      }),
    );

    const element = textareaRef.current;
    setMention(
      element ? readMention(next, element.selectionStart ?? next.length) : null,
    );
  }

  function chooseMention(person: MentionPerson) {
    if (!mention) return;

    const applied = applyMention(value, mention, person.full_name);
    appliedMentionRef.current = {
      start: mention.start,
      token: applied.value.slice(mention.start, applied.caret),
    };
    setValue(applied.value);
    setMention(null);
    setActiveIndex(0);
    setMentionIds((current) =>
      current.includes(person.id) ? current : [...current, person.id],
    );

    requestAnimationFrame(() => {
      const element = textareaRef.current;
      if (!element) return;
      element.focus();
      element.setSelectionRange(applied.caret, applied.caret);
    });
  }

  function submit() {
    const body = value.trim();
    if (!body || uploading) return;

    const keptMentions = mentionIds.filter((id) => {
      const person = candidates.find((item) => item.id === id);
      return person ? body.includes(`@${person.full_name}`) : false;
    });

    onSend({ body, mentionIds: keptMentions, attachments });

    appliedMentionRef.current = null;
    setValue("");
    setMention(null);
    setMentionIds([]);
    setAttachments([]);
    setError(null);

    requestAnimationFrame(() => textareaRef.current?.focus());
  }

  async function uploadFiles(files: FileList | null) {
    if (!files || files.length === 0) return;

    const room = MAX_ATTACHMENTS - attachments.length;
    if (room <= 0) {
      setError(`Maksimal ${MAX_ATTACHMENTS} lampiran per komentar.`);
      return;
    }

    const selected = Array.from(files).slice(0, room);
    setError(null);
    setUploading(true);

    try {
      const supabase = createClient();
      const uploaded: CommentAttachmentDraft[] = [];

      for (const file of selected) {
        if (file.size > MAX_ATTACHMENT_SIZE) {
          setError("Ukuran tiap berkas maksimal 10 MB.");
          continue;
        }

        const mimeType = resolveMime(file);
        if (!mimeType) {
          setError("Jenis berkas tidak didukung.");
          continue;
        }

        const path = `${taskId}/${crypto.randomUUID()}/${sanitizeFileName(file.name)}`;
        const { error: uploadError } = await supabase.storage
          .from(TASK_ATTACHMENT_BUCKET)
          .upload(path, file, { contentType: mimeType, upsert: false });

        if (uploadError) {
          console.error(
            "TaskCommentComposer: failed to upload",
            uploadError.message,
          );
          setError("Lampiran gagal diunggah. Coba lagi.");
          continue;
        }

        uploaded.push({
          path,
          file_name: file.name.trim().slice(0, 200) || sanitizeFileName(file.name),
          size: file.size,
          mime_type: mimeType,
        });
      }

      if (uploaded.length > 0) {
        setAttachments((current) => [...current, ...uploaded]);
      }
    } finally {
      setUploading(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  }

  function removeAttachment(path: string) {
    setAttachments((current) =>
      current.filter((attachment) => attachment.path !== path),
    );
    void deleteCommentAttachmentDraft(taskId, path);
  }

  function handleKeyDown(event: ReactKeyboardEvent<HTMLTextAreaElement>) {
    if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
      event.preventDefault();
      submit();
      return;
    }

    if (mention && matches.length > 0) {
      const active = Math.min(activeIndex, matches.length - 1);

      if (event.key === "ArrowDown") {
        event.preventDefault();
        setActiveIndex((active + 1) % matches.length);
        return;
      }

      if (event.key === "ArrowUp") {
        event.preventDefault();
        setActiveIndex((active - 1 + matches.length) % matches.length);
        return;
      }

      if (event.key === "Enter") {
        event.preventDefault();
        chooseMention(matches[active]);
        return;
      }
    }

    if (event.key === "Escape" && mention) {
      event.preventDefault();
      setMention(null);
    }
  }

  const canSend = value.trim().length > 0 && !uploading;

  return (
    <div className="sticky bottom-0 border-t border-border/70 bg-card px-4 py-3">
      <Popover
        open={mention !== null}
        onOpenChange={(open) => {
          if (!open) setMention(null);
        }}
      >
        <PopoverAnchor asChild>
          <div className="relative">
            <Textarea
              ref={textareaRef}
              rows={1}
              value={value}
              onChange={(event) => handleChange(event.target.value)}
              onSelect={syncMention}
              onClick={syncMention}
              onKeyDown={handleKeyDown}
              onKeyUp={(event) => {
                if (
                  ["ArrowLeft", "ArrowRight", "Home", "End"].includes(
                    event.key,
                  )
                ) {
                  syncMention();
                }
              }}
              placeholder="Tulis komentar… ketik @ untuk menandai"
              aria-label="Tulis komentar"
              aria-expanded={mention !== null}
              aria-autocomplete="list"
              className="field-sizing-fixed min-h-9 max-h-36 resize-none overflow-y-auto py-2 text-sm leading-[1.5]"
            />
          </div>
        </PopoverAnchor>

        <PopoverContent
          id="mention-popover"
          side="top"
          align="start"
          sideOffset={6}
          className="w-[min(18rem,calc(100vw-3rem))] p-1"
          onOpenAutoFocus={(event) => event.preventDefault()}
          onCloseAutoFocus={(event) => event.preventDefault()}
        >
          {matches.length > 0 ? (
            <ul role="listbox" aria-label="Pilih peserta" className="max-h-64 overflow-y-auto">
              {matches.map((person, index) => (
                <li key={person.id}>
                  <button
                    type="button"
                    role="option"
                    aria-selected={
                      index === Math.min(activeIndex, matches.length - 1)
                    }
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => chooseMention(person)}
                    className={
                      index === activeIndex
                        ? "flex w-full items-center gap-2 rounded-md bg-muted px-2 py-1.5 text-left"
                        : "flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left hover:bg-muted"
                    }
                  >
                    <InitialAvatar
                      name={person.full_name}
                      className="size-6 rounded-md text-[10px]"
                    />
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium text-foreground">
                        {person.full_name}
                      </span>
                      {person.position_title ? (
                        <span className="block truncate text-xs text-muted-foreground">
                          {person.position_title}
                        </span>
                      ) : null}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="px-2 py-2 text-xs text-muted-foreground">
              Peserta tidak ditemukan.
            </p>
          )}
        </PopoverContent>
      </Popover>

      {attachments.length > 0 ? (
        <ul className="mt-2 flex flex-wrap gap-1.5">
          {attachments.map((attachment) => (
            <li
              key={attachment.path}
              className="inline-flex max-w-full items-center gap-1.5 rounded-md border border-border bg-background px-2 py-1 text-xs"
            >
              <Paperclip className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              <span className="truncate">{attachment.file_name}</span>
              <span className="shrink-0 text-muted-foreground tnum">
                {formatFileSize(attachment.size)}
              </span>
              <button
                type="button"
                onClick={() => removeAttachment(attachment.path)}
                aria-label={`Hapus lampiran ${attachment.file_name}`}
                className="ml-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-sm text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <X className="size-3.5" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      {error ? (
        <p className="mt-1.5 text-xs text-destructive" role="alert">
          {error}
        </p>
      ) : null}

      <div className="mt-2 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          <input
            ref={fileInputRef}
            type="file"
            accept={ATTACHMENT_ACCEPT}
            multiple
            className="sr-only"
            onChange={(event) => void uploadFiles(event.target.files)}
            tabIndex={-1}
          />
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label="Lampirkan berkas"
            disabled={uploading || attachments.length >= MAX_ATTACHMENTS}
            onClick={() => fileInputRef.current?.click()}
          >
            <Paperclip className="size-4" aria-hidden="true" />
          </Button>
          {uploading ? (
            <span className="text-xs text-muted-foreground">Mengunggah…</span>
          ) : null}
        </div>

        <Button
          type="button"
          size="sm"
          disabled={!canSend}
          onClick={submit}
          className="h-7"
        >
          <Send className="size-3.5" aria-hidden="true" />
          Kirim
        </Button>
      </div>
    </div>
  );
}
