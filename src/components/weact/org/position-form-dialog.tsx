"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import {
  EMPTY_POSITION_DRAFT,
  flattenPositions,
  flattenUnits,
  positionDraftSchema,
  positionSubtree,
  type OrgPosition,
  type OrgUnit,
  type PositionDraft,
} from "@/lib/org";
import {
  createPosition,
  updatePosition,
} from "@/app/(_authenticated)/organisasi/actions";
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

type PositionFormDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  units: OrgUnit[];
  positions: OrgPosition[];
  position?: OrgPosition;
  defaultParentId?: string | null;
};

export function PositionFormDialog({
  open,
  onOpenChange,
  units,
  positions,
  position,
  defaultParentId = null,
}: PositionFormDialogProps) {
  const router = useRouter();
  const [serverError, setServerError] = useState<string | null>(null);

  const form = useForm<PositionDraft>({
    resolver: zodResolver(positionDraftSchema),
    defaultValues: EMPTY_POSITION_DRAFT,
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
      position
        ? {
            title: position.title,
            unit_id: position.unit_id,
            parent_id: position.parent_id,
            sort_order: position.sort_order,
          }
        : { ...EMPTY_POSITION_DRAFT, parent_id: defaultParentId },
    );
  }, [open, position, defaultParentId, reset]);

  function closeDialog() {
    setServerError(null);
    onOpenChange(false);
  }

  const blocked = position
    ? positionSubtree(positions, position.id)
    : new Set<string>();
  const parentOptions = flattenPositions(positions).filter(
    (entry) => !blocked.has(entry.position.id),
  );
  const unitOptions = flattenUnits(units);

  async function onSubmit(values: PositionDraft) {
    setServerError(null);

    const result = position
      ? await updatePosition(position.id, values)
      : await createPosition(values);

    if (!result.ok) {
      setServerError(result.error);
      return;
    }

    toast.success(position ? "Jabatan diperbarui." : "Jabatan ditambahkan.");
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
            {position ? "Ubah jabatan" : "Tambah jabatan"}
          </DialogTitle>
          <DialogDescription>
            {position
              ? "Perbarui nama, unit, atau atasan langsung jabatan ini."
              : "Jabatan disusun bertingkat mengikuti atasan langsung."}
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
            <Label htmlFor="position-title">Nama jabatan</Label>
            <Input
              id="position-title"
              autoComplete="off"
              placeholder="Contoh: Kepala Bagian Umum"
              aria-invalid={Boolean(errors.title)}
              aria-describedby={
                errors.title ? "position-title-error" : undefined
              }
              className="h-11 md:h-8"
              {...register("title")}
            />
            {errors.title ? (
              <p id="position-title-error" className="text-xs text-destructive">
                {errors.title.message}
              </p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="position-unit">Unit</Label>
            <Controller
              control={control}
              name="unit_id"
              render={({ field }) => (
                <Select
                  value={field.value ?? "none"}
                  onValueChange={(value) =>
                    field.onChange(value === "none" ? null : value)
                  }
                >
                  <SelectTrigger
                    id="position-unit"
                    className="h-11 w-full md:h-8"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Tanpa unit</SelectItem>
                    {unitOptions.map(({ unit, depth }) => (
                      <SelectItem
                        key={unit.id}
                        value={unit.id}
                        style={{ paddingLeft: `${0.375 + depth * 0.75}rem` }}
                      >
                        {unit.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
            <p className="text-xs text-muted-foreground">
              Unit tempat jabatan ini berada. Boleh dikosongkan.
            </p>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="position-parent">Atasan langsung</Label>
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
                    id="position-parent"
                    className="h-11 w-full md:h-8"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Tanpa atasan</SelectItem>
                    {parentOptions.map(({ position: option, depth }) => (
                      <SelectItem
                        key={option.id}
                        value={option.id}
                        style={{ paddingLeft: `${0.375 + depth * 0.75}rem` }}
                      >
                        {option.title}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
            <p className="text-xs text-muted-foreground">
              Jabatan tidak boleh menjadi atasan bagi dirinya sendiri.
            </p>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="position-sort-order">Urutan</Label>
            <Input
              id="position-sort-order"
              type="number"
              inputMode="numeric"
              min={0}
              max={9999}
              aria-invalid={Boolean(errors.sort_order)}
              aria-describedby={
                errors.sort_order
                  ? "position-sort-order-error"
                  : "position-sort-order-hint"
              }
              className="h-11 w-28 md:h-8"
              {...register("sort_order", { valueAsNumber: true })}
            />
            {errors.sort_order ? (
              <p
                id="position-sort-order-error"
                className="text-xs text-destructive"
              >
                {errors.sort_order.message}
              </p>
            ) : (
              <p
                id="position-sort-order-hint"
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
              {isSubmitting ? "Menyimpan…" : "Simpan jabatan"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
