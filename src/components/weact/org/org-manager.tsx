"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Briefcase,
  MoreHorizontal,
  Network,
  Pencil,
  Plus,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import {
  buildPositionTree,
  buildUnitTree,
  type OrgPerson,
  type OrgPosition,
  type OrgUnit,
} from "@/lib/org";
import { ROLE_LABELS, type OrgRole } from "@/lib/roles";
import {
  deletePosition,
  deleteRole,
  deleteUnit,
} from "@/app/(_authenticated)/organisasi/actions";
import { Button } from "@/components/ui/button";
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
import { UnitFormDialog } from "@/components/weact/org/unit-form-dialog";
import { PositionFormDialog } from "@/components/weact/org/position-form-dialog";
import { RoleFormDialog } from "@/components/weact/org/role-form-dialog";

type OrgManagerProps = {
  units: OrgUnit[];
  positions: OrgPosition[];
  people: OrgPerson[];
  roles: OrgRole[];
  roleUsage: Map<string, number>;
  canEdit: boolean;
  canManageRoles: boolean;
};

type UnitDialogState = { unit?: OrgUnit; parentId: string | null };
type PositionDialogState = {
  position?: OrgPosition;
  parentId: string | null;
};
type RoleDialogState = { role?: OrgRole };

type DeleteTarget = {
  kind: "unit" | "position" | "role";
  id: string;
  name: string;
};

