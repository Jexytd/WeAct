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
  roles: OrgRole[];
  isSelf: boolean;
};

export function UserEditDialog({
  open,
  onOpenChange,
  user,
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
          }
        : EMPTY_USER_UPDATE,
    );
  }, [open, user, roles, reset]);

  function closeDialog() {
    setServerError(null);
    onOpenChange(false);
  }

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
            Perbarui nama atau peran akses akun. Unit dan jabatan diatur lewat
            keanggotaan di halaman Organisasi.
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

          <div className="space-y-2">
            <p className="text-sm font-medium">Keanggotaan aktif</p>
            {user && user.memberships.length > 0 ? (
              <ul className="space-y-1.5">
                {user.memberships.map((membership) => (
                  <li
                    key={membership.id}
                    className="rounded-md border border-border bg-muted/20 px-3 py-2 text-sm"
                  >
                    <p className="font-medium">{membership.position_title}</p>
                    <p className="text-xs text-muted-foreground">
                      {membership.team_name
                        ? `${membership.unit_name ?? "-"} · ${membership.team_name}`
                        : (membership.unit_name ?? "Tingkat organisasi")}
                      {membership.is_leader ? " · Pimpinan" : ""}
                      {membership.is_primary ? " · Utama" : ""}
                    </p>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-muted-foreground">
                Belum ada keanggotaan aktif. Tambahkan lewat halaman Organisasi.
              </p>
            )}
            <p className="text-xs text-muted-foreground">
              Unit, tim, dan jabatan diatur lewat keanggotaan di halaman
              Organisasi.
            </p>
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
