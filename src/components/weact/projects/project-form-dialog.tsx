"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Controller, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import {
  PROJECT_STATUSES,
  PROJECT_STATUS_DESCRIPTIONS,
  PROJECT_STATUS_LABELS,
  projectDraftSchema,
  type ProjectDraft,
  type ProjectPersonOption,
  type ProjectStatus,
  type ProjectUnitOption,
} from "@/lib/projects";
import { ROLE_LABELS } from "@/lib/roles";
import { todayInputValue } from "@/lib/format";
import {
  createProject,
  updateProject,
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

export type ProjectEditSource = ProjectDraft & { id: string };

type ProjectFormDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  project: ProjectEditSource | null;
  units: ProjectUnitOption[];
  people: ProjectPersonOption[];
  defaultUnitId: string | null;
  currentUserId: string;
};

function emptyDraft(
  unitId: string | null,
  leadId: string | null,
): ProjectDraft {
  const today = todayInputValue();

  return {
    name: "",
    code: "",
    description: "",
    unit_id: unitId ?? "",
    lead_id: leadId ?? "",
    status: "planning",
    start_date: today,
    due_date: today,
    member_ids: [],
  };
}

export function ProjectFormDialog({
  open,
  onOpenChange,
  project,
  units,
  people,
  defaultUnitId,
  currentUserId,
}: ProjectFormDialogProps) {
  const router = useRouter();
  const [serverError, setServerError] = useState<string | null>(null);

  const form = useForm<ProjectDraft>({
    resolver: zodResolver(projectDraftSchema),
    defaultValues: emptyDraft(defaultUnitId, currentUserId),
  });

  const {
    register,
    control,
    handleSubmit,
    reset,
    setValue,
    getValues,
    formState: { errors, isSubmitting },
  } = form;

  useEffect(() => {
    if (!open) return;

    if (project) {
      reset({
        name: project.name,
        code: project.code,
        description: project.description,
        unit_id: project.unit_id,
        lead_id: project.lead_id,
        status: project.status,
        start_date: project.start_date,
        due_date: project.due_date,
        member_ids: [],
      });
      return;
    }

    const fallbackUnit =
      defaultUnitId && units.some((unit) => unit.id === defaultUnitId)
        ? defaultUnitId
        : (units[0]?.id ?? null);
    const fallbackLead = people.some((person) => person.id === currentUserId)
      ? currentUserId
      : (people[0]?.id ?? null);

    reset(emptyDraft(fallbackUnit, fallbackLead));
  }, [open, project, units, people, defaultUnitId, currentUserId, reset]);

  const startDate = useWatch({ control, name: "start_date" });
  const selectedStatus = useWatch({ control, name: "status" });
  const selectedLead = useWatch({ control, name: "lead_id" });
  const selectedMembers = useWatch({ control, name: "member_ids" });

  function closeDialog() {
    setServerError(null);
    onOpenChange(false);
  }

  async function onSubmit(values: ProjectDraft) {
    setServerError(null);

    const result = project
      ? await updateProject(project.id, values)
      : await createProject(values);

    if (!result.ok) {
      setServerError(result.error);
      return;
    }

    if (result.warning) {
      toast.warning(result.warning);
    } else {
      toast.success(project ? "Proyek diperbarui." : "Proyek dibuat.");
    }
    closeDialog();
    router.refresh();

    if (!project && "id" in result) {
      router.push(`/projects/${result.id}`);
    }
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
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="font-heading text-xl">
            {project ? "Ubah proyek" : "Proyek baru"}
          </DialogTitle>
          <DialogDescription>
            {project
              ? "Perbarui rincian, status, atau ketua proyek."
              : "Buat wadah pekerjaan dengan kode unik dan satu ketua proyek."}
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

          <div className="grid gap-4 sm:grid-cols-[minmax(0,1.6fr)_minmax(0,0.8fr)]">
            <div className="space-y-1.5">
              <Label htmlFor="project-name">Nama proyek</Label>
              <Input
                id="project-name"
                autoComplete="off"
                placeholder="Contoh: Digitalisasi Arsip 2027"
                aria-invalid={Boolean(errors.name)}
                aria-describedby={
                  errors.name ? "project-name-error" : undefined
                }
                className="h-11 md:h-8"
                {...register("name")}
              />
              {errors.name ? (
                <p id="project-name-error" className="text-xs text-destructive">
                  {errors.name.message}
                </p>
              ) : null}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="project-code">Kode</Label>
              <Input
                id="project-code"
                autoComplete="off"
                placeholder="ARSIP-27"
                aria-invalid={Boolean(errors.code)}
                aria-describedby={
                  errors.code ? "project-code-error" : undefined
                }
                className="h-11 font-mono md:h-8"
                {...register("code")}
              />
              {errors.code ? (
                <p id="project-code-error" className="text-xs text-destructive">
                  {errors.code.message}
                </p>
              ) : (
                <p className="text-xs text-muted-foreground">
                  Unik, 2–24 karakter.
                </p>
              )}
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="project-description">Deskripsi</Label>
            <Textarea
              id="project-description"
              rows={3}
              placeholder="Tujuan, lingkup, dan hasil yang diharapkan."
              aria-invalid={Boolean(errors.description)}
              {...register("description")}
            />
            {errors.description ? (
              <p className="text-xs text-destructive">
                {errors.description.message}
              </p>
            ) : null}
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="project-unit">Unit</Label>
              <Controller
                control={control}
                name="unit_id"
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger
                      id="project-unit"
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

            <div className="space-y-1.5">
              <Label htmlFor="project-lead">Ketua proyek</Label>
              <Controller
                control={control}
                name="lead_id"
                render={({ field }) => (
                  <Select
                    value={field.value}
                    onValueChange={(value) => {
                      field.onChange(value);
                      setValue(
                        "member_ids",
                        (getValues("member_ids") ?? []).filter(
                          (id) => id !== value,
                        ),
                      );
                    }}
                  >
                    <SelectTrigger
                      id="project-lead"
                      className="h-11 w-full md:h-8"
                    >
                      <SelectValue placeholder="Pilih ketua" />
                    </SelectTrigger>
                    <SelectContent>
                      {people.map((person) => (
                        <SelectItem key={person.id} value={person.id}>
                          {person.full_name} · {ROLE_LABELS[person.role]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
              {errors.lead_id ? (
                <p className="text-xs text-destructive">
                  {errors.lead_id.message}
                </p>
              ) : null}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="project-status">Status</Label>
              <Controller
                control={control}
                name="status"
                render={({ field }) => (
                  <Select
                    value={field.value}
                    onValueChange={(value) =>
                      field.onChange(value as ProjectStatus)
                    }
                  >
                    <SelectTrigger
                      id="project-status"
                      className="h-11 w-full md:h-8"
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {PROJECT_STATUSES.map((status) => (
                        <SelectItem key={status} value={status}>
                          {PROJECT_STATUS_LABELS[status]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
              <p className="text-xs text-muted-foreground">
                {PROJECT_STATUS_DESCRIPTIONS[selectedStatus]}
              </p>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="project-start">Mulai</Label>
              <Input
                id="project-start"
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
              <Label htmlFor="project-due">Tenggat</Label>
              <Input
                id="project-due"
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

          {!project ? (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-3">
                <span
                  id="project-members-label"
                  className="text-sm font-medium"
                >
                  Anggota awal
                </span>
                <span className="text-xs text-muted-foreground">
                  {selectedMembers.length} dipilih
                </span>
              </div>
              <p className="text-xs text-muted-foreground">
                Ketua otomatis menjadi anggota. Anggota boleh berasal dari unit
                lain.
              </p>
              <Controller
                control={control}
                name="member_ids"
                render={({ field }) => (
                  <div
                    role="group"
                    aria-labelledby="project-members-label"
                    className="max-h-44 overflow-y-auto rounded-md border border-border p-1"
                  >
                    {people.map((person) => {
                      const isLead = person.id === selectedLead;
                      const checked =
                        isLead || (field.value ?? []).includes(person.id);
                      const detail = [person.position_title, person.unit_name]
                        .filter(Boolean)
                        .join(" · ");

                      return (
                        <label
                          key={person.id}
                          className="flex cursor-pointer items-center gap-2.5 rounded-sm px-2 py-2 text-sm hover:bg-muted/60 has-disabled:cursor-default has-disabled:opacity-70"
                        >
                          <input
                            type="checkbox"
                            className="size-4 shrink-0 accent-primary focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
                            checked={checked}
                            disabled={isLead}
                            onChange={(event) =>
                              field.onChange(
                                event.target.checked
                                  ? [...(field.value ?? []), person.id]
                                  : (field.value ?? []).filter(
                                      (id) => id !== person.id,
                                    ),
                              )
                            }
                          />
                          <span className="min-w-0 flex-1 truncate">
                            {person.full_name}
                            {detail ? (
                              <span className="block truncate text-xs text-muted-foreground">
                                {detail}
                              </span>
                            ) : null}
                          </span>
                          {isLead ? (
                            <span className="text-xs text-muted-foreground">
                              Ketua
                            </span>
                          ) : null}
                        </label>
                      );
                    })}
                  </div>
                )}
              />
            </div>
          ) : null}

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
                : project
                  ? "Simpan perubahan"
                  : "Buat proyek"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
