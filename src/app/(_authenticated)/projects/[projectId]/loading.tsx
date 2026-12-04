"use client";

import { useSearchParams } from "next/navigation";
import { Skeleton } from "@/components/ui/skeleton";

function DetailHeaderSkeleton() {
  return (
    <>
      <div className="rule-double flex flex-wrap items-end justify-between gap-x-6 gap-y-3 pb-4">
        <div className="space-y-2">
          <Skeleton className="h-7 w-56 max-w-[70vw]" />
          <Skeleton className="h-3.5 w-72 max-w-[80vw]" />
        </div>
        <div className="flex gap-2">
          <Skeleton className="h-11 w-28 md:h-8" />
          <Skeleton className="h-11 w-32 md:h-8" />
        </div>
      </div>

      <div className="flex gap-1 border-b border-border pb-0">
        {Array.from({ length: 5 }).map((_, index) => (
          <Skeleton key={index} className="mb-2 h-6 w-20" />
        ))}
      </div>
    </>
  );
}

function SummarySkeleton() {
  return (
    <>
      <div className="grid grid-cols-3 gap-2 md:gap-3">
        {Array.from({ length: 3 }).map((_, index) => (
          <Skeleton key={index} className="h-20 rounded-lg" />
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
        <div className="space-y-4">
          <Skeleton className="h-56 w-full rounded-lg" />
          <Skeleton className="h-32 w-full rounded-lg" />
        </div>
        <div className="space-y-4">
          <Skeleton className="h-64 w-full rounded-lg" />
          <Skeleton className="h-40 w-full rounded-lg" />
        </div>
      </div>
    </>
  );
}

function KanbanSkeleton() {
  return (
    <>
      <div className="grid grid-cols-2 gap-2 lg:flex lg:flex-wrap">
        <Skeleton className="h-11 w-full rounded-md md:h-9 lg:w-44" />
        <Skeleton className="h-11 w-full rounded-md md:h-9 lg:w-36" />
        <Skeleton className="h-11 w-full rounded-md md:h-9 lg:w-44" />
        <Skeleton className="h-11 w-full rounded-md md:h-9 lg:w-28" />
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        {Array.from({ length: 3 }).map((_, column) => (
          <div
            key={column}
            className="space-y-2 rounded-lg border border-border bg-card p-2"
          >
            <div className="flex items-center justify-between px-1 py-1.5">
              <Skeleton className="h-4 w-32" />
              <Skeleton className="h-4 w-4" />
            </div>
            {Array.from({ length: column === 1 ? 4 : 3 }).map((_, card) => (
              <div
                key={card}
                className="space-y-2 rounded-md border border-border p-3"
              >
                <Skeleton className="h-4 w-4/5" />
                <Skeleton className="h-3 w-2/3" />
                <div className="flex items-center gap-2 pt-1">
                  <Skeleton className="size-6 rounded-md" />
                  <Skeleton className="h-3 w-20" />
                </div>
              </div>
            ))}
          </div>
        ))}
      </div>
    </>
  );
}

function GanttSkeleton() {
  return (
    <>
      <div className="flex items-center justify-between gap-2">
        <Skeleton className="h-10 w-48 rounded-md" />
        <Skeleton className="h-11 w-32 rounded-md md:h-9" />
      </div>

      <div className="overflow-hidden rounded-lg border border-border bg-card">
        <div className="flex items-center gap-4 border-b border-border px-3 py-2.5">
          <Skeleton className="h-4 w-24" />
          <Skeleton className="h-4 flex-1" />
        </div>
        {Array.from({ length: 6 }).map((_, row) => (
          <div
            key={row}
            className="flex items-center gap-4 border-b border-border/60 px-3 py-3 last:border-b-0"
          >
            <Skeleton className="h-3.5 w-40 shrink-0" />
            <Skeleton
              className="h-5 rounded-sm"
              style={{ width: `${30 + ((row * 13) % 50)}%` }}
            />
          </div>
        ))}
      </div>
    </>
  );
}

function MilestoneSkeleton() {
  return (
    <div className="rounded-lg border border-border bg-card">
      <div className="flex items-center justify-between border-b border-border px-4 py-3">
        <div className="space-y-2">
          <Skeleton className="h-5 w-28" />
          <Skeleton className="h-3 w-40" />
        </div>
        <Skeleton className="h-11 w-36 rounded-md md:h-9" />
      </div>
      <div className="divide-y divide-border/70">
        {Array.from({ length: 3 }).map((_, row) => (
          <div key={row} className="space-y-3 px-4 py-4">
            <div className="flex items-center justify-between gap-4">
              <Skeleton className="h-4 w-44 max-w-[60%]" />
              <Skeleton className="h-5 w-16 rounded-full" />
            </div>
            <Skeleton className="h-3 w-36" />
            <Skeleton className="h-1.5 w-full rounded-full" />
          </div>
        ))}
      </div>
    </div>
  );
}

function MembersSkeleton() {
  return (
    <div className="rounded-lg border border-border bg-card">
      <div className="flex items-center justify-between border-b border-border px-4 py-3">
        <div className="space-y-2">
          <Skeleton className="h-5 w-24" />
          <Skeleton className="h-3 w-44" />
        </div>
        <Skeleton className="h-11 w-36 rounded-md md:h-9" />
      </div>
      <div className="divide-y divide-border/70">
        {Array.from({ length: 4 }).map((_, row) => (
          <div
            key={row}
            className="flex items-center gap-3 px-4 py-3.5"
          >
            <Skeleton className="size-8 shrink-0 rounded-md" />
            <div className="min-w-0 flex-1 space-y-1.5">
              <Skeleton className="h-4 w-40 max-w-full" />
              <Skeleton className="h-3 w-52 max-w-full" />
            </div>
            <Skeleton className="h-9 w-28 shrink-0 rounded-md" />
          </div>
        ))}
      </div>
    </div>
  );
}

export default function ProjectDetailLoading() {
  const searchParams = useSearchParams();
  const tab = searchParams.get("tab");

  return (
    <div aria-busy="true" className="space-y-5">
      <span className="sr-only">Memuat proyek</span>
      <DetailHeaderSkeleton />
      {tab === "kanban" ? <KanbanSkeleton /> : null}
      {tab === "gantt" ? <GanttSkeleton /> : null}
      {tab === "milestones" ? <MilestoneSkeleton /> : null}
      {tab === "members" ? <MembersSkeleton /> : null}
      {tab !== "kanban" &&
      tab !== "gantt" &&
      tab !== "milestones" &&
      tab !== "members" ? (
        <SummarySkeleton />
      ) : null}
    </div>
  );
}
