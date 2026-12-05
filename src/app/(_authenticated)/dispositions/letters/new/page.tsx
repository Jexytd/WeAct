import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, FilePlus2, TriangleAlert } from "lucide-react";
import { loadLetterFormOptions } from "@/lib/dispositions.server";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/weact/empty-state";
import { PageHeader } from "@/components/weact/page-header";
import { LetterForm } from "@/components/weact/dispositions/letter-form";

export const metadata: Metadata = {
  title: "Catat surat masuk",
};

export default async function NewLetterPage() {
  const options = await loadLetterFormOptions();

  const backAction = (
    <Button asChild variant="outline" className="h-11 md:h-8">
      <Link href="/dispositions">
        <ArrowLeft aria-hidden="true" />
        Kembali
      </Link>
    </Button>
  );

  if (!options) {
    return (
      <>
        <PageHeader
          title="Catat surat masuk"
          description="Registrasi surat masuk untuk unit Anda."
          actions={backAction}
        />
        <EmptyState
          className="mt-6"
          icon={<TriangleAlert className="size-5" aria-hidden="true" />}
          title="Formulir surat belum dapat dimuat"
          description="Terjadi kendala saat mengambil data unit dan penerima. Coba lagi beberapa saat."
          action={
            <Button asChild variant="outline">
              <Link href="/dispositions/letters/new">Coba lagi</Link>
            </Button>
          }
        />
      </>
    );
  }

  if (!options.canRegister || options.units.length === 0) {
    return (
      <>
        <PageHeader
          title="Catat surat masuk"
          description="Registrasi surat masuk untuk unit Anda."
          actions={backAction}
        />
        <EmptyState
          className="mt-6"
          icon={<FilePlus2 className="size-5" aria-hidden="true" />}
          title="Anda belum menjadi registrar"
          description="Hanya registrar unit tujuan yang dapat mencatat surat masuk. Hubungi Kepala Kantor untuk penugasan registrar."
          action={
            <Button asChild variant="outline">
              <Link href="/dispositions">Kembali ke daftar</Link>
            </Button>
          }
        />
      </>
    );
  }

  return (
    <>
      <PageHeader
        title="Catat surat masuk"
        description="Lengkapi identitas surat, tentukan penerima pertama, lalu unggah lampiran."
        actions={backAction}
      />

      <LetterForm options={options} />
    </>
  );
}
