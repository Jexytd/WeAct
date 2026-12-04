import type { Metadata } from "next";
import Link from "next/link";
import { z } from "zod";
import { ArrowLeft, ClipboardCheck, TriangleAlert } from "lucide-react";
import { requireProfile } from "@/lib/auth";
import {
  loadApprovalFormData,
  loadApprovalSubject,
} from "@/lib/approvals.server";
import type { ApprovalSubjectOption, ApprovalSubjectType } from "@/lib/approvals";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/weact/empty-state";
import { PageHeader } from "@/components/weact/page-header";
import { ApprovalRequestForm } from "@/components/weact/approvals/approval-request-form";

export const metadata: Metadata = {
  title: "Pengajuan baru",
};

type PageProps = {
  searchParams: Promise<{
    taskId?: string | string[];
    projectId?: string | string[];
    documentId?: string | string[];
    versionId?: string | string[];
    subjectType?: string | string[];
    subjectId?: string | string[];
  }>;
};

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

export default async function NewApprovalPage({ searchParams }: PageProps) {
  const params = await searchParams;
  const profile = await requireProfile();
  const data = await loadApprovalFormData(profile.unit_id ?? undefined);

  let subjectType: ApprovalSubjectType = "general";
  let subjectId: string | null = null;
  let subjectVersionId: string | null = null;

  const taskId = first(params.taskId);
  const projectId = first(params.projectId);
  const documentId = first(params.documentId);
  const versionId = first(params.versionId);
  const explicitType = first(params.subjectType);
  const explicitId = first(params.subjectId);

  if (taskId) {
    subjectType = "task";
    subjectId = taskId;
  } else if (projectId) {
    subjectType = "project";
    subjectId = projectId;
  } else if (documentId) {
    subjectType = "document";
    subjectId = documentId;
    if (versionId && z.uuid().safeParse(versionId).success) {
      subjectVersionId = versionId;
    }
  } else if (
    explicitType === "task" ||
    explicitType === "project" ||
    explicitType === "document"
  ) {
    subjectType = explicitType;
    subjectId = explicitId ?? null;
  }

  let subject: ApprovalSubjectOption | null = null;

  if (subjectId && z.uuid().safeParse(subjectId).success) {
    subject = await loadApprovalSubject(subjectType, subjectId, subjectVersionId);
  }

  if (!subject) {
    subjectType = "general";
  }

  if (!data) {
    return (
      <>
        <PageHeader
          title="Pengajuan baru"
          description="Ajukan persetujuan berjenjang."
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
          title="Formulir pengajuan belum dapat dimuat"
          description="Terjadi kendala saat mengambil data alur. Coba lagi beberapa saat."
          action={
            <Button asChild variant="outline" className="h-11 md:h-9">
              <Link href="/approvals/new">Coba lagi</Link>
            </Button>
          }
        />
      </>
    );
  }

  if (!profile.unit_id) {
    return (
      <>
        <PageHeader
          title="Pengajuan baru"
          description="Ajukan persetujuan berjenjang."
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
          icon={<ClipboardCheck className="size-5" aria-hidden="true" />}
          title="Unit Anda belum diatur"
          description="Hubungi admin untuk melengkapi unit pada profil Anda sebelum membuat pengajuan."
        />
      </>
    );
  }

  if (data.flows.length === 0) {
    return (
      <>
        <PageHeader
          title="Pengajuan baru"
          description="Ajukan persetujuan berjenjang."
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
          icon={<ClipboardCheck className="size-5" aria-hidden="true" />}
          title="Belum ada alur persetujuan"
          description="Alur persetujuan belum dibuat. Hubungi admin agar alur aktif dapat digunakan."
          action={
            profile.role === "kepala_kantor" ? (
              <Button asChild className="h-11 md:h-9">
                <Link href="/admin/approval-flows">Buka pengaturan alur</Link>
              </Button>
            ) : undefined
          }
        />
      </>
    );
  }

  return (
    <>
      <PageHeader
        title="Pengajuan baru"
        description="Lengkapi detail, periksa penyetuju, lalu kirim pengajuan."
        actions={
          <Button asChild variant="outline" className="h-11 md:h-8">
            <Link href="/approvals">
              <ArrowLeft aria-hidden="true" />
              Kembali
            </Link>
          </Button>
        }
      />

      <ApprovalRequestForm
        flows={data.flows}
        defaultSubject={subject}
        defaultTitle={subject?.label ?? ""}
        currentUserId={profile.id}
      />
    </>
  );
}
