"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  KeyRound,
  MoreHorizontal,
  Pencil,
  Plus,
  Search,
  UserCheck,
  UsersRound,
  UserX,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { subtreeIds } from "@/lib/tree";
import {
  flattenUnits,
  type OrgPosition,
  type OrgUnit,
} from "@/lib/org";
import {
  ROLE_LABELS,
  type AppRole,
  type OrgRole,
} from "@/lib/roles";
import type { ManagedUser, TemporaryPassword } from "@/lib/user";
import {
  resetUserPassword,
  setUserActive,
} from "@/app/(_authenticated)/pengguna/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { EmptyState } from "@/components/weact/empty-state";
import { UserCreateDialog } from "@/components/weact/users/user-create-dialog";
import { UserEditDialog } from "@/components/weact/users/user-edit-dialog";

type StatusFilter = "all" | "active" | "inactive";

type UserManagerProps = {
  users: ManagedUser[];
  units: OrgUnit[];
  positions: OrgPosition[];
  roles: OrgRole[];
  currentUserId: string;
};

export function UserManager({
  users,
  units,
  positions,
  roles,
  currentUserId,
}: UserManagerProps) {
  const router = useRouter();

  const [query, setQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState<string>("all");
  const [unitFilterId, setUnitFilterId] = useState("all");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");

  const [createOpen, setCreateOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<ManagedUser | null>(null);
  const [editOpen, setEditOpen] = useState(false);

  const [resetTarget, setResetTarget] = useState<ManagedUser | null>(null);
  const [resetResult, setResetResult] = useState<TemporaryPassword | null>(
    null,
  );
  const [resetError, setResetError] = useState<string | null>(null);
  const [resetting, setResetting] = useState(false);

  const [statusTarget, setStatusTarget] = useState<ManagedUser | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [statusBusy, setStatusBusy] = useState(false);

  const unitSubtree = useMemo(
    () => (unitFilterId === "all" ? null : subtreeIds(units, unitFilterId)),
    [units, unitFilterId],
  );

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();

    return users.filter((user) => {
      if (roleFilter !== "all" && user.role_id !== roleFilter) return false;

      if (
        unitSubtree &&
        (!user.unit_id || !unitSubtree.has(user.unit_id))
      ) {
        return false;
      }

      if (statusFilter === "active" && !user.is_active) return false;
      if (statusFilter === "inactive" && user.is_active) return false;

      if (needle) {
        const haystack = `${user.full_name} ${user.email}`.toLowerCase();
        if (!haystack.includes(needle)) return false;
      }

      return true;
    });
  }, [users, query, roleFilter, unitSubtree, statusFilter]);

  function resetFilters() {    setQuery("");
    setRoleFilter("all");
    setUnitFilterId("all");
    setStatusFilter("all");
  }

  function openEdit(user: ManagedUser) {
    setEditTarget(user);
    setEditOpen(true);
  }

  function openReset(user: ManagedUser) {
    setResetTarget(user);
    setResetResult(null);
    setResetError(null);
  }

  function closeReset() {
    setResetTarget(null);
    setResetResult(null);
    setResetError(null);
  }

  async function confirmReset() {
    if (!resetTarget) return;

    setResetting(true);
    setResetError(null);

    const result = await resetUserPassword(resetTarget.id);

    setResetting(false);

    if (!result.ok) {
      setResetError(result.error);
      return;
    }

    setResetResult({
      name: resetTarget.full_name,
      email: resetTarget.email,
      password: result.password,
    });
  }

  async function copyPassword() {
    if (!resetResult) return;

    try {
      await navigator.clipboard.writeText(
        `Email: ${resetResult.email}\nKata sandi: ${resetResult.password}`,
      );
      toast.success("Email dan kata sandi disalin.");
    } catch {
      toast.error("Tidak dapat menyalin. Salin manual dari kotak.");
    }
  }

  function askStatus(user: ManagedUser) {
    setStatusError(null);
    setStatusTarget(user);
  }

  async function confirmStatus() {
    if (!statusTarget) return;

    const nextActive = !statusTarget.is_active;
    setStatusBusy(true);
    setStatusError(null);

    const result = await setUserActive(statusTarget.id, nextActive);

    setStatusBusy(false);

    if (!result.ok) {
      setStatusError(result.error);
      return;
    }

    toast.success(
      nextActive ? "Akun diaktifkan kembali." : "Akun dinonaktifkan.",
    );
    setStatusTarget(null);
    router.refresh();
  }

  const unitOptions = flattenUnits(units);

  return (
    <section className="mt-6 overflow-hidden rounded-lg border border-border bg-card">
      <header className="border-b border-border px-4 py-3.5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-heading text-lg leading-snug font-semibold">
              Akun pengguna
            </h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Akun pegawai, peran, dan penempatannya.
            </p>
          </div>
          <Button
            type="button"
            className="h-11 md:h-8"
            onClick={() => setCreateOpen(true)}
          >
            <Plus aria-hidden="true" />
            Tambah pengguna
          </Button>
        </div>

        <div className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,0.9fr)_minmax(0,1.1fr)_minmax(0,0.8fr)]">
          <div className="relative">
            <Search
              className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Cari nama atau email"
              aria-label="Cari pengguna"
              className="h-11 w-full pl-8 md:h-9"
            />
          </div>

          <Select
            value={roleFilter}
            onValueChange={setRoleFilter}
          >
            <SelectTrigger
              aria-label="Saring peran"
              className="h-11 w-full md:h-9"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Semua peran</SelectItem>
              {roles.map((role) => (
                <SelectItem key={role.id} value={role.id}>
                  {role.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select value={unitFilterId} onValueChange={setUnitFilterId}>
            <SelectTrigger
              aria-label="Saring unit"
              className="h-11 w-full md:h-9"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Semua unit</SelectItem>
              {unitOptions.map(({ unit, depth }) => (
                <SelectItem
                  key={unit.id}
                  value={unit.id}
                  style={{ paddingLeft: `${0.375 + depth * 0.75}rem` }}
                >
                  {unit.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select
            value={statusFilter}
            onValueChange={(value) => setStatusFilter(value as StatusFilter)}
          >
            <SelectTrigger
              aria-label="Saring status"
              className="h-11 w-full md:h-9"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Semua status</SelectItem>
              <SelectItem value="active">Aktif</SelectItem>
              <SelectItem value="inactive">Nonaktif</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <p className="mt-2 text-xs text-muted-foreground tnum">
          Menampilkan {filtered.length} dari {users.length} akun
        </p>
      </header>

      {filtered.length > 0 ? (
        <>
          <div className="hidden grid-cols-[minmax(0,1.5fr)_minmax(0,0.9fr)_minmax(0,1.2fr)_minmax(0,0.65fr)_2.75rem] gap-4 border-b border-border bg-muted/40 px-4 py-2 text-xs font-medium text-muted-foreground md:grid">
            <span>Nama</span>
            <span>Peran</span>
            <span>Unit & jabatan</span>
            <span>Status</span>
            <span className="sr-only">Aksi</span>
          </div>

          <ul className="divide-y divide-border/70">
            {filtered.map((user) => (
              <UserRow
                key={user.id}
                user={user}
                isSelf={user.id === currentUserId}
                onEdit={() => openEdit(user)}
                onResetPassword={() => openReset(user)}
                onToggleActive={() => askStatus(user)}
              />
            ))}
          </ul>
        </>
      ) : users.length === 0 ? (
        <EmptyState
          className="rounded-none border-0 bg-transparent py-10"
          icon={<UsersRound className="size-5" aria-hidden="true" />}
          title="Belum ada akun"
          description="Tambahkan akun pegawai pertama, lalu tetapkan peran dan unitnya."
          action={
            <Button
              type="button"
              className="h-11 md:h-9"
              onClick={() => setCreateOpen(true)}
            >
              <Plus aria-hidden="true" />
              Tambah pengguna
            </Button>
          }
        />
      ) : (
        <EmptyState
          className="rounded-none border-0 bg-transparent py-10"
          icon={<Search className="size-5" aria-hidden="true" />}
          title="Tidak ada akun yang cocok"
          description="Ubah kata kunci atau saringan untuk melihat akun lain."
          action={
            <Button
              type="button"
              variant="outline"
              className="h-11 md:h-9"
              onClick={resetFilters}
            >
              Hapus filter
            </Button>
          }
        />
      )}

      <UserCreateDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        units={units}
        positions={positions}
        roles={roles}
      />

      <UserEditDialog
        open={editOpen}
        onOpenChange={setEditOpen}
        user={editTarget}
        units={units}
        positions={positions}
        roles={roles}
        isSelf={editTarget?.id === currentUserId}
      />

      <Dialog
        open={resetTarget !== null}
        onOpenChange={(next) => {
          if (!next && !resetting) closeReset();
        }}
      >
        <DialogContent className="sm:max-w-md">
          {resetResult ? (
            <>
              <DialogHeader>
                <DialogTitle className="font-heading text-xl">
                  Kata sandi sementara
                </DialogTitle>
                <DialogDescription>
                  Sampaikan kepada {resetResult.name} melalui saluran yang
                  aman. Kata sandi ini tidak ditampilkan lagi.
                </DialogDescription>
              </DialogHeader>

              <dl className="space-y-3 rounded-md border border-border bg-muted/30 px-3.5 py-3">
                <div>
                  <dt className="text-xs font-medium text-muted-foreground">
                    Email
                  </dt>
                  <dd className="mt-0.5 font-mono text-sm break-all text-foreground">
                    {resetResult.email}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-medium text-muted-foreground">
                    Kata sandi baru
                  </dt>
                  <dd className="mt-0.5 font-mono text-sm break-all text-foreground">
                    {resetResult.password}
                  </dd>
                </div>
              </dl>

              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  className="h-11 md:h-9"
                  onClick={copyPassword}
                >
                  Salin semua
                </Button>
                <Button
                  type="button"
                  className="h-11 md:h-9"
                  onClick={closeReset}
                >
                  Selesai
                </Button>
              </DialogFooter>
            </>
          ) : (
            <>
              <DialogHeader>
                <DialogTitle className="font-heading text-xl">
                  Atur ulang kata sandi?
                </DialogTitle>
                <DialogDescription>
                  Kata sandi lama {resetTarget?.full_name ?? "pengguna"} langsung
                  tidak berlaku. Kata sandi sementara baru akan ditampilkan satu
                  kali.
                </DialogDescription>
              </DialogHeader>

              {resetError ? (
                <p
                  role="alert"
                  className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive"
                >
                  {resetError}
                </p>
              ) : null}

              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  className="h-11 md:h-9"
                  onClick={closeReset}
                  disabled={resetting}
                >
                  Batal
                </Button>
                <Button
                  type="button"
                  className="h-11 md:h-9"
                  onClick={() => void confirmReset()}
                  disabled={resetting}
                >
                  {resetting ? "Membuat…" : "Buat kata sandi baru"}
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={statusTarget !== null}
        onOpenChange={(open) => {
          if (open) return;
          if (statusBusy) return;
          setStatusTarget(null);
          setStatusError(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="font-heading text-lg">
              {statusTarget?.is_active
                ? `Nonaktifkan akun “${statusTarget.full_name}”?`
                : `Aktifkan kembali akun “${statusTarget?.full_name}”?`}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {statusTarget?.is_active
                ? "Akun tidak dapat masuk lagi. Tugas dan riwayatnya tetap tersimpan."
                : "Akun dapat masuk lagi dan kembali muncul pada pilihan pelaksana tugas."}
            </AlertDialogDescription>
          </AlertDialogHeader>

          {statusError ? (
            <p
              role="alert"
              className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive"
            >
              {statusError}
            </p>
          ) : null}

          <AlertDialogFooter>
            <AlertDialogCancel className="h-11 md:h-9" disabled={statusBusy}>
              Batal
            </AlertDialogCancel>
            <AlertDialogAction
              variant={statusTarget?.is_active ? "destructive" : "default"}
              className="h-11 md:h-9"
              disabled={statusBusy}
              onClick={(event) => {
                event.preventDefault();
                void confirmStatus();
              }}
            >
              {statusBusy
                ? "Menyimpan…"
                : statusTarget?.is_active
                  ? "Nonaktifkan"
                  : "Aktifkan"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}

function UserRow({
  user,
  isSelf,
  onEdit,
  onResetPassword,
  onToggleActive,
}: {
  user: ManagedUser;
  isSelf: boolean;
  onEdit: () => void;
  onResetPassword: () => void;
  onToggleActive: () => void;
}) {
  return (
    <li className="px-4 py-3 hover:bg-muted/30">
      <div className="flex items-start justify-between gap-3 md:hidden">
        <Identity user={user} />
        <UserRowMenu
          user={user}
          isSelf={isSelf}
          onEdit={onEdit}
          onResetPassword={onResetPassword}
          onToggleActive={onToggleActive}
        />
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 md:hidden">
        <RoleChip role={user.role} roleName={user.role_name} />
        <Meta user={user} />
        <ActiveChip active={user.is_active} />
      </div>

      <div className="hidden grid-cols-[minmax(0,1.5fr)_minmax(0,0.9fr)_minmax(0,1.2fr)_minmax(0,0.65fr)_2.75rem] items-center gap-4 md:grid">
        <Identity user={user} />
        <div>
          <RoleChip role={user.role} roleName={user.role_name} />
        </div>
        <div className="min-w-0">
          <p className="truncate text-sm text-foreground">
            {user.unit_name ?? "Tanpa unit"}
          </p>
          <p className="truncate text-xs text-muted-foreground">
            {user.position_title ?? "Tanpa jabatan"}
          </p>
        </div>
        <div>
          <ActiveChip active={user.is_active} />
        </div>
        <div className="flex justify-end">
          <UserRowMenu
            user={user}
            isSelf={isSelf}
            onEdit={onEdit}
            onResetPassword={onResetPassword}
            onToggleActive={onToggleActive}
          />
        </div>
      </div>
    </li>
  );
}

function Identity({ user }: { user: ManagedUser }) {
  return (
    <div className="min-w-0">
      <p className="text-sm font-medium break-words text-foreground">
        {user.full_name}
        {user.is_active ? null : (
          <span className="ml-2 text-xs font-normal text-muted-foreground">
            nonaktif
          </span>
        )}
      </p>
      <p className="mt-0.5 text-xs break-all text-muted-foreground">
        {user.email}
      </p>
    </div>
  );
}

function Meta({ user }: { user: ManagedUser }) {
  return (
    <span className="text-xs text-muted-foreground">
      {user.unit_name ?? "Tanpa unit"}
      {user.position_title ? ` · ${user.position_title}` : ""}
    </span>
  );
}

function RoleChip({
  role,
  roleName,
}: {
  role: AppRole;
  roleName: string | null;
}) {
  return (
    <span className="inline-flex rounded-[3px] border border-border px-1.5 py-0.5 text-[11px] whitespace-nowrap text-muted-foreground">
      {roleName ?? ROLE_LABELS[role]}
    </span>
  );
}

function ActiveChip({ active }: { active: boolean }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-[4px] border px-2 py-0.5 text-xs font-medium whitespace-nowrap",
        active
          ? "border-status-done-foreground/20 bg-status-done text-status-done-foreground"
          : "border-border bg-muted text-muted-foreground",
      )}
    >
      <span
        className={cn(
          "size-1.5 rounded-full",
          active ? "bg-status-done-foreground" : "bg-muted-foreground",
        )}
        aria-hidden="true"
      />
      {active ? "Aktif" : "Nonaktif"}
    </span>
  );
}

function UserRowMenu({
  user,
  isSelf,
  onEdit,
  onResetPassword,
  onToggleActive,
}: {
  user: ManagedUser;
  isSelf: boolean;
  onEdit: () => void;
  onResetPassword: () => void;
  onToggleActive: () => void;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-11 shrink-0 text-muted-foreground md:size-8"
          aria-label={`Aksi untuk ${user.full_name}`}
        >
          <MoreHorizontal aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52">
        <DropdownMenuItem onSelect={onEdit}>
          <Pencil aria-hidden="true" />
          Ubah
        </DropdownMenuItem>

        {isSelf ? null : (
          <>
            <DropdownMenuItem onSelect={onResetPassword}>
              <KeyRound aria-hidden="true" />
              Atur ulang kata sandi
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              variant={user.is_active ? "destructive" : "default"}
              onSelect={onToggleActive}
            >
              {user.is_active ? (
                <UserX aria-hidden="true" />
              ) : (
                <UserCheck aria-hidden="true" />
              )}
              {user.is_active ? "Nonaktifkan" : "Aktifkan"}
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
