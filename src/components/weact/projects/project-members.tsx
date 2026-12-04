"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ShieldCheck, Trash2, UserRoundPlus } from "lucide-react";
import { toast } from "sonner";
import {
  PROJECT_ROLES,
  PROJECT_ROLE_LABELS,
  type ProjectDetailData,
  type ProjectMemberItem,
  type ProjectRole,
} from "@/lib/projects";
import {
  addProjectMember,
  removeProjectMember,
  updateProjectMemberRole,
} from "@/app/(_authenticated)/projects/actions";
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
import { InitialAvatar } from "@/components/weact/initial-avatar";

type ProjectMembersProps = {
  project: ProjectDetailData;
};

export function ProjectMembers({ project }: ProjectMembersProps) {
  const router = useRouter();
  const [addOpen, setAddOpen] = useState(false);
  const [removeTarget, setRemoveTarget] =
    useState<ProjectMemberItem | null>(null);
  const [changing, setChanging] = useState<string | null>(null);

  const canManage = project.can_manage;

  async function changeRole(member: ProjectMemberItem, role: ProjectRole) {
    if (role === member.role) return;
    setChanging(member.user_id);

    const result = await updateProjectMemberRole(
      project.id,
      member.user_id,
      role,
    );
    setChanging(null);

    if (!result.ok) {
      toast.error(result.error);
      return;
    }

    toast.success(`Peran ${member.full_name} diperbarui.`);
    router.refresh();
  }

  return (
    <section className="overflow-hidden rounded-lg border border-border bg-card">
      <header className="flex flex-wrap items-start justify-between gap-3 border-b border-border px-4 py-3.5">
        <div>
          <h2 className="font-heading text-lg leading-snug font-semibold">
            Anggota
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {project.members.length} orang ·{" "}
            {project.members.filter((member) => member.role === "viewer").length}{" "}
            pengamat
          </p>
        </div>
        {canManage ? (
          <Button
            type="button"
            className="h-11 md:h-8"
            onClick={() => setAddOpen(true)}
          >
            <UserRoundPlus aria-hidden="true" />
            Tambah anggota
          </Button>
        ) : null}
      </header>

      {project.members.length === 0 ? (
        <EmptyState
          className="rounded-none border-0 bg-transparent py-10"
          icon={<UserRoundPlus className="size-5" aria-hidden="true" />}
          title="Belum ada anggota"
          description="Ketua proyek akan otomatis menjadi anggota saat proyek dibuat."
        />
      ) : (
        <ul className="divide-y divide-border/70">
          {project.members.map((member) => {
            const roleLocked = member.is_primary_lead;

            return (
              <li
                key={member.user_id}
                className="flex flex-wrap items-center gap-3 px-4 py-3"
              >
                <InitialAvatar name={member.full_name} />

                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-1.5 text-sm font-medium">
                    <span className="break-words">{member.full_name}</span>
                    {member.is_primary_lead ? (
                      <span className="inline-flex items-center gap-1 rounded bg-status-progress px-1.5 py-0.5 text-[11px] font-medium text-status-progress-foreground">
                        <ShieldCheck className="size-4" aria-hidden="true" />
                        Ketua proyek
                      </span>
                    ) : null}
                  </p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {member.position_title ?? "Tanpa jabatan"} ·{" "}
                    {member.unit_name ?? "Tanpa unit"}
                    {member.assigned_task_count > 0
                      ? ` · ${member.assigned_task_count} tugas`
                      : ""}
                  </p>
                </div>

                {canManage ? (
                  <div className="flex items-center gap-1.5">
                    <Select
                      value={member.role}
                      disabled={roleLocked || changing === member.user_id}
                      onValueChange={(value) =>
                        void changeRole(member, value as ProjectRole)
                      }
                    >
                      <SelectTrigger
                        aria-label={`Peran ${member.full_name}`}
                        className="h-11 w-28 md:h-8"
                        title={
                          roleLocked
                            ? "Ganti ketua proyek melalui Ubah proyek."
                            : undefined
                        }
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {PROJECT_ROLES.map((role) => (
                          <SelectItem key={role} value={role}>
                            {PROJECT_ROLE_LABELS[role]}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>

                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="size-11 text-muted-foreground md:size-8"
                      aria-label={`Keluarkan ${member.full_name}`}
                      disabled={roleLocked}
                      title={
                        roleLocked
                          ? "Ganti ketua proyek melalui Ubah proyek."
                          : undefined
                      }
                      onClick={() => setRemoveTarget(member)}
                    >
                      <Trash2 aria-hidden="true" />
                    </Button>
                  </div>
                ) : (
                  <span className="rounded-md bg-muted px-2 py-0.5 text-xs text-muted-foreground">
                    {PROJECT_ROLE_LABELS[member.role]}
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {canManage ? (
        <AddMemberDialog
          open={addOpen}
          onOpenChange={setAddOpen}
          project={project}
        />
      ) : null}

      <RemoveMemberDialog
        project={project}
        target={removeTarget}
        onOpenChange={(next) => {
          if (!next) setRemoveTarget(null);
        }}
      />
    </section>
  );
}

function AddMemberDialog({
  open,
  onOpenChange,
  project,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  project: ProjectDetailData;
}) {
  const router = useRouter();
  const existing = useMemo(
    () => new Set(project.members.map((member) => member.user_id)),
    [project.members],
  );
  const available = project.people.filter(
    (person) => !existing.has(person.id),
  );

  const [personId, setPersonId] = useState("");
  const [role, setRole] = useState<ProjectRole>("member");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (!personId) {
      setError("Pilih pengguna yang akan ditambahkan.");
      return;
    }

    setBusy(true);
    setError(null);

    const result = await addProjectMember(project.id, personId, role);
    setBusy(false);

    if (!result.ok) {
      setError(result.error);
      return;
    }

    toast.success("Anggota ditambahkan.");
    setPersonId("");
    setRole("member");
    onOpenChange(false);
    router.refresh();
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (busy) return;
        if (!next) setError(null);
        onOpenChange(next);
      }}
    >
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="font-heading text-xl">
            Tambah anggota
          </DialogTitle>
          <DialogDescription>
            Anggota dapat berasal dari unit mana pun. Pengamat hanya dapat
            membaca proyek.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {error ? (
            <p
              role="alert"
              className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive"
            >
              {error}
            </p>
          ) : null}

          <div className="space-y-1.5">
            <Label htmlFor="member-person">Pengguna</Label>
            <Select value={personId} onValueChange={setPersonId}>
              <SelectTrigger id="member-person" className="h-11 w-full md:h-8">
                <SelectValue placeholder="Pilih pengguna" />
              </SelectTrigger>
              <SelectContent>
                {available.length === 0 ? (
                  <SelectItem value="__none" disabled>
                    Semua pengguna sudah menjadi anggota
                  </SelectItem>
                ) : (
                  available.map((person) => (
                    <SelectItem key={person.id} value={person.id}>
                      {person.full_name} · {person.unit_name ?? "Tanpa unit"}
                    </SelectItem>
                  ))
                )}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="member-role">Peran</Label>
            <Select
              value={role}
              onValueChange={(value) => setRole(value as ProjectRole)}
            >
              <SelectTrigger id="member-role" className="h-11 w-full md:h-8">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PROJECT_ROLES.map((option) => (
                  <SelectItem key={option} value={option}>
                    {PROJECT_ROLE_LABELS[option]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            className="h-11 md:h-9"
            onClick={() => onOpenChange(false)}
            disabled={busy}
          >
            Batal
          </Button>
          <Button
            type="button"
            className="h-11 md:h-9"
            onClick={() => void submit()}
            disabled={busy || available.length === 0}
          >
            {busy ? "Menambahkan…" : "Tambah anggota"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function RemoveMemberDialog({
  project,
  target,
  onOpenChange,
}: {
  project: ProjectDetailData;
  target: ProjectMemberItem | null;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const [replacement, setReplacement] = useState<string>("none");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const open = target !== null;
  const affected = target
    ? project.tasks.filter((task) => task.assignee_id === target.user_id)
    : [];
  const candidates = project.members.filter(
    (member) =>
      member.user_id !== target?.user_id && member.role !== "viewer",
  );

  async function submit() {
    if (!target) return;
    setBusy(true);
    setError(null);

    const result = await removeProjectMember(
      project.id,
      target.user_id,
      replacement === "none" ? null : replacement,
    );
    setBusy(false);

    if (!result.ok) {
      setError(result.error);
      return;
    }

    toast.success("Anggota dikeluarkan.");
    setReplacement("none");
    onOpenChange(false);
    router.refresh();
  }

  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        if (!next && busy) return;
        if (!next) {
          setError(null);
          setReplacement("none");
        }
        onOpenChange(next);
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle className="font-heading text-lg">
            Keluarkan {target?.full_name ?? "anggota"}?
          </AlertDialogTitle>
          <AlertDialogDescription>
            Akun tetap ada, tetapi kehilangan akses ke proyek ini.
          </AlertDialogDescription>
        </AlertDialogHeader>

        {affected.length > 0 && target ? (
          <div className="rounded-md border border-border bg-muted/30 p-3">
            <p className="text-sm font-medium">
              {affected.length} tugas masih ditugaskan kepadanya
            </p>
            <ul className="mt-1.5 max-h-32 space-y-1 overflow-y-auto text-xs text-muted-foreground">
              {affected.map((task) => (
                <li key={task.id} className="break-words">
                  {task.title}
                </li>
              ))}
            </ul>

            <div className="mt-3 space-y-1.5">
              <Label htmlFor="replacement">Pelaksana pengganti</Label>
              <Select
                value={replacement}
                onValueChange={setReplacement}
              >
                <SelectTrigger
                  id="replacement"
                  className="h-11 w-full md:h-8"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">
                    Kosongkan pelaksana tugas
                  </SelectItem>
                  {candidates.map((member) => (
                    <SelectItem key={member.user_id} value={member.user_id}>
                      {member.full_name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        ) : null}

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
              void submit();
            }}
          >
            {busy ? "Mengeluarkan…" : "Keluarkan anggota"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
