"use client";

import { useEffect, useState } from "react";
import { Download, Eye, FileText, ImageIcon, Loader2 } from "lucide-react";
import {
  LETTER_MIME_LABELS,
  type LetterFileItem,
} from "@/lib/dispositions";
import { formatFileSize } from "@/lib/task-comment-text";
import { createLetterFileUrl } from "@/app/(_authenticated)/dispositions/actions";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

function canPreview(mimeType: string) {
  return mimeType === "application/pdf" || mimeType.startsWith("image/");
}

function FileTypeIcon({ mimeType }: { mimeType: string }) {
  return mimeType.startsWith("image/") ? (
    <ImageIcon className="size-4" aria-hidden="true" />
  ) : (
    <FileText className="size-4" aria-hidden="true" />
  );
}

export function LetterFileList({
  files,
  initialPreviewId,
}: {
  files: LetterFileItem[];
  initialPreviewId?: string | null;
}) {
  const [preview, setPreview] = useState<LetterFileItem | null>(() => {
    if (!initialPreviewId) return null;
    return files.find((file) => file.id === initialPreviewId) ?? null;
  });
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(() =>
    Boolean(initialPreviewId),
  );
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    if (!preview) return;

    let cancelled = false;

    void createLetterFileUrl(preview.id).then((result) => {
      if (cancelled) return;

      if (result.ok) {
        setPreviewUrl(result.url);
      } else {
        setPreviewError(result.error);
      }
      setPreviewLoading(false);
    });

    return () => {
      cancelled = true;
    };
  }, [preview]);

  function openPreview(file: LetterFileItem) {
    setPreview(file);
    setPreviewUrl(null);
    setPreviewError(null);
    setPreviewLoading(true);
  }

  function closePreview() {
    setPreview(null);
    setPreviewUrl(null);
    setPreviewError(null);
    setPreviewLoading(false);
  }

  async function handleDownload(file: LetterFileItem) {
    setBusyId(file.id);

    try {
      const result = await createLetterFileUrl(file.id, { download: true });

      if (!result.ok) {
        setPreviewError(result.error);
        return;
      }

      const anchor = document.createElement("a");
      anchor.href = result.url;
      anchor.rel = "noopener noreferrer";
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
    } finally {
      setBusyId(null);
    }
  }

  if (files.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        Tidak ada berkas yang dapat ditampilkan.
      </p>
    );
  }

  return (
    <>
      <ul className="divide-y divide-border/70">
        {files.map((file) => (
          <li
            key={file.id}
            className="flex flex-wrap items-center gap-x-3 gap-y-2 py-2.5 first:pt-0 last:pb-0"
          >
            <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground">
              <FileTypeIcon mimeType={file.mime_type} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-foreground">
                {file.file_name}
              </p>
              <p className="text-xs text-muted-foreground">
                {LETTER_MIME_LABELS[file.mime_type] ?? file.mime_type} ·{" "}
                {formatFileSize(file.size)}
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              {canPreview(file.mime_type) ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => openPreview(file)}
                >
                  <Eye aria-hidden="true" />
                  Pratinjau
                </Button>
              ) : null}
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={busyId === file.id}
                onClick={() => void handleDownload(file)}
              >
                {busyId === file.id ? (
                  <Loader2 className="animate-spin" aria-hidden="true" />
                ) : (
                  <Download aria-hidden="true" />
                )}
                Unduh
              </Button>
            </div>
          </li>
        ))}
      </ul>

      {previewError && !preview ? (
        <p role="alert" className="mt-2 text-sm text-destructive">
          {previewError}
        </p>
      ) : null}

      <Dialog
        open={preview !== null}
        onOpenChange={(next) => {
          if (!next) closePreview();
        }}
      >
        <DialogContent className="sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle className="font-heading text-lg">
              {preview?.file_name ?? "Pratinjau berkas"}
            </DialogTitle>
            <DialogDescription>
              Pratinjau menggunakan tautan sementara yang berlaku sekitar 5
              menit.
            </DialogDescription>
          </DialogHeader>

          <div className="min-h-40 rounded-md border border-border bg-muted/30">
            {previewLoading ? (
              <div className="flex h-64 items-center justify-center">
                <Loader2
                  className="size-5 animate-spin text-muted-foreground"
                  aria-label="Memuat pratinjau"
                />
              </div>
            ) : previewError ? (
              <p role="alert" className="px-4 py-8 text-center text-sm text-destructive">
                {previewError}
              </p>
            ) : previewUrl && preview ? (
              preview.mime_type === "application/pdf" ? (
                <iframe
                  src={previewUrl}
                  title={`Pratinjau ${preview.file_name}`}
                  className="h-[65vh] w-full rounded-md"
                />
              ) : (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={previewUrl}
                  alt={`Pratinjau ${preview.file_name}`}
                  className="mx-auto max-h-[65vh] w-auto max-w-full rounded-md object-contain"
                />
              )
            ) : null}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
