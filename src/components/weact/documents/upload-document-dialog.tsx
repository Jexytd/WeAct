"use client";

import {
  useRef,
  useState,
  type DragEvent,
} from "react";
import {
  CheckCircle2,
  FileUp,
  Upload,
  X,
} from "lucide-react";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { DocumentIcon } from "@/components/weact/documents/document-icon";
import {
  discardDocumentUpload,
  finalizeDocumentUpload,
  prepareDocumentUpload,
} from "@/app/(_authenticated)/documents/actions";
import {
  DOCUMENT_ACCEPT,
  documentTitleFromFile,
  validateDocumentFile,
  type DocumentListItem,
  type DocumentMimeType,
} from "@/lib/documents";
import { putFileToSignedUrl } from "@/lib/documents-upload";
import { formatFileSize } from "@/lib/task-comment-text";
import { cn } from "@/lib/utils";

type DuplicateTarget = {
  documentId: string;
  title: string;
};

type UploadRow = {
  id: string;
  file: File;
  title: string;
  mimeType: DocumentMimeType | null;
  progress: number;
  status: "ready" | "uploading" | "done" | "failed";
  error: string | null;
  duplicate: DuplicateTarget | null;
  duplicateMode: "version" | "separate" | null;
};

function buildRows(
  files: File[],
  existing: DocumentListItem[],
): UploadRow[] {
  return files.map((file) => {
    const validation = validateDocumentFile(file);
    const duplicate =
      existing.find(
        (item) =>
          item.file_name?.toLowerCase() === file.name.trim().toLowerCase(),
      ) ?? null;

    return {
      id: crypto.randomUUID(),
      file,
      title: documentTitleFromFile(file.name),
      mimeType: validation.ok ? validation.mimeType : null,
      progress: 0,
      status: validation.ok ? "ready" : "failed",
      error: validation.ok ? null : validation.error,
      duplicate: duplicate
        ? { documentId: duplicate.id, title: duplicate.title }
        : null,
      duplicateMode: null,
    };
  });
}

