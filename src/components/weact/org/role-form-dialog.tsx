"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Controller, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import {
  EMPTY_ROLE_DRAFT,
  ROLES,
  ROLE_DESCRIPTIONS,
  ROLE_LABELS,
  roleDraftSchema,
  type OrgRole,
  type RoleDraft,
} from "@/lib/roles";
import {
  createRole,
  updateRole,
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
import { Textarea } from "@/components/ui/textarea";

type RoleFormDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  role?: OrgRole;
};

export function RoleFormDialog({
  open,
  onOpenChange,
  role,
}: RoleFormDialogProps) {
  const router = useRouter();
  const [serverError, setServerError] = useState<string | null>(null);

  const form = useForm<RoleDraft>({
    resolver: zodResolver(roleDraftSchema),
    defaultValues: EMPTY_ROLE_DRAFT,
  });

  const {
    register,
    control,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = form;

  const baseRole = useWatch({ control, name: "base_role" });

  useEffect(() => {
    if (!open) return;

    reset(
      role
        ? {
            name: role.name,
            description: role.description ?? "",
            base_role: role.base_role,
            sort_order: role.sort_order,
          }
        : EMPTY_ROLE_DRAFT,
    );
  }, [open, role, reset]);

  function closeDialog() {
    setServerError(null);
    onOpenChange(false);
  }

  async function onSubmit(values: RoleDraft) {
    setServerError(null);

    const result = role
      ? await updateRole(role.id, values)
      : await createRole(values);

    if (!result.ok) {
      setServerError(result.error);
      return;
    }

    toast.success(role ? "Peran diperbarui." : "Peran ditambahkan.");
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
            {role ? "Ubah peran" : "Tambah peran"}
          </DialogTitle>
          <DialogDescription>
            {role
              ? "Perbarui label, deskripsi, atau level akses peran."
              : "Peran menjadi label akses yang dapat dipilih pada akun pengguna."}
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
            <Label htmlFor="role-name">Nama peran</Label>
            <Input
              id="role-name"
              autoComplete="off"
              placeholder="Contoh: Bendahara"
              readOnly={role?.is_system}
              aria-invalid={Boolean(errors.name)}
              aria-describedby={errors.name ? "role-name-error" : undefined}
              className="h-11 md:h-8"
              {...register("name")}
            />
            {errors.name ? (
              <p id="role-name-error" className="text-xs text-destructive">
                {errors.name.message}
              </p>
            ) : role?.is_system ? (
              <p className="text-xs text-muted-foreground">
                Nama peran sistem tidak dapat diubah.
              </p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="role-description">Deskripsi</Label>
            <Textarea
              id="role-description"
              autoComplete="off"
              rows={3}
              maxLength={200}
              placeholder="Tugas singkat peran ini."
              aria-invalid={Boolean(errors.description)}
              aria-describedby={
                errors.description
                  ? "role-description-error"
                  : "role-description-hint"
              }
              {...register("description")}
            />
            {errors.description ? (
              <p
                id="role-description-error"
                className="text-xs text-destructive"
              >
                {errors.description.message}
              </p>
            ) : (
              <p
                id="role-description-hint"
                className="text-xs text-muted-foreground"
              >
                Boleh dikosongkan. Maksimal 200 karakter.
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="role-base">Level akses</Label>
            <Controller
              control={control}
              name="base_role"
              render={({ field }) => (
                <Select
                  value={field.value}
                  onValueChange={field.onChange}
                  disabled={role?.is_system}
                >
                  <SelectTrigger
                    id="role-base"
                    className="h-11 w-full md:h-8"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {ROLES.map((baseRole) => (
                      <SelectItem key={baseRole} value={baseRole}>
                        {ROLE_LABELS[baseRole]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
            <p className="text-xs text-muted-foreground">
              {role?.is_system
                ? "Level akses peran sistem tidak dapat diubah."
                : (ROLE_DESCRIPTIONS[baseRole] ??
                  "Hak akses pengguna mengikuti level dasar ini.")}
            </p>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="role-sort-order">Urutan</Label>
            <Input
              id="role-sort-order"
              type="number"
              inputMode="numeric"
              min={0}
              max={9999}
              aria-invalid={Boolean(errors.sort_order)}
              aria-describedby={
                errors.sort_order
                  ? "role-sort-order-error"
                  : "role-sort-order-hint"
              }
              className="h-11 w-28 md:h-8"
              {...register("sort_order", { valueAsNumber: true })}
            />
            {errors.sort_order ? (
              <p
                id="role-sort-order-error"
                className="text-xs text-destructive"
              >
                {errors.sort_order.message}
              </p>
            ) : (
              <p
                id="role-sort-order-hint"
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
              {isSubmitting ? "Menyimpan…" : "Simpan peran"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
