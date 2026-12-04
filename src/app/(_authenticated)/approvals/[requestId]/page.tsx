import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowLeft,
  Ban,
  Check,
  Download,
  FileText,
  Link2,
  RotateCcw,
  Send,
  SkipForward,
  TriangleAlert,
  X,
} from "lucide-react";
import {
  loadApprovalDetail,
} from "@/lib/approvals.server";
import {
  APPROVAL_ACTION_LABELS,
  APPROVAL_SUBJECT_LABELS,
  approvalSubjectHref,
  type ApprovalActionKind,
  type ApprovalSubjectType,
} from "@/lib/approvals";
import { formatDateTime } from "@/lib/format";
import { formatFileSize } from "@/lib/task-comment-text";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/weact/empty-state";
import { PageHeader } from "@/components/weact/page-header";
import { ApprovalActionPanel } from "@/components/weact/approvals/approval-action-panel";
import { ApprovalStatusBadge } from "@/components/weact/approvals/approval-status-badge";
import { ApprovalStepper } from "@/components/weact/approvals/approval-stepper";

type PageProps = {
  params: Promise<{ requestId: string }>;
};

export async function generateMetadata({
  params,
}: PageProps): Promise<Metadata> {
  const { requestId } = await params;
  const result = await loadApprovalDetail(requestId);

  if (!result) return { title: "Persetujuan" };

  return { title: `${result.detail.code} · Persetujuan` };
}

function ActionIcon({ action }: { action: ApprovalActionKind }) {
  const className = "size-3.5";

  if (action === "approved") {
    return <Check className={className} aria-hidden="true" />;
  }
  if (action === "rejected") {
    return <X className={className} aria-hidden="true" />;
  }
  if (action === "returned") {
    return <RotateCcw className={className} aria-hidden="true" />;
  }
  if (action === "cancelled") {
    return <Ban className={className} aria-hidden="true" />;
  }
  if (action === "skipped") {
    return <SkipForward className={className} aria-hidden="true" />;
  }
  return <Send className={className} aria-hidden="true" />;
}

function InfoRow({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-start justify-between gap-3 py-1.5">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-right text-xs text-foreground">{children}</dd>
    </div>
  );
}

