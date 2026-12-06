"use server";

import { randomInt } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireProfile } from "@/lib/auth";
import { canManageUsers } from "@/lib/roles";
import {
  userCreateSchema,
  userUpdateSchema,
  type UserCreateDraft,
  type UserCreateResult,
  type UserPasswordResult,
  type UserResult,
  type UserUpdateDraft,
} from "@/lib/user";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  buildDisplayUserMetadata,
  buildProvisioningAppMetadata,
} from "@/lib/provisioning";

type SupabaseError = { code?: string; message: string };

const PASSWORD_ALPHABET =
  "abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789";
const BAN_FOREVER = "876000h";

function firstIssue(error: { issues: { message: string }[] }) {
  return error.issues[0]?.message ?? "Data yang dikirim tidak valid.";
}

function generatePassword(length = 14) {
  let password = "";
  for (let index = 0; index < length; index += 1) {
    password += PASSWORD_ALPHABET[randomInt(PASSWORD_ALPHABET.length)];
  }
  return password;
}

function mappedAuthError(message: string) {
  const lower = message.toLowerCase();

  if (
    lower.includes("already") ||
    lower.includes("registered") ||
    lower.includes("exists")
  ) {
    return "Email tersebut sudah terdaftar. Gunakan email lain.";
  }

  if (lower.includes("password")) {
    return "Kata sandi sementara ditolak. Coba lagi.";
  }

  return "Akun tidak dapat dibuat. Periksa kembali data, lalu coba lagi.";
}

function mappedProfileError(error: SupabaseError, fallback: string) {
  if (error.code === "23503") {
    return "Unit, jabatan, atau peran tidak ditemukan.";
  }

  if (error.code === "23505") {
    return "Email tersebut sudah dipakai akun lain.";
  }

  if (
    error.message.includes("Minimal satu Kepala Kantor aktif harus tetap ada.")
  ) {
    return "Minimal satu Kepala Kantor aktif harus tetap ada.";
  }

  if (error.message.includes("Peran akses tidak ditemukan.")) {
    return "Peran akses tidak ditemukan.";
  }

  return fallback;
}

async function guard() {
  const profile = await requireProfile();

  if (!canManageUsers(profile.role)) {
    return {
      profile: null,
      error: "Hanya Kepala Kantor yang dapat mengelola akun pengguna.",
    } as const;
  }

  return { profile, error: null } as const;
}

function validId(id: string) {
  return z.uuid().safeParse(id).success;
}

export async function createUser(
  draft: UserCreateDraft,
): Promise<UserCreateResult> {
  const access = await guard();
  if (!access.profile) return { ok: false, error: access.error };

  const parsed = userCreateSchema.safeParse(draft);
  if (!parsed.success) {
    return { ok: false, error: firstIssue(parsed.error) };
  }

  const admin = createAdminClient();
  const password = generatePassword();
  const { full_name, email, role_id, unit_id, position_id } = parsed.data;

  const { data: roleRow, error: roleError } = await admin
    .from("roles")
    .select("id, base_role")
    .eq("id", role_id)
    .maybeSingle();

  if (roleError) {
    console.error("createUser role lookup failed", roleError.message);
    return { ok: false, error: "Peran akses tidak dapat diperiksa. Coba lagi." };
  }

  if (!roleRow) {
    return { ok: false, error: "Peran akses tidak ditemukan." };
  }

  const role = roleRow.base_role;

  const { data: created, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: buildDisplayUserMetadata(full_name),
    app_metadata: buildProvisioningAppMetadata({
      role,
      roleId: roleRow.id,
      unitId: unit_id,
      positionId: position_id,
    }),
  });

  if (error || !created.user) {
    console.error("createUser failed", error?.message);
    return {
      ok: false,
      error: mappedAuthError(error?.message ?? ""),
    };
  }

  // The auth trigger normally creates the profile. Upserting makes the
  // assignment explicit even if the trigger was unavailable.
  const { error: profileError } = await admin.from("profiles").upsert(
    {
      id: created.user.id,
      full_name,
      email,
      role,
      role_id: roleRow.id,
      unit_id,
      position_id,
      is_active: true,
    },
    { onConflict: "id" },
  );

  if (profileError) {
    console.error("createUser profile failed", profileError.message);
    const { error: rollbackError } = await admin.auth.admin.deleteUser(
      created.user.id,
    );

    if (rollbackError) {
      console.error(
        "createUser rollback failed",
        created.user.id,
        rollbackError.message,
      );
    }

    return {
      ok: false,
      error: mappedProfileError(
        profileError,
        "Akun gagal disiapkan. Coba lagi.",
      ),
    };
  }

  revalidatePath("/pengguna");
  revalidatePath("/organisasi");
  return { ok: true, email, password };
}

