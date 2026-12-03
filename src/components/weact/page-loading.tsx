import { Skeleton } from "@/components/ui/skeleton";

type PageLoadingProps = {
  variant?: "list" | "calendar" | "detail" | "panels";
};

function FilterRow() {
  return (
    <div className="flex flex-wrap gap-2">
      <Skeleton className="h-11 w-full md:h-9 md:w-44" />
      <Skeleton className="h-11 w-[calc(50%-0.25rem)] md:h-9 md:w-36" />
      <Skeleton className="h-11 w-[calc(50%-0.25rem)] md:h-9 md:w-36" />
      <Skeleton className="hidden h-9 w-28 md:ml-auto md:block" />
    </div>
  );
}

export function PageLoading({ variant = "list" }: PageLoadingProps) {
  return (
    <div aria-busy="true" className="space-y-5">
      <span className="sr-only">Memuat halaman</span>

      <div className="rule-double flex flex-wrap items-end justify-between gap-x-6 gap-y-3 pb-4">
        <div className="space-y-2">
          <Skeleton className="h-7 w-40" />
          <Skeleton className="h-3.5 w-64 max-w-[70vw]" />
        </div>
        <Skeleton className="h-11 w-32 md:h-8" />
      </div>

      {variant === "calendar" ? (
        <>
          <FilterRow />
          <Skeleton className="h-[min(62vh,34rem)] w-full rounded-xl" />
        </>
      ) : null}

      {variant === "list" ? (
        <>
          <FilterRow />
          <div className="divide-y divide-border/70 rounded-xl border border-border bg-card">
            {Array.from({ length: 6 }).map((_, index) => (
              <div key={index} className="flex items-center gap-3 px-4 py-4">
                <div className="min-w-0 flex-1 space-y-2">
                  <Skeleton className="h-4 w-3/4 max-w-72" />
                  <Skeleton className="h-3 w-40" />
                </div>
                <Skeleton className="hidden h-6 w-24 md:block" />
                <Skeleton className="h-6 w-20" />
              </div>
            ))}
          </div>
        </>
      ) : null}

      {variant === "detail" ? (
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]">
          <div className="space-y-4">
            <Skeleton className="h-28 w-full rounded-xl" />
            <Skeleton className="h-48 w-full rounded-xl" />
            <Skeleton className="h-56 w-full rounded-xl" />
          </div>
          <div className="space-y-4">
            <Skeleton className="h-64 w-full rounded-xl" />
            <Skeleton className="h-40 w-full rounded-xl" />
          </div>
        </div>
      ) : null}

      {variant === "panels" ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <Skeleton className="h-44 w-full rounded-xl" />
          <Skeleton className="h-44 w-full rounded-xl" />
          <Skeleton className="h-60 w-full rounded-xl lg:col-span-2" />
        </div>
      ) : null}
    </div>
  );
}
