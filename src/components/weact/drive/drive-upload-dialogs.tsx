"use client";

import { useRef, useState, type DragEvent } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  Paperclip,
  Upload,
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
import {
  discardDriveUpload,
  finalizeDriveUpload,
  prepareDriveUpload,
  prepareDriveVersionUpload,
} from "@/app/(_authenticated)/drive/actions";
import type { DriveUploadConflict } from "@/app/(_authenticated)/drive/actions";
import { putFileToSignedUrl } from "@/lib/documents-upload";
import {
  DRIVE_ACCEPT,
  MAX_DRIVE_FILE_SIZE,
  MAX_DRIVE_VERSION_NOTE,
  formatDriveSize,
  validateDriveFile,
  type DriveMimeType,
} from "@/lib/drive";
import { cn } from "@/lib/utils";

type UploadStatus =
  | "queued"
  | "uploading"
  | "done"
  | "error"
  | "conflict"
  | "skipped";

type UploadItem = {
  key: string;
  file: File;
  mimeType: DriveMimeType | null;
  status: UploadStatus;
  progress: number;
  error: string | null;
  conflict: DriveUploadConflict | null;
};

function uploadKey(file: File) {
  return `${file.name}:${file.size}:${file.lastModified}:${Math.random()
    .toString(36)
    .slice(2)}`;
}

function toUploadItem(file: File): UploadItem {
  const checked = validateDriveFile({
    name: file.name,
    size: file.size,
    type: file.type,
  });

  if (!checked.ok) {
    return {
      key: uploadKey(file),
      file,
      mimeType: null,
      status: "error",
      progress: 0,
      error: checked.error,
      conflict: null,
    };
  }

  return {
    key: uploadKey(file),
    file,
    mimeType: checked.mimeType,
    status: "queued",
    progress: 0,
    error: null,
    conflict: null,
  };
}

