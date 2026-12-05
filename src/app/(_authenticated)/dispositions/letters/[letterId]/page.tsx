import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ChevronLeft,
  Printer,
  ShieldX,
} from "lucide-react";
import {
  letterPrintHref,
  uuidSchema,
} from "@/lib/dispositions";
import { loadLetterDetail } from "@/lib/dispositions.server";
import { formatDateTime, formatFullDate } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { ClassificationBadge } from "@/components/weact/dispositions/classification-badge";
import { LetterStatusBadge } from "@/components/weact/dispositions/disposition-status-badge";
import { LetterFileList } from "@/components/weact/dispositions/letter-files";
import { LetterWorkspace } from "@/components/weact/dispositions/letter-workspace";
import { EmptyState } from "@/components/weact/empty-state";
import { PageHeader } from "@/components/weact/page-header";

export const metadata: Metadata = {
  title: "Detail surat",
};

type PageProps = {
  params: Promise<{ letterId: string }>;
  searchParams: Promise<{ file?: string | string[] }>;
};

function MetaRow({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 text-sm break-words text-foreground">{children}</dd>
    </div>
  );
}

export default async function LetterDetailPage({
  params,
  searchParams,
}: PageProps) {
  const { letterId } = await params;
  const { file } = await searchParams;

  if (!uuidSchema.safeParse(letterId).success) {
    notFound();
  }

  const detail = await loadLetterDetail(letterId);

  if (!detail) {
    return (
      <>
        <Link
          href="/dispositions"
          className="inline-flex min-h-11 items-center gap-1 text-xs text-muted-foreground hover:text-foreground md:min-h-0"
        >
          <ChevronLeft className="size-3.5" aria-hidden="true" />
          Daftar disposisi
        </Link>

        <EmptyState
          className="mt-6"
          icon={<ShieldX className="size-5" aria-hidden="true" />}
          title="Surat tidak dapat diakses"
          description="Surat ini tidak ditemukan atau Anda tidak termasuk penerima disposisinya. Hubungi pencatat surat bila Anda merasa berhak mengakses."
          action={
            <Button asChild variant="outline">
              <Link href="/dispositions">Kembali ke daftar</Link>
            </Button>
          }
        />
      </>
    );
  }

  const previewFileId =
    typeof file === "string" ? file : Array.isArray(file) ? file[0] : null;

  return (
    <>
      <Link
        href="/dispositions"
        className="inline-flex min-h-11 items-center gap-1 text-xs text-muted-foreground hover:text-foreground md:min-h-0"
      >
        <ChevronLeft className="size-3.5" aria-hidden="true" />
        Daftar disposisi
      </Link>

      <PageHeader
        className="mt-3"
        title={detail.subject ?? "Isi surat rahasia"}
        description={`${detail.agenda_number} · ${detail.sender}`}
        meta={
          <div className="flex flex-wrap items-center justify-end gap-1.5">
            <ClassificationBadge classification={detail.classification} />
            <LetterStatusBadge status={detail.status} />
          </div>
        }
        actions={
          detail.permissions.can_print ? (
            <Button asChild variant="outline">
              <Link
                href={letterPrintHref(detail.id)}
                target="_blank"
                rel="noopener noreferrer"
              >
                <Printer aria-hidden="true" />
                Cetak
              </Link>
            </Button>
          ) : undefined
        }
      />

      <LetterWorkspace detail={detail}>
        <section className="rounded-lg border border-border bg-card">
          <header className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
            <h2 className="font-heading text-base leading-snug font-semibold">
              Informasi surat
            </h2>
            <span className="text-xs text-muted-foreground tnum">
              {detail.agenda_number}
            </span>
          </header>

          <div className="space-y-4 px-4 py-4">
            {detail.restricted ? (
              <div className="flex gap-2 rounded-md border border-status-hold bg-status-hold/40 px-3 py-2.5 text-sm text-status-hold-foreground">
                <ShieldX className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                <p>
                  Surat ini berklasifikasi rahasia. Subjek, ringkasan, dan
                  berkas tidak ditampilkan lagi untuk pencatat setelah
                  disposisi dibuat.
                </p>
              </div>
            ) : null}

            <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2 xl:grid-cols-3">
              <MetaRow label="Nomor surat">{detail.letter_number}</MetaRow>
              <MetaRow label="Tanggal surat">
                {formatFullDate(detail.letter_date)}
              </MetaRow>
              <MetaRow label="Tanggal diterima">
                {formatFullDate(detail.received_date)}
              </MetaRow>
              <MetaRow label="Pengirim">{detail.sender}</MetaRow>
              <MetaRow label="Unit tujuan">{detail.unit_name ?? "-"}</MetaRow>
              <MetaRow label="Penerima pertama">
                {detail.addressee_name ?? "-"}
              </MetaRow>
              <MetaRow label="Pencatat">{detail.registrar_name ?? "-"}</MetaRow>
              <MetaRow label="Dicatat pada">
                {formatDateTime(detail.created_at)}
              </MetaRow>
              {detail.completed_at ? (
                <MetaRow label="Selesai pada">
                  {formatDateTime(detail.completed_at)}
                </MetaRow>
              ) : null}
              {detail.archived_at ? (
                <MetaRow label="Diarsipkan pada">
                  {formatDateTime(detail.archived_at)}
                </MetaRow>
              ) : null}
            </dl>

            {!detail.restricted ? (
              <div className="border-t border-border pt-3">
                <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                  Ringkasan
                </h3>
                <p className="mt-1.5 text-sm break-words whitespace-pre-line text-foreground">
                  {detail.summary?.trim() || "Tidak ada ringkasan."}
                </p>
              </div>
            ) : null}
          </div>
        </section>

        <section className="rounded-lg border border-border bg-card">
          <header className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
            <h2 className="font-heading text-base leading-snug font-semibold">
              Berkas surat
            </h2>
            <span className="text-xs text-muted-foreground tnum">
              {detail.files.length} berkas
            </span>
          </header>
          <div className="px-4 py-4">
            {detail.restricted ? (
              <p className="text-sm text-muted-foreground">
                Berkas tidak ditampilkan untuk klasifikasi rahasia setelah
                disposisi dibuat.
              </p>
            ) : (
              <LetterFileList
                files={detail.files}
                initialPreviewId={previewFileId}
              />
            )}
          </div>
        </section>
      </LetterWorkspace>
    </>
  );
}