export default async function ApprovalDetailPage({ params }: PageProps) {
  const { requestId } = await params;
  const result = await loadApprovalDetail(requestId);

  if (!result) {
    return (
      <>
        <PageHeader
          title="Persetujuan"
          description="Detail pengajuan dan riwayat persetujuan."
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
          description="Periksa kembali tautan, atau hubungi pengaju bila Anda merasa seharusnya dapat melihat pengajuan ini."
          action={
            <Button asChild variant="outline" className="h-11 md:9">
              <Link href="/approvals">Kembali ke daftar</Link>
            </Button>
          }
        />
      </>
    );
  }

  const { detail, permissions } = result;
  const subjectHref = approvalSubjectHref(
    detail.subject_type,
    detail.subject_id,
  );
  const subjectLabel =
    APPROVAL_SUBJECT_LABELS[detail.subject_type as ApprovalSubjectType] ??
    "Subjek";
  const subjectDetail =
    detail.subject_version_number !== null
      ? `Versi ${detail.subject_version_number}`
      : null;

  return (
    <>
      <PageHeader
        title={detail.title}
        description={`${detail.code} · ${detail.flow_name}`}
        meta={<ApprovalStatusBadge status={detail.status} />}
        actions={
          <Button asChild variant="outline" className="h-11 md:h-8">
            <Link href="/approvals">
              <ArrowLeft aria-hidden="true" />
              Kembali
            </Link>
          </Button>
        }
      />

      <div
        className={cn(
          "mt-6 grid items-start gap-5 lg:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]",
          permissions.can_decide &&
            "pb-[calc(6rem+env(safe-area-inset-bottom))] md:pb-0",
        )}
      >
        <div className="space-y-5">
          <section className="rounded-lg border border-border bg-card">
            <header className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
              <div>
                <h2 className="font-heading text-lg leading-snug font-semibold">
                  Alur persetujuan
                </h2>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Penyetuju dibekukan saat pengajuan dikirim.
                </p>
              </div>
              {detail.steps.length > 0 ? (
                <p className="text-xs text-muted-foreground tnum">
                  {detail.current_step_order
                    ? `Tahap ${detail.current_step_order} dari ${detail.steps.length}`
                    : `${detail.steps.length} tahap`}
                </p>
              ) : null}
            </header>

            <ApprovalStepper
              steps={detail.steps}
              emptyMessage={
                detail.status === "draft"
                  ? "Pengajuan masih draf. Penyetuju akan ditentukan saat pengajuan dikirim."
                  : detail.status === "revision"
                    ? "Pengajuan perlu revisi. Kirim ulang untuk menentukan penyetuju baru."
                    : "Pengajuan dibatalkan sebelum tahap persetujuan dimulai."
              }
            />
          </section>

          <section className="rounded-lg border border-border bg-card">
            <header className="border-b border-border px-4 py-3">
              <h2 className="font-heading text-lg leading-snug font-semibold">
                Detail pengajuan
              </h2>
            </header>

            <div className="space-y-4 px-4 py-4">
              <div>
                <h3 className="text-xs font-medium text-muted-foreground">
                  Deskripsi
                </h3>
                {detail.description ? (
                  <p className="mt-1 text-sm whitespace-pre-line text-foreground">
                    {detail.description}
                  </p>
                ) : (
                  <p className="mt-1 text-sm text-muted-foreground">
                    Tidak ada deskripsi.
                  </p>
                )}
              </div>

              <div>
                <h3 className="text-xs font-medium text-muted-foreground">
                  Subjek
                </h3>
                {detail.subject_type === "general" ? (
                  <p className="mt-1 text-sm text-muted-foreground">
                    Tanpa subjek. Pengajuan ini berdiri sendiri.
                  </p>
                ) : (
                  <div className="mt-1 flex items-start justify-between gap-3 rounded-md border border-border bg-muted/30 px-3 py-2.5">
                    <div className="min-w-0">
                      <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                        <Link2 className="size-3.5" aria-hidden="true" />
                        {subjectLabel}
                        {subjectDetail ? ` · ${subjectDetail}` : ""}
                      </p>
                      <p className="mt-0.5 text-sm font-medium break-words text-foreground">
                        {detail.subject_label ?? "Subjek tidak tersedia"}
                      </p>
                    </div>
                    {subjectHref ? (
                      <Button
                        asChild
                        variant="ghost"
                        size="sm"
                        className="h-8 shrink-0"
                      >
                        <Link href={subjectHref}>Buka</Link>
                      </Button>
                    ) : null}
                  </div>
                )}
              </div>
            </div>
          </section>

          <section className="rounded-lg border border-border bg-card">
            <header className="border-b border-border px-4 py-3">
              <h2 className="font-heading text-lg leading-snug font-semibold">
                Lampiran
              </h2>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Berkas pendukung yang diunggah pengaju.
              </p>
            </header>

            {detail.attachments.length === 0 ? (
              <p className="px-4 py-4 text-sm text-muted-foreground">
                Tidak ada lampiran.
              </p>
            ) : (
              <ul className="divide-y divide-border/70">
                {detail.attachments.map((attachment) => {
                  const content = (
                    <>
                      <FileText
                        className="mt-0.5 size-4 shrink-0 text-muted-foreground"
                        aria-hidden="true"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm text-foreground">
                          {attachment.file_name}
                        </span>
                        <span className="block text-xs text-muted-foreground tnum">
                          {formatFileSize(attachment.size)}
                          {attachment.uploader_name
                            ? ` · ${attachment.uploader_name}`
                            : ""}
                          {` · ${formatDateTime(attachment.created_at)}`}
                        </span>
                      </span>
                      <Download
                        className="mt-0.5 size-4 shrink-0 text-muted-foreground"
                        aria-hidden="true"
                      />
                    </>
                  );

                  return (
                    <li key={attachment.id}>
                      {attachment.url ? (
                        <a
                          href={attachment.url}
                          target="_blank"
                          rel="noreferrer"
                          className="flex min-h-11 items-start gap-3 px-4 py-3 hover:bg-muted/40"
                        >
                          {content}
                        </a>
                      ) : (
                        <div className="flex min-h-11 items-start gap-3 px-4 py-3 opacity-60">
                          {content}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <section className="rounded-lg border border-border bg-card">
            <header className="border-b border-border px-4 py-3">
              <h2 className="font-heading text-lg leading-snug font-semibold">
                Riwayat tindakan
              </h2>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Catatan tindakan pada pengajuan ini, dari yang paling awal.
              </p>
            </header>

            {detail.actions.length === 0 ? (
              <p className="px-4 py-4 text-sm text-muted-foreground">
                Belum ada tindakan.
              </p>
            ) : (
              <ol className="px-4 py-4">
                {detail.actions.map((action, index) => {
                  const last = index === detail.actions.length - 1;

                  return (
                    <li
                      key={action.id}
                      className="relative flex gap-3 pb-4 last:pb-0"
                    >
                      {!last ? (
                        <span
                          aria-hidden="true"
                          className="absolute top-6 bottom-0 left-3 w-px bg-border"
                        />
                      ) : null}
                      <span
                        className="relative z-10 flex size-6 shrink-0 items-center justify-center rounded-full border border-border bg-muted text-muted-foreground"
                        aria-hidden="true"
                      >
                        <ActionIcon action={action.action} />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                          <p className="text-sm font-medium text-foreground">
                            {APPROVAL_ACTION_LABELS[action.action]}
                          </p>
                          <p className="text-xs text-muted-foreground tnum">
                            {formatDateTime(action.created_at)}
                          </p>
                        </div>
                        <p className="text-xs text-muted-foreground">
                          {action.actor_name ?? "Sistem"}
                          {action.step_order
                            ? ` · Tahap ${action.step_order}`
                            : ""}
                          {action.step_name ? ` · ${action.step_name}` : ""}
                        </p>
                        {action.note ? (
                          <p className="mt-1 rounded-md border border-border bg-muted/40 px-2.5 py-1.5 text-xs whitespace-pre-line text-foreground">
                            {action.note}
                          </p>
                        ) : null}
                      </div>
                    </li>
                  );
                })}
              </ol>
            )}
          </section>
        </div>

        <aside className="space-y-4 lg:sticky lg:top-6">
          <ApprovalActionPanel
            requestId={detail.id}
            status={detail.status}
            stepOrder={permissions.my_pending_step_order}
            stepName={permissions.my_pending_step_name}
            canEdit={permissions.can_edit}
            canSubmit={permissions.can_submit}
            canCancel={permissions.can_cancel}
            canDecide={permissions.can_decide}
          />

          <section className="rounded-lg border border-border bg-card">
            <header className="border-b border-border px-4 py-3">
              <h2 className="font-heading text-lg leading-snug font-semibold">
                Informasi
              </h2>
            </header>
            <dl className="divide-y divide-border/70 px-4 py-1.5">
              <InfoRow label="Kode">
                <span className="font-mono">{detail.code}</span>
              </InfoRow>
              <InfoRow label="Status">
                <ApprovalStatusBadge status={detail.status} />
              </InfoRow>
              <InfoRow label="Alur">{detail.flow_name}</InfoRow>
              <InfoRow label="Pengaju">
                {detail.requester_name ?? "Pengguna"}
              </InfoRow>
              <InfoRow label="Unit">{detail.unit_name ?? "Tanpa unit"}</InfoRow>
              <InfoRow label="Dibuat">
                <span className="tnum">{formatDateTime(detail.created_at)}</span>
              </InfoRow>
              <InfoRow label="Dikirim">
                <span className="tnum">
                  {detail.submitted_at
                    ? formatDateTime(detail.submitted_at)
                    : "-"}
                </span>
              </InfoRow>
              <InfoRow label="Selesai">
                <span className="tnum">
                  {detail.completed_at
                    ? formatDateTime(detail.completed_at)
                    : "-"}
                </span>
              </InfoRow>
            </dl>
          </section>
        </aside>
      </div>
    </>
  );
}
