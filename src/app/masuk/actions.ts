"use server";

import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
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
    try {
      const requestHeaders = await headers();
      const forwarded: Record<string, string> = {};
      const forwardedFor = requestHeaders.get("x-forwarded-for");
      const userAgent = requestHeaders.get("user-agent");

      if (forwardedFor) forwarded["x-forwarded-for"] = forwardedFor;
      if (userAgent) forwarded["user-agent"] = userAgent;

      const admin = createAdminClient(forwarded);
      const { error: logError } = await admin.rpc("log_event", {
        p_action: "login_failed",
        p_entity_type: "auth",
        p_actor_name: parsed.data.email,
        p_changed_fields: ["session"],
        p_new_values: {
          email: parsed.data.email,
          reason: error.code ?? "unknown",
        },
      });

      if (logError) {
        console.error("login: failed to log failed login", logError.message);
      }
    } catch (logError) {
      console.error(
        "login: failed to log failed login",
        logError instanceof Error ? logError.message : logError,
      );
    }

    return {
      error:
        error.code === "invalid_credentials" ||
        error.message.toLowerCase().includes("invalid login")
          ? "Email atau kata sandi tidak sesuai."
          : "Tidak dapat masuk saat ini. Coba lagi beberapa saat.",
    };
  }

  const { error: logError } = await supabase.rpc("log_event", {
    p_action: "login",
    p_entity_type: "auth",
    p_changed_fields: ["session"],
    p_new_values: { email: parsed.data.email },
  });

  if (logError) {
    console.error("login: failed to log login", logError.message);
  }

  redirect(safeNext(formData.get("next")) ?? "/kalender");
}
