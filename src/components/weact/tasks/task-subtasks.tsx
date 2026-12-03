"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Controller, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { Plus } from "lucide-react";
import {
  PRIORITIES,
  PRIORITY_LABELS,
  ROLE_LABELS,
  type TaskPriority,
  type TaskStatus,
} from "@/lib/roles";
import {
  subtaskDraftSchema,
  type SubtaskDraft,
  type TaskPersonOption,
} from "@/lib/task";
import { formatShortDate, isOverdue } from "@/lib/format";
import { createSubtask } from "@/app/(_authenticated)/tugas/actions";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { PriorityLabel } from "@/components/weact/priority-label";
import { StatusBadge } from "@/components/weact/status-badge";

export type SubtaskRow = {
  id: string;
  title: string;
  status: TaskStatus;
  priority: TaskPriority;
  progress: number | null;
  due_date: string;
  assignee_name: string | null;
};

type TaskSubtasksProps = {
  parentId: string;
  defaultStart: string;
  defaultDue: string;
  subtasks: SubtaskRow[];
  people: TaskPersonOption[];
  canCreate: boolean;
};

function emptyDraft(start: string, due: string): SubtaskDraft {
  return {
    title: "",
    assignee_id: null,
    priority: "medium",
    start_date: start,
    due_date: due,
  };
}

