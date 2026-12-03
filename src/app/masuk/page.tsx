import Link from "next/link";
import type { Metadata } from "next";
import { AuthShell } from "@/components/weact/auth-shell";
import { createAdminClient } from "@/lib/supabase/admin";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Masuk" };

async function firstAdminExists() {
  const admin = createAdminClient();
  const { count } = await admin
    .from("profiles")
    .select("id", { count: "exact", head: true })
    .eq("role", "kepala_kantor");

  return (count ?? 0) > 0;
}

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ lanjut?: string | string[] }>;
}) {
  const params = await searchParams;
  const next = typeof params.lanjut === "string" ? params.lanjut : undefined;
  const hasAdmin = await firstAdminExists();

  return (
    <AuthShell>
      <LoginForm next={next} />
      <div className="mt-8 border-t border-border pt-4 text-sm text-muted-foreground">
        {hasAdmin ? (
          <p>
            Akun dibuatkan oleh administrator kantor. Hubungi Kepala Kantor
            bila kata sandi perlu diatur ulang.
          </p>
        ) : (
          <p>
            Belum ada akun Kepala Kantor.{" "}
            <Link
              href="/siapkan"
              className="inline-flex min-h-11 items-center font-medium text-primary underline underline-offset-4 md:inline md:min-h-0"
            >
              Siapkan akun pertama
            </Link>
            .
          </p>
        )}
      </div>
    </AuthShell>
  );
}
