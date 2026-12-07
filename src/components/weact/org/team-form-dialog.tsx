"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import {
  EMPTY_TEAM_DRAFT,
  teamDraftSchema,
  type OrgTeam,
  type OrgUnit,
  type TeamDraft,
} from "@/lib/org";
import {
  createTeam,
  updateTeam,
} from "@/app/(_authenticated)/organisasi/actions";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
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

type TeamFormDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  units: OrgUnit[];
  team?: OrgTeam;
  defaultUnitId?: string | null;
};

export function TeamFormDialog({
  open,
  onOpenChange,
  units,
  team,
  defaultUnitId = null,
}: TeamFormDialogProps) {
  const router = useRouter();
  const [serverError, setServerError] = useState<string | null>(null);

  const form = useForm<TeamDraft>({
    resolver: zodResolver(teamDraftSchema),
    defaultValues: EMPTY_TEAM_DRAFT,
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

    reset(
      team
        ? {
            unit_id: team.unit_id,
            code: team.code,
            name: team.name,
            short_name: team.short_name ?? "",
            sort_order: team.sort_order,
            is_active: team.is_active,
          }
        : {
            ...EMPTY_TEAM_DRAFT,
            unit_id: defaultUnitId ?? "",
          },
    );
  }, [open, team, defaultUnitId, reset]);

  function closeDialog() {
    setServerError(null);
    onOpenChange(false);
  }

  async function onSubmit(values: TeamDraft) {
    setServerError(null);

    const result = team
      ? await updateTeam(team.id, values)
      : await createTeam(values);

    if (!result.ok) {
      setServerError(result.error);
      return;
    }

    toast.success(team ? "Tim diperbarui." : "Tim ditambahkan.");
    closeDialog();
    router.refresh();
  }

  const unitOptions = units.filter(
    (unit) =>
      unit.is_active &&
      (unit.code === "TEKNIS" || unit.id === team?.unit_id),
  );

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (isSubmitting) return;
        if (!next) setServerError(null);
        onOpenChange(next);
      }}
    >
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="font-heading text-xl">
            {team ? "Ubah tim" : "Tambah tim"}
          </DialogTitle>
          <DialogDescription>
            Tim selalu berada di dalam satu unit. Pohon organisasi menampilkan
            tim pada unit Tim Teknis.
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
            <Label htmlFor="team-unit">Unit</Label>
            <Controller
              control={control}
              name="unit_id"
              render={({ field }) => (
                <Select
                  value={field.value || "none"}
                  onValueChange={(value) =>
                    field.onChange(value === "none" ? "" : value)
                  }
                >
                  <SelectTrigger
                    id="team-unit"
                    className="h-11 w-full md:h-8"
                    aria-invalid={Boolean(errors.unit_id)}
                  >
                    <SelectValue placeholder="Pilih unit" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none" disabled>
                      Pilih unit
                    </SelectItem>
                    {unitOptions.map((unit) => (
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
            ) : (
              <p className="text-xs text-muted-foreground">
                Tim baru ditambahkan di bawah unit Tim Teknis.
              </p>
            )}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="team-code">Kode</Label>
              <Input
                id="team-code"
                autoComplete="off"
                placeholder="Contoh: PTI"
                aria-invalid={Boolean(errors.code)}
                aria-describedby={errors.code ? "team-code-error" : undefined}
                className="h-11 font-mono uppercase md:h-8"
                {...register("code")}
              />
              {errors.code ? (
                <p id="team-code-error" className="text-xs text-destructive">
                  {errors.code.message}
                </p>
              ) : null}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="team-short-name">Nama singkat</Label>
              <Input
                id="team-short-name"
                autoComplete="off"
                placeholder="Contoh: PTI"
                aria-invalid={Boolean(errors.short_name)}
                className="h-11 md:h-8"
                {...register("short_name")}
              />
              {errors.short_name ? (
                <p className="text-xs text-destructive">
                  {errors.short_name.message}
                </p>
              ) : null}
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="team-name">Nama tim</Label>
            <Input
              id="team-name"
              autoComplete="off"
              placeholder="Contoh: Pengelolaan Teknologi Informasi"
              aria-invalid={Boolean(errors.name)}
              aria-describedby={errors.name ? "team-name-error" : undefined}
              className="h-11 md:h-8"
              {...register("name")}
            />
            {errors.name ? (
              <p id="team-name-error" className="text-xs text-destructive">
                {errors.name.message}
              </p>
            ) : null}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="team-sort-order">Urutan</Label>
              <Input
                id="team-sort-order"
                type="number"
                inputMode="numeric"
                min={0}
                max={9999}
                aria-invalid={Boolean(errors.sort_order)}
                className="h-11 w-28 md:h-8"
                {...register("sort_order", { valueAsNumber: true })}
              />
              {errors.sort_order ? (
                <p className="text-xs text-destructive">
                  {errors.sort_order.message}
                </p>
              ) : (
                <p className="text-xs text-muted-foreground">
                  Angka kecil tampil lebih dahulu.
                </p>
              )}
            </div>

            <div className="flex items-start gap-2.5 pt-1 sm:pt-6">
              <Controller
                control={control}
                name="is_active"
                render={({ field }) => (
                  <Checkbox
                    id="team-active"
                    checked={field.value}
                    onCheckedChange={(value) => field.onChange(value === true)}
                  />
                )}
              />
              <div>
                <Label htmlFor="team-active" className="text-sm font-medium">
                  Tim aktif
                </Label>
                <p className="text-xs text-muted-foreground">
                  Tim nonaktif tetap tersimpan untuk riwayat.
                </p>
              </div>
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
              {isSubmitting ? "Menyimpan…" : "Simpan tim"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
