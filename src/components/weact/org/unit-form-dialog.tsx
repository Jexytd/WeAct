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
  unitSubtree,
  type OrgUnit,
  type UnitDraft,
} from "@/lib/org";
import { createUnit, updateUnit } from "@/app/(_authenticated)/organisasi/actions";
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
            name: unit.name,
            short_name: unit.short_name ?? "",
            parent_id: unit.parent_id,
            sort_order: unit.sort_order,
          }
        : { ...EMPTY_UNIT_DRAFT, parent_id: defaultParentId },
    );
  }, [open, unit, defaultParentId, reset]);

  function closeDialog() {
    setServerError(null);
    onOpenChange(false);
  }

  const blocked = unit ? unitSubtree(units, unit.id) : new Set<string>();
  const parentOptions = flattenUnits(units).filter(
    (entry) => !blocked.has(entry.unit.id),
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
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="font-heading text-xl">
            {unit ? "Ubah unit" : "Tambah unit"}
          </DialogTitle>
          <DialogDescription>
            {unit
              ? "Perbarui nama atau letak unit pada susunan organisasi."
              : "Unit menjadi tempat tugas dan pegawai bernaung."}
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
            <Label htmlFor="unit-short-name">Nama singkat</Label>
            <Input
              id="unit-short-name"
              autoComplete="off"
              placeholder="Contoh: Setda"
              aria-invalid={Boolean(errors.short_name)}
              aria-describedby={
                errors.short_name ? "unit-short-name-error" : "unit-short-name-hint"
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
                    <SelectItem value="none">Tanpa induk (unit teratas)</SelectItem>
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
              Unit di bawah induk yang sama tidak boleh bernama sama.
            </p>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="unit-sort-order">Urutan</Label>
            <Input
              id="unit-sort-order"
              type="number"
              inputMode="numeric"
              min={0}
              max={9999}
              aria-invalid={Boolean(errors.sort_order)}
              aria-describedby={
                errors.sort_order ? "unit-sort-order-error" : "unit-sort-order-hint"
              }
              className="h-11 w-28 md:h-8"
              {...register("sort_order", { valueAsNumber: true })}
            />
            {errors.sort_order ? (
              <p
                id="unit-sort-order-error"
                className="text-xs text-destructive"
              >
                {errors.sort_order.message}
              </p>
            ) : (
              <p
                id="unit-sort-order-hint"
                className="text-xs text-muted-foreground"
              >
                Angka kecil tampil lebih dahulu.
              </p>
            )}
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
