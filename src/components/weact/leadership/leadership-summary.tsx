import Link from "next/link";
import { ArrowUpRight, Info } from "lucide-react";
import {
  formatDelta,
  formatNumber,
  formatPercent,
  listHref,
  type LeadershipParams,
} from "@/lib/leadership";
import { formatLongDate } from "@/lib/format";
import { leadershipData } from "@/lib/leadership.server";
import { cn } from "@/lib/utils";
import { HowToCalculate } from "@/components/weact/leadership/leadership-how-to";
import { SectionError } from "@/components/weact/leadership/section-error";

type Card = {
  label: string;
  value: string;
  context: string;
  detail?: string | null;
  href: string;
  tone?: string;
};

export async function LeadershipSummary({
  params,
}: {
  params: LeadershipParams;
}) {
  let summary;

  try {
    summary = await leadershipData.summary(params);
  } catch (error) {
    console.error(
      "LeadershipSummary: failed to load",
      error instanceof Error ? error.message : error,
    );
    return <SectionError />;
  }

  const delta = formatDelta(
    summary.on_time_rate,
    summary.prev_on_time_rate,
  );

  const cards: Card[] = [
    {
      label: "Tugas aktif",
      value: formatNumber(summary.active_tasks),
      context: "Belum dikerjakan atau sedang dikerjakan.",
      href: listHref("/tugas", params, { status: "aktif" }),
    },
    {
      label: "Tugas terlambat",
      value: formatNumber(summary.overdue_tasks),
      context: "Tenggat sudah lewat sebelum hari ini.",
      href: listHref("/tugas", params, { status: "terlambat" }),
      tone:
        summary.overdue_tasks > 0
          ? "text-destructive"
          : "text-foreground",
    },
    {
      label: "Tepat waktu (periode)",
      value: formatPercent(summary.on_time_rate),
      context:
        summary.completed_period === 0
          ? "Belum ada tugas selesai di periode ini."
          : `${formatNumber(summary.on_time_period)} dari ${formatNumber(
              summary.completed_period,
            )} tugas selesai.`,
      detail: delta,
      href: listHref("/tugas", params, {
        status: "tepat-waktu",
        dari: params.periodStart,
        sampai: params.periodEnd,
      }),
    },
    {
      label: "Proyek berisiko",
      value: formatNumber(summary.projects_at_risk),
      context:
        summary.projects_active === 0
          ? "Belum ada proyek aktif."
          : `Dari ${formatNumber(summary.projects_active)} proyek aktif.`,
      href: listHref("/projects", params, { risiko: "1" }),
      tone:
        summary.projects_at_risk > 0
          ? "text-status-hold-foreground"
          : "text-foreground",
    },
    {
      label: "Pengajuan tertunda",
      value: formatNumber(summary.pending_approvals),
      context: "Menunggu lebih dari 3 hari kerja.",
      href: listHref("/approvals", params, { tertunda: "1" }),
      tone:
        summary.pending_approvals > 0
          ? "text-status-hold-foreground"
          : "text-foreground",
    },
    {
      label: "Disposisi lewat batas",
      value: formatNumber(summary.overdue_dispositions),
      context: "Penerima belum selesai dan tenggat lewat.",
      href: listHref("/dispositions", params, { lewat: "1" }),
      tone:
        summary.overdue_dispositions > 0
          ? "text-destructive"
          : "text-foreground",
    },
  ];

  const noTasks =
    summary.active_tasks === 0 && summary.completed_period === 0;

  return (
    <section aria-label="Ringkasan dashboard">
      <div className="mb-1.5 flex justify-end print:hidden">
        <HowToCalculate />
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {cards.map((card) => (
          <Link
            key={card.label}
            href={card.href}
            className="group flex min-h-32 flex-col rounded-lg border border-border bg-card p-4 transition-colors hover:border-primary/40 hover:bg-muted/30 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring print:break-inside-avoid"
          >
            <span className="flex items-start justify-between gap-2 text-xs font-medium text-muted-foreground">
              {card.label}
              <ArrowUpRight
                className="size-3.5 shrink-0 opacity-0 transition-opacity group-hover:opacity-100 print:hidden"
                aria-hidden="true"
              />
            </span>
            <span
              className={cn(
                "mt-2 text-3xl leading-none font-semibold tnum",
                card.tone ?? "text-foreground",
              )}
            >
              {card.value}
            </span>
            <span className="mt-auto pt-3 text-xs leading-snug text-muted-foreground">
              {card.context}
              {card.detail ? (
                <span className="mt-0.5 block">{card.detail}</span>
              ) : null}
            </span>
          </Link>
        ))}
      </div>

      {noTasks ? (
        <p className="mt-3 text-xs text-muted-foreground">
          Belum ada tugas di unit ini pada periode tersebut.
        </p>
      ) : null}

      {summary.done_missing_completion > 0 && summary.completion_data_since ? (
        <p className="mt-3 flex items-start gap-1.5 text-xs text-muted-foreground">
          <Info
            className="mt-0.5 size-3.5 shrink-0"
            aria-hidden="true"
          />
          <span>
            Sebagian data sebelum{" "}
            {formatLongDate(summary.completion_data_since)} tidak tersedia.
          </span>
        </p>
      ) : null}
    </section>
  );
}
