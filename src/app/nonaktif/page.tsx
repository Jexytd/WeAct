import type { Metadata } from "next";
import Link from "next/link";
import { AuthShell } from "@/components/weact/auth-shell";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: "Akun tidak aktif" };

export default function InactiveAccountPage() {
  return (
    <AuthShell>
      <div className="space-y-4">
        <h1 className="font-heading text-2xl font-semibold text-foreground">
          Akun ini tidak aktif
        </h1>
        <p className="text-sm leading-relaxed text-muted-foreground">
          Akun Anda belum memiliki profil aktif di WeAct, atau aksesnya sedang
          dinonaktifkan oleh administrator. Hubungi Kepala Kantor untuk
          mengaktifkan kembali.
        </p>
        <Button asChild variant="outline" className="h-11 w-full md:h-9">
          <Link href="/keluar">Keluar dari akun ini</Link>
        </Button>
      </div>
    </AuthShell>
  );
}
