"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { deleteTask } from "@/app/(_authenticated)/tugas/actions";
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

type TaskDeleteDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  taskId: string;
  taskTitle: string;
  redirectTo?: string;
};

export function TaskDeleteDialog({
  open,
  onOpenChange,
  taskId,
  taskTitle,
  redirectTo,
}: TaskDeleteDialogProps) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function confirmDelete() {
    setBusy(true);
    setError(null);

    const result = await deleteTask(taskId);

    setBusy(false);

    if (!result.ok) {
      setError(result.error);
      return;
    }

    toast.success("Tugas dihapus.");
    onOpenChange(false);

    if (redirectTo) {
      router.push(redirectTo);
    }

    router.refresh();
  }

  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        if (next) return;
        if (busy) return;
        setError(null);
        onOpenChange(false);
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle className="font-heading text-lg">
            Hapus tugas “{taskTitle}”?
          </AlertDialogTitle>
          <AlertDialogDescription>
            Tugas dan riwayat statusnya dihapus permanen. Subtask di dalamnya
            ikut terhapus.
          </AlertDialogDescription>
        </AlertDialogHeader>

        {error ? (
          <p
            role="alert"
            className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive"
          >
            {error}
          </p>
        ) : null}

        <AlertDialogFooter>
          <AlertDialogCancel className="h-11 md:h-9" disabled={busy}>
            Batal
          </AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            className="h-11 md:h-9"
            disabled={busy}
            onClick={(event) => {
              event.preventDefault();
              void confirmDelete();
            }}
          >
            {busy ? "Menghapus…" : "Hapus tugas"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
