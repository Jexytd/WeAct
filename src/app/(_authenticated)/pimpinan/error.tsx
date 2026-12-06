"use client";

import { useEffect } from "react";
import { AlertCircle, RotateCcw } from "lucide-react";
import { PageHeader } from "@/components/weact/page-header";
import { EmptyState } from "@/components/weact/empty-state";
import { Button } from "@/components/ui/button";

export default function LeadershipError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("LeadershipError", error);
  }, [error]);

  return (
    <>
      <PageHeader
        title="Dashboard Pimpinan"
        description="Pantau tenggat, hambatan, dan beban kerja unit."
      />
      <EmptyState
        className="mt-6"
        icon={<AlertCircle className="size-5" aria-hidden="true" />}
        title="Dashboard gagal dimuat"
        description="Terjadi kendala saat mengambil data dashboard. Periksa koneksi Anda, lalu coba lagi."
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
