import Link from "next/link";
import {
  formatNumber,
  formatPercent,
  listHref,
  type LeadershipBottleneckRow,
  type LeadershipParams,
  type LeadershipProjectRiskRow,
} from "@/lib/leadership";
import { leadershipData } from "@/lib/leadership.server";
import { cn } from "@/lib/utils";
import {
  DashboardSection,
  SectionLink,
} from "@/components/weact/leadership/dashboard-section";
import { SectionError } from "@/components/weact/leadership/section-error";

function ProgressRow({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone: string;
}) {
  const width = Math.max(0, Math.min(100, value));

  return (
    <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
      <span className="w-[5.5rem] shrink-0">{label}</span>
      <span
        className="h-1 min-w-0 flex-1 overflow-hidden rounded-full bg-muted"
        aria-hidden="true"
      >
        <span
          className={cn("block h-full", tone)}
          style={{ width: `${width}%` }}
        />
      </span>
      <span className="w-11 shrink-0 text-right tnum">
        {formatPercent(value)}
      </span>
    </div>
  );
}

function remainingLabel(days: number) {
  if (days < 0) return `Lewat ${formatNumber(Math.abs(days))} hari`;
  if (days === 0) return "Tenggat hari ini";
  return `${formatNumber(days)} hari lagi`;
}

export async function LeadershipProjectsAtRisk({
  params,
}: {
  params: LeadershipParams;
}) {
  let projects: LeadershipProjectRiskRow[];

  try {
    projects = await leadershipData.projectsAtRisk(params);
  } catch (error) {
    console.error(
      "LeadershipProjectsAtRisk: failed to load",
      error instanceof Error ? error.message : error,
    );
    return <SectionError />;
  }

  const visible = projects.slice(0, 5);

  return (
    <DashboardSection
      title="Proyek berisiko"
      description="Lewat tenggat atau progres tertinggal."
      action={
        <SectionLink
          href={listHref("/projects", params, { risiko: "1" })}
        >
          Lihat semua
        </SectionLink>
      }
      bodyClassName="p-0"
    >
      {visible.length === 0 ? (
        <p className="px-4 py-8 text-sm text-muted-foreground">
          Tidak ada proyek berisiko pada periode ini.
        </p>
      ) : (
        <ul className="divide-y divide-border/70">
          {visible.map((project) => (
            <li key={project.project_id} className="px-4 py-3">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <Link
                    href={`/projects/${project.project_id}`}
                    className="line-clamp-2 text-sm font-medium text-foreground underline-offset-4 hover:underline"
                  >
                    {project.name}
                  </Link>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {project.code} · {project.lead_name ?? "Tanpa ketua"}
                  </p>
                </div>
                <span
                  className={cn(
                    "shrink-0 text-right text-xs font-medium tnum",
                    project.remaining_days < 0
                      ? "text-destructive"
                      : "text-muted-foreground",
                  )}
                >
                  {remainingLabel(project.remaining_days)}
                </span>
              </div>

              <div className="mt-2 space-y-1">
                <ProgressRow
                  label="Progres"
                  value={project.progress_percent}
                  tone="bg-chart-1"
                />
                <ProgressRow
                  label="Waktu berjalan"
                  value={project.elapsed_percent}
                  tone="bg-chart-3"
                />
              </div>
            </li>
          ))}
        </ul>
      )}

      {projects.length > visible.length ? (
        <p className="border-t border-border px-4 py-2 text-xs text-muted-foreground">
          +{formatNumber(projects.length - visible.length)} proyek lain
        </p>
      ) : null}
    </DashboardSection>
  );
}

