"use client";

import { useEffect } from "react";
import Link from "next/link";
import { AlertCircle, FolderKanban, RotateCcw } from "lucide-react";
import { PageHeader } from "@/components/weact/page-header";
import { EmptyState } from "@/components/weact/empty-state";
import { Button } from "@/components/ui/button";

export default function ProjectDetailError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("ProjectDetailError", error);
  }, [error]);

  return (
    <>
      <PageHeader
        title="Proyek"
        description="Proyek, milestone, dan papan kerja tim."
      />
      <EmptyState
        className="mt-6"
        icon={<AlertCircle className="size-5" aria-hidden="true" />}
        title="Gagal memuat proyek"
        description="Terjadi kendala saat mengambil data proyek. Periksa koneksi Anda, lalu coba lagi."
        action={
          <div className="flex flex-wrap items-center justify-center gap-2">
            <Button
              type="button"
              className="h-11 md:h-9"
              onClick={() => reset()}
            >
              <RotateCcw aria-hidden="true" />
              Coba lagi
            </Button>
            <Button asChild variant="outline" className="h-11 md:h-9">
              <Link href="/projects">
                <FolderKanban aria-hidden="true" />
                Kembali ke daftar proyek
              </Link>
            </Button>
          </div>
        }
      />
    </>
  );
}
