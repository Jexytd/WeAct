"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import {
  deleteDispositionInstruction,
  saveDispositionInstruction,
} from "@/app/(_authenticated)/dispositions/actions";
import type { DispositionInstruction } from "@/lib/dispositions";
import { Button } from "@/components/ui/button";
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
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";

type InstructionAdminData = {
  instructions: DispositionInstruction[];
  usage: Record<string, number>;
};

type EditorState = {
  id: string | null;
  name: string;
  sort_order: number;
  is_active: boolean;
};

export function InstructionManager({ data }: { data: InstructionAdminData }) {
  const router = useRouter();
  const [editor, setEditor] = useState<EditorState | null>(null);
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [sortOrder, setSortOrder] = useState("0");
  const [isActive, setIsActive] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DispositionInstruction | null>(
    null,
  );
  const [deleting, setDeleting] = useState(false);

  const formKey = editor ? (editor.id ?? "new") : null;

  if (formKey !== activeKey) {
    setActiveKey(formKey);

    if (editor) {
      setName(editor.name);
      setSortOrder(String(editor.sort_order));
      setIsActive(editor.is_active);
      setError(null);
      setBusy(false);
    }
  }

  const nextOrder =
    data.instructions.reduce(
      (highest, instruction) => Math.max(highest, instruction.sort_order),
      0,
    ) + 1;

  function openCreate() {
    setEditor({
      id: null,
      name: "",
      sort_order: nextOrder,
      is_active: true,
    });
  }

  function openEdit(instruction: DispositionInstruction) {
    setEditor({
      id: instruction.id,
      name: instruction.name,
      sort_order: instruction.sort_order,
      is_active: instruction.is_active,
    });
  }

  function closeEditor() {
    if (busy) return;
    setEditor(null);
    setError(null);
  }

  async function handleSave() {
    const trimmed = name.trim();

    if (trimmed.length === 0) {
      setError("Nama instruksi wajib diisi.");
      return;
    }

    const order = Number(sortOrder);

    if (!Number.isInteger(order) || order < 0 || order > 999) {
      setError("Urutan harus berupa angka 0 sampai 999.");
      return;
    }

    setBusy(true);
    setError(null);

    try {
      const result = await saveDispositionInstruction({
        id: editor?.id ?? null,
        name: trimmed,
        sort_order: order,
        is_active: isActive,
      });

      if (!result.ok) {
        setError(result.error);
        return;
      }

      toast.success(editor?.id ? "Instruksi diperbarui." : "Instruksi ditambahkan.");
      setEditor(null);
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function toggleActive(instruction: DispositionInstruction) {
    if (pendingId) return;

    setPendingId(instruction.id);

    try {
      const result = await saveDispositionInstruction({
        id: instruction.id,
        name: instruction.name,
        sort_order: instruction.sort_order,
        is_active: !instruction.is_active,
      });

      if (!result.ok) {
        toast.error(result.error);
        return;
      }

      toast.success(
        instruction.is_active
          ? "Instruksi dinonaktifkan."
          : "Instruksi diaktifkan kembali.",
      );
      router.refresh();
    } finally {
      setPendingId(null);
    }
  }

  async function handleDelete() {
    if (!deleteTarget) return;

    setDeleting(true);

    try {
      const result = await deleteDispositionInstruction(deleteTarget.id);

      if (!result.ok) {
        toast.error(result.error);
        return;
      }

      toast.success("Instruksi dihapus.");
      setDeleteTarget(null);
      router.refresh();
    } finally {
      setDeleting(false);
    }
  }

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          {data.instructions.length} instruksi
        </p>
        <Button type="button" className="h-10" onClick={openCreate}>
          <Plus className="size-4" aria-hidden="true" />
          Tambah instruksi
        </Button>
      </div>

      <div className="mt-4 overflow-hidden rounded-lg border border-border bg-card">
        {data.instructions.length === 0 ? (
          <div className="px-4 py-10 text-center">
            <p className="text-sm font-medium text-foreground">
              Belum ada instruksi disposisi
            </p>
            <p className="mt-1 text-sm text-muted-foreground">
              Tambahkan instruksi agar pemberi disposisi dapat memilih arahan.
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-border/70">
            {data.instructions.map((instruction) => {
              const used = data.usage[instruction.id] ?? 0;
              const pending = pendingId === instruction.id;

              return (
                <li
                  key={instruction.id}
                  className="flex flex-wrap items-center gap-3 px-4 py-3"
                >
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-muted text-xs font-medium text-muted-foreground tnum">
                    {instruction.sort_order}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-foreground">
                      {instruction.name}
                    </p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {used === 0
                        ? "Belum dipakai"
                        : `Dipakai pada ${used} disposisi`}
                      {instruction.is_active ? "" : " · Nonaktif"}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Switch
                      checked={instruction.is_active}
                      disabled={pending}
                      onCheckedChange={() => void toggleActive(instruction)}
                      aria-label={`Aktifkan ${instruction.name}`}
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="size-9 text-muted-foreground"
                      aria-label={`Ubah ${instruction.name}`}
                      onClick={() => openEdit(instruction)}
                    >
                      <Pencil className="size-4" aria-hidden="true" />
                    </Button>
                    {used === 0 ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="size-9 text-muted-foreground hover:text-destructive"
                        aria-label={`Hapus ${instruction.name}`}
                        onClick={() => setDeleteTarget(instruction)}
                      >
                        <Trash2 className="size-4" aria-hidden="true" />
                      </Button>
                    ) : (
                      <span className="w-9" aria-hidden="true" />
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <Dialog
        open={editor !== null}
        onOpenChange={(open) => {
          if (!open) closeEditor();
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="font-heading text-lg">
              {editor?.id ? "Ubah instruksi" : "Tambah instruksi"}
            </DialogTitle>
            <DialogDescription>
              Instruksi tampil sebagai pilihan arahan saat membuat disposisi.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="instruction-name">Nama instruksi</Label>
              <Input
                id="instruction-name"
                value={name}
                maxLength={120}
                onChange={(event) => {
                  setName(event.target.value);
                  setError(null);
                }}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="instruction-order">Urutan</Label>
              <Input
                id="instruction-order"
                type="number"
                min={0}
                max={999}
                value={sortOrder}
                onChange={(event) => {
                  setSortOrder(event.target.value);
                  setError(null);
                }}
              />
              <p className="text-xs text-muted-foreground">
                Angka lebih kecil tampil lebih dahulu.
              </p>
            </div>

            <div className="flex items-center justify-between gap-4 rounded-md border border-border px-3 py-2.5">
              <div>
                <Label htmlFor="instruction-active">Aktif</Label>
                <p className="text-xs text-muted-foreground">
                  Instruksi nonaktif tidak dapat dipilih pada disposisi baru.
                </p>
              </div>
              <Switch
                id="instruction-active"
                checked={isActive}
                onCheckedChange={setIsActive}
              />
            </div>

            {error ? (
              <p className="text-sm text-destructive" role="alert">
                {error}
              </p>
            ) : null}
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              className="h-11 md:h-9"
              onClick={closeEditor}
              disabled={busy}
            >
              Batal
            </Button>
            <Button
              type="button"
              className="h-11 md:h-9"
              onClick={() => void handleSave()}
              disabled={busy}
            >
              {busy ? (
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              ) : null}
              Simpan
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open && !deleting) setDeleteTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Hapus instruksi?</AlertDialogTitle>
            <AlertDialogDescription>
              {deleteTarget
                ? `"${deleteTarget.name}" akan dihapus permanen. Instruksi yang sudah dipakai tidak dapat dihapus.`
                : ""}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Batal</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={deleting}
              onClick={(event) => {
                event.preventDefault();
                void handleDelete();
              }}
            >
              {deleting ? (
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              ) : null}
              Hapus
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
