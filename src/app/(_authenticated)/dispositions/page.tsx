import type { Metadata } from "next";
import Link from "next/link";
import { Inbox, Plus, TriangleAlert } from "lucide-react";
import {
  parseDispositionFilters,
  parseDispositionTab,
} from "@/lib/dispositions";
import { loadDispositionsPage } from "@/lib/dispositions.server";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/weact/empty-state";
import { PageHeader } from "@/components/weact/page-header";
import { DispositionList } from "@/components/weact/dispositions/disposition-list";

export const metadata: Metadata = {
  title: "Disposisi",
};

type PageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function DispositionsPage({ searchParams }: PageProps) {
  const params = await searchParams;
  const initialTab = parseDispositionTab(params.tab);
  const initialFilters = parseDispositionFilters(params);
  const data = await loadDispositionsPage({
    q: "",
    status: "all",
    classification: "all",
    from: "",
    to: "",
    showDone: true,
  });

  if (!data) {
    return (
      <>
        <PageHeader
          title="Disposisi"
          description="Surat masuk dan disposisi digital."
        />
        <EmptyState
          className="mt-6"
          icon={<TriangleAlert className="size-5" aria-hidden="true" />}
          title="Daftar surat belum dapat dimuat"
          description="Terjadi kendala saat mengambil data. Coba muat ulang halaman ini."
          action={
            <Button asChild variant="outline">
              <Link href="/dispositions">Muat ulang</Link>
            </Button>
          }
        />
      </>
    );
  }

  return (
    <>
      <PageHeader
        title="Disposisi"
        description="Catat surat masuk, teruskan disposisi, dan pantau tindak lanjutnya."
        actions={
          data.canRegister ? (
            <Button asChild>
              <Link href="/dispositions/letters/new">
                <Plus aria-hidden="true" />
                Catat surat masuk
              </Link>
            </Button>
          ) : undefined
        }
      />

      {data.unreadCount > 0 ? (
        <p className="mt-3 flex items-center gap-1.5 text-xs text-muted-foreground">
          <Inbox className="size-3.5" aria-hidden="true" />
          {data.unreadCount} disposisi belum dibaca
        </p>
      ) : null}

      <DispositionList
        data={data}
        initialTab={initialTab}
        initialFilters={initialFilters}
      />
    </>
  );
}
