"use client";

import { useEffect } from "react";
import { AlertCircle, RotateCcw } from "lucide-react";
import { PageHeader } from "@/components/weact/page-header";
import { EmptyState } from "@/components/weact/empty-state";
import { Button } from "@/components/ui/button";

export default function ProjectsError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("ProjectsError", error);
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
        title="Gagal memuat daftar proyek"
        description="Terjadi kendala saat mengambil data proyek. Periksa koneksi Anda, lalu coba lagi."
        action={
          <Button
            type="button"
            className="h-11 md:h-9"
            onClick={() => reset()}
          >
            <RotateCcw aria-hidden="true" />
            Coba lagi
          </Button>
        }
      />
    </>
  );
}
