"use client";

import Link from "next/link";
import { TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/weact/empty-state";

export default function LetterDetailError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <>
      <Link
        href="/dispositions"
        className="inline-flex min-h-11 items-center gap-1 text-xs text-muted-foreground hover:text-foreground md:min-h-0"
      >
        ← Daftar disposisi
      </Link>
      <EmptyState
        className="mt-6"
        icon={<TriangleAlert className="size-5" aria-hidden="true" />}
        title="Surat gagal dimuat"
        description="Terjadi kendala saat mengambil data. Coba lagi atau kembali ke daftar disposisi."
        action={
          <div className="flex flex-wrap justify-center gap-2">
            <Button type="button" onClick={reset}>
              Coba lagi
            </Button>
            <Button asChild variant="outline">
              <Link href="/dispositions">Kembali ke daftar</Link>
            </Button>
          </div>
        }
      />
    </>
  );
}
