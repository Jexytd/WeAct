"use server";

import { z } from "zod";
import { redirect } from "next/navigation";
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

  if ((count ?? 0) > 0) {
    return {
      error:
        "Akun Kepala Kantor sudah ada. Silakan masuk dengan akun tersebut.",
    };
  }

  const { data: created, error: createError } =
    await admin.auth.admin.createUser({
      email: parsed.data.email,
      password: parsed.data.password,
      email_confirm: true,
      user_metadata: {
        full_name: parsed.data.full_name,
        role: "kepala_kantor",
      },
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
    const { error: insertError } = await admin.from("profiles").insert({
      id: created.user.id,
      full_name: parsed.data.full_name,
      email: parsed.data.email,
      role: "kepala_kantor",
    });

    if (insertError) {
      return {
        error:
          "Akun dibuat, tetapi profil gagal disimpan. Masuk lalu hubungi pengembang.",
      };
    }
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