export function DriveUploadDialog({
  open,
  onOpenChange,
  folderId,
  folderName,
  initialFiles,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  folderId: string;
  folderName?: string;
  initialFiles?: File[];
}) {
  const router = useRouter();
  const [items, setItems] = useState<UploadItem[]>(
    () => initialFiles?.map(toUploadItem) ?? [],
  );
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const itemsRef = useRef<UploadItem[]>(items);
  const runningRef = useRef(false);

  function commit(next: UploadItem[]) {
    itemsRef.current = next;
    setItems(next);
  }

  function updateItem(key: string, patch: Partial<UploadItem>) {
    commit(
      itemsRef.current.map((item) =>
        item.key === key ? { ...item, ...patch } : item,
      ),
    );
  }

  function addFiles(list: FileList | File[]) {
    const incoming = Array.from(list);
    if (incoming.length === 0) return;

    commit([...itemsRef.current, ...incoming.map(toUploadItem)]);
    setDialogError(null);

    if (incoming.some((file) => file.size > MAX_DRIVE_FILE_SIZE)) {
      setDialogError("Sebagian berkas melebihi batas 20 MB.");
    }
  }

  async function uploadItem(
    item: UploadItem,
    conflictStrategy: "auto" | "version" | null,
    existingFileId: string | null,
  ): Promise<"conflict" | "done" | "error"> {
    if (!item.mimeType) return "error";

    updateItem(item.key, {
      status: "uploading",
      progress: 0,
      error: null,
      conflict: null,
    });

    const prepared = await prepareDriveUpload({
      folder_id: folderId,
      file_name: item.file.name,
      size: item.file.size,
      mime_type: item.mimeType,
      conflict: conflictStrategy,
      existing_file_id: existingFileId,
      note: note.trim() ? note.trim() : null,
    });

    if (!prepared.ok) {
      if (prepared.conflict) {
        updateItem(item.key, {
          status: "conflict",
          conflict: prepared.conflict,
          error: null,
        });
        return "conflict";
      }

      updateItem(item.key, {
        status: "error",
        error: prepared.error,
      });
      return "error";
    }

    const upload = prepared.upload;

    try {
      await putFileToSignedUrl(
        upload.signed_url,
        item.file,
        item.mimeType,
        (percent) => updateItem(item.key, { progress: percent }),
      );

      const finalized = await finalizeDriveUpload({
        file_id: upload.file_id,
        version_id: upload.version_id,
        path: upload.path,
      });

      if (!finalized.ok) {
        throw new Error(finalized.error);
      }

      updateItem(item.key, {
        status: "done",
        progress: 100,
        error: null,
      });
      return "done";
    } catch (error) {
      await discardDriveUpload({
        file_id: upload.file_id,
        version_id: upload.version_id,
      });
      updateItem(item.key, {
        status: "error",
        error:
          error instanceof Error
            ? error.message
            : "Berkas gagal diunggah. Coba lagi.",
      });
      return "error";
    }
  }

  async function runQueue() {
    if (runningRef.current) return;
    runningRef.current = true;
    setBusy(true);

    for (;;) {
      const next = itemsRef.current.find((item) => item.status === "queued");
      if (!next) break;

      const outcome = await uploadItem(next, null, null);
      if (outcome === "conflict") break;
    }

    runningRef.current = false;
    setBusy(false);
  }

  async function resolveConflict(
    item: UploadItem,
    strategy: "auto" | "version" | "skip",
  ) {
    if (!item.conflict) return;

    if (strategy === "skip") {
      updateItem(item.key, { status: "skipped", conflict: null });
      void runQueue();
      return;
    }

    if (strategy === "version" && !item.conflict.file_id) {
      setDialogError(
        "Nama sudah dipakai folder. Pilih ganti nama otomatis atau lewati.",
      );
      return;
    }

    setBusy(true);
    await uploadItem(
      item,
      strategy,
      strategy === "version" ? item.conflict.file_id : null,
    );
    setBusy(false);
    void runQueue();
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragging(false);
    if (busy) return;
    addFiles(event.dataTransfer.files);
  }

  function close() {
    if (busy) return;
    onOpenChange(false);
    if (itemsRef.current.some((item) => item.status === "done")) {
      router.refresh();
    }
  }

  const doneCount = items.filter((item) => item.status === "done").length;
  const pendingCount = items.filter(
    (item) => item.status === "queued" || item.status === "conflict",
  ).length;
  const hasConflict = items.some((item) => item.status === "conflict");

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) close();
        else onOpenChange(true);
      }}
    >
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Upload className="size-4" aria-hidden="true" />
            Unggah dari perangkat
          </DialogTitle>
          <DialogDescription>
            {folderName
              ? `Berkas disimpan di “${folderName}”.`
              : "Pilih berkas yang ingin disimpan ke Drive."}{" "}
            Maksimum 20 MB per berkas.
          </DialogDescription>
        </DialogHeader>

        <div
          onDragOver={(event) => {
            event.preventDefault();
            if (!busy) setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={handleDrop}
          className={cn(
            "rounded-lg border border-dashed border-border px-4 py-5 text-center transition-colors",
            dragging && "border-primary bg-secondary/40",
          )}
        >
          <Paperclip
            className="mx-auto mb-2 size-6 text-muted-foreground"
            aria-hidden="true"
          />
          <p className="text-sm text-foreground">
            Seret berkas ke sini atau pilih dari perangkat.
          </p>
          <p className="mt-1 text-[11px] text-muted-foreground">
            PDF, Word, Excel, PowerPoint, CSV, TXT, PNG, atau JPG.
          </p>
          <input
            ref={inputRef}
            type="file"
            multiple
            accept={DRIVE_ACCEPT}
            className="sr-only"
            onChange={(event) => {
              if (event.target.files) addFiles(event.target.files);
              event.target.value = "";
            }}
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="mt-3"
            disabled={busy}
            onClick={() => inputRef.current?.click()}
          >
            Pilih berkas
          </Button>
        </div>

        {items.length > 0 ? (
          <ul className="max-h-56 space-y-2 overflow-y-auto" aria-live="polite">
            {items.map((item) => (
              <li
                key={item.key}
                className="rounded-md border border-border px-3 py-2"
              >
                <div className="flex items-center gap-2">
                  {item.status === "done" ? (
                    <CheckCircle2
                      className="size-4 shrink-0 text-[#2f6b4a]"
                      aria-hidden="true"
                    />
                  ) : item.status === "error" ||
                    item.status === "conflict" ? (
                    <AlertTriangle
                      className="size-4 shrink-0 text-destructive"
                      aria-hidden="true"
                    />
                  ) : item.status === "uploading" ? (
                    <Loader2
                      className="size-4 shrink-0 animate-spin text-muted-foreground"
                      aria-hidden="true"
                    />
                  ) : (
                    <Paperclip
                      className="size-4 shrink-0 text-muted-foreground"
                      aria-hidden="true"
                    />
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-xs font-medium text-foreground">
                      {item.file.name}
                    </span>
                    <span className="block text-[11px] text-muted-foreground">
                      {formatDriveSize(item.file.size)}
                      {item.status === "done"
                        ? " · Selesai"
                        : item.status === "skipped"
                          ? " · Dilewati"
                          : item.status === "uploading"
                            ? ` · ${item.progress}%`
                            : ""}
                    </span>
                  </span>
                  <span className="text-[11px] text-muted-foreground">
                    {item.status === "queued" ? "Menunggu" : ""}
                  </span>
                </div>

                {item.status === "uploading" ? (
                  <Progress value={item.progress} className="mt-1.5" />
                ) : null}

                {item.error ? (
                  <p className="mt-1 text-[11px] text-destructive" role="alert">
                    {item.error}
                  </p>
                ) : null}

                {item.status === "conflict" && item.conflict ? (
                  <div className="mt-2 space-y-2 rounded-md bg-muted/60 px-2 py-1.5">
                    <p className="text-[11px] text-foreground">
                      {item.conflict.file_id
                        ? `Berkas “${item.conflict.name}” sudah ada. Pilih tindakan:`
                        : `Nama “${item.conflict.name}” sudah dipakai folder. Pilih tindakan:`}
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      <Button
                        type="button"
                        size="xs"
                        variant="outline"
                        disabled={busy}
                        onClick={() => void resolveConflict(item, "auto")}
                      >
                        Ganti nama otomatis
                      </Button>
                      {item.conflict.file_id ? (
                        <Button
                          type="button"
                          size="xs"
                          variant="outline"
                          disabled={busy}
                          onClick={() => void resolveConflict(item, "version")}
                        >
                          Simpan sebagai versi baru
                        </Button>
                      ) : null}
                      <Button
                        type="button"
                        size="xs"
                        variant="ghost"
                        disabled={busy}
                        onClick={() => void resolveConflict(item, "skip")}
                      >
                        Lewati
                      </Button>
                    </div>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        ) : null}

        <div className="space-y-1.5">
          <Label htmlFor="drive-upload-note">Catatan versi (opsional)</Label>
          <Input
            id="drive-upload-note"
            value={note}
            onChange={(event) => setNote(event.target.value)}
            maxLength={MAX_DRIVE_VERSION_NOTE}
            placeholder="Misalnya: Revisi setelah rapat"
            disabled={busy}
          />
        </div>

        {dialogError ? (
          <p className="text-xs text-destructive" role="alert">
            {dialogError}
          </p>
        ) : null}

        <DialogFooter className="gap-2 sm:justify-between">
          <p className="text-[11px] text-muted-foreground" role="status">
            {doneCount > 0 ? `${doneCount} berkas selesai. ` : ""}
            {pendingCount > 0 ? `${pendingCount} menunggu.` : ""}
          </p>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={close}
            >
              {doneCount > 0 ? "Tutup" : "Batal"}
            </Button>
            <Button
              type="button"
              disabled={
                busy ||
                hasConflict ||
                !items.some((item) => item.status === "queued")
              }
              onClick={() => void runQueue()}
            >
              {busy ? "Mengunggah…" : "Unggah"}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function NewDriveVersionDialog({
  open,
  onOpenChange,
  file,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  file: { id: string; name: string } | null;
}) {
  const router = useRouter();
  const [selected, setSelected] = useState<File | null>(null);
  const [note, setNote] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  async function submit() {
    if (!file || pending) return;

    if (!selected) {
      setError("Pilih berkas versi baru terlebih dahulu.");
      return;
    }

    const checked = validateDriveFile({
      name: selected.name,
      size: selected.size,
      type: selected.type,
    });

    if (!checked.ok) {
      setError(checked.error);
      return;
    }

    setPending(true);
    setError(null);

    const prepared = await prepareDriveVersionUpload({
      file_id: file.id,
      file_name: selected.name,
      size: selected.size,
      mime_type: checked.mimeType,
      note: note.trim() ? note.trim() : null,
    });

    if (!prepared.ok) {
      setError(prepared.error);
      setPending(false);
      return;
    }

    const upload = prepared.upload;

    try {
      await putFileToSignedUrl(
        upload.signed_url,
        selected,
        checked.mimeType,
      );

      const finalized = await finalizeDriveUpload({
        file_id: upload.file_id,
        version_id: upload.version_id,
        path: upload.path,
      });

      if (!finalized.ok) {
        throw new Error(finalized.error);
      }

      toast.success(`Versi ${finalized.version_number} berhasil diunggah`);
      setPending(false);
      onOpenChange(false);
      router.refresh();
    } catch (uploadError) {
      await discardDriveUpload({
        file_id: upload.file_id,
        version_id: upload.version_id,
      });
      setError(
        uploadError instanceof Error
          ? uploadError.message
          : "Berkas gagal diunggah. Coba lagi.",
      );
      setPending(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Unggah versi baru</DialogTitle>
          <DialogDescription>
            {file
              ? `Versi terbaru “${file.name}” akan diganti. Versi lama tetap tersimpan di riwayat.`
              : "Pilih berkas versi baru."}
          </DialogDescription>
        </DialogHeader>

        <input
          ref={inputRef}
          type="file"
          accept={DRIVE_ACCEPT}
          className="sr-only"
          onChange={(event) => {
            setSelected(event.target.files?.[0] ?? null);
            event.target.value = "";
          }}
        />

        <div className="space-y-3">
          <div className="rounded-lg border border-dashed border-border px-3 py-4 text-center">
            <p className="truncate text-sm text-foreground">
              {selected ? selected.name : "Belum ada berkas dipilih"}
            </p>
            <p className="mt-0.5 text-[11px] text-muted-foreground">
              {selected
                ? formatDriveSize(selected.size)
                : "PDF, Word, Excel, PowerPoint, CSV, TXT, PNG, atau JPG. Maksimum 20 MB."}
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="mt-2"
              disabled={pending}
              onClick={() => inputRef.current?.click()}
            >
              Pilih berkas
            </Button>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="drive-version-note">Catatan versi (opsional)</Label>
            <Input
              id="drive-version-note"
              value={note}
              onChange={(event) => setNote(event.target.value)}
              maxLength={MAX_DRIVE_VERSION_NOTE}
              placeholder="Misalnya: Perbaikan angka anggaran"
              disabled={pending}
            />
          </div>
        </div>

        {error ? (
          <p className="text-xs text-destructive" role="alert">
            {error}
          </p>
        ) : null}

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
            disabled={pending || !selected}
            onClick={() => void submit()}
          >
            {pending ? "Mengunggah…" : "Unggah versi"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
