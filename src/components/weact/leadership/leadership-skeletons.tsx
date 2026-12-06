import { Skeleton } from "@/components/ui/skeleton";

function SectionShellSkeleton({
  rows = 4,
  className,
}: {
  rows?: number;
  className?: string;
}) {
  return (
    <section
      className={
        "overflow-hidden rounded-lg border border-border bg-card " +
        (className ?? "")
      }
    >
      <div className="flex items-start justify-between gap-4 border-b border-border px-4 py-3">
        <div className="space-y-1.5">
          <Skeleton className="h-4 w-40" />
          <Skeleton className="h-3 w-56 max-w-[60vw]" />
        </div>
        <Skeleton className="h-4 w-16" />
      </div>
      <div className="divide-y divide-border/70">
        {Array.from({ length: rows }).map((_, index) => (
          <div key={index} className="flex items-center gap-3 px-4 py-3">
            <div className="min-w-0 flex-1 space-y-1.5">
              <Skeleton className="h-3.5 w-2/3 max-w-64" />
              <Skeleton className="h-3 w-32" />
            </div>
            <Skeleton className="h-4 w-10" />
          </div>
        ))}
      </div>
    </section>
  );
}

export function SummarySkeleton() {
  return (
    <div aria-busy="true">
      <span className="sr-only">Memuat ringkasan dashboard</span>
      <div className="mb-2 flex justify-end">
        <Skeleton className="h-4 w-28" />
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }).map((_, index) => (
          <div
            key={index}
            className="rounded-lg border border-border bg-card p-4"
          >
            <Skeleton className="h-3 w-24" />
            <Skeleton className="mt-3 h-8 w-16" />
            <Skeleton className="mt-3 h-3 w-36 max-w-full" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function TrendSkeleton() {
  return (
    <section
      aria-busy="true"
      className="overflow-hidden rounded-lg border border-border bg-card"
    >
      <span className="sr-only">Memuat tren penyelesaian</span>
      <div className="flex items-start justify-between gap-4 border-b border-border px-4 py-3">
        <div className="space-y-1.5">
          <Skeleton className="h-4 w-36" />
          <Skeleton className="h-3 w-28" />
        </div>
        <Skeleton className="h-4 w-24" />
      </div>
      <div className="p-4">
        <div className="flex items-end gap-2">
          <Skeleton className="h-4 w-6" />
          <div className="flex h-40 flex-1 items-end gap-2 sm:h-48">
            {Array.from({ length: 12 }).map((_, index) => (
              <Skeleton
                key={index}
                className="flex-1"
                style={{ height: `${25 + ((index * 17) % 55)}%` }}
              />
            ))}
          </div>
        </div>
        <div className="mt-3 flex gap-4">
          <Skeleton className="h-3 w-16" />
          <Skeleton className="h-3 w-20" />
        </div>
      </div>
    </section>
  );
}

export function UnitComparisonSkeleton() {
  return <SectionShellSkeleton rows={5} />;
}

export function WorkloadSkeleton() {
  return <SectionShellSkeleton rows={6} />;
}

export function PanelSkeleton({ rows = 4 }: { rows?: number }) {
  return <SectionShellSkeleton rows={rows} />;
}

export function WatchlistSkeleton() {
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <SectionShellSkeleton rows={4} />
      <SectionShellSkeleton rows={4} />
    </div>
  );
}

export function LeadershipPageSkeleton() {
  return (
    <div aria-busy="true" className="space-y-5">
      <span className="sr-only">Memuat Dashboard Pimpinan</span>

      <div className="rule-double flex flex-wrap items-end justify-between gap-x-6 gap-y-3 pb-4">
        <div className="space-y-2">
          <Skeleton className="h-7 w-52" />
          <Skeleton className="h-3.5 w-72 max-w-[70vw]" />
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2">
          <Skeleton className="h-11 w-full sm:w-56 md:h-8" />
          <Skeleton className="h-11 w-full sm:w-40 md:h-8" />
          <Skeleton className="h-11 w-24 md:h-8" />
          <Skeleton className="h-11 w-20 md:h-8" />
        </div>
      </div>

      <SummarySkeleton />
      <TrendSkeleton />
      <UnitComparisonSkeleton />
      <WorkloadSkeleton />
      <WatchlistSkeleton />
    </div>
  );
}
