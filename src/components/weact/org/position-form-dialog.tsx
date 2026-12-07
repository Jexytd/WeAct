"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Controller, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import {
  EMPTY_POSITION_DRAFT,
  POSITION_SCOPES,
  SCOPE_LABELS,
  positionDraftSchema,
  type OrgPosition,
  type PositionDraft,
} from "@/lib/org";
import { ROLES, ROLE_LABELS, type AppRole } from "@/lib/roles";
import {
  createPosition,
  updatePosition,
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

type PositionFormDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  position?: OrgPosition;
};

export function PositionFormDialog({
  open,
  onOpenChange,
  position,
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
    setValue,
    getValues,
    formState: { errors, isSubmitting },
  } = form;

  const scope = useWatch({ control, name: "scope" });

  useEffect(() => {
    if (!open) return;

    reset(
      position
        ? {
            code: position.code,
            title: position.title,
            scope: position.scope,
            is_leader: position.is_leader,
            is_acting: position.is_acting,
            default_role: position.default_role,
            sort_order: position.sort_order,
            is_active: position.is_active,
          }
        : EMPTY_POSITION_DRAFT,
    );
  }, [open, position, reset]);

  useEffect(() => {
    if (scope !== "organization" && getValues("is_acting")) {
      setValue("is_acting", false);
    }
  }, [scope, getValues, setValue]);

  function closeDialog() {
    setServerError(null);
    onOpenChange(false);
  }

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
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="font-heading text-xl">
            {position ? "Ubah jabatan" : "Tambah jabatan"}
          </DialogTitle>
          <DialogDescription>
            Jabatan adalah template. Pegawai memperolehnya lewat keanggotaan
            pada unit atau tim.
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
              <Label htmlFor="position-code">Kode</Label>
              <Input
                id="position-code"
                autoComplete="off"
                placeholder="Contoh: KETUA-TIM"
                aria-invalid={Boolean(errors.code)}
                aria-describedby={
                  errors.code ? "position-code-error" : undefined
                }
                className="h-11 font-mono uppercase md:h-8"
                {...register("code")}
              />
              {errors.code ? (
                <p
                  id="position-code-error"
                  className="text-xs text-destructive"
                >
                  {errors.code.message}
                </p>
              ) : null}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="position-scope">Lingkup</Label>
              <Controller
                control={control}
                name="scope"
                render={({ field }) => (
                  <Select
                    value={field.value}
                    onValueChange={field.onChange}
                  >
                    <SelectTrigger
                      id="position-scope"
                      className="h-11 w-full md:h-8"
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {POSITION_SCOPES.map((item) => (
                        <SelectItem key={item} value={item}>
                          {SCOPE_LABELS[item]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
              {errors.scope ? (
                <p className="text-xs text-destructive">
                  {errors.scope.message}
                </p>
              ) : null}
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="position-title">Nama jabatan</Label>
            <Input
              id="position-title"
              autoComplete="off"
              placeholder="Contoh: Ketua Tim"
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

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="flex items-start gap-2.5">
              <Controller
                control={control}
                name="is_leader"
                render={({ field }) => (
                  <Checkbox
                    id="position-leader"
                    checked={field.value}
                    onCheckedChange={(value) => field.onChange(value === true)}
                  />
                )}
              />
              <div>
                <Label
                  htmlFor="position-leader"
                  className="text-sm font-medium"
                >
                  Jabatan pemimpin
                </Label>
                <p className="text-xs text-muted-foreground">
                  Hanya satu pemimpin aktif per node.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-2.5">
              <Controller
                control={control}
                name="is_acting"
                render={({ field }) => (
                  <Checkbox
                    id="position-acting"
                    checked={field.value}
                    disabled={scope !== "organization"}
                    onCheckedChange={(value) => field.onChange(value === true)}
                  />
                )}
              />
              <div>
                <Label
                  htmlFor="position-acting"
                  className="text-sm font-medium"
                >
                  Pelaksana tugas (Plt.)
                </Label>
                <p className="text-xs text-muted-foreground">
                  Hanya untuk pimpinan organisasi dan wajib bertanggal selesai.
                </p>
              </div>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="position-role">Saran peran akses</Label>
            <Controller
              control={control}
              name="default_role"
              render={({ field }) => (
                <Select
                  value={field.value ?? "none"}
                  onValueChange={(value) =>
                    field.onChange(value === "none" ? null : (value as AppRole))
                  }
                >
                  <SelectTrigger
                    id="position-role"
                    className="h-11 w-full md:h-8"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Tanpa saran peran</SelectItem>
                    {ROLES.map((role) => (
                      <SelectItem key={role} value={role}>
                        {ROLE_LABELS[role]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
            <p className="text-xs text-muted-foreground">
              Saran ini tidak mengubah akses otomatis. Perubahan peran tetap
              dilakukan admin secara eksplisit.
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="position-sort-order">Urutan</Label>
              <Input
                id="position-sort-order"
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
                    id="position-active"
                    checked={field.value}
                    onCheckedChange={(value) => field.onChange(value === true)}
                  />
                )}
              />
              <div>
                <Label htmlFor="position-active" className="text-sm font-medium">
                  Jabatan aktif
                </Label>
                <p className="text-xs text-muted-foreground">
                  Jabatan nonaktif tidak dapat dipakai keanggotaan baru.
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
              {isSubmitting ? "Menyimpan…" : "Simpan jabatan"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
