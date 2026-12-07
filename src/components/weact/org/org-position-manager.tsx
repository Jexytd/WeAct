"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Briefcase,
  MoreHorizontal,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import {
  SCOPE_LABELS,
  type OrgPosition,
} from "@/lib/org";
import { ROLE_LABELS } from "@/lib/roles";
import { deletePosition } from "@/app/(_authenticated)/organisasi/actions";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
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
import { PositionFormDialog } from "@/components/weact/org/position-form-dialog";

const SCOPE_ORDER = { organization: 0, unit: 1, team: 2 } as const;

export function OrgPositionManager({
  positions,
  canEdit,
}: {
  positions: OrgPosition[];
  canEdit: boolean;
}) {
  const router = useRouter();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<OrgPosition | undefined>(undefined);
  const [deleteTarget, setDeleteTarget] = useState<OrgPosition | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  const ordered = useMemo(
    () =>
      [...positions].sort(
        (a, b) =>
          SCOPE_ORDER[a.scope] - SCOPE_ORDER[b.scope] ||
          a.sort_order - b.sort_order ||
          a.title.localeCompare(b.title, "id", { sensitivity: "base" }),
      ),
    [positions],
  );

  function openCreate() {
    setEditing(undefined);
    setDialogOpen(true);
  }

  function openEdit(position: OrgPosition) {
    setEditing(position);
    setDialogOpen(true);
  }

  function askDelete(position: OrgPosition) {
    setDeleteError(null);
    setDeleteTarget(position);
  }

  async function confirmDelete() {
    if (!deleteTarget) return;

    setDeleting(true);
    setDeleteError(null);
    const result = await deletePosition(deleteTarget.id);
    setDeleting(false);

    if (!result.ok) {
      setDeleteError(result.error);
      return;
    }

    toast.success("Jabatan dihapus.");
    setDeleteTarget(null);
    router.refresh();
  }

  return (
    <section className="overflow-hidden rounded-lg border border-border bg-card">
      <header className="flex flex-wrap items-start justify-between gap-3 border-b border-border px-4 py-3.5">
        <div>
          <h2 className="font-heading text-lg leading-snug font-semibold">
            Jabatan
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Template jabatan untuk keanggotaan unit dan tim.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-xs text-muted-foreground tnum">
            {positions.length} jabatan
          </span>
          {canEdit ? (
            <Button
              type="button"
              variant="outline"
              className="h-11 md:h-8"
              onClick={openCreate}
            >
              <Plus aria-hidden="true" />
              Tambah
            </Button>
          ) : null}
        </div>
      </header>

      {ordered.length > 0 ? (
        <ul className="divide-y divide-border/70">
          {ordered.map((position) => (
            <li
              key={position.id}
              className="flex items-start justify-between gap-2 px-4 py-2.5 hover:bg-muted/40"
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="text-sm font-medium break-words text-foreground">
                    {position.title}
                  </span>
                  <span className="rounded-[3px] border border-border px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground">
                    {position.code}
                  </span>
                  <Badge variant="outline" className="text-[11px] font-normal">
                    {SCOPE_LABELS[position.scope]}
                  </Badge>
                  {position.is_leader ? (
                    <Badge variant="secondary" className="text-[11px] font-normal">
                      Pemimpin
                    </Badge>
                  ) : null}
                  {position.is_acting ? (
                    <Badge variant="outline" className="text-[11px] font-normal">
                      Plt.
                    </Badge>
                  ) : null}
                  {!position.is_active ? (
                    <Badge
                      variant="outline"
                      className="text-[11px] font-normal text-muted-foreground"
                    >
                      Nonaktif
                    </Badge>
                  ) : null}
                </div>
                <p className="mt-0.5 text-xs break-words text-muted-foreground">
                  {position.default_role
                    ? `Saran peran: ${ROLE_LABELS[position.default_role]}`
                    : "Tanpa saran peran"}
                </p>
              </div>

              {canEdit ? (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="size-11 shrink-0 text-muted-foreground md:size-8"
                      aria-label={`Aksi untuk ${position.title}`}
                    >
                      <MoreHorizontal aria-hidden="true" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-44">
                    <DropdownMenuItem onSelect={() => openEdit(position)}>
                      <Pencil aria-hidden="true" />
                      Ubah
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      variant="destructive"
                      onSelect={() => askDelete(position)}
                    >
                      <Trash2 aria-hidden="true" />
                      Hapus
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <div className="flex flex-col items-center px-4 py-10 text-center">
          <Briefcase
            className="size-5 text-muted-foreground"
            aria-hidden="true"
          />
          <p className="mt-2 text-sm font-medium text-foreground">
            Belum ada jabatan
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            Tambahkan jabatan agar keanggotaan unit dan tim dapat dicatat.
          </p>
          {canEdit ? (
            <Button
              type="button"
              className="mt-4 h-11 md:h-9"
              onClick={openCreate}
            >
              <Plus aria-hidden="true" />
              Tambah jabatan
            </Button>
          ) : null}
        </div>
      )}

      <PositionFormDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        position={editing}
      />

      <AlertDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (open) return;
          setDeleteTarget(null);
          setDeleteError(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="font-heading text-lg">
              Hapus jabatan &ldquo;{deleteTarget?.title}&rdquo;?
            </AlertDialogTitle>
            <AlertDialogDescription>
              Jabatan hanya dapat dihapus bila belum dipakai riwayat
              keanggotaan. Bila sudah dipakai, nonaktifkan jabatan ini.
            </AlertDialogDescription>
          </AlertDialogHeader>

          {deleteError ? (
            <p
              role="alert"
              className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive"
            >
              {deleteError}
            </p>
          ) : null}

          <AlertDialogFooter>
            <AlertDialogCancel className="h-11 md:h-9" disabled={deleting}>
              Batal
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              className="h-11 md:h-9"
              disabled={deleting}
              onClick={(event) => {
                event.preventDefault();
                void confirmDelete();
              }}
            >
              {deleting ? "Menghapus…" : "Hapus"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
