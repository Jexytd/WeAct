"use client";

import { useRouter } from "next/navigation";
import { AlertCircle, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";

/**
 * Kegagalan satu bagian dashboard tidak boleh menjatuhkan bagian lain.
 * Tombol coba lagi memuat ulang data server untuk seluruh halaman.
 */
export function SectionError() {
  const router = useRouter();

  return (
    <div
      role="alert"
      className="flex flex-wrap items-center gap-3 rounded-lg border border-border bg-card px-4 py-4 print:break-inside-avoid"
    >
      <AlertCircle
        className="size-5 shrink-0 text-destructive"
        aria-hidden="true"
      />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-foreground">
          Data bagian ini gagal dimuat.
        </p>
        <p className="mt-0.5 text-xs text-muted-foreground">
          Periksa koneksi Anda, lalu coba lagi.
        </p>
      </div>
      <Button
        type="button"
        variant="outline"
        className="h-11 md:h-8"
        onClick={() => router.refresh()}
      >
        <RotateCcw aria-hidden="true" />
        Coba lagi
      </Button>
    </div>
  );
}
