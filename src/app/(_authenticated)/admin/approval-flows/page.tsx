import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, ShieldX } from "lucide-react";
import { requireProfile } from "@/lib/auth";
import { loadAdminApprovalFlows } from "@/lib/approvals.server";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/weact/empty-state";
import { PageHeader } from "@/components/weact/page-header";
import { ApprovalFlowAdmin } from "@/components/weact/approvals/approval-flow-admin";

export const metadata: Metadata = {
  title: "Alur persetujuan",
};

export default async function ApprovalFlowsAdminPage() {
  const profile = await requireProfile();

  if (profile.role !== "kepala_kantor") {
    return (
      <>
        <PageHeader
          title="Alur persetujuan"
          description="Pengaturan alur persetujuan berjenjang."
        />
        <EmptyState
          className="mt-6"
          icon={<ShieldX className="size-5" aria-hidden="true" />}
          title="Halaman ini untuk Kepala Kantor"
          description="Pengaturan alur persetujuan hanya dapat dilakukan oleh Kepala Kantor."
          action={
            <Button asChild variant="outline" className="h-11 md:h-9">
              <Link href="/approvals">Kembali ke persetujuan</Link>
            </Button>
          }
        />
      </>
    );
  }

  const data = await loadAdminApprovalFlows();

  if (!data) {
    return (
      <>
        <PageHeader
          title="Alur persetujuan"
          description="Pengaturan alur persetujuan berjenjang."
        />
        <EmptyState
          className="mt-6"
          icon={<ShieldX className="size-5" aria-hidden="true" />}
          title="Alur persetujuan belum dapat dimuat"
          description="Terjadi kendala saat mengambil data alur. Coba lagi beberapa saat."
          action={
            <Button asChild variant="outline" className="h-11 md:h-9">
              <Link href="/admin/approval-flows">Coba lagi</Link>
            </Button>
          }
        />
      </>
    );
  }

  return (
    <>
      <PageHeader
        title="Alur persetujuan"
        description="Atur tahap dan penyetuju untuk setiap jenis pengajuan."
        actions={
          <Button asChild variant="outline" className="h-11 md:h-8">
            <Link href="/approvals">
              <ArrowLeft aria-hidden="true" />
              Kembali
            </Link>
          </Button>
        }
      />

      <ApprovalFlowAdmin
        flows={data.flows}
        people={data.people}
        positions={data.positions}
        units={data.units}
      />
    </>
  );
}
