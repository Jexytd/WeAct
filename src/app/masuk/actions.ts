"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

const schema = z.object({
  email: z
    .string()
    .trim()
    .toLowerCase()
    .min(1, "Masukkan alamat email.")
    .pipe(z.email("Masukkan alamat email yang valid.")),
  password: z.string().min(1, "Masukkan kata sandi."),
});

export type LoginState = {
  error?: string;
  fieldErrors?: Record<string, string[] | undefined>;
};

function safeNext(value: FormDataEntryValue | null) {
  if (typeof value !== "string") return null;
  if (!value.startsWith("/") || value.startsWith("//")) return null;
  return value;
}

export async function login(
  _prev: LoginState,
  formData: FormData,
): Promise<LoginState> {
  const parsed = schema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });

  if (!parsed.success) {
    return { fieldErrors: z.flattenError(parsed.error).fieldErrors };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);

  if (error) {
    return {
      error:
        error.code === "invalid_credentials" ||
        error.message.toLowerCase().includes("invalid login")
          ? "Email atau kata sandi tidak sesuai."
          : "Tidak dapat masuk saat ini. Coba lagi beberapa saat.",
    };
  }

  redirect(safeNext(formData.get("next")) ?? "/kalender");
}
