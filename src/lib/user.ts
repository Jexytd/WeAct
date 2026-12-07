import { z } from "zod";
import type { AppRole } from "@/lib/roles";

export type ManagedUserMembership = {
  id: string;
  position_title: string;
  unit_id: string | null;
  unit_name: string | null;
  team_name: string | null;
  is_primary: boolean;
  is_leader: boolean;
};

export type ManagedUser = {
  id: string;
  full_name: string;
  email: string;
  role: AppRole;
  role_id: string | null;
  role_name: string | null;
  is_active: boolean;
  memberships: ManagedUserMembership[];
};

const roleIdSchema = z
  .string()
  .trim()
  .min(1, "Pilih peran akses.")
  .pipe(z.uuid("Peran akses tidak valid."));

const personShape = {
  full_name: z
    .string()
    .trim()
    .min(2, "Masukkan nama lengkap.")
    .max(120, "Nama lengkap maksimal 120 karakter."),
  role_id: roleIdSchema,
};

export const userCreateSchema = z.object({
  ...personShape,
  email: z
    .string()
    .trim()
    .toLowerCase()
    .min(1, "Masukkan alamat email.")
    .pipe(z.email("Masukkan alamat email yang valid.")),
});

export const userUpdateSchema = z.object(personShape);

export type UserCreateDraft = z.infer<typeof userCreateSchema>;
export type UserUpdateDraft = z.infer<typeof userUpdateSchema>;

export const EMPTY_USER_CREATE: UserCreateDraft = {
  full_name: "",
  email: "",
  role_id: "",
};

export const EMPTY_USER_UPDATE: UserUpdateDraft = {
  full_name: "",
  role_id: "",
};

export type TemporaryPassword = {
  name: string;
  email: string;
  password: string;
};

export type UserCreateResult =
  | { ok: true; email: string; password: string }
  | { ok: false; error: string };

export type UserResult = { ok: true } | { ok: false; error: string };

export type UserPasswordResult =
  | { ok: true; password: string }
  | { ok: false; error: string };
