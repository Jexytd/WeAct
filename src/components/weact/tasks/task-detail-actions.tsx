"use client";

import { useState } from "react";
import Link from "next/link";
import { ClipboardCheck, Pencil, Trash2 } from "lucide-react";
import type {
  TaskEditSource,
  TaskPersonOption,
  TaskProjectOption,
  TaskTeamOption,
  TaskUnitOption,
} from "@/lib/task";
import { Button } from "@/components/ui/button";
import { TaskDeleteDialog } from "@/components/weact/tasks/task-delete-dialog";
import { TaskFormDialog } from "@/components/weact/tasks/task-form-dialog";

type TaskDetailActionsProps = {
  task: TaskEditSource;
  units: TaskUnitOption[];
  teams?: TaskTeamOption[];
  people: TaskPersonOption[];
  projects?: TaskProjectOption[];
  defaultUnitId: string | null;
  canEdit: boolean;
  canDelete: boolean;
};

export function TaskDetailActions({
  task,
  units,
  teams,
  people,
  projects,
  defaultUnitId,
  canEdit,
  canDelete,
}: TaskDetailActionsProps) {
  const [editOpen, setEditOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);

  if (!canEdit && !canDelete) {
    return (
      <div className="flex items-center gap-2">
        <Button asChild variant="outline" className="h-11 md:h-9">
          <Link href={`/approvals/new?taskId=${task.id}`}>
            <ClipboardCheck aria-hidden="true" />
            Ajukan persetujuan
          </Link>
        </Button>
      </div>
    );
  }

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <Button asChild variant="outline" className="h-11 md:h-9">
          <Link href={`/approvals/new?taskId=${task.id}`}>
            <ClipboardCheck aria-hidden="true" />
            Ajukan persetujuan
          </Link>
        </Button>

        {canEdit ? (
          <Button
            type="button"
            variant="outline"
            className="h-11 md:h-9"
            onClick={() => setEditOpen(true)}
          >
            <Pencil aria-hidden="true" />
            Ubah
          </Button>
        ) : null}

        {canDelete ? (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-11 text-muted-foreground hover:text-destructive md:size-9"
            aria-label="Hapus tugas"
            onClick={() => setDeleteOpen(true)}
          >
            <Trash2 aria-hidden="true" />
          </Button>
        ) : null}
      </div>

      <TaskFormDialog
        open={editOpen}
        onOpenChange={setEditOpen}
        task={task}
        units={units}
        teams={teams}
        people={people}
        projects={projects}
        defaultUnitId={defaultUnitId}
      />

      <TaskDeleteDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        taskId={task.id}
        taskTitle={task.title}
        redirectTo="/tugas"
      />
    </>
  );
}
