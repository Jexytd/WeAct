"use client";

import { useActionState, useId, useState } from "react";
import { Eye, EyeOff, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createFirstAdmin, type SetupState } from "./actions";

function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={id} className="text-xs text-destructive">
      {message}
    </p>
  );
}

export function SetupForm() {
  const [state, formAction, pending] = useActionState<SetupState, FormData>(
    createFirstAdmin,
    {},
  );
  const [showPassword, setShowPassword] = useState(false);
  const nameId = useId();
  const emailId = useId();
  const passwordId = useId();
  const confirmId = useId();

  const errors = state.fieldErrors;

  return (
    <form action={formAction} className="space-y-5" noValidate>
      <div>
        <h1 className="font-heading text-2xl font-semibold text-foreground">
          Siapkan akun pertama
        </h1>
        <p className="mt-1.5 text-sm text-muted-foreground">
          Akun ini menjadi Kepala Kantor dan administrator WeAct. Setelah
          dibuat, halaman ini tidak dapat dipakai lagi.
        </p>
      </div>

      {state.error ? (
        <p
          role="alert"
          className="rounded-md border border-destructive/30 bg-destructive/8 px-3 py-2 text-sm text-destructive"
        >
          {state.error}
        </p>
      ) : null}

      <div className="space-y-1.5">
        <Label htmlFor={nameId}>Nama lengkap</Label>
        <Input
          id={nameId}
          name="full_name"
          autoComplete="name"
          autoFocus
          placeholder="Nama lengkap"
          aria-invalid={Boolean(errors?.full_name?.[0])}
          aria-describedby={
            errors?.full_name?.[0] ? `${nameId}-error` : undefined
          }
          className="h-11 md:h-9"
        />
        <FieldError id={`${nameId}-error`} message={errors?.full_name?.[0]} />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor={emailId}>Email</Label>
        <Input
          id={emailId}
          name="email"
          type="email"
          autoComplete="email"
          placeholder="nama@kantor.go.id"
          aria-invalid={Boolean(errors?.email?.[0])}
          aria-describedby={errors?.email?.[0] ? `${emailId}-error` : undefined}
          className="h-11 md:h-9"
        />
        <FieldError id={`${emailId}-error`} message={errors?.email?.[0]} />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor={passwordId}>Kata sandi</Label>
        <div className="relative">
          <Input
            id={passwordId}
            name="password"
            type={showPassword ? "text" : "password"}
            autoComplete="new-password"
            aria-invalid={Boolean(errors?.password?.[0])}
            aria-describedby={
              errors?.password?.[0] ? `${passwordId}-error` : `${passwordId}-hint`
            }
            className="h-11 pr-11 md:h-9 md:pr-10"
          />
          <button
            type="button"
            onClick={() => setShowPassword((value) => !value)}
            aria-label={
              showPassword ? "Sembunyikan kata sandi" : "Tampilkan kata sandi"
            }
            className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-md text-muted-foreground hover:text-foreground md:w-9"
          >
            {showPassword ? (
              <EyeOff className="size-4" aria-hidden="true" />
            ) : (
              <Eye className="size-4" aria-hidden="true" />
            )}
          </button>
        </div>
        <p id={`${passwordId}-hint`} className="text-xs text-muted-foreground">
          Minimal 8 karakter.
        </p>
        <FieldError id={`${passwordId}-error`} message={errors?.password?.[0]} />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor={confirmId}>Ulangi kata sandi</Label>
        <Input
          id={confirmId}
          name="confirm"
          type={showPassword ? "text" : "password"}
          autoComplete="new-password"
          aria-invalid={Boolean(errors?.confirm?.[0])}
          aria-describedby={
            errors?.confirm?.[0] ? `${confirmId}-error` : undefined
          }
          className="h-11 md:h-9"
        />
        <FieldError id={`${confirmId}-error`} message={errors?.confirm?.[0]} />
      </div>

      <Button type="submit" disabled={pending} className="h-11 w-full md:h-9">
        {pending ? (
          <>
            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            Menyiapkan…
          </>
        ) : (
          "Buat akun Kepala Kantor"
        )}
      </Button>

      <p className="text-xs leading-relaxed text-muted-foreground">
        Setelah masuk, lengkapi struktur organisasi di menu Organisasi sebelum
        membuat akun pegawai lain.
      </p>
    </form>
  );
}
