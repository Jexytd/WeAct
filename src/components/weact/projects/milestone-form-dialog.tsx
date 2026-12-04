"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import {
  milestoneDraftSchema,
  type MilestoneDraft,
  type ProjectMilestoneItem,
} from "@/lib/projects";
import { todayInputValue } from "@/lib/format";
import {
  createMilestone,
  updateMilestone,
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

type MilestoneFormDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  projectId: string;
  milestone: ProjectMilestoneItem | null;
  nextSortOrder: number;
  defaultDueDate: string;
};

function defaults(
  milestone: ProjectMilestoneItem | null,
  nextSortOrder: number,
  defaultDueDate: string,
): MilestoneDraft {
  return {
    title: milestone?.title ?? "",
    due_date: milestone?.due_date ?? defaultDueDate ?? todayInputValue(),
    sort_order: milestone?.sort_order ?? nextSortOrder,
  };
}

export function MilestoneFormDialog({
  open,
  onOpenChange,
  projectId,
  milestone,
  nextSortOrder,
  defaultDueDate,
}: MilestoneFormDialogProps) {
  const router = useRouter();
  const [serverError, setServerError] = useState<string | null>(null);

  const form = useForm<MilestoneDraft>({
    resolver: zodResolver(milestoneDraftSchema),
    defaultValues: defaults(milestone, nextSortOrder, defaultDueDate),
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
    reset(defaults(milestone, nextSortOrder, defaultDueDate));
  }, [open, milestone, nextSortOrder, defaultDueDate, reset]);

  async function onSubmit(values: MilestoneDraft) {
    setServerError(null);

    const result = milestone
      ? await updateMilestone(milestone.id, values)
      : await createMilestone(projectId, values);

    if (!result.ok) {
      setServerError(result.error);
      return;
    }

    toast.success(milestone ? "Milestone diperbarui." : "Milestone dibuat.");
    onOpenChange(false);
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
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="font-heading text-xl">
            {milestone ? "Ubah milestone" : "Milestone baru"}
          </DialogTitle>
          <DialogDescription>
            Milestone mengelompokkan tugas dan menandai tenggat penting proyek.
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
            <Label htmlFor="milestone-title">Judul milestone</Label>
            <Input
              id="milestone-title"
              autoComplete="off"
              placeholder="Contoh: Uji coba sistem"
              aria-invalid={Boolean(errors.title)}
              className="h-11 md:h-8"
              {...register("title")}
            />
            {errors.title ? (
              <p className="text-xs text-destructive">{errors.title.message}</p>
            ) : null}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="milestone-due">Tenggat</Label>
              <Input
                id="milestone-due"
                type="date"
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

            <div className="space-y-1.5">
              <Label htmlFor="milestone-order">Urutan</Label>
              <Controller
                control={control}
                name="sort_order"
                render={({ field }) => (
                  <Input
                    id="milestone-order"
                    type="number"
                    min={0}
                    max={9999}
                    className="h-11 md:h-8"
                    value={field.value}
                    onChange={(event) =>
                      field.onChange(Number(event.target.value))
                    }
                  />
                )}
              />
              {errors.sort_order ? (
                <p className="text-xs text-destructive">
                  {errors.sort_order.message}
                </p>
              ) : (
                <p className="text-xs text-muted-foreground">
                  Untuk milestone dengan tenggat sama.
                </p>
              )}
            </div>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              className="h-11 md:h-9"
              onClick={() => onOpenChange(false)}
              disabled={isSubmitting}
            >
              Batal
            </Button>
            <Button
              type="submit"
              className="h-11 md:h-9"
              disabled={isSubmitting}
            >
              {isSubmitting
                ? "Menyimpan…"
                : milestone
                  ? "Simpan perubahan"
                  : "Buat milestone"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