export function UploadDocumentDialog({
  open,
  onOpenChange,
  folderId,
  folderName,
  documents,
  initialFiles,
  onUploaded,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  folderId: string;
  folderName: string;
  documents: DocumentListItem[];
  initialFiles: File[];
  onUploaded: () => void;
}) {
  const [rows, setRows] = useState<UploadRow[]>(() =>
    initialFiles.length > 0 ? buildRows(initialFiles, documents) : [],
  );
  const [running, setRunning] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);

  const inputRef = useRef<HTMLInputElement | null>(null);

  function updateRow(id: string, patch: Partial<UploadRow>) {
    setRows((current) =>
      current.map((row) => (row.id === id ? { ...row, ...patch } : row)),
    );
  }

  function addFiles(files: File[]) {
    if (files.length === 0 || running) return;
    const next = buildRows(files, documents);
    setRows((current) => [...current, ...next]);
    setFormError(null);
  }

  function removeRow(id: string) {
    if (running) return;
    setRows((current) => current.filter((row) => row.id !== id));
  }

  function handleDialogDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragging(false);
    addFiles(Array.from(event.dataTransfer.files));
  }

  async function startUpload() {
    if (running) return;

    const queue = rows.filter(
      (row) => row.status !== "done" && row.mimeType !== null,
    );

    if (queue.length === 0) {
      setFormError("Pilih berkas yang akan diunggah.");
      return;
    }

    const unresolved = queue.find(
      (row) => row.duplicate !== null && row.duplicateMode === null,
    );

    if (unresolved) {
      setFormError(
        `Pilih Versi baru atau Dokumen terpisah untuk berkas "${unresolved.file.name}".`,
      );
      return;
    }

    setRunning(true);
    setFormError(null);

    let success = 0;
    let failed = 0;

    for (const row of queue) {
      updateRow(row.id, {
        status: "uploading",
        progress: 1,
        error: null,
      });

      let preparedDocumentId: string | null = null;
      let preparedIsNew = false;

      try {
        const prepared = await prepareDocumentUpload({
          folder_id: folderId,
          document_id:
            row.duplicateMode === "version" && row.duplicate
              ? row.duplicate.documentId
              : null,
          file_name: row.file.name,
          title: row.title.trim() || documentTitleFromFile(row.file.name),
          size: row.file.size,
          mime_type: row.mimeType!,
        });

        if (!prepared.ok) {
          setRows((current) =>
            current.map((entry) =>
              entry.id === row.id
                ? { ...entry, status: "failed", error: prepared.error }
                : entry,
            ),
          );
          failed += 1;
          continue;
        }

        preparedDocumentId = prepared.upload.document_id;
        preparedIsNew = prepared.upload.is_new_document;

        await putFileToSignedUrl(
          prepared.upload.signed_url,
          row.file,
          row.mimeType!,
          (percent) => updateRow(row.id, { progress: percent }),
        );

        const finalized = await finalizeDocumentUpload({
          document_id: prepared.upload.document_id,
          path: prepared.upload.path,
          file_name: row.file.name,
          mime_type: row.mimeType!,
          note: null,
          is_new_document: prepared.upload.is_new_document,
        });

        if (!finalized.ok) {
          throw new Error(finalized.error);
        }

        updateRow(row.id, {
          status: "done",
          progress: 100,
          error: null,
        });
        success += 1;
      } catch (error) {
        const message =
          error instanceof Error
            ? error.message
            : "Berkas gagal diunggah. Coba lagi.";

        if (preparedDocumentId && preparedIsNew) {
          void discardDocumentUpload(preparedDocumentId);
        }

        setRows((current) =>
          current.map((entry) =>
            entry.id === row.id
              ? { ...entry, status: "failed", error: message }
              : entry,
          ),
        );
        failed += 1;
      }
    }

    setRunning(false);

    const invalid = rows.filter((row) => row.mimeType === null).length;
    const retryable = rows.filter(
      (row) => row.mimeType !== null && row.status !== "done",
    ).length;

    if (success > 0) {
      onUploaded();
    }

    if (success > 0 && failed === 0 && invalid === 0) {
      toast.success(`${success} dokumen berhasil diunggah`);
      onOpenChange(false);
      return;
    }

    if (success > 0) {
      toast.success(`${success} dokumen berhasil diunggah`);
    }

    if (failed > 0) {
      setFormError(
        `${failed} berkas gagal diunggah. Periksa pesan pada baris berkas.`,
      );
    } else if (invalid > 0) {
      setFormError(
        `${invalid} berkas tidak dapat diunggah. Periksa pesan pada baris berkas.`,
      );
    } else if (retryable > 0) {
      setFormError("Beberapa berkas belum selesai diunggah.");
    }
  }

  const uploadable = rows.filter(
    (row) => row.mimeType !== null && row.status !== "done",
  ).length;

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && running) return;
        onOpenChange(next);
      }}
    >
      <DialogContent
        className="sm:max-w-xl"
        onInteractOutside={(event) => {
          if (running) event.preventDefault();
        }}
      >
        <DialogHeader>
          <DialogTitle>Unggah dokumen</DialogTitle>
          <DialogDescription>
            Unggah ke folder &ldquo;{folderName}&rdquo;. PDF, Word, Excel,
            PowerPoint, CSV, PNG, atau JPG, maksimal 20 MB per berkas.
          </DialogDescription>
        </DialogHeader>

        <input
          ref={inputRef}
          type="file"
          accept={DOCUMENT_ACCEPT}
          multiple
          className="sr-only"
          onChange={(event) => {
            addFiles(Array.from(event.target.files ?? []));
            event.target.value = "";
          }}
          tabIndex={-1}
        />

        <div
          role="button"
          tabIndex={0}
          aria-label="Pilih berkas untuk diunggah"
          onClick={() => {
            if (!running) inputRef.current?.click();
          }}
          onKeyDown={(event) => {
            if ((event.key === "Enter" || event.key === " ") && !running) {
              event.preventDefault();
              inputRef.current?.click();
            }
          }}
          onDragOver={(event) => {
            event.preventDefault();
            if (!running) setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={handleDialogDrop}
          className={cn(
            "flex cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed px-4 py-5 text-center transition-colors",
            dragging
              ? "border-primary bg-primary/5"
              : "border-border bg-muted/40 hover:border-foreground/30",
            running && "pointer-events-none opacity-60",
          )}
        >
          <Upload className="size-5 text-muted-foreground" aria-hidden="true" />
          <p className="mt-2 text-sm font-medium text-foreground">
            Tarik berkas ke sini
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            atau klik untuk memilih beberapa berkas
          </p>
        </div>

        {rows.length > 0 ? (
          <ul className="max-h-[42vh] space-y-2 overflow-y-auto pr-1">
            {rows.map((row) => (
              <li
                key={row.id}
                className={cn(
                  "rounded-lg border px-3 py-3",
                  row.error ? "border-destructive/40" : "border-border",
                )}
              >
                <div className="flex items-start gap-2.5">
                  <DocumentIcon
                    mimeType={row.mimeType}
                    className="mt-0.5 size-5"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-foreground">
                          {row.file.name}
                        </p>
                        <p className="text-xs text-muted-foreground tnum">
                          {formatFileSize(row.file.size)}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        {row.status === "done" ? (
                          <CheckCircle2
                            className="size-4 text-primary"
                            aria-label="Selesai"
                          />
                        ) : null}
                        {!running && row.status !== "done" ? (
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-sm"
                            className="size-7 text-muted-foreground"
                            aria-label={`Hapus ${row.file.name} dari daftar`}
                            onClick={() => removeRow(row.id)}
                          >
                            <X className="size-4" aria-hidden="true" />
                          </Button>
                        ) : null}
                      </div>
                    </div>

                    <div className="mt-2 space-y-1">
                      <Label
                        htmlFor={`upload-title-${row.id}`}
                        className="text-[11px] text-muted-foreground"
                      >
                        Judul dokumen
                      </Label>
                      <Input
                        id={`upload-title-${row.id}`}
                        value={row.title}
                        maxLength={200}
                        disabled={
                          running ||
                          row.status === "done" ||
                          row.duplicateMode === "version"
                        }
                        onChange={(event) =>
                          updateRow(row.id, { title: event.target.value })
                        }
                        className="h-8 text-sm"
                      />
                    </div>

                    {row.duplicate ? (
                      <div className="mt-2 rounded-md border border-border bg-muted/50 px-2.5 py-2">
                        <p className="text-xs text-foreground">
                          Simpan sebagai versi baru dari &ldquo;
                          {row.duplicate.title}&rdquo;?
                        </p>
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          <Button
                            type="button"
                            size="sm"
                            variant={
                              row.duplicateMode === "version"
                                ? "default"
                                : "outline"
                            }
                            className="h-7 text-xs"
                            disabled={running || row.status === "done"}
                            aria-pressed={row.duplicateMode === "version"}
                            onClick={() =>
                              updateRow(row.id, {
                                duplicateMode: "version",
                                title: row.duplicate!.title,
                              })
                            }
                          >
                            Versi baru
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant={
                              row.duplicateMode === "separate"
                                ? "default"
                                : "outline"
                            }
                            className="h-7 text-xs"
                            disabled={running || row.status === "done"}
                            aria-pressed={row.duplicateMode === "separate"}
                            onClick={() =>
                              updateRow(row.id, {
                                duplicateMode: "separate",
                              })
                            }
                          >
                            Dokumen terpisah
                          </Button>
                        </div>
                      </div>
                    ) : null}

                    {row.status === "uploading" || row.status === "done" ? (
                      <div className="mt-2.5 flex items-center gap-2">
                        <Progress value={row.progress} className="h-1.5" />
                        <span className="w-10 shrink-0 text-right text-[11px] text-muted-foreground tnum">
                          {row.progress}%
                        </span>
                      </div>
                    ) : null}

                    {row.error ? (
                      <p
                        className="mt-1.5 text-xs text-destructive"
                        role="alert"
                      >
                        {row.error}
                      </p>
                    ) : null}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        ) : null}

        {formError ? (
          <p className="text-xs text-destructive" role="alert">
            {formError}
          </p>
        ) : null}

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            disabled={running}
            onClick={() => onOpenChange(false)}
          >
            {rows.some((row) => row.status === "done") ? "Tutup" : "Batal"}
          </Button>
          <Button
            type="button"
            disabled={running || uploadable === 0}
            onClick={() => void startUpload()}
          >
            <FileUp className="size-4" aria-hidden="true" />
            {running
              ? "Mengunggah…"
              : uploadable > 1
                ? `Unggah ${uploadable} berkas`
                : "Unggah"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
