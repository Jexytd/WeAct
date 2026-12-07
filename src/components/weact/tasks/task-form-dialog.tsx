"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Controller, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import {
  taskDraftSchema,
  type TaskDraft,
  type TaskEditSource,
  type TaskPersonOption,
  type TaskProjectOption,
  type TaskTeamOption,
  type TaskUnitOption,
} from "@/lib/task";
import { PRIORITIES, PRIORITY_LABELS, ROLE_LABELS } from "@/lib/roles";
import { todayInputValue } from "@/lib/format";
import { createTask, updateTask } from "@/app/(_authenticated)/tugas/actions";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";

const EMPTY_PROJECTS: TaskProjectOption[] = [];
const EMPTY_TEAMS: TaskTeamOption[] = [];

type TaskFormDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  task: TaskEditSource | null;
  units: TaskUnitOption[];
  teams?: TaskTeamOption[];
  people: TaskPersonOption[];
  defaultUnitId: string | null;
  projects?: TaskProjectOption[];
  initialProjectId?: string | null;
  projectLocked?: boolean;
};

function emptyDraft(
  unitId: string | null,
  projectId: string | null = null,
): TaskDraft {
  const today = todayInputValue();

  return {
    title: "",
    description: "",
    unit_id: unitId ?? "",
    team_id: null,
    assignee_id: null,
    priority: "normal",
    start_date: today,
    due_date: today,
    project_id: projectId,
    milestone_id: null,
  };
}

