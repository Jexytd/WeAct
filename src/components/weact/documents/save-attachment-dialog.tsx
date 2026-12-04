"use client";

import { useEffect, useState } from "react";import { FolderPlus } from "lucide-react";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  listUploadableFolders,
  saveTaskAttachmentToDocument,
} from "@/app/(_authenticated)/documents/actions";
import type { UploadableFolder } from "@/lib/documents";

export function SaveAttachmentDialog({
  open,
  onOpenChange,
  taskId,
  attachmentId,
  attachmentName,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  taskId: string;
  attachmentId: string;
  attachmentName: string;
}) {
  const [folders, setFolders] = useState<UploadableFolder[]>([]);
  const [loading, setLoading] = useState(true);
  const [folderId, setFolderId] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    listUploadableFolders()
      .then((items) => {
        if (cancelled) return;
        setFolders(items);
        setFolderId(items[0]?.id ?? "");
      })
      .catch(() => {
        if (!cancelled) {
          setError("Folder belum dapat dimuat. Coba lagi.");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  async function submit() {
    if (pending) return;

    if (!folderId) {
      setError("Pilih folder tujuan.");
      return;
    }

    setPending(true);
    setError(null);

    const result = await saveTaskAttachmentToDocument({
      task_id: taskId,
      attachment_id: attachmentId,
      folder_id: folderId,
    });

    if (!result.ok) {
      setError(result.error);
      setPending(false);
      return;
    }

    setPending(false);
    onOpenChange(false);
    toast.success("Lampiran disimpan sebagai dokumen");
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
          <DialogTitle>Simpan ke Dokumen</DialogTitle>
          <DialogDescription>
            Salin &ldquo;{attachmentName}&rdquo; sebagai dokumen versi 1 pada
            folder yang dipilih.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-1.5">
          <Label htmlFor="save-attachment-folder">Folder tujuan</Label>
          <Select
            value={folderId}
            onValueChange={(value) => {
              setFolderId(value);
              setError(null);
            }}
            disabled={loading || pending || folders.length === 0}
          >
            <SelectTrigger id="save-attachment-folder" className="w-full">
              <SelectValue
                placeholder={loading ? "Memuat folder…" : "Pilih folder"}
              >
                {folders.find((folder) => folder.id === folderId)?.path}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              {folders.map((folder) => (
                <SelectItem key={folder.id} value={folder.id}>
                  {folder.path}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {!loading && folders.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              Belum ada folder yang dapat Anda unggahi. Buat folder terlebih
              dahulu di halaman Dokumen.
            </p>
          ) : null}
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
            disabled={pending || loading || !folderId}
            onClick={() => void submit()}
          >
            <FolderPlus className="size-4" aria-hidden="true" />
            {pending ? "Menyimpan…" : "Simpan dokumen"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