function RowMenu({
  label,
  onEdit,
  onAddChild,
  onDelete,
}: {
  label: string;
  onEdit: () => void;
  onAddChild: () => void;
  onDelete: () => void;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-11 shrink-0 text-muted-foreground md:size-8"
          aria-label={`Aksi untuk ${label}`}
        >
          <MoreHorizontal aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-44">
        <DropdownMenuItem onSelect={onEdit}>
          <Pencil aria-hidden="true" />
          Ubah
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={onAddChild}>
          <Plus aria-hidden="true" />
          Tambah turunan
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive" onSelect={onDelete}>
          <Trash2 aria-hidden="true" />
          Hapus
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function OrgManager({
  units,
  positions,
  people,
  roles,
  roleUsage,
  canEdit,
  canManageRoles,
}: OrgManagerProps) {
  const router = useRouter();

  const [unitDialog, setUnitDialog] = useState<UnitDialogState | null>(null);
  const [unitDialogOpen, setUnitDialogOpen] = useState(false);
  const [positionDialog, setPositionDialog] =
    useState<PositionDialogState | null>(null);
  const [positionDialogOpen, setPositionDialogOpen] = useState(false);
  const [roleDialog, setRoleDialog] = useState<RoleDialogState | null>(null);
  const [roleDialogOpen, setRoleDialogOpen] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  const unitTree = useMemo(() => buildUnitTree(units), [units]);
  const positionTree = useMemo(() => buildPositionTree(positions), [positions]);

  const peopleByUnit = useMemo(() => {
    const map = new Map<string, number>();
    for (const person of people) {
      if (!person.unit_id) continue;
      map.set(person.unit_id, (map.get(person.unit_id) ?? 0) + 1);
    }
    return map;
  }, [people]);

  const positionsByUnit = useMemo(() => {
    const map = new Map<string, number>();
    for (const position of positions) {
      if (!position.unit_id) continue;
      map.set(position.unit_id, (map.get(position.unit_id) ?? 0) + 1);
    }
    return map;
  }, [positions]);

  const peopleByPosition = useMemo(() => {
    const map = new Map<string, OrgPerson[]>();
    for (const person of people) {
      if (!person.position_id) continue;
      const list = map.get(person.position_id) ?? [];
      list.push(person);
      map.set(person.position_id, list);
    }
    return map;
  }, [people]);

  const unitNames = useMemo(
    () => new Map(units.map((unit) => [unit.id, unit.name])),
    [units],
  );

  function openUnitDialog(state: UnitDialogState) {
    setUnitDialog(state);
    setUnitDialogOpen(true);
  }

  function openPositionDialog(state: PositionDialogState) {
    setPositionDialog(state);
    setPositionDialogOpen(true);
  }

  function openRoleDialog(state: RoleDialogState) {
    setRoleDialog(state);
    setRoleDialogOpen(true);
  }

  function askDelete(target: DeleteTarget) {
    setDeleteError(null);
    setDeleteTarget(target);
  }

  async function confirmDelete() {
    if (!deleteTarget) return;

    setDeleting(true);
    setDeleteError(null);

    const result =
      deleteTarget.kind === "unit"
        ? await deleteUnit(deleteTarget.id)
        : deleteTarget.kind === "position"
          ? await deletePosition(deleteTarget.id)
          : await deleteRole(deleteTarget.id);

    setDeleting(false);

    if (!result.ok) {
      setDeleteError(result.error);
      return;
    }

    toast.success(
      deleteTarget.kind === "unit"
        ? "Unit dihapus."
        : deleteTarget.kind === "position"
          ? "Jabatan dihapus."
          : "Peran dihapus.",
    );
    setDeleteTarget(null);
    router.refresh();
  }

  return (
    <div className="mt-6 grid items-start gap-4 lg:grid-cols-2 xl:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)_minmax(0,0.9fr)]">
      <section className="overflow-hidden rounded-lg border border-border bg-card">
        <header className="flex flex-wrap items-start justify-between gap-3 border-b border-border px-4 py-3.5">
          <div>
            <h2 className="font-heading text-lg leading-snug font-semibold">
              Unit kerja
            </h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Tempat tugas dan pegawai bernaung.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs text-muted-foreground tnum">
              {units.length} unit
            </span>
            {canEdit ? (
              <Button
                type="button"
                variant="outline"
                className="h-11 md:h-8"
                onClick={() => openUnitDialog({ parentId: null })}
              >
                <Plus aria-hidden="true" />
                Tambah
              </Button>
            ) : null}
          </div>
        </header>

        {unitTree.length > 0 ? (
          <ul className="divide-y divide-border/70">
            {unitTree.map((node) => (
              <UnitBranch
                key={node.id}
                node={node}
                peopleByUnit={peopleByUnit}
                positionsByUnit={positionsByUnit}
                canEdit={canEdit}
                onEdit={(unit) =>
                  openUnitDialog({ unit, parentId: unit.parent_id })
                }
                onAddChild={(parentId) => openUnitDialog({ parentId })}
                onDelete={(unit) =>
                  askDelete({ kind: "unit", id: unit.id, name: unit.name })
                }
              />
            ))}
          </ul>
        ) : (
          <EmptyState
            className="rounded-none border-0 bg-transparent py-10"
            icon={<Network className="size-5" aria-hidden="true" />}
            title="Belum ada unit"
            description="Mulai dari unit teratas, lalu tambahkan sub-unit di bawahnya."
            action={
              canEdit ? (
                <Button
                  type="button"
                  className="h-11 md:h-9"
                  onClick={() => openUnitDialog({ parentId: null })}
                >
                  <Plus aria-hidden="true" />
                  Tambah unit
                </Button>
              ) : undefined
            }
          />
        )}
      </section>

      <section className="overflow-hidden rounded-lg border border-border bg-card">
        <header className="flex flex-wrap items-start justify-between gap-3 border-b border-border px-4 py-3.5">
          <div>
            <h2 className="font-heading text-lg leading-snug font-semibold">
              Jabatan
            </h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Susunan atasan langsung dan pegawai yang mengisinya.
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
                onClick={() => openPositionDialog({ parentId: null })}
              >
                <Plus aria-hidden="true" />
                Tambah
              </Button>
            ) : null}
          </div>
        </header>

        {positionTree.length > 0 ? (
          <ul className="divide-y divide-border/70">
            {positionTree.map((node) => (
              <PositionBranch
                key={node.id}
                node={node}
                unitNames={unitNames}
                peopleByPosition={peopleByPosition}
                canEdit={canEdit}
                onEdit={(position) =>
                  openPositionDialog({
                    position,
                    parentId: position.parent_id,
                  })
                }
                onAddChild={(parentId) =>
                  openPositionDialog({ parentId })
                }
                onDelete={(position) =>
                  askDelete({
                    kind: "position",
                    id: position.id,
                    name: position.title,
                  })
                }
              />
            ))}
          </ul>
        ) : (
          <EmptyState
            className="rounded-none border-0 bg-transparent py-10"
            icon={<Briefcase className="size-5" aria-hidden="true" />}
            title="Belum ada jabatan"
            description="Tambahkan jabatan teratas, lalu susun bawahannya."
            action={
              canEdit ? (
                <Button
                  type="button"
                  className="h-11 md:h-9"
                  onClick={() => openPositionDialog({ parentId: null })}
                >
                  <Plus aria-hidden="true" />
                  Tambah jabatan
                </Button>
              ) : undefined
            }
          />
        )}
      </section>

      <section className="overflow-hidden rounded-lg border border-border bg-card lg:col-span-2 xl:col-span-1">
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
                onClick={() => openRoleDialog({})}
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
              <RoleRow
                key={role.id}
                role={role}
                usage={roleUsage.get(role.id) ?? 0}
                canEdit={canManageRoles}
                onEdit={() => openRoleDialog({ role })}
                onDelete={() =>
                  askDelete({ kind: "role", id: role.id, name: role.name })
                }
              />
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
                  onClick={() => openRoleDialog({})}
                >
                  <Plus aria-hidden="true" />
                  Tambah peran
                </Button>
              ) : undefined
            }
          />
        )}
      </section>

      <UnitFormDialog
        open={unitDialogOpen}
        onOpenChange={setUnitDialogOpen}
        units={units}
        unit={unitDialog?.unit}
        defaultParentId={unitDialog?.parentId ?? null}
      />

      <PositionFormDialog
        open={positionDialogOpen}
        onOpenChange={setPositionDialogOpen}
        units={units}
        positions={positions}
        position={positionDialog?.position}
        defaultParentId={positionDialog?.parentId ?? null}
      />

      <RoleFormDialog
        open={roleDialogOpen}
        onOpenChange={setRoleDialogOpen}
        role={roleDialog?.role}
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
              Hapus{" "}
              {deleteTarget?.kind === "unit"
                ? "unit"
                : deleteTarget?.kind === "position"
                  ? "jabatan"
                  : "peran"}{" "}
              &ldquo;{deleteTarget?.name}&rdquo;?
            </AlertDialogTitle>
            <AlertDialogDescription>
              {deleteTarget?.kind === "unit"
                ? "Unit hanya dapat dihapus bila tidak memiliki sub-unit, jabatan, tugas, atau pegawai."
                : deleteTarget?.kind === "position"
                  ? "Jabatan hanya dapat dihapus bila tidak memiliki bawahan atau pegawai."
                  : "Peran hanya dapat dihapus bila bukan peran sistem dan belum dipakai pengguna."}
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
            <AlertDialogCancel
              className="h-11 md:h-9"
              disabled={deleting}
            >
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
    </div>
  );
}

