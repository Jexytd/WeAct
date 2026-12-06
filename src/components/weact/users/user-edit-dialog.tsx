"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import {
  EMPTY_USER_UPDATE,
  userUpdateSchema,
  type ManagedUser,
  type UserUpdateDraft,
} from "@/lib/user";
import {
  flattenPositions,
  flattenUnits,
  type OrgPosition,
  type OrgUnit,
} from "@/lib/org";
import { type OrgRole } from "@/lib/roles";
import { updateUser } from "@/app/(_authenticated)/pengguna/actions";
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

type UserEditDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  user: ManagedUser | null;
  units: OrgUnit[];
  positions: OrgPosition[];
  roles: OrgRole[];
  isSelf: boolean;
};

export function UserEditDialog({
  open,
  onOpenChange,
  user,
  units,
  positions,
  roles,
  isSelf,
}: UserEditDialogProps) {
  const router = useRouter();
  const [serverError, setServerError] = useState<string | null>(null);

  const form = useForm<UserUpdateDraft>({
    resolver: zodResolver(userUpdateSchema),
    defaultValues: EMPTY_USER_UPDATE,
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
      user
        ? {
            full_name: user.full_name,
            role_id:
              user.role_id ??
              roles.find(
                (role) => role.is_system && role.base_role === user.role,
              )?.id ??
              "",
            unit_id: user.unit_id,
            position_id: user.position_id,
          }
        : EMPTY_USER_UPDATE,
    );
  }, [open, user, roles, reset]);

  function closeDialog() {
    setServerError(null);
    onOpenChange(false);
  }

  const unitOptions = flattenUnits(units);
  const positionOptions = flattenPositions(positions);
  const unitNames = new Map(units.map((unit) => [unit.id, unit.name]));

  async function onSubmit(values: UserUpdateDraft) {
    if (!user) return;

    setServerError(null);
    const result = await updateUser(user.id, values);

    if (!result.ok) {
      setServerError(result.error);
      return;
    }

    toast.success("Data pengguna diperbarui.");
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
            Ubah pengguna
          </DialogTitle>
          <DialogDescription>
            Perbarui nama, peran, unit, atau jabatan akun.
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

          <div className="rounded-md border border-border bg-muted/30 px-3 py-2">
            <p className="text-xs font-medium text-muted-foreground">
              Email akun
            </p>
            <p className="mt-0.5 font-mono text-sm break-all text-foreground">
              {user?.email ?? "-"}
            </p>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="edit-user-name">Nama lengkap</Label>
            <Input
              id="edit-user-name"
              autoComplete="off"
              aria-invalid={Boolean(errors.full_name)}
              aria-describedby={
                errors.full_name ? "edit-user-name-error" : undefined
              }
              className="h-11 md:h-8"
              {...register("full_name")}
            />
            {errors.full_name ? (
              <p id="edit-user-name-error" className="text-xs text-destructive">
                {errors.full_name.message}
              </p>
            ) : null}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="edit-user-role">Peran</Label>
              <Controller
                control={control}
                name="role_id"
                render={({ field }) => (
                  <Select
                    value={field.value}
                    onValueChange={field.onChange}
                    disabled={isSelf}
                  >
                    <SelectTrigger
                      id="edit-user-role"
                      className="h-11 w-full md:h-8"
                    >
                      <SelectValue placeholder="Pilih peran" />
                    </SelectTrigger>
                    <SelectContent>
                      {roles.map((role) => (
                        <SelectItem key={role.id} value={role.id}>
                          {role.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
              {errors.role_id ? (
                <p className="text-xs text-destructive">
                  {errors.role_id.message}
                </p>
              ) : isSelf ? (
                <p className="text-xs text-muted-foreground">
                  Peran sendiri tidak dapat diubah dari sini.
                </p>
              ) : null}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="edit-user-unit">Unit</Label>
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
                      id="edit-user-unit"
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
                          style={{
                            paddingLeft: `${0.375 + depth * 0.75}rem`,
                          }}
                        >
                          {unit.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="edit-user-position">Jabatan</Label>
            <Controller
              control={control}
              name="position_id"
              render={({ field }) => (
                <Select
                  value={field.value ?? "none"}
                  onValueChange={(value) =>
                    field.onChange(value === "none" ? null : value)
                  }
                >
                  <SelectTrigger
                    id="edit-user-position"
                    className="h-11 w-full md:h-8"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Tanpa jabatan</SelectItem>
                    {positionOptions.map(({ position, depth }) => {
                      const unitName = position.unit_id
                        ? unitNames.get(position.unit_id)
                        : null;

                      return (
                        <SelectItem
                          key={position.id}
                          value={position.id}
                          style={{
                            paddingLeft: `${0.375 + depth * 0.75}rem`,
                          }}
                        >
                          {position.title}
                          {unitName ? ` · ${unitName}` : ""}
                        </SelectItem>
                      );
                    })}
                  </SelectContent>
                </Select>
              )}
            />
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
              {isSubmitting ? "Menyimpan…" : "Simpan perubahan"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
