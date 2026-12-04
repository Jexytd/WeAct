"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  CalendarDays,
  Check,
  MoreHorizontal,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { formatLongDate, isOverdue } from "@/lib/format";
import type {
  ProjectDetailData,
  ProjectMilestoneItem,
} from "@/lib/projects";
import {
  deleteMilestone,
  setMilestoneStatus,
} from "@/app/(_authenticated)/projects/actions";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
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
import { MilestoneFormDialog } from "@/components/weact/projects/milestone-form-dialog";
import { MilestoneStatusBadge } from "@/components/weact/projects/project-status-badge";

type ProjectMilestonesProps = {
  project: ProjectDetailData;
};

type PendingDialog = {
  type: "complete" | "delete";
  milestone: ProjectMilestoneItem;
} | null;

export function ProjectMilestones({ project }: ProjectMilestonesProps) {
  const [formOpen, setFormOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<ProjectMilestoneItem | null>(
    null,
  );
  const [pending, setPending] = useState<PendingDialog>(null);

  const canManage = project.can_manage;
  const sorted = [...project.milestones].sort((a, b) => {
    const byDue = a.due_date.localeCompare(b.due_date);
    if (byDue !== 0) return byDue;
    return a.sort_order - b.sort_order;
  });
  const openCount = sorted.filter(
    (milestone) => milestone.status === "open",
  ).length;

  function openCreate() {
    setEditTarget(null);
    setFormOpen(true);
  }

  function openEdit(milestone: ProjectMilestoneItem) {
    setEditTarget(milestone);
    setFormOpen(true);
  }

  return (
    <section className="overflow-hidden rounded-lg border border-border bg-card">
      <header className="flex flex-wrap items-start justify-between gap-3 border-b border-border px-4 py-3.5">
        <div>
          <h2 className="font-heading text-lg leading-snug font-semibold">
            Milestone
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {openCount} berjalan · {sorted.length - openCount} selesai
          </p>
        </div>
        {canManage ? (
          <Button
            type="button"
            className="h-11 md:h-8"
            onClick={openCreate}
          >
            <Plus aria-hidden="true" />
            Milestone baru
          </Button>
        ) : null}
      </header>

      {sorted.length === 0 ? (
        <EmptyState
          className="rounded-none border-0 bg-transparent py-10"
          icon={<CalendarDays className="size-5" aria-hidden="true" />}
          title="Belum ada milestone"
          description={
            canManage
              ? "Bagi proyek menjadi tenggat penting agar tim tahu urutan pekerjaan."
              : "Milestone yang dibuat pengelola proyek akan muncul di sini."
          }
          action={
            canManage ? (
              <Button
                type="button"
                className="h-11 md:h-9"
                onClick={openCreate}
              >
                <Plus aria-hidden="true" />
                Milestone baru
              </Button>
            ) : undefined
          }
        />
      ) : (
        <ul className="divide-y divide-border/70">
          {sorted.map((milestone) => {
            const overdue =
              milestone.status === "open" &&
              isOverdue(milestone.due_date, "todo");
            const percent =
              milestone.task_total === 0
                ? 0
                : Math.round(
                    (milestone.task_done / milestone.task_total) * 100,
                  );

            return (
              <li
                key={milestone.id}
                id={`milestone-${milestone.id}`}
                className="scroll-mt-24 px-4 py-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-medium break-words">
                        {milestone.title}
                      </h3>
                      <MilestoneStatusBadge
                        status={milestone.status}
                        overdue={overdue}
                      />
                    </div>
                    <p
                      className={cn(
                        "mt-1 text-xs tnum",
                        overdue
                          ? "font-medium text-destructive"
                          : "text-muted-foreground",
                      )}
                    >
                      {formatLongDate(milestone.due_date)}
                      {milestone.status === "done" &&
                      milestone.completed_at
                        ? " · selesai"
                        : ""}
                    </p>
                  </div>

                  {canManage ? (
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="size-11 shrink-0 text-muted-foreground md:size-8"
                          aria-label={`Aksi untuk milestone ${milestone.title}`}
                        >
                          <MoreHorizontal aria-hidden="true" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="w-52">
                        {milestone.status === "open" ? (
                          <DropdownMenuItem
                            onSelect={() =>
                              setPending({ type: "complete", milestone })
                            }
                          >
                            <Check aria-hidden="true" />
                            Tandai selesai
                          </DropdownMenuItem>
                        ) : (
                          <DropdownMenuItem
                            onSelect={() =>
                              setPending({ type: "complete", milestone })
                            }
                          >
                            <RotateCcw aria-hidden="true" />
                            Buka kembali
                          </DropdownMenuItem>
                        )}
                        <DropdownMenuItem onSelect={() => openEdit(milestone)}>
                          <Pencil aria-hidden="true" />
                          Ubah
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem
                          variant="destructive"
                          onSelect={() =>
                            setPending({ type: "delete", milestone })
                          }
                        >
                          <Trash2 aria-hidden="true" />
                          Hapus
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  ) : null}
                </div>

                <div className="mt-2 flex items-center gap-3">
                  <Progress
                    value={percent}
                    className="max-w-48"
                    aria-label={`Progres ${milestone.title}`}
                  />
                  <span className="text-xs text-muted-foreground tnum">
                    {milestone.task_total === 0
                      ? "Belum ada tugas"
                      : `${milestone.task_done}/${milestone.task_total} tugas`}
                  </span>
                  {milestone.task_total > 0 ? (
                    <Link
                      href={`/projects/${project.id}?tab=kanban`}
                      className="ml-auto text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
                    >
                      Lihat tugas
                    </Link>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <MilestoneFormDialog
        open={formOpen}
        onOpenChange={(next) => {
          setFormOpen(next);
          if (!next) setEditTarget(null);
        }}
        projectId={project.id}
        milestone={editTarget}
        nextSortOrder={project.milestones.length}
        defaultDueDate={project.due_date}
      />

      <MilestoneStatusDialog
        target={pending?.type === "complete" ? pending.milestone : null}
        onOpenChange={(next) => {
          if (!next) setPending(null);
        }}
      />

      <MilestoneDeleteDialog
        target={pending?.type === "delete" ? pending.milestone : null}
        onOpenChange={(next) => {
          if (!next) setPending(null);
        }}
      />
    </section>
  );
}

function MilestoneStatusDialog({
  target,
  onOpenChange,
}: {
  target: ProjectMilestoneItem | null;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const open = target !== null;
  const completing = target?.status === "open";
  const incomplete = target
    ? target.task_total - target.task_done
    : 0;

  async function confirm() {
    if (!target) return;
    setBusy(true);
    setError(null);

    const result = await setMilestoneStatus(
      target.id,
      completing ? "done" : "open",
    );
    setBusy(false);

    if (!result.ok) {
      setError(result.error);
      return;
    }

    toast.success(
      completing ? "Milestone ditandai selesai." : "Milestone dibuka kembali.",
    );
    onOpenChange(false);
    router.refresh();
  }

  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        if (!next && busy) return;
        if (!next) setError(null);
        onOpenChange(next);
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle className="font-heading text-lg">
            {completing
              ? `Selesaikan milestone “${target?.title ?? ""}”?`
              : `Buka kembali “${target?.title ?? ""}”?`}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {completing
              ? target && target.task_total === 0
                ? "Milestone ini belum memiliki tugas. Tandai selesai untuk mencatat pencapaiannya."
                : incomplete > 0
                  ? `Masih ada ${incomplete} tugas yang belum selesai. Milestone tetap dapat ditandai selesai.`
                  : "Semua tugas pada milestone ini sudah selesai."
              : "Status milestone kembali berjalan dan tanggal selesainya dikosongkan."}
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
            className="h-11 md:h-9"
            disabled={busy}
            onClick={(event) => {
              event.preventDefault();
              void confirm();
            }}
          >
            {busy
              ? "Menyimpan…"
              : completing
                ? "Tandai selesai"
                : "Buka kembali"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function MilestoneDeleteDialog({
  target,
  onOpenChange,
}: {
  target: ProjectMilestoneItem | null;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const open = target !== null;

  async function confirm() {
    if (!target) return;
    setBusy(true);
    setError(null);

    const result = await deleteMilestone(target.id);
    setBusy(false);

    if (!result.ok) {
      setError(result.error);
      return;
    }

    toast.success("Milestone dihapus.");
    onOpenChange(false);
    router.refresh();
  }

  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        if (!next && busy) return;
        if (!next) setError(null);
        onOpenChange(next);
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle className="font-heading text-lg">
            Hapus milestone “{target?.title ?? ""}”?
          </AlertDialogTitle>
          <AlertDialogDescription>
            {target && target.task_total > 0
              ? `${target.task_total} tugas yang tertaut tetap ada dan menjadi tanpa milestone.`
              : "Milestone ini tidak memiliki tugas tertaut."}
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
              void confirm();
            }}
          >
            {busy ? "Menghapus…" : "Hapus milestone"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
