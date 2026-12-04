"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { createFolder } from "@/app/(_authenticated)/documents/actions";
import {
  folderPath,
  type DocumentFolder,
  type DocumentUnit,
} from "@/lib/documents";

export function FolderCreateDialog({
  open,
  onOpenChange,
  units,
  folders,
  defaultUnitId,
  defaultParentId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  units: DocumentUnit[];
  folders: DocumentFolder[];
  defaultUnitId?: string | null;
  defaultParentId?: string | null;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {open ? (
        <FolderCreateForm
          onOpenChange={onOpenChange}
          units={units}
          folders={folders}
          defaultUnitId={defaultUnitId}
          defaultParentId={defaultParentId}
        />
      ) : null}
    </Dialog>
  );
}

function FolderCreateForm({
  onOpenChange,
  units,
  folders,
  defaultUnitId,
  defaultParentId,
}: {
  onOpenChange: (open: boolean) => void;
  units: DocumentUnit[];
  folders: DocumentFolder[];
  defaultUnitId?: string | null;
  defaultParentId?: string | null;
}) {
  const router = useRouter();
  const [unitId, setUnitId] = useState(defaultUnitId ?? units[0]?.id ?? "");
  const [parentId, setParentId] = useState(defaultParentId ?? "none");
  const [name, setName] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const parentOptions = useMemo(
    () =>
      folders
        .filter((folder) => folder.unit_id === unitId)
        .map((folder) => ({
          id: folder.id,
          label: folderPath(folders, folder.id),
        }))
        .sort((a, b) => a.label.localeCompare(b.label, "id")),
    [folders, unitId],
  );

  const selectedUnit = units.find((unit) => unit.id === unitId);
  const selectedParent = parentOptions.find((option) => option.id === parentId);

  async function submit() {
    if (pending) return;

    if (!unitId) {
      setError("Pilih unit untuk folder ini.");
      return;
    }

    if (!name.trim()) {
      setError("Nama folder wajib diisi.");
      return;
    }

    setPending(true);
    setError(null);

    const result = await createFolder({
      name,
      unit_id: unitId,
      parent_id: parentId === "none" ? null : parentId,
    });

    if (!result.ok) {
      setError(result.error);
      setPending(false);
      return;
    }

    toast.success("Folder berhasil dibuat");
    setPending(false);
    onOpenChange(false);
    router.push(`/documents/${result.id}`);
    router.refresh();
  }

  return (
    <DialogContent className="sm:max-w-md">
      <DialogHeader>
        <DialogTitle>Folder baru</DialogTitle>
        <DialogDescription>
          Kelompokkan dokumen sesuai unit dan bagiannya.
        </DialogDescription>
      </DialogHeader>

      <div className="space-y-3">
        <div className="space-y-1.5">
          <Label htmlFor="folder-unit">Unit</Label>
          <Select
            value={unitId}
            onValueChange={(value) => {
              setUnitId(value);
              setParentId("none");
            }}
            disabled={pending || units.length <= 1}
          >
            <SelectTrigger id="folder-unit" className="w-full">
              <SelectValue placeholder="Pilih unit">
                {selectedUnit?.name}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              {units.map((unit) => (
                <SelectItem key={unit.id} value={unit.id}>
                  {unit.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="folder-parent">Folder induk</Label>
          <Select
            value={parentId}
            onValueChange={setParentId}
            disabled={pending}
          >
            <SelectTrigger id="folder-parent" className="w-full">
              <SelectValue placeholder="Tanpa folder induk">
                {parentId === "none"
                  ? "Tanpa folder induk"
                  : selectedParent?.label}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">Tanpa folder induk</SelectItem>
              {parentOptions.map((option) => (
                <SelectItem key={option.id} value={option.id}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="folder-name">Nama folder</Label>
          <Input
            id="folder-name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Misalnya: Arsip 2026"
            maxLength={120}
            disabled={pending}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                void submit();
              }
            }}
          />
        </div>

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
          onClick={() => onOpenChange(false)}
          disabled={pending}
        >
          Batal
        </Button>
        <Button type="button" onClick={() => void submit()} disabled={pending}>
          {pending ? "Membuat…" : "Buat folder"}
        </Button>
      </DialogFooter>
    </DialogContent>
  );
}