export function TaskSubtasks({
  parentId,
  defaultStart,
  defaultDue,
  subtasks,
  people,
  canCreate,
}: TaskSubtasksProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  const form = useForm<SubtaskDraft>({
    resolver: zodResolver(subtaskDraftSchema),
    defaultValues: emptyDraft(defaultStart, defaultDue),
  });

  const {
    register,
    control,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = form;

  useEffect(() => {
    if (!open) return;
    reset(emptyDraft(defaultStart, defaultDue));
  }, [open, defaultStart, defaultDue, reset]);

  const startDate = useWatch({ control, name: "start_date" });

  const done = subtasks.filter((item) => item.status === "completed").length;
  const total = subtasks.length;
  const percent = total > 0 ? Math.round((done / total) * 100) : 0;

  function closeDialog() {
    setServerError(null);
    setOpen(false);
  }

  async function onSubmit(values: SubtaskDraft) {
    setServerError(null);
    const result = await createSubtask(parentId, values);

    if (!result.ok) {
      setServerError(result.error);
      return;
    }

    toast.success("Subtask dibuat.");
    closeDialog();
    router.refresh();
  }

  return (
    <section className="rounded-lg border border-border bg-card">
      <header className="border-b border-border px-4 py-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-heading text-base font-semibold">Subtask</h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Langkah kecil yang menyusun tugas ini. Status induk diatur
              terpisah.
            </p>
          </div>
          {canCreate ? (
            <Button
              type="button"
              variant="outline"
              className="h-11 md:h-8"
              onClick={() => setOpen(true)}
            >
              <Plus aria-hidden="true" />
              Tambah subtask
            </Button>
          ) : null}
        </div>

        {total > 0 ? (
          <div className="mt-3 flex items-center gap-3">
            <Progress
              value={percent}
              className="h-1.5 max-w-xs"
              aria-label={`${done} dari ${total} subtask selesai`}
            />
            <span className="text-xs text-muted-foreground tnum">
              {done} dari {total} selesai
            </span>
          </div>
        ) : null}
      </header>

      {total > 0 ? (
        <ul className="divide-y divide-border/70">
          {subtasks.map((item) => (
            <li key={item.id} className="px-4 py-3">
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                <Link
                  href={`/tugas/${item.id}`}
                  className="inline-flex min-h-11 items-center text-sm font-medium break-words underline-offset-4 hover:underline md:min-h-0"
                >
                  {item.title}
                </Link>
                <PriorityLabel priority={item.priority} />
              </div>
              <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-muted-foreground">
                <StatusBadge status={item.status} />
                <span className="truncate">
                  {item.assignee_name ?? "Belum ditentukan"}
                </span>
                <span
                  className={
                    isOverdue(item.due_date, item.status)
                      ? "font-medium text-destructive tnum"
                      : "tnum"
                  }
                >
                  {formatShortDate(item.due_date)}
                </span>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="px-4 py-4 text-sm text-muted-foreground">
          {canCreate
            ? "Belum ada subtask. Pecah pekerjaan besar menjadi langkah yang bisa ditagih satu per satu."
            : "Tidak ada subtask pada tugas ini."}
        </p>
      )}

      <Dialog
        open={open}
        onOpenChange={(next) => {
          if (isSubmitting) return;
          if (!next) setServerError(null);
          setOpen(next);
        }}
      >
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="font-heading text-xl">
              Tambah subtask
            </DialogTitle>
            <DialogDescription>
              Subtask mengikuti unit dan induk tugas ini.
            </DialogDescription>
          </DialogHeader>

          <form
            noValidate
            onSubmit={handleSubmit(onSubmit)}
            className="space-y-4"
          >
            {serverError ? (
              <p
                role="alert"
                className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive"
              >
                {serverError}
              </p>
            ) : null}

            <div className="space-y-1.5">
              <Label htmlFor="subtask-title">Judul subtask</Label>
              <Input
                id="subtask-title"
                autoComplete="off"
                placeholder="Contoh: Kumpulkan data dari bagian lain"
                aria-invalid={Boolean(errors.title)}
                className="h-11 md:h-8"
                {...register("title")}
              />
              {errors.title ? (
                <p className="text-xs text-destructive">
                  {errors.title.message}
                </p>
              ) : null}
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="subtask-assignee">Pelaksana</Label>
                <Controller
                  control={control}
                  name="assignee_id"
                  render={({ field }) => (
                    <Select
                      value={field.value ?? "none"}
                      onValueChange={(value) =>
                        field.onChange(value === "none" ? null : value)
                      }
                    >
                      <SelectTrigger
                        id="subtask-assignee"
                        className="h-11 w-full md:h-8"
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">Belum ditentukan</SelectItem>
                        {people.map((person) => (
                          <SelectItem key={person.id} value={person.id}>
                            {person.full_name} · {ROLE_LABELS[person.role]}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="subtask-priority">Prioritas</Label>
                <Controller
                  control={control}
                  name="priority"
                  render={({ field }) => (
                    <Select value={field.value} onValueChange={field.onChange}>
                      <SelectTrigger
                        id="subtask-priority"
                        className="h-11 w-full md:h-8"
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {PRIORITIES.map((priority) => (
                          <SelectItem key={priority} value={priority}>
                            {PRIORITY_LABELS[priority]}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="subtask-start">Mulai</Label>
                <Input
                  id="subtask-start"
                  type="date"
                  aria-invalid={Boolean(errors.start_date)}
                  className="h-11 md:h-8"
                  {...register("start_date")}
                />
                {errors.start_date ? (
                  <p className="text-xs text-destructive">
                    {errors.start_date.message}
                  </p>
                ) : null}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="subtask-due">Tenggat</Label>
                <Input
                  id="subtask-due"
                  type="date"
                  min={startDate || undefined}
                  aria-invalid={Boolean(errors.due_date)}
                  className="h-11 md:h-8"
                  {...register("due_date")}
                />
                {errors.due_date ? (
                  <p className="text-xs text-destructive">
                    {errors.due_date.message}
                  </p>
                ) : null}
              </div>
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                className="h-11 md:h-9"
                onClick={closeDialog}
                disabled={isSubmitting}
              >
                Batal
              </Button>
              <Button
                type="submit"
                className="h-11 md:h-9"
                disabled={isSubmitting}
              >
                {isSubmitting ? "Menyimpan…" : "Buat subtask"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </section>
  );
}
