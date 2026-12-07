"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  MoreHorizontal,
  Pencil,
  Plus,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { ROLE_LABELS, type OrgRole } from "@/lib/roles";
import { deleteRole } from "@/app/(_authenticated)/organisasi/actions";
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
import { EmptyState } from "@/components/weact/empty-state";
import { RoleFormDialog } from "@/components/weact/org/role-form-dialog";

export function OrgRoleManager({
  roles,
  roleUsage,
  canManageRoles,
}: {
  roles: OrgRole[];
  roleUsage: Map<string, number>;
  canManageRoles: boolean;
}) {
  const router = useRouter();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<OrgRole | undefined>(undefined);
  const [deleteTarget, setDeleteTarget] = useState<OrgRole | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  function openCreate() {
    setEditing(undefined);
    setDialogOpen(true);
  }

  function openEdit(role: OrgRole) {
    setEditing(role);
    setDialogOpen(true);
  }

  function askDelete(role: OrgRole) {
    setDeleteError(null);
    setDeleteTarget(role);
  }

  async function confirmDelete() {
    if (!deleteTarget) return;

    setDeleting(true);
    setDeleteError(null);
    const result = await deleteRole(deleteTarget.id);
    setDeleting(false);

    if (!result.ok) {
      setDeleteError(result.error);
      return;
    }

    toast.success("Peran dihapus.");
    setDeleteTarget(null);
    router.refresh();
  }

  return (
    <section className="overflow-hidden rounded-lg border border-border bg-card">
      <header className="flex flex-wrap items-start justify-between gap-3 border-b border-border px-4 py-3.5">
        <div>
          <h2 className="font-heading text-lg leading-snug font-semibold">
            Peran akses
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Label peran dan level akses yang menyertainya.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-xs text-muted-foreground tnum">
            {roles.length} peran
          </span>
          {canManageRoles ? (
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

      {!canManageRoles ? (
        <p className="border-b border-border/70 px-4 py-2 text-xs text-muted-foreground">
          Hanya Kepala Kantor yang dapat mengubah peran akses.
        </p>
      ) : null}

      {roles.length > 0 ? (
        <ul className="divide-y divide-border/70">
          {roles.map((role) => (
            <li
              key={role.id}
              className="flex items-start justify-between gap-2 px-4 py-2.5 hover:bg-muted/40"
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="text-sm font-medium break-words text-foreground">
                    {role.name}
                  </span>
                  <span className="rounded-[3px] border border-border px-1.5 py-0.5 text-[11px] text-muted-foreground">
                    {ROLE_LABELS[role.base_role]}
                  </span>
                  {role.is_system ? (
                    <Badge
                      variant="outline"
                      className="gap-1 text-[11px] font-normal"
                    >
                      <ShieldCheck aria-hidden="true" />
                      Sistem
                    </Badge>
                  ) : null}
                </div>
                <p className="mt-0.5 text-xs break-words text-muted-foreground">
                  {role.description ?? "Tanpa deskripsi"} ·{" "}
                  {roleUsage.get(role.id) ?? 0} pengguna
                </p>
              </div>

              {canManageRoles ? (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="size-11 shrink-0 text-muted-foreground md:size-8"
                      aria-label={`Aksi untuk ${role.name}`}
                    >
                      <MoreHorizontal aria-hidden="true" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-44">
                    <DropdownMenuItem onSelect={() => openEdit(role)}>
                      <Pencil aria-hidden="true" />
                      Ubah
                    </DropdownMenuItem>
                    {role.is_system ? null : (
                      <>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem
                          variant="destructive"
                          onSelect={() => askDelete(role)}
                        >
                          <Trash2 aria-hidden="true" />
                          Hapus
                        </DropdownMenuItem>
                      </>
                    )}
                  </DropdownMenuContent>
                </DropdownMenu>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState
          className="rounded-none border-0 bg-transparent py-10"
          icon={<ShieldCheck className="size-5" aria-hidden="true" />}
          title="Belum ada peran"
          description="Tambahkan peran akses pertama agar dapat dipilih pada akun pengguna."
          action={
            canManageRoles ? (
              <Button
                type="button"
                className="h-11 md:h-9"
                onClick={openCreate}
              >
                <Plus aria-hidden="true" />
                Tambah peran
              </Button>
            ) : undefined
          }
        />
      )}

      <RoleFormDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        role={editing}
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
              Hapus peran &ldquo;{deleteTarget?.name}&rdquo;?
            </AlertDialogTitle>
            <AlertDialogDescription>
              Peran hanya dapat dihapus bila bukan peran sistem dan belum
              dipakai pengguna.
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