function UnitBranch({
  node,
  peopleByUnit,
  positionsByUnit,
  canEdit,
  onEdit,
  onAddChild,
  onDelete,
}: {
  node: ReturnType<typeof buildUnitTree>[number];
  peopleByUnit: Map<string, number>;
  positionsByUnit: Map<string, number>;
  canEdit: boolean;
  onEdit: (unit: OrgUnit) => void;
  onAddChild: (parentId: string) => void;
  onDelete: (unit: OrgUnit) => void;
}) {
  const peopleCount = peopleByUnit.get(node.id) ?? 0;
  const positionCount = positionsByUnit.get(node.id) ?? 0;

  return (
    <li>
      <div className="flex items-start justify-between gap-2 px-3 py-2.5 hover:bg-muted/40">
        <div className="min-w-0">
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
            <span className="text-sm font-medium break-words text-foreground">
              {node.name}
            </span>
            {node.short_name ? (
              <span className="rounded-[3px] bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground">
                {node.short_name}
              </span>
            ) : null}
          </div>
          <p className="mt-0.5 text-xs text-muted-foreground tnum">
            {peopleCount} pegawai · {positionCount} jabatan
          </p>
        </div>
        {canEdit ? (
          <RowMenu
            label={node.name}
            onEdit={() => onEdit(node)}
            onAddChild={() => onAddChild(node.id)}
            onDelete={() => onDelete(node)}
          />
        ) : null}
      </div>

      {node.children.length > 0 ? (
        <ul className="ml-4 divide-y divide-border/70 border-l border-border/80">
          {node.children.map((child) => (
            <UnitBranch
              key={child.id}
              node={child}
              peopleByUnit={peopleByUnit}
              positionsByUnit={positionsByUnit}
              canEdit={canEdit}
              onEdit={onEdit}
              onAddChild={onAddChild}
              onDelete={onDelete}
            />
          ))}
        </ul>
      ) : null}
    </li>
  );
}

