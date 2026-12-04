"use client";

import { useState } from "react";
import { toast } from "sonner";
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
import { deleteDocument } from "@/app/(_authenticated)/documents/actions";
import type { DocumentListItem } from "@/lib/documents";

export function DeleteDocumentDialog({
  open,
  onOpenChange,
  document,
  onDeleted,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  document: DocumentListItem | null;
  onDeleted: () => void;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    if (!document || pending) return;

    setPending(true);
    setError(null);

    const result = await deleteDocument(document.id);

    if (!result.ok) {
      setError(result.error);
      setPending(false);
      return;
    }

    toast.success("Dokumen dipindahkan ke tempat sampah");
    setPending(false);
    onOpenChange(false);
    onDeleted();
  }

  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        if (!next) setError(null);
        onOpenChange(next);
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Hapus dokumen</AlertDialogTitle>
          <AlertDialogDescription>
            Hapus &ldquo;{document?.title}&rdquo;? Dokumen akan tersimpan di
            tempat sampah selama 30 hari sebelum dihapus permanen.
          </AlertDialogDescription>
        </AlertDialogHeader>
        {error ? (
          <p className="text-xs text-destructive" role="alert">
            {error}
          </p>
        ) : null}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>Batal</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={pending}
            onClick={(event) => {
              event.preventDefault();
              void submit();
            }}
          >
            {pending ? "Menghapus…" : "Hapus dokumen"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
