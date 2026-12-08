"use client";

import { TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/weact/empty-state";

export default function DriveError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <EmptyState
      icon={<TriangleAlert className="size-5" aria-hidden="true" />}
      title="WeAct Drive belum dapat dimuat"
      description="Terjadi kendala saat mengambil data. Periksa koneksi lalu coba lagi."
      action={
        <Button type="button" variant="outline" onClick={reset}>
          Coba lagi
        </Button>
      }
    />
  );
}
