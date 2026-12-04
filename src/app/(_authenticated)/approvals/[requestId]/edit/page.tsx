import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, ClipboardCheck, TriangleAlert } from "lucide-react";
import { requireProfile } from "@/lib/auth";
import {
  loadApprovalDetail,
  loadApprovalFlowById,
  loadApprovalFormData,
} from "@/lib/approvals.server";
import type { ApprovalFlow } from "@/lib/approvals";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/weact/empty-state";
import { PageHeader } from "@/components/weact/page-header";
import { ApprovalRequestForm } from "@/components/weact/approvals/approval-request-form";

export const metadata: Metadata = {
  title: "Ubah pengajuan",
};

type PageProps = {
  params: Promise<{ requestId: string }>;
};

export default async function EditApprovalPage({ params }: PageProps) {
  const { requestId } = await params;
  const profile = await requireProfile();
  const [detail, formData] = await Promise.all([
    loadApprovalDetail(requestId),
    loadApprovalFormData(profile.unit_id ?? undefined),
  ]);

  if (!detail || !formData) {
    return (
      <>
        <PageHeader
          title="Ubah pengajuan"
          description="Perbarui draf pengajuan."
          actions={
            <Button asChild variant="outline" className="h-11 md:h-8">
              <Link href="/approvals">
                <ArrowLeft aria-hidden="true" />
                Kembali
              </Link>
            </Button>
          }
        />
        <EmptyState
          className="mt-6"
          icon={<TriangleAlert className="size-5" aria-hidden="true" />}
          title="Pengajuan tidak ditemukan atau Anda tidak memiliki akses"
          description="Pengajuan mungkin sudah dihapus, atau bukan milik Anda."
        />
      </>
    );
  }

  if (!detail.permissions.can_edit) {
    return (
      <>
        <PageHeader
          title="Ubah pengajuan"
          description="Perbarui draf pengajuan."
          actions={
            <Button asChild variant="outline" className="h-11 md:h-8">
              <Link href={`/approvals/${detail.detail.id}`}>
                <ArrowLeft aria-hidden="true" />
                Kembali ke pengajuan
              </Link>
            </Button>
          }
        />
        <EmptyState
          className="mt-6"
          icon={<ClipboardCheck className="size-5" aria-hidden="true" />}
          title="Pengajuan ini tidak dapat diubah"
          description="Hanya draf atau pengajuan yang perlu revisi yang dapat diubah oleh pengajunya."
        />
      </>
    );
  }

  const flows: ApprovalFlow[] = [...formData.flows];

  if (!flows.some((flow) => flow.id === detail.detail.flow_id)) {
    const currentFlow = await loadApprovalFlowById(detail.detail.flow_id);

    if (currentFlow) flows.push(currentFlow);
  }

  const revisionNote =
    [...detail.detail.actions]
      .reverse()
      .find((action) => action.action === "returned")?.note ?? null;

  return (
    <>
      <PageHeader
        title="Ubah pengajuan"
        description={`Perbarui ${detail.detail.code} sebelum dikirim.`}
        actions={
          <Button asChild variant="outline" className="h-11 md:h-8">
            <Link href={`/approvals/${detail.detail.id}`}>
              <ArrowLeft aria-hidden="true" />
              Kembali
            </Link>
          </Button>
        }
      />

      <ApprovalRequestForm
        flows={flows}
        request={{
          id: detail.detail.id,
          status: detail.detail.status,
          title: detail.detail.title,
          description: detail.detail.description,
          flow_id: detail.detail.flow_id,
          subject_type: detail.detail.subject_type,
          subject_id: detail.detail.subject_id,
          subject_version_id: detail.detail.subject_version_id,
          subject_version_number: detail.detail.subject_version_number,
          subject_label: detail.detail.subject_label,
        }}
        attachments={detail.detail.attachments}
        currentUserId={detail.detail.requester_id}
        revisionNote={revisionNote}
      />
    </>
  );
}
