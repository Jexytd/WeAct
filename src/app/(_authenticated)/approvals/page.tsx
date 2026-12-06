import type { Metadata } from "next";
import Link from "next/link";
import { ClipboardCheck, Plus, TriangleAlert } from "lucide-react";
import { loadApprovalsPage } from "@/lib/approvals.server";
import { parseApprovalDrilldown, parseApprovalTab } from "@/lib/approvals";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/weact/empty-state";
import { PageHeader } from "@/components/weact/page-header";
import { ApprovalsList } from "@/components/weact/approvals/approvals-list";

export const metadata: Metadata = {
  title: "Persetujuan",
};

type PageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function ApprovalsPage({ searchParams }: PageProps) {
  const params = await searchParams;
  const drilldown = parseApprovalDrilldown(params);
  const data = await loadApprovalsPage();

  if (!data) {
    return (
      <>
        <PageHeader
          title="Persetujuan"
          description="Pengajuan dan persetujuan berjenjang."
        />
        <EmptyState
          className="mt-6"
          icon={<TriangleAlert className="size-5" aria-hidden="true" />}
          title="Daftar pengajuan belum dapat dimuat"
          description="Terjadi kendala saat mengambil data. Coba lagi beberapa saat."
          action={
            <Button asChild variant="outline" className="h-11 md:h-9">
              <Link href="/approvals">Coba lagi</Link>
            </Button>
          }
        />
      </>
    );
  }

  const pendingCount = data.rows.filter(
    (row) => row.my_pending_step_order !== null,
  ).length;

  return (
    <>
      <PageHeader
        title="Persetujuan"
        description="Pengajuan dan persetujuan berjenjang untuk tugas, proyek, dan dokumen."
        meta={
          <span>
            {pendingCount > 0
              ? `${pendingCount} perlu tindakan Anda`
              : "Tidak ada tindakan tertunda"}
          </span>
        }
        actions={
          <>
            {data.isAdmin ? (
              <Button asChild variant="outline" className="h-11 md:h-8">
                <Link href="/admin/approval-flows">
                  <ClipboardCheck aria-hidden="true" />
                  Kelola alur
                </Link>
              </Button>
            ) : null}
            {data.canCreate ? (
              <Button asChild className="h-11 md:h-8">
                <Link href="/approvals/new">
                  <Plus aria-hidden="true" />
                  Ajukan persetujuan
                </Link>
              </Button>
            ) : null}
          </>
        }
      />

      {!data.canCreate ? (
        <p className="mt-4 flex items-start gap-2 rounded-md border border-border bg-muted/40 px-3 py-2 text-sm text-muted-foreground">
          <ClipboardCheck className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          Unit Anda belum diatur, sehingga pengajuan baru belum dapat dibuat.
          Hubungi admin untuk melengkapi profil Anda.
        </p>
      ) : null}

      <ApprovalsList
        rows={data.rows}
        units={data.units}
        visibleUnitIds={data.visibleUnitIds}
        canViewUnit={data.canViewUnit}
        isAdmin={data.isAdmin}
        canCreate={data.canCreate}
        currentUserId={data.currentUserId}
        initialTab={
          (drilldown.unitId || drilldown.overdueOnly) && data.canViewUnit
            ? "unit"
            : parseApprovalTab(params.tab)
        }
        initialFilters={drilldown}
      />
    </>
  );
}