function PositionBranch({
  node,
  unitNames,
  peopleByPosition,
  canEdit,
  onEdit,
  onAddChild,
  onDelete,
}: {
  node: ReturnType<typeof buildPositionTree>[number];
  unitNames: Map<string, string>;
  peopleByPosition: Map<string, OrgPerson[]>;
  canEdit: boolean;
  onEdit: (position: OrgPosition) => void;
  onAddChild: (parentId: string) => void;
  onDelete: (position: OrgPosition) => void;
}) {
  const holders = peopleByPosition.get(node.id) ?? [];
  const unitName = node.unit_id ? unitNames.get(node.unit_id) : null;

  return (
    <li>
      <div className="flex items-start justify-between gap-2 px-3 py-2.5 hover:bg-muted/40">
        <div className="min-w-0">
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
            <span className="text-sm font-medium break-words text-foreground">
              {node.title}
            </span>
            <span className="rounded-[3px] border border-border px-1.5 py-0.5 text-[11px] text-muted-foreground">
              {unitName ?? "Tanpa unit"}
            </span>
          </div>
          <p className="mt-0.5 text-xs break-words text-muted-foreground">
            {holders.length > 0
              ? holders.map((person) => person.full_name).join(" · ")
              : "Belum diisi"}
          </p>
        </div>
        {canEdit ? (
          <RowMenu
            label={node.title}
            onEdit={() => onEdit(node)}
            onAddChild={() => onAddChild(node.id)}
            onDelete={() => onDelete(node)}
          />
        ) : null}
      </div>

      {node.children.length > 0 ? (
        <ul className="ml-4 divide-y divide-border/70 border-l border-border/80">
          {node.children.map((child) => (
            <PositionBranch
              key={child.id}
              node={child}
              unitNames={unitNames}
              peopleByPosition={peopleByPosition}
              canEdit={canEdit}
              onEdit={onEdit}
              onAddChild={onAddChild}
              onDelete={onDelete}
            />
          ))}
        </ul>
      ) : null}
    </li>
  );
}

function RoleRow({
  role,
  usage,
  canEdit,
  onEdit,
  onDelete,
}: {
  role: OrgRole;
  usage: number;
  canEdit: boolean;
  onEdit: () => void;
  onDelete: () => void;
}) {
  return (
    <li className="flex items-start justify-between gap-2 px-3 py-2.5 hover:bg-muted/40">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="text-sm font-medium break-words text-foreground">
            {role.name}
          </span>
          <span className="rounded-[3px] border border-border px-1.5 py-0.5 text-[11px] text-muted-foreground">
            {ROLE_LABELS[role.base_role]}
          </span>
          {role.is_system ? (
            <span className="inline-flex items-center gap-1 rounded-[3px] bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground">
              <ShieldCheck className="size-3" aria-hidden="true" />
              Sistem
            </span>
          ) : null}
        </div>
        <p className="mt-0.5 text-xs break-words text-muted-foreground">
          {role.description ?? "Tanpa deskripsi"} · {usage} pengguna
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
              aria-label={`Aksi untuk ${role.name}`}
            >
              <MoreHorizontal aria-hidden="true" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-44">
            <DropdownMenuItem onSelect={onEdit}>
              <Pencil aria-hidden="true" />
              Ubah
            </DropdownMenuItem>
            {role.is_system ? null : (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem variant="destructive" onSelect={onDelete}>
                  <Trash2 aria-hidden="true" />
                  Hapus
                </DropdownMenuItem>
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      ) : null}
    </li>
  );
}