function ApproverGroup({
  rows,
  params,
}: {
  rows: LeadershipBottleneckRow[];
  params: LeadershipParams;
}) {
  const href = listHref("/approvals", params, { tertunda: "1" });

  return (
    <div>
      <div className="flex items-center justify-between gap-2 border-y border-border bg-muted/30 px-4 py-2 first:border-t-0">
        <h3 className="text-xs font-semibold text-foreground">
          Pengajuan tertunda
        </h3>
        <SectionLink href={href} className="min-h-0 text-[11px]">
          Lihat
        </SectionLink>
      </div>

      {rows.length === 0 ? (
        <p className="px-4 py-3 text-xs text-muted-foreground">
          Tidak ada pengajuan tertunda.
        </p>
      ) : (
        <ul className="divide-y divide-border/70">
          {rows.map((row) => (
            <li key={`approver-${row.ref_id}`}>
              <Link
                href={href}
                className="flex items-start justify-between gap-3 px-4 py-2.5 hover:bg-muted/40 focus-visible:bg-muted/40 focus-visible:outline-none"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-foreground">
                    {row.name}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {row.context}
                  </p>
                </div>
                <div className="shrink-0 text-right">
                  <p className="text-sm font-medium tnum">
                    {formatNumber(row.item_count)} pengajuan
                  </p>
                  <p className="text-xs text-muted-foreground tnum">
                    terlama {formatNumber(row.oldest_days)} hari kerja
                  </p>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function DispositionGroup({
  rows,
  params,
}: {
  rows: LeadershipBottleneckRow[];
  params: LeadershipParams;
}) {
  const href = listHref("/dispositions", params, { lewat: "1" });

  return (
    <div>
      <div className="flex items-center justify-between gap-2 border-y border-border bg-muted/30 px-4 py-2">
        <h3 className="text-xs font-semibold text-foreground">
          Disposisi lewat batas
        </h3>
        <SectionLink href={href} className="min-h-0 text-[11px]">
          Lihat
        </SectionLink>
      </div>

      {rows.length === 0 ? (
        <p className="px-4 py-3 text-xs text-muted-foreground">
          Tidak ada disposisi yang lewat batas.
        </p>
      ) : (
        <ul className="divide-y divide-border/70">
          {rows.map((row) => (
            <li key={`disposition-${row.ref_id}`}>
              <Link
                href={`/dispositions/letters/${row.ref_id}`}
                className="block px-4 py-2.5 hover:bg-muted/40 focus-visible:bg-muted/40 focus-visible:outline-none"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-foreground">
                      {row.name}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {row.context}
                    </p>
                    {row.is_sensitive ? (
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        Surat rahasia · perihal disembunyikan
                      </p>
                    ) : row.subject ? (
                      <p className="mt-0.5 line-clamp-1 text-xs text-muted-foreground">
                        {row.subject}
                      </p>
                    ) : (
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        Perihal belum tersedia
                      </p>
                    )}
                  </div>
                  <span className="shrink-0 text-right text-xs font-medium text-destructive tnum">
                    {formatNumber(row.oldest_days)} hari
                  </span>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export async function LeadershipBottlenecks({
  params,
}: {
  params: LeadershipParams;
}) {
  let rows: LeadershipBottleneckRow[];

  try {
    rows = await leadershipData.bottlenecks(params);
  } catch (error) {
    console.error(
      "LeadershipBottlenecks: failed to load",
      error instanceof Error ? error.message : error,
    );
    return <SectionError />;
  }

  const approvers = rows.filter((row) => row.kind === "approver");
  const dispositions = rows.filter((row) => row.kind === "disposition");

  return (
    <DashboardSection
      title="Hambatan"
      description="Penyetuju dan disposisi yang paling lama menunggu."
      bodyClassName="p-0"
    >
      {approvers.length === 0 && dispositions.length === 0 ? (
        <p className="px-4 py-8 text-sm text-muted-foreground">
          Tidak ada hambatan yang menonjol pada periode ini.
        </p>
      ) : (
        <div>
          <ApproverGroup rows={approvers} params={params} />
          <DispositionGroup rows={dispositions} params={params} />
        </div>
      )}
    </DashboardSection>
  );
}
