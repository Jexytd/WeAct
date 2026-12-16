import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Check } from "lucide-react";
import { requireProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import {
  gettingStartedProgress,
  gettingStartedSteps,
  nextGettingStartedStep,
} from "@/lib/getting-started";
import { loadGettingStartedCounts } from "@/lib/getting-started.server";
import { canManageUsers, ROLE_DESCRIPTIONS, ROLE_LABELS } from "@/lib/roles";
import { cn } from "@/lib/utils";
import { PageHeader } from "@/components/weact/page-header";
import { TourReplayButton } from "@/components/weact/product-tour-replay";

export const metadata: Metadata = {
  title: "Mulai",
};

const WORKFLOW = [
  {
    href: "/kalender",
    title: "Kalender",
    description:
      "Tenggat dan pekerjaan yang menunggu, termasuk pengajuan dan disposisi.",
  },
  {
    href: "/tugas",
    title: "Tugas",
    description:
      "Pekerjaan yang harus diselesaikan, lengkap dengan status dan progres.",
  },
  {
    href: "/projects",
    title: "Proyek",
    description:
      "Pekerjaan besar yang dibagi menjadi tugas dan milestone.",
  },
  {
    href: "/approvals",
    title: "Persetujuan",
    description:
      "Pengajuan yang perlu dikirim, ditinjau, atau diputuskan.",
  },
  {
    href: "/dispositions",
    title: "Disposisi",
    description:
      "Surat masuk dan tindak lanjut yang ditujukan kepada Anda.",
  },
  {
    href: "/drive",
    title: "Drive",
    description:
      "Arsip unit, versi berkas, dan lampiran tugas.",
  },
];

export default async function GettingStartedPage() {
  const profile = await requireProfile();
  const supabase = await createClient();

  const [counts, unitResult, positionResult] = await Promise.all([
    loadGettingStartedCounts(supabase, profile.role),
    profile.unit_id
      ? supabase
          .from("units")
          .select("name")
          .eq("id", profile.unit_id)
          .maybeSingle()
      : Promise.resolve(null),
    profile.position_id
      ? supabase
          .from("positions")
          .select("title")
          .eq("id", profile.position_id)
          .maybeSingle()
      : Promise.resolve(null),
  ]);

  const steps = gettingStartedSteps(profile.role, counts);
  const progress = gettingStartedProgress(steps);
  const nextStep = progress.available ? nextGettingStartedStep(steps) : null;
  const unitName = unitResult?.data?.name ?? null;
  const positionTitle = positionResult?.data?.title ?? null;
  const statusUnavailable =
    canManageUsers(profile.role) && !progress.available;

  return (
    <>
      <PageHeader
        title="Mulai"
        description="Langkah pertama sesuai peran Anda."
        meta={<span>{ROLE_LABELS[profile.role]}</span>}
        actions={<TourReplayButton />}
      />

      <div className="mt-6 grid gap-8 lg:grid-cols-[minmax(0,1fr)_19rem]">
        <section aria-labelledby="langkah-awal">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <h2
              id="langkah-awal"
              className="font-heading text-lg font-semibold text-foreground"
            >
              Langkah awal
            </h2>
            {progress.available ? (
              <p className="text-xs text-muted-foreground tnum">
                {progress.completed} dari {progress.total} selesai
              </p>
            ) : null}
          </div>

          {progress.available ? (
            <div
              className="mt-3 h-1 overflow-hidden rounded-full bg-muted"
              role="progressbar"
              aria-label="Kemajuan langkah awal"
              aria-valuemin={0}
              aria-valuemax={progress.total}
              aria-valuenow={progress.completed}
            >
              <div
                className="h-full rounded-full bg-primary transition-[width] duration-200"
                style={{
                  width: `${(progress.completed / progress.total) * 100}%`,
                }}
              />
            </div>
          ) : statusUnavailable ? (
            <p className="mt-2 text-xs text-muted-foreground">
              Sebagian status langkah belum dapat diperiksa.
            </p>
          ) : null}

          <ol className="mt-4 divide-y divide-border/70 overflow-hidden rounded-lg border border-border bg-card">
            {steps.map((step, index) => {
              const isNext = nextStep?.id === step.id;

              return (
                <li key={step.id}>
                  <Link
                    href={step.href}
                    className={cn(
                      "group flex items-start gap-4 px-4 py-4 transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring",
                      isNext
                        ? "bg-accent/15 hover:bg-accent/25"
                        : "hover:bg-muted/40",
                    )}
                  >
                    <span
                      aria-hidden="true"
                      className={cn(
                        "mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-[4px] border text-[11px] font-medium tnum",
                        step.done
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border text-muted-foreground",
                      )}
                    >
                      {step.done ? <Check className="size-3.5" /> : index + 1}
                    </span>

                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span className="text-sm font-medium text-foreground">
                          {step.title}
                        </span>
                        {step.done ? (
                          <span className="text-[11px] font-medium text-primary">
                            Selesai
                          </span>
                        ) : null}
                        {isNext ? (
                          <span className="text-[11px] font-medium text-accent-foreground">
                            Berikutnya
                          </span>
                        ) : null}
                      </span>
                      <span className="mt-0.5 block text-xs leading-relaxed text-muted-foreground">
                        {step.description}
                      </span>
                      <span className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-foreground sm:hidden">
                        {step.action}
                        <ArrowRight className="size-3.5" aria-hidden="true" />
                      </span>
                    </span>

                    <span className="mt-0.5 hidden shrink-0 items-center gap-1 text-xs font-medium text-foreground sm:inline-flex">
                      {step.action}
                      <ArrowRight
                        className="size-3.5 transition-transform group-hover:translate-x-0.5"
                        aria-hidden="true"
                      />
                    </span>
                  </Link>
                </li>
              );
            })}
          </ol>
        </section>

        <aside className="space-y-6">
          <section
            className="rounded-lg border border-border bg-card p-4"
            aria-labelledby="peran-anda"
          >
            <h2
              id="peran-anda"
              className="font-heading text-base font-semibold text-foreground"
            >
              Peran Anda
            </h2>
            <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
              {ROLE_DESCRIPTIONS[profile.role]}
            </p>
            {unitName || positionTitle ? (
              <dl className="mt-3 space-y-1.5 border-t border-border/70 pt-3 text-xs">
                {unitName ? (
                  <div className="flex justify-between gap-3">
                    <dt className="text-muted-foreground">Unit</dt>
                    <dd className="text-right font-medium text-foreground">
                      {unitName}
                    </dd>
                  </div>
                ) : null}
                {positionTitle ? (
                  <div className="flex justify-between gap-3">
                    <dt className="text-muted-foreground">Jabatan</dt>
                    <dd className="text-right font-medium text-foreground">
                      {positionTitle}
                    </dd>
                  </div>
                ) : null}
              </dl>
            ) : null}
          </section>

          <section aria-labelledby="alur-kerja">
            <h2
              id="alur-kerja"
              className="font-heading text-base font-semibold text-foreground"
            >
              Alur kerja
            </h2>
            <ul className="mt-2 divide-y divide-border/70 border-y border-border">
              {WORKFLOW.map((item) => (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    className="group flex items-start justify-between gap-3 py-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                  >
                    <span className="min-w-0">
                      <span className="block text-sm font-medium text-foreground group-hover:text-primary">
                        {item.title}
                      </span>
                      <span className="mt-0.5 block text-xs leading-relaxed text-muted-foreground">
                        {item.description}
                      </span>
                    </span>
                    <ArrowRight
                      className="mt-1 size-3.5 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary"
                      aria-hidden="true"
                    />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        </aside>
      </div>
    </>
  );
}