export async function updateUser(
  userId: string,
  draft: UserUpdateDraft,
): Promise<UserResult> {
  const access = await guard();
  if (!access.profile) return { ok: false, error: access.error };

  if (!validId(userId)) {
    return { ok: false, error: "Pengguna tidak ditemukan." };
  }

  const parsed = userUpdateSchema.safeParse(draft);
  if (!parsed.success) {
    return { ok: false, error: firstIssue(parsed.error) };
  }

  const admin = createAdminClient();

  const [roleResult, targetResult] = await Promise.all([
    admin
      .from("roles")
      .select("id, base_role")
      .eq("id", parsed.data.role_id)
      .maybeSingle(),
    admin
      .from("profiles")
      .select("id, role_id")
      .eq("id", userId)
      .maybeSingle(),
  ]);

  if (roleResult.error) {
    console.error("updateUser role lookup failed", roleResult.error.message);
    return { ok: false, error: "Peran akses tidak dapat diperiksa. Coba lagi." };
  }

  if (targetResult.error) {
    console.error("updateUser target lookup failed", targetResult.error.message);
    return { ok: false, error: "Pengguna tidak dapat diperiksa. Coba lagi." };
  }

  if (!roleResult.data) {
    return { ok: false, error: "Peran akses tidak ditemukan." };
  }

  const target = targetResult.data;

  if (!target) {
    return { ok: false, error: "Pengguna tidak ditemukan." };
  }

  if (
    userId === access.profile.id &&
    parsed.data.role_id !== target.role_id
  ) {
    return { ok: false, error: "Peran Anda sendiri tidak dapat diubah." };
  }

  const { data, error } = await admin
    .from("profiles")
    .update({
      full_name: parsed.data.full_name,
      role: roleResult.data.base_role,
      role_id: roleResult.data.id,
      unit_id: parsed.data.unit_id,
      position_id: parsed.data.position_id,
    })
    .eq("id", userId)
    .select("id")
    .maybeSingle();

  if (error) {
    console.error("updateUser failed", error.message);
    return {
      ok: false,
      error: mappedProfileError(error, "Data pengguna gagal disimpan."),
    };
  }

  if (!data) {
    return { ok: false, error: "Pengguna tidak ditemukan." };
  }

  revalidatePath("/pengguna");
  revalidatePath("/organisasi");
  return { ok: true };
}

export async function setUserActive(
  userId: string,
  active: boolean,
): Promise<UserResult> {
  const access = await guard();
  if (!access.profile) return { ok: false, error: access.error };

  if (!validId(userId)) {
    return { ok: false, error: "Pengguna tidak ditemukan." };
  }

  if (userId === access.profile.id && !active) {
    return { ok: false, error: "Anda tidak dapat menonaktifkan akun sendiri." };
  }

  const admin = createAdminClient();

  if (active) {
    // Lift the ban first so the account is not left blocked by auth.
    const { error: unbanError } = await admin.auth.admin.updateUserById(
      userId,
      { ban_duration: "none" },
    );

    if (unbanError) {
      console.error("setUserActive unban failed", unbanError.message);
      return {
        ok: false,
        error: "Akun gagal diaktifkan. Coba lagi.",
      };
    }
  }

  const { data, error } = await admin
    .from("profiles")
    .update({ is_active: active })
    .eq("id", userId)
    .select("id")
    .maybeSingle();

  if (error) {
    console.error("setUserActive failed", error.message);

    if (active) {
      // Restore the ban so the failed activation does not leave a mismatch.
      await admin.auth.admin.updateUserById(userId, {
        ban_duration: BAN_FOREVER,
      });
    }

    return {
      ok: false,
      error: mappedProfileError(error, "Status akun gagal diubah."),
    };
  }

  if (!data) {
    return { ok: false, error: "Pengguna tidak ditemukan." };
  }

  if (!active) {
    const { error: banError } = await admin.auth.admin.updateUserById(userId, {
      ban_duration: BAN_FOREVER,
    });

    // The profile gate already blocks access; the ban is defense in depth.
    if (banError) {
      console.error("setUserActive ban failed", banError.message);
    }
  }

  revalidatePath("/pengguna");
  revalidatePath("/organisasi");
  return { ok: true };
}

export async function resetUserPassword(
  userId: string,
): Promise<UserPasswordResult> {
  const access = await guard();
  if (!access.profile) return { ok: false, error: access.error };

  if (!validId(userId)) {
    return { ok: false, error: "Pengguna tidak ditemukan." };
  }

  const admin = createAdminClient();
  const password = generatePassword();
  const { error } = await admin.auth.admin.updateUserById(userId, {
    password,
  });

  if (error) {
    console.error("resetUserPassword failed", error.message);
    return {
      ok: false,
      error: "Kata sandi gagal dibuat ulang. Coba lagi.",
    };
  }

  return { ok: true, password };
}
