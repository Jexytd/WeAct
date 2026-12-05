import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, ShieldX, TriangleAlert } from "lucide-react";
import { requireProfile } from "@/lib/auth";
import { loadDispositionInstructionAdmin } from "@/lib/dispositions.server";
import { canManageUsers } from "@/lib/roles";
import { PageHeader } from "@/components/weact/page-header";
import { EmptyState } from "@/components/weact/empty-state";
import { InstructionManager } from "@/components/weact/dispositions/instruction-manager";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = {
  title: "Instruksi disposisi",
};

export default async function DispositionInstructionsPage() {
  const profile = await requireProfile();

  if (!canManageUsers(profile.role)) {
    return (
      <>
        <PageHeader
          title="Instruksi disposisi"
          description="Daftar arahan yang dapat dipilih saat membuat disposisi."
        />
        <EmptyState
          className="mt-6"
          icon={<ShieldX className="size-5" aria-hidden="true" />}
          title="Halaman ini untuk Kepala Kantor"
          description="Pengelolaan instruksi disposisi hanya dapat dilakukan oleh Kepala Kantor."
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

  const data = await loadDispositionInstructionAdmin();

  if (!data) {
    return (
      <>
        <PageHeader
          title="Instruksi disposisi"
          description="Daftar arahan yang dapat dipilih saat membuat disposisi."
        />
        <EmptyState
          className="mt-6"
          icon={<TriangleAlert className="size-5" aria-hidden="true" />}
          title="Instruksi gagal dimuat"
          description="Terjadi gangguan saat mengambil daftar instruksi. Coba muat ulang halaman ini."
          action={
            <Button asChild variant="outline" className="h-11 md:h-9">
              <Link href="/admin/disposition-instructions">Coba lagi</Link>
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
        title="Instruksi disposisi"
        description="Kelola arahan yang tersedia pada formulir disposisi. Instruksi yang sudah dipakai dapat dinonaktifkan, tetapi tidak dapat dihapus."
      />
      <div className="mt-6">
        <InstructionManager data={data} />
      </div>
    </>
  );
}
