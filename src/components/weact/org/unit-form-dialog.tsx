"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import {
  EMPTY_UNIT_DRAFT,
  flattenUnits,
  unitDraftSchema,
  type OrgUnit,
  type UnitDraft,
} from "@/lib/org";
import {
  createUnit,
  updateUnit,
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

type UnitFormDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  units: OrgUnit[];
  unit?: OrgUnit;
  defaultParentId?: string | null;
};

export function UnitFormDialog({
  open,
  onOpenChange,
  units,
  unit,
  defaultParentId = null,
}: UnitFormDialogProps) {
  const router = useRouter();
  const [serverError, setServerError] = useState<string | null>(null);

  const form = useForm<UnitDraft>({
    resolver: zodResolver(unitDraftSchema),
    defaultValues: EMPTY_UNIT_DRAFT,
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
      unit
        ? {
            code: unit.code,
            name: unit.name,
            short_name: unit.short_name ?? "",
            parent_id: unit.parent_id,
            sort_order: unit.sort_order,
            is_active: unit.is_active,
          }
        : { ...EMPTY_UNIT_DRAFT, parent_id: defaultParentId },
    );
  }, [open, unit, defaultParentId, reset]);

  function closeDialog() {
    setServerError(null);
    onOpenChange(false);
  }

  const parentOptions = flattenUnits(units).filter(
    (entry) => entry.unit.id !== unit?.id,
  );

  async function onSubmit(values: UnitDraft) {
    setServerError(null);

    const result = unit
      ? await updateUnit(unit.id, values)
      : await createUnit(values);

    if (!result.ok) {
      setServerError(result.error);
      return;
    }

    toast.success(unit ? "Unit diperbarui." : "Unit ditambahkan.");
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
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="font-heading text-xl">
            {unit ? "Ubah unit" : "Tambah unit"}
          </DialogTitle>
          <DialogDescription>
            Unit menjadi tempat tugas dan keanggotaan pegawai bernaung.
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

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="unit-code">Kode</Label>
              <Input
                id="unit-code"
                autoComplete="off"
                placeholder="Contoh: UMUM"
                aria-invalid={Boolean(errors.code)}
                aria-describedby={errors.code ? "unit-code-error" : undefined}
                className="h-11 font-mono uppercase md:h-8"
                {...register("code")}
              />
              {errors.code ? (
                <p id="unit-code-error" className="text-xs text-destructive">
                  {errors.code.message}
                </p>
              ) : (
                <p className="text-xs text-muted-foreground">
                  Huruf, angka, dan tanda hubung. Huruf kecil otomatis menjadi
                  kapital.
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="unit-short-name">Nama singkat</Label>
              <Input
                id="unit-short-name"
                autoComplete="off"
                placeholder="Contoh: Umum/TU"
                aria-invalid={Boolean(errors.short_name)}
                aria-describedby={
                  errors.short_name
                    ? "unit-short-name-error"
                    : "unit-short-name-hint"
                }
                className="h-11 md:h-8"
                {...register("short_name")}
              />
              {errors.short_name ? (
                <p
                  id="unit-short-name-error"
                  className="text-xs text-destructive"
                >
                  {errors.short_name.message}
                </p>
              ) : (
                <p
                  id="unit-short-name-hint"
                  className="text-xs text-muted-foreground"
                >
                  Boleh dikosongkan. Dipakai di ruang yang sempit.
                </p>
              )}
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="unit-name">Nama unit</Label>
            <Input
              id="unit-name"
              autoComplete="off"
              aria-invalid={Boolean(errors.name)}
              aria-describedby={errors.name ? "unit-name-error" : undefined}
              className="h-11 md:h-8"
              {...register("name")}
            />
            {errors.name ? (
              <p id="unit-name-error" className="text-xs text-destructive">
                {errors.name.message}
              </p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="unit-parent">Induk unit</Label>
            <Controller
              control={control}
              name="parent_id"
              render={({ field }) => (
                <Select
                  value={field.value ?? "none"}
                  onValueChange={(value) =>
                    field.onChange(value === "none" ? null : value)
                  }
                >
                  <SelectTrigger
                    id="unit-parent"
                    className="h-11 w-full md:h-8"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">
                      Tanpa induk (unit teratas)
                    </SelectItem>
                    {parentOptions.map(({ unit: option, depth }) => (
                      <SelectItem
                        key={option.id}
                        value={option.id}
                        style={{ paddingLeft: `${0.375 + depth * 0.75}rem` }}
                      >
                        {option.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
            <p className="text-xs text-muted-foreground">
              Boleh dikosongkan. Susunan awal menempatkan semua unit di bawah
              BPS Kabupaten Bangka.
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="unit-sort-order">Urutan</Label>
              <Input
                id="unit-sort-order"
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
                    id="unit-active"
                    checked={field.value}
                    onCheckedChange={(value) => field.onChange(value === true)}
                  />
                )}
              />
              <div>
                <Label htmlFor="unit-active" className="text-sm font-medium">
                  Unit aktif
                </Label>
                <p className="text-xs text-muted-foreground">
                  Unit nonaktif tetap tersimpan untuk riwayat.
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
              {isSubmitting ? "Menyimpan…" : "Simpan unit"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
