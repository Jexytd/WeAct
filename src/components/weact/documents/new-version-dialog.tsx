"use client";

import { useRef, useState } from "react";
import { FileUp, Paperclip } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Textarea } from "@/components/ui/textarea";
import {
  finalizeDocumentUpload,
  prepareDocumentUpload,
} from "@/app/(_authenticated)/documents/actions";
import {
  DOCUMENT_ACCEPT,
  MAX_VERSION_NOTE,
  resolveDocumentMime,
  validateDocumentFile,
} from "@/lib/documents";
import { putFileToSignedUrl } from "@/lib/documents-upload";
import { formatFileSize } from "@/lib/task-comment-text";

export function NewVersionDialog({
  open,
  onOpenChange,
  documentId,
  documentTitle,
  folderId,
  onUploaded,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  documentId: string;
  documentTitle: string;
  folderId: string;
  onUploaded: () => void;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [note, setNote] = useState("");
  const [pending, setPending] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const inputRef = useRef<HTMLInputElement | null>(null);

  async function submit() {
    if (pending) return;

    if (!file) {
      setError("Pilih berkas versi baru.");
      return;
    }

    const validation = validateDocumentFile(file);

    if (!validation.ok) {
      setError(validation.error);
      return;
    }

    const mimeType = resolveDocumentMime(file);

    if (!mimeType) {
      setError("Jenis berkas tidak didukung.");
      return;
    }

    setPending(true);
    setError(null);
    setProgress(1);

    const prepared = await prepareDocumentUpload({
      folder_id: folderId,
      document_id: documentId,
      file_name: file.name,
      title: documentTitle,
      size: file.size,
      mime_type: validation.mimeType,
    });

    if (!prepared.ok) {
      setError(prepared.error);
      setPending(false);
      return;
    }

    try {
      await putFileToSignedUrl(
        prepared.upload.signed_url,
        file,
        validation.mimeType,
        setProgress,
      );

      const finalized = await finalizeDocumentUpload({
        document_id: prepared.upload.document_id,
        path: prepared.upload.path,
        file_name: file.name,
        mime_type: validation.mimeType,
        note: note.trim() ? note.trim() : null,
        is_new_document: false,
      });

      if (!finalized.ok) {
        setError(finalized.error);
        setPending(false);
        return;
      }

      toast.success(`Versi ${finalized.version_number} berhasil diunggah`);
      setPending(false);
      onOpenChange(false);
      onUploaded();
    } catch (uploadError) {
      setError(
        uploadError instanceof Error
          ? uploadError.message
          : "Berkas gagal diunggah. Coba lagi.",
      );
      setPending(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && pending) return;
        onOpenChange(next);
      }}
    >
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Unggah versi baru</DialogTitle>
          <DialogDescription>
            Versi sebelumnya tetap tersimpan di riwayat &ldquo;
            {documentTitle}&rdquo;.
          </DialogDescription>
        </DialogHeader>

        <input
          ref={inputRef}
          type="file"
          accept={DOCUMENT_ACCEPT}
          className="sr-only"
          onChange={(event) => {
            const selected = event.target.files?.[0] ?? null;
            setFile(selected);
            setError(null);
            event.target.value = "";
          }}
          tabIndex={-1}
        />

        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="new-version-file">Berkas</Label>
            {file ? (
              <div className="flex items-center gap-2 rounded-md border border-border bg-muted/40 px-3 py-2">
                <Paperclip
                  className="size-4 shrink-0 text-muted-foreground"
                  aria-hidden="true"
                />
                <span className="min-w-0 flex-1 truncate text-sm">
                  {file.name}
                </span>
                <span className="shrink-0 text-xs text-muted-foreground tnum">
                  {formatFileSize(file.size)}
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7"
                  disabled={pending}
                  onClick={() => setFile(null)}
                >
                  Ganti
                </Button>
              </div>
            ) : (
              <Button
                type="button"
                variant="outline"
                className="w-full justify-start"
                disabled={pending}
                onClick={() => inputRef.current?.click()}
                id="new-version-file"
              >
                <FileUp className="size-4" aria-hidden="true" />
                Pilih berkas
              </Button>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="new-version-note">Catatan perubahan</Label>
            <Textarea
              id="new-version-note"
              rows={3}
              value={note}
              maxLength={MAX_VERSION_NOTE}
              disabled={pending}
              placeholder="Opsional, misalnya: revisi angka anggaran."
              onChange={(event) => setNote(event.target.value)}
            />
          </div>

          {pending ? (
            <div className="flex items-center gap-2">
              <Progress value={progress} className="h-1.5" />
              <span className="w-10 shrink-0 text-right text-[11px] text-muted-foreground tnum">
                {progress}%
              </span>
            </div>
          ) : null}

          {error ? (
            <p className="text-xs text-destructive" role="alert">
              {error}
            </p>
          ) : null}
        </div>

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            disabled={pending}
            onClick={() => onOpenChange(false)}
          >
            Batal
          </Button>
          <Button
            type="button"
            disabled={pending || !file}
            onClick={() => void submit()}
          >
            {pending ? "Mengunggah…" : "Unggah versi"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
