"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { CheckCircle2, Copy } from "lucide-react";
import { toast } from "sonner";
import {
  EMPTY_USER_CREATE,
  userCreateSchema,
  type TemporaryPassword,
  type UserCreateDraft,
} from "@/lib/user";
import { type OrgRole } from "@/lib/roles";
import { createUser } from "@/app/(_authenticated)/pengguna/actions";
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

type UserCreateDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  roles: OrgRole[];
};

export function UserCreateDialog({
  open,
  onOpenChange,
  roles,
}: UserCreateDialogProps) {
  const router = useRouter();
  const [serverError, setServerError] = useState<string | null>(null);
  const [created, setCreated] = useState<TemporaryPassword | null>(null);

  const form = useForm<UserCreateDraft>({
    resolver: zodResolver(userCreateSchema),
    defaultValues: EMPTY_USER_CREATE,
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

    const defaultRoleId =
      roles.find((role) => role.is_system && role.base_role === "staf")?.id ??
      roles[0]?.id ??
      "";

    reset({ ...EMPTY_USER_CREATE, role_id: defaultRoleId });
  }, [open, roles, reset]);

  async function onSubmit(values: UserCreateDraft) {
    setServerError(null);
    const result = await createUser(values);

    if (!result.ok) {
      setServerError(result.error);
      return;
    }

    setCreated({
      name: values.full_name,
      email: result.email,
      password: result.password,
    });
    router.refresh();
  }

  async function copyCredentials() {
    if (!created) return;

    try {
      await navigator.clipboard.writeText(
        `Email: ${created.email}\nKata sandi: ${created.password}`,
      );
      toast.success("Email dan kata sandi disalin.");
    } catch {
      toast.error("Tidak dapat menyalin. Salin manual dari kotak.");
    }
  }

  function handleOpenChange(next: boolean) {
    if (!next) {
      setServerError(null);
      setCreated(null);
    }
    onOpenChange(next);
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!isSubmitting) handleOpenChange(next);
      }}
    >
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="font-heading text-xl">
            {created ? "Akun siap dipakai" : "Tambah pengguna"}
          </DialogTitle>
          <DialogDescription>
            {created
              ? "Sampaikan kata sandi sementara ini melalui saluran yang aman."
              : "Akun dibuat dengan kata sandi sementara yang ditampilkan satu kali."}
          </DialogDescription>
        </DialogHeader>

        {created ? (
          <div className="space-y-4">
            <div
              role="status"
              className="flex items-start gap-2.5 rounded-md border border-status-completed-foreground/20 bg-status-completed px-3 py-2.5 text-sm text-status-completed-foreground"
            >
              <CheckCircle2
                className="mt-0.5 size-4 shrink-0"
                aria-hidden="true"
              />
              <p>
                Akun <span className="font-semibold">{created.name}</span>{" "}
                berhasil dibuat.
              </p>
            </div>

            <dl className="space-y-3 rounded-md border border-border bg-muted/30 px-3.5 py-3">
              <div>
                <dt className="text-xs font-medium text-muted-foreground">
                  Email
                </dt>
                <dd className="mt-0.5 font-mono text-sm break-all text-foreground">
                  {created.email}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-medium text-muted-foreground">
                  Kata sandi sementara
                </dt>
                <dd className="mt-0.5 font-mono text-sm break-all text-foreground">
                  {created.password}
                </dd>
              </div>
            </dl>

            <p className="text-xs text-muted-foreground">
              Kata sandi ini tidak ditampilkan lagi setelah dialog ditutup.
              Pengguna dapat menggantinya nanti.
            </p>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                className="h-11 md:h-9"
                onClick={copyCredentials}
              >
                <Copy aria-hidden="true" />
                Salin semua
              </Button>
              <Button
                type="button"
                className="h-11 md:h-9"
                onClick={() => handleOpenChange(false)}
              >
                Selesai
              </Button>
            </DialogFooter>
          </div>
        ) : (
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
              <Label htmlFor="new-user-name">Nama lengkap</Label>
              <Input
                id="new-user-name"
                autoComplete="off"
                aria-invalid={Boolean(errors.full_name)}
                aria-describedby={
                  errors.full_name ? "new-user-name-error" : undefined
                }
                className="h-11 md:h-8"
                {...register("full_name")}
              />
              {errors.full_name ? (
                <p
                  id="new-user-name-error"
                  className="text-xs text-destructive"
                >
                  {errors.full_name.message}
                </p>
              ) : null}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="new-user-email">Email</Label>
              <Input
                id="new-user-email"
                type="email"
                inputMode="email"
                autoComplete="off"
                placeholder="nama@instansi.go.id"
                aria-invalid={Boolean(errors.email)}
                aria-describedby={
                  errors.email ? "new-user-email-error" : undefined
                }
                className="h-11 md:h-8"
                {...register("email")}
              />
              {errors.email ? (
                <p id="new-user-email-error" className="text-xs text-destructive">
                  {errors.email.message}
                </p>
              ) : null}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="new-user-role">Peran</Label>
              <Controller
                control={control}
                name="role_id"
                render={({ field }) => (
                  <Select
                    value={field.value}
                    onValueChange={field.onChange}
                  >
                    <SelectTrigger
                      id="new-user-role"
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
              ) : (
                <p className="text-xs text-muted-foreground">
                  Hak akses mengikuti level dasar peran yang dipilih. Unit dan
                  jabatan ditetapkan lewat keanggotaan di halaman Organisasi.
                </p>
              )}
            </div>

            <p className="text-xs text-muted-foreground">
              Kata sandi sementara dibuat otomatis. Akun dapat langsung masuk
              tanpa konfirmasi email.
            </p>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                className="h-11 md:h-9"
                onClick={() => handleOpenChange(false)}
                disabled={isSubmitting}
              >
                Batal
              </Button>
              <Button
                type="submit"
                className="h-11 md:h-9"
                disabled={isSubmitting}
              >
                {isSubmitting ? "Membuat akun…" : "Buat akun"}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
