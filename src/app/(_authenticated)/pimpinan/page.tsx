import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ShieldX } from "lucide-react";
import {
  formatJakartaTime,
  formatPeriodContext,
  parseLeadershipParams,
  type LeadershipParams,
} from "@/lib/leadership";
import { loadLeadershipHeader } from "@/lib/leadership.server";
import { PageHeader } from "@/components/weact/page-header";
import { EmptyState } from "@/components/weact/empty-state";
import { Button } from "@/components/ui/button";
import { LeadershipControls } from "@/components/weact/leadership/leadership-controls";
import { LeadershipPrintHeader } from "@/components/weact/leadership/leadership-print-header";
import { LeadershipSummary } from "@/components/weact/leadership/leadership-summary";
import { LeadershipTrend } from "@/components/weact/leadership/leadership-trend";
import { LeadershipUnitComparison } from "@/components/weact/leadership/leadership-unit-comparison";
import { LeadershipWorkload } from "@/components/weact/leadership/leadership-workload";
import {
  LeadershipBottlenecks,
  LeadershipProjectsAtRisk,
} from "@/components/weact/leadership/leadership-watchlist";
import {
  PanelSkeleton,
  SummarySkeleton,
  TrendSkeleton,
  UnitComparisonSkeleton,
  WorkloadSkeleton,
} from "@/components/weact/leadership/leadership-skeletons";

export const metadata: Metadata = {
  title: "Dashboard Pimpinan",
};

type PageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function LeadershipPage({ searchParams }: PageProps) {
  const rawParams = await searchParams;
  const params = parseLeadershipParams(rawParams);
  const header = await loadLeadershipHeader(params);

  if (!header) {
    return (
      <>
        <PageHeader
          title="Dashboard Pimpinan"
          description="Pantau tenggat, hambatan, dan beban kerja unit."
        />
        <EmptyState
          className="mt-6"
          icon={<ShieldX className="size-5" aria-hidden="true" />}
          title="Anda tidak memiliki akses ke Dashboard Pimpinan."
          description="Dashboard ini hanya tersedia untuk pimpinan unit. Hubungi administrator bila Anda merasa seharusnya memiliki akses."
          action={
            <Button asChild variant="outline" className="h-11 md:h-9">
              <Link href="/kalender">Kembali ke Kalender</Link>
            </Button>
          }
        />
      </>
    );
  }

  const effective: LeadershipParams = {
    ...params,
    unitId: header.selectedUnitId,
    teamId: header.selectedTeamId,
    includeChildren: header.selectedTeamId ? false : params.includeChildren,
  };

  return (
    <div className="print-pimpinan">
      <PageHeader
        className="print:hidden"
        title="Dashboard Pimpinan"
        description="Pantau tenggat, hambatan, dan beban kerja unit dalam satu tampilan."
        meta={
          <>
            <span className="block">{formatPeriodContext(effective)}</span>
            <span className="block text-muted-foreground">
              {header.scopeLabel}
            </span>
          </>
        }
        actions={
          <LeadershipControls
            units={header.units}
            teams={header.teams}
            allowedUnitIds={[...header.allowedUnitIds]}
            allowedTeamIds={[...header.allowedTeamIds]}
            params={effective}
            selectedUnitId={header.selectedUnitId}
            selectedTeamId={header.selectedTeamId}
            seesAll={header.seesAll}
            updatedAt={formatJakartaTime(header.updatedAt)}
          />
        }
      />

      <LeadershipPrintHeader
        scopeLabel={header.scopeLabel}
        params={effective}
      />

      <div className="mt-5 space-y-5 print:mt-3 print:space-y-3">
        <Suspense fallback={<SummarySkeleton />}>
          <LeadershipSummary params={effective} />
        </Suspense>

        <Suspense fallback={<TrendSkeleton />}>
          <LeadershipTrend params={effective} />
        </Suspense>

        <Suspense fallback={<UnitComparisonSkeleton />}>
          <LeadershipUnitComparison params={effective} />
        </Suspense>

        <Suspense fallback={<WorkloadSkeleton />}>
          <LeadershipWorkload params={effective} />
        </Suspense>

        <div className="grid gap-5 lg:grid-cols-2 print:gap-3">
          <Suspense fallback={<PanelSkeleton rows={4} />}>
            <LeadershipProjectsAtRisk params={effective} />
          </Suspense>

          <Suspense fallback={<PanelSkeleton rows={4} />}>
            <LeadershipBottlenecks params={effective} />
          </Suspense>
        </div>
      </div>
    </div>
  );
}
