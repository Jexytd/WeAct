"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { RotateCcw, Trash2 } from "lucide-react";
import { toast } from "sonner";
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
import { EmptyState } from "@/components/weact/empty-state";
import { DocumentIcon } from "@/components/weact/documents/document-icon";
import { PageHeader } from "@/components/weact/page-header";
import {
  permanentlyDeleteDocument,
  restoreDocument,
} from "@/app/(_authenticated)/documents/actions";
import { formatRelative } from "@/lib/format";
import type { DocumentListItem } from "@/lib/documents";
import { formatFileSize } from "@/lib/task-comment-text";

function deletedLabel(item: DocumentListItem) {
  return item.deleted_at ? formatRelative(item.deleted_at) : "-";
}

export function TrashView({
  documents,
  canPermanentDelete,
}: {
  documents: DocumentListItem[];
  canPermanentDelete: boolean;
}) {
  const router = useRouter();
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [restoring, setRestoring] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DocumentListItem | null>(
    null,
  );
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const visible = documents.filter((item) => !hidden.has(item.id));

  async function restore(item: DocumentListItem) {
    if (restoring) return;

    setRestoring(item.id);
    const result = await restoreDocument(item.id);
    setRestoring(null);

    if (!result.ok) {
      toast.error(result.error);
      return;
    }

    setHidden((current) => new Set(current).add(item.id));
    toast.success("Dokumen dipulihkan");
    router.refresh();
  }

  async function removePermanently() {
    if (!deleteTarget || deleting) return;

    setDeleting(true);
    setDeleteError(null);

    const result = await permanentlyDeleteDocument(deleteTarget.id);

    if (!result.ok) {
      setDeleteError(result.error);
      setDeleting(false);
      return;
    }

    setHidden((current) => new Set(current).add(deleteTarget.id));
    setDeleting(false);
    setDeleteTarget(null);
    toast.success("Dokumen dihapus permanen");
    router.refresh();
  }

  return (
    <>
      <PageHeader
        title="Tempat sampah"
        description="Dokumen yang dihapus tersimpan 30 hari sebelum dihapus permanen."
      />

      {visible.length === 0 ? (
        <EmptyState
          className="mt-6"
          icon={<Trash2 className="size-8" aria-hidden="true" />}
          title="Tempat sampah kosong"
          description="Dokumen yang dihapus akan muncul di sini selama 30 hari."
          action={
            <Button asChild variant="outline">
              <Link href="/documents">Kembali ke dokumen</Link>
            </Button>
          }
        />
      ) : (
        <ul className="mt-6 divide-y divide-border/70 overflow-hidden rounded-lg border border-border bg-card">
          {visible.map((item) => (
            <li
              key={item.id}
              className="flex flex-col gap-3 px-3 py-3 md:flex-row md:items-center md:px-4"
            >
              <div className="flex min-w-0 flex-1 items-start gap-3">
                <DocumentIcon
                  mimeType={item.mime_type}
                  className="mt-0.5 size-5 shrink-0"
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-foreground">
                    {item.title}
                  </p>
                  <p className="mt-0.5 truncate text-xs text-muted-foreground">
                    {item.folder_name} · Dihapus{" "}
                    <span suppressHydrationWarning>{deletedLabel(item)}</span> ·{" "}
                    {item.size === null ? "—" : formatFileSize(item.size)}
                  </p>
                  <p className="mt-0.5 truncate text-[11px] text-muted-foreground md:hidden">
                    {item.file_name ?? "Tanpa berkas"}
                  </p>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-2 pl-8 md:pl-0">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-8"
                  disabled={restoring === item.id}
                  onClick={() => void restore(item)}
                >
                  <RotateCcw className="size-4" aria-hidden="true" />
                  {restoring === item.id ? "Memulihkan…" : "Pulihkan"}
                </Button>
                {canPermanentDelete ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-8 text-destructive hover:text-destructive"
                    onClick={() => {
                      setDeleteError(null);
                      setDeleteTarget(item);
                    }}
                  >
                    <Trash2 className="size-4" aria-hidden="true" />
                    Hapus permanen
                  </Button>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      )}

      <p className="mt-3 text-xs text-muted-foreground">
        {canPermanentDelete
          ? "Sebagai Kepala Kantor, Anda dapat menghapus permanen sebelum 30 hari."
          : "Hanya dokumen yang Anda hapus yang tampil di sini."}
      </p>

      <AlertDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open && !deleting) {
            setDeleteTarget(null);
            setDeleteError(null);
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Hapus permanen</AlertDialogTitle>
            <AlertDialogDescription>
              Hapus permanen &ldquo;{deleteTarget?.title}&rdquo;? Berkas dan
              seluruh versinya tidak dapat dikembalikan.
            </AlertDialogDescription>
          </AlertDialogHeader>
          {deleteError ? (
            <p className="text-xs text-destructive" role="alert">
              {deleteError}
            </p>
          ) : null}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Batal</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={deleting}
              onClick={(event) => {
                event.preventDefault();
                void removePermanently();
              }}
            >
              {deleting ? "Menghapus…" : "Hapus permanen"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
