import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthShell } from "@/components/weact/auth-shell";
import { createAdminClient } from "@/lib/supabase/admin";
import { SetupForm } from "./setup-form";

export const metadata: Metadata = { title: "Siapkan akun pertama" };

export default async function SetupPage() {
  const admin = createAdminClient();
  const { count } = await admin
    .from("profiles")
    .select("id", { count: "exact", head: true })
    .eq("role", "kepala_kantor");

  if ((count ?? 0) > 0) {
    redirect("/masuk");
  }

  return (
    <AuthShell>
      <SetupForm />
    </AuthShell>
  );
}
