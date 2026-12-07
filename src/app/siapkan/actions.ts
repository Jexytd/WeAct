"use server";

import { z } from "zod";
import { redirect } from "next/navigation";
import {
  BOOTSTRAP_ADMIN_EXISTS_MESSAGE,
  buildDisplayUserMetadata,
  buildProvisioningAppMetadata,
  canBootstrapFirstAdmin,
} from "@/lib/provisioning";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

const schema = z
  .object({
    full_name: z
      .string()
      .trim()
      .min(2, "Masukkan nama lengkap.")
      .max(120, "Nama lengkap terlalu panjang."),
    email: z
      .string()
      .trim()
      .toLowerCase()
      .min(1, "Masukkan alamat email.")
      .pipe(z.email("Masukkan alamat email yang valid.")),
    password: z
      .string()
      .min(8, "Kata sandi minimal 8 karakter.")
      .max(72, "Kata sandi maksimal 72 karakter."),
    confirm: z.string().min(1, "Ulangi kata sandi."),
  })
  .refine((data) => data.password === data.confirm, {
    path: ["confirm"],
    message: "Kata sandi dan ulangannya tidak sama.",
  });

export type SetupState = {
  error?: string;
  fieldErrors?: Record<string, string[] | undefined>;
};

export async function createFirstAdmin(
  _prev: SetupState,
  formData: FormData,
): Promise<SetupState> {
  const parsed = schema.safeParse({
    full_name: formData.get("full_name"),
    email: formData.get("email"),
    password: formData.get("password"),
    confirm: formData.get("confirm"),
  });

  if (!parsed.success) {
    return { fieldErrors: z.flattenError(parsed.error).fieldErrors };
  }

  const admin = createAdminClient();

  const { count, error: countError } = await admin
    .from("profiles")
    .select("id", { count: "exact", head: true })
    .eq("role", "kepala_kantor");

  if (countError) {
    return {
      error: "Tidak dapat memeriksa status awal aplikasi. Coba lagi.",
    };
  }

  if (!canBootstrapFirstAdmin(count ?? 0)) {
    return { error: BOOTSTRAP_ADMIN_EXISTS_MESSAGE };
  }

  const { data: created, error: createError } =
    await admin.auth.admin.createUser({
      email: parsed.data.email,
      password: parsed.data.password,
      email_confirm: true,
      user_metadata: buildDisplayUserMetadata(parsed.data.full_name),
      app_metadata: buildProvisioningAppMetadata({ role: "kepala_kantor" }),
    });

  if (createError || !created.user) {
    const message = createError?.message.toLowerCase() ?? "";
    if (message.includes("already") || message.includes("registered")) {
      return { error: "Email tersebut sudah terdaftar. Gunakan email lain." };
    }
    return {
      error:
        "Akun tidak dapat dibuat. Periksa kembali data, lalu coba lagi.",
    };
  }

  // The auth trigger normally creates the profile. Make sure it exists even
  // if the trigger is unavailable, without overwriting anything.
  const { data: profile } = await admin
    .from("profiles")
    .select("id")
    .eq("id", created.user.id)
    .maybeSingle();

  if (!profile) {
    const { data: systemRole, error: roleError } = await admin
      .from("roles")
      .select("id")
      .eq("base_role", "kepala_kantor")
      .eq("is_system", true)
      .maybeSingle();

    if (roleError || !systemRole) {
      return {
        error:
          "Peran sistem Kepala Kantor tidak ditemukan. Hubungi pengembang.",
      };
    }

    const { error: insertError } = await admin.from("profiles").insert({
      id: created.user.id,
      full_name: parsed.data.full_name,
      email: parsed.data.email,
      role: "kepala_kantor",
      role_id: systemRole.id,
    });

    if (insertError) {
      return {
        error:
          "Akun dibuat, tetapi profil gagal disimpan. Masuk lalu hubungi pengembang.",
      };
    }
  }

  // Jangan lanjut bila trigger lama mengabaikan app_metadata: akun tanpa peran
  // Kepala Kantor tidak boleh dipakai untuk bootstrap.
  const { data: createdProfile, error: createdProfileError } = await admin
    .from("profiles")
    .select("role")
    .eq("id", created.user.id)
    .maybeSingle();

  if (createdProfileError || createdProfile?.role !== "kepala_kantor") {
    console.error(
      "createFirstAdmin role check failed",
      createdProfileError?.message ?? createdProfile?.role ?? "profil hilang",
    );
    await admin.auth.admin.deleteUser(created.user.id);
    return {
      error:
        "Akun dibuat, tetapi peran administrator gagal diterapkan. Coba lagi.",
    };
  }

  // /siapkan bersifat publik. Bila dua permintaan berjalan bersamaan, simpan
  // id terkecil dan hapus duplikat yang baru saja dibuat permintaan ini.
  const { data: firstAdmin, error: firstAdminError } = await admin
    .from("profiles")
    .select("id")
    .eq("role", "kepala_kantor")
    .order("id", { ascending: true })
    .limit(1);

  if (firstAdminError) {
    console.error("createFirstAdmin guard failed", firstAdminError.message);
    await admin.auth.admin.deleteUser(created.user.id);
    return {
      error: "Tidak dapat memeriksa status awal aplikasi. Coba lagi.",
    };
  }

  if (firstAdmin?.[0] && firstAdmin[0].id !== created.user.id) {
    const { error: cleanupError } = await admin.auth.admin.deleteUser(
      created.user.id,
    );

    if (cleanupError) {
      console.error("createFirstAdmin cleanup failed", cleanupError.message);
    }

    return { error: BOOTSTRAP_ADMIN_EXISTS_MESSAGE };
  }

  const supabase = await createClient();
  const { error: signInError } = await supabase.auth.signInWithPassword({
    email: parsed.data.email,
    password: parsed.data.password,
  });

  if (signInError) {
    redirect("/masuk");
  }

  redirect("/kalender");
}
