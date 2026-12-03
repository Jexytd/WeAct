import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthShell } from "@/components/weact/auth-shell";
import { createAdminClient } from "@/lib/supabase/admin";
import { SetupForm } from "./setup-form";

export const metadata: Metadata = { title: "Siapkan akun pertama" };
export const dynamic = "force-dynamic";

export default async function SetupPage() {
  const admin = createAdminClient();
  const { count, error } = await admin
    .from("profiles")
    .select("id", { count: "exact", head: true })
    .eq("role", "kepala_kantor");

  if (error) {
    console.error("SetupPage count failed", error.message);
    throw new Error("Tidak dapat memeriksa status aplikasi.");
  }

  if ((count ?? 0) > 0) {
    redirect("/masuk");
  }

  return (
    <AuthShell>
      <SetupForm />
    </AuthShell>
  );
}
