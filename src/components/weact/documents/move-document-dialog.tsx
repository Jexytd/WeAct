"use client";

import { useMemo, useState } from "react";
import { FolderInput } from "lucide-react";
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
import { moveDocument } from "@/app/(_authenticated)/documents/actions";
import {
  folderPath,
  type DocumentFolder,
  type DocumentListItem,
} from "@/lib/documents";

export function MoveDocumentDialog({
  open,
  onOpenChange,
  document,
  folders,
  onMoved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  document: DocumentListItem | null;
  folders: DocumentFolder[];
  onMoved: () => void;
}) {
  const [targetId, setTargetId] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const options = useMemo(
    () =>
      folders
        .filter((folder) => folder.id !== document?.folder_id)
        .map((folder) => ({
          id: folder.id,
          label: folderPath(folders, folder.id),
        }))
        .sort((a, b) => a.label.localeCompare(b.label, "id")),
    [folders, document],
  );

  async function submit() {
    if (!document || pending) return;

    if (!targetId) {
      setError("Pilih folder tujuan.");
      return;
    }

    setPending(true);
    setError(null);

    const result = await moveDocument(document.id, targetId);

    if (!result.ok) {
      setError(result.error);
      setPending(false);
      return;
    }

    toast.success("Dokumen dipindahkan");
    setPending(false);
    onOpenChange(false);
    onMoved();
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
          <DialogTitle>Pindahkan dokumen</DialogTitle>
          <DialogDescription>
            Pindahkan &ldquo;{document?.title}&rdquo; ke folder lain pada unit
            yang sama.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-1.5">
          <Label htmlFor="move-folder">Folder tujuan</Label>
          <Select
            value={targetId}
            onValueChange={(value) => {
              setTargetId(value);
              setError(null);
            }}
            disabled={pending}
          >
            <SelectTrigger id="move-folder" className="w-full">
              <SelectValue placeholder="Pilih folder">
                {options.find((option) => option.id === targetId)?.label}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              {options.map((option) => (
                <SelectItem key={option.id} value={option.id}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {options.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              Belum ada folder lain pada unit ini.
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
            disabled={pending || options.length === 0}
            onClick={() => void submit()}
          >
            <FolderInput className="size-4" aria-hidden="true" />
            {pending ? "Memindahkan…" : "Pindahkan"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