export function TaskFormDialog({
  open,
  onOpenChange,
  task,
  units,
  teams = EMPTY_TEAMS,
  people,
  defaultUnitId,
  projects = EMPTY_PROJECTS,
  initialProjectId = null,
  projectLocked = false,
}: TaskFormDialogProps) {
  const router = useRouter();
  const [serverError, setServerError] = useState<string | null>(null);

  const form = useForm<TaskDraft>({
    resolver: zodResolver(taskDraftSchema),
    defaultValues: emptyDraft(defaultUnitId),
  });

  const {
    register,
    control,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = form;

  const lockUnit = Boolean(task?.parent_task_id);
  const currentUnitName = task
    ? (units.find((unit) => unit.id === task.unit_id)?.name ?? null)
    : null;

  const selectedProjectId = useWatch({ control, name: "project_id" });
  const selectedProject = projects.find(
    (project) => project.id === selectedProjectId,
  );
  const selectedUnitId = useWatch({ control, name: "unit_id" });
  const selectedTeamId = useWatch({ control, name: "team_id" });
  const selectedTeam = teams.find((team) => team.id === selectedTeamId);

  const baseAssigneeOptions = selectedProject ? selectedProject.members : people;
  const assigneeOptions = selectedTeam
    ? baseAssigneeOptions.filter((person) =>
        selectedTeam.member_ids.includes(person.id),
      )
    : baseAssigneeOptions;

  const teamOptions = teams.filter(
    (team) => !selectedUnitId || team.unit_id === selectedUnitId,
  );

  const effectiveAssigneeMissing = Boolean(
    task?.assignee_id &&
      !assigneeOptions.some((person) => person.id === task.assignee_id),
  );

  useEffect(() => {
    if (!open) return;

    if (task) {
      const taskProject = task.project_id
        ? projects.find((project) => project.id === task.project_id)
        : undefined;
      const taskAssigneeOptions = taskProject ? taskProject.members : people;

      reset({
        title: task.title,
        description: task.description ?? "",
        unit_id: task.unit_id,
        team_id: task.team_id,
        assignee_id:
          task.assignee_id &&
          taskAssigneeOptions.some((person) => person.id === task.assignee_id)
            ? task.assignee_id
            : null,
        priority: task.priority,
        start_date: task.start_date,
        due_date: task.due_date,
        project_id: task.project_id ?? null,
        milestone_id: task.milestone_id ?? null,
      });
      return;
    }

    const fallbackUnit =
      defaultUnitId && units.some((unit) => unit.id === defaultUnitId)
        ? defaultUnitId
        : (units[0]?.id ?? null);
    const initialProject = projects.find(
      (project) => project.id === initialProjectId,
    );

    reset(
      emptyDraft(
        initialProject?.unit_id ?? fallbackUnit,
        initialProject?.id ?? null,
      ),
    );
  }, [
    open,
    task,
    units,
    people,
    projects,
    initialProjectId,
    defaultUnitId,
    reset,
  ]);

  const startDate = useWatch({ control, name: "start_date" });
  const { setValue } = form;

  function closeDialog() {
    setServerError(null);
    onOpenChange(false);
  }

  async function onSubmit(values: TaskDraft) {
    setServerError(null);

    const result = task
      ? await updateTask(task.id, values)
      : await createTask(values);

    if (!result.ok) {
      setServerError(result.error);
      return;
    }

    toast.success(task ? "Tugas diperbarui." : "Tugas dibuat.");
    closeDialog();
    router.refresh();
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (isSubmitting) return;
        if (!next) setServerError(null);
        onOpenChange(next);
      }}
    >
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="font-heading text-xl">
            {task ? "Ubah tugas" : "Tambah tugas"}
          </DialogTitle>
          <DialogDescription>
            {task
              ? "Perbarui rincian tugas. Status dan progres diatur dari halaman tugas."
              : "Tetapkan pekerjaan, pelaksana, dan tenggatnya."}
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
            <Label htmlFor="task-title">Judul tugas</Label>
            <Input
              id="task-title"
              autoComplete="off"
              placeholder="Contoh: Susun laporan bulanan"
              aria-invalid={Boolean(errors.title)}
              aria-describedby={errors.title ? "task-title-error" : undefined}
              className="h-11 md:h-8"
              {...register("title")}
            />
            {errors.title ? (
              <p id="task-title-error" className="text-xs text-destructive">
                {errors.title.message}
              </p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="task-description">Uraian</Label>
            <Textarea
              id="task-description"
              rows={4}
              placeholder="Konteks, bahan yang diperlukan, atau hasil yang diharapkan."
              aria-invalid={Boolean(errors.description)}
              aria-describedby={
                errors.description ? "task-description-error" : undefined
              }
              {...register("description")}
            />
            {errors.description ? (
              <p
                id="task-description-error"
                className="text-xs text-destructive"
              >
                {errors.description.message}
              </p>
            ) : null}
          </div>

          {projects.length > 0 ? (
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="task-project">Proyek</Label>
                {projectLocked && selectedProject ? (
                  <p className="flex h-11 items-center rounded-md border border-border bg-muted/40 px-3 text-sm md:h-8">
                    {selectedProject.name}
                  </p>
                ) : (
                  <Controller
                    control={control}
                    name="project_id"
                    render={({ field }) => (
                      <Select
                        value={field.value ?? "none"}
                        onValueChange={(value) => {
                          const projectId = value === "none" ? null : value;
                          const project = projects.find(
                            (entry) => entry.id === projectId,
                          );

                          field.onChange(projectId);
                          setValue("milestone_id", null);
                          setValue("team_id", null);
                          setValue("unit_id", project?.unit_id ?? "");

                          if (
                            project &&
                            form.getValues("assignee_id") &&
                            !project.members.some(
                              (person) =>
                                person.id === form.getValues("assignee_id"),
                            )
                          ) {
                            setValue("assignee_id", null);
                          }
                        }}
                      >
                        <SelectTrigger
                          id="task-project"
                          className="h-11 w-full md:h-8"
                        >
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="none">Tanpa proyek</SelectItem>
                          {projects.map((project) => (
                            <SelectItem key={project.id} value={project.id}>
                              {project.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    )}
                  />
                )}
                {errors.project_id ? (
                  <p className="text-xs text-destructive">
                    {errors.project_id.message}
                  </p>
                ) : (
                  <p className="text-xs text-muted-foreground">
                    Tugas proyek mengikuti unit dan aturan akses proyek.
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="task-milestone">Milestone</Label>
                <Controller
                  control={control}
                  name="milestone_id"
                  render={({ field }) => (
                    <Select
                      value={field.value ?? "none"}
                      disabled={!selectedProject}
                      onValueChange={(value) =>
                        field.onChange(value === "none" ? null : value)
                      }
                    >
                      <SelectTrigger
                        id="task-milestone"
                        className="h-11 w-full md:h-8"
                      >
                        <SelectValue
                          placeholder={
                            selectedProject
                              ? "Pilih milestone"
                              : "Pilih proyek dahulu"
                          }
                        />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">Tanpa milestone</SelectItem>
                        {(selectedProject?.milestones ?? []).map(
                          (milestone) => (
                            <SelectItem
                              key={milestone.id}
                              value={milestone.id}
                            >
                              {milestone.title}
                            </SelectItem>
                          ),
                        )}
                      </SelectContent>
                    </Select>
                  )}
                />
                {errors.milestone_id ? (
                  <p className="text-xs text-destructive">
                    {errors.milestone_id.message}
                  </p>
                ) : null}
              </div>
            </div>
          ) : null}

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {lockUnit || selectedProject ? (
              <div className="space-y-1.5">
                <span className="text-sm font-medium">Unit</span>
                <p className="flex h-11 items-center rounded-md border border-border bg-muted/40 px-3 text-sm text-muted-foreground md:h-8">
                  {selectedProject
                    ? (selectedProject.unit_name ?? "Mengikuti proyek")
                    : (currentUnitName ?? "Mengikuti induk tugas")}
                </p>
                <p className="text-xs text-muted-foreground">
                  {selectedProject
                    ? "Unit mengikuti proyek yang dipilih."
                    : "Subtask mengikuti unit induknya."}
                </p>
              </div>
            ) : (
              <div className="space-y-1.5">
                <Label htmlFor="task-unit">Unit</Label>
                <Controller
                  control={control}
                  name="unit_id"
                  render={({ field }) => (
                    <Select
                      value={field.value}
                      onValueChange={(value) => {
                        field.onChange(value);
                        setValue("team_id", null);
                      }}
                    >
                      <SelectTrigger
                        id="task-unit"
                        className="h-11 w-full md:h-8"
                      >
                        <SelectValue placeholder="Pilih unit" />
                      </SelectTrigger>
                      <SelectContent>
                        {units.map((unit) => (
                          <SelectItem key={unit.id} value={unit.id}>
                            {unit.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                />
                {errors.unit_id ? (
                  <p className="text-xs text-destructive">
                    {errors.unit_id.message}
                  </p>
                ) : null}
              </div>
            )}

            {teamOptions.length > 0 ? (
              <div className="space-y-1.5">
                <Label htmlFor="task-team">Tim</Label>
                <Controller
                  control={control}
                  name="team_id"
                  render={({ field }) => (
                    <Select
                      value={field.value ?? "none"}
                      onValueChange={(value) => {
                        const teamId = value === "none" ? null : value;
                        field.onChange(teamId);

                        const team = teams.find((entry) => entry.id === teamId);

                        if (team) setValue("unit_id", team.unit_id);

                        const currentAssignee = form.getValues("assignee_id");

                        if (
                          team &&
                          currentAssignee &&
                          !team.member_ids.includes(currentAssignee)
                        ) {
                          setValue("assignee_id", null);
                        }
                      }}
                    >
                      <SelectTrigger
                        id="task-team"
                        className="h-11 w-full md:h-8"
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">Tanpa tim</SelectItem>
                        {teamOptions.map((team) => (
                          <SelectItem key={team.id} value={team.id}>
                            {team.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                />
                <p className="text-xs text-muted-foreground">
                  Tim opsional; unit mengikuti unit tim.
                </p>
              </div>
            ) : null}

            <div className="space-y-1.5">
              <Label htmlFor="task-assignee">Pelaksana</Label>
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
                      id="task-assignee"
                      className="h-11 w-full md:h-8"
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">Belum ditentukan</SelectItem>
                      {assigneeOptions.map((person) => (
                        <SelectItem key={person.id} value={person.id}>
                          {person.full_name} · {ROLE_LABELS[person.role]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
              {effectiveAssigneeMissing ? (
                <p className="text-xs text-status-hold-foreground">
                  Pelaksana sebelumnya tidak lagi tersedia. Pilih pelaksana
                  baru atau biarkan kosong.
                </p>
              ) : selectedTeam ? (
                <p className="text-xs text-muted-foreground">
                  Pilihan pelaksana dibatasi ke anggota tim ini.
                </p>
              ) : null}
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="task-priority">Prioritas</Label>
              <Controller
                control={control}
                name="priority"
                render={({ field }) => (
                  <Select
                    value={field.value}
                    onValueChange={field.onChange}
                  >
                    <SelectTrigger
                      id="task-priority"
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

            <div className="space-y-1.5">
              <Label htmlFor="task-start">Mulai</Label>
              <Input
                id="task-start"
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
              <Label htmlFor="task-due">Tenggat</Label>
              <Input
                id="task-due"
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
              disabled={isSubmitting || units.length === 0}
            >
              {isSubmitting
                ? "Menyimpan…"
                : task
                  ? "Simpan perubahan"
                  : "Buat tugas"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
