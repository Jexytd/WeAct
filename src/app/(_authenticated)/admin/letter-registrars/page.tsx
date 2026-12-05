import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, ShieldX, TriangleAlert } from "lucide-react";
import { requireProfile } from "@/lib/auth";
import { loadLetterRegistrarAdmin } from "@/lib/dispositions.server";
import { canManageUsers } from "@/lib/roles";
import { PageHeader } from "@/components/weact/page-header";
import { EmptyState } from "@/components/weact/empty-state";
import { LetterRegistrarManager } from "@/components/weact/dispositions/letter-registrar-manager";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = {
  title: "Registrar surat",
};

export default async function LetterRegistrarsPage() {
  const profile = await requireProfile();

  if (!canManageUsers(profile.role)) {
    return (
      <>
        <PageHeader
          title="Registrar surat"
          description="Pegawai yang boleh mencatat surat masuk untuk setiap unit."
        />
        <EmptyState
          className="mt-6"
          icon={<ShieldX className="size-5" aria-hidden="true" />}
          title="Halaman ini untuk Kepala Kantor"
          description="Penentuan registrar surat hanya dapat dilakukan oleh Kepala Kantor."
          action={
            <Button asChild variant="outline" className="h-11 md:h-9">
              <Link href="/pengaturan">
                <ArrowLeft className="size-4" aria-hidden="true" />
                Kembali ke pengaturan
              </Link>
            </Button>
          }
        />
      </>
    );
  }

  const data = await loadLetterRegistrarAdmin();

  if (!data) {
    return (
      <>
        <PageHeader
          title="Registrar surat"
          description="Pegawai yang boleh mencatat surat masuk untuk setiap unit."
        />
        <EmptyState
          className="mt-6"
          icon={<TriangleAlert className="size-5" aria-hidden="true" />}
          title="Data registrar gagal dimuat"
          description="Terjadi gangguan saat mengambil data unit dan pegawai. Coba muat ulang halaman ini."
          action={
            <Button asChild variant="outline" className="h-11 md:h-9">
              <Link href="/admin/letter-registrars">Coba lagi</Link>
            </Button>
          }
        />
      </>
    );
  }

  return (
    <>
      <div className="mb-4">
        <Link
          href="/pengaturan"
          className="inline-flex min-h-11 items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground md:min-h-0"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          Pengaturan
        </Link>
      </div>
      <PageHeader
        title="Registrar surat"
        description="Tentukan pegawai yang boleh mencatat surat masuk untuk setiap unit. Kepala Kantor selalu dapat mencatat surat."
      />
      <div className="mt-6">
        <LetterRegistrarManager data={data} />
      </div>
    </>
  );
}
