import { Skeleton } from "@/components/ui/skeleton";

export default function DispositionsLoading() {
  return (
    <div>
      <div className="rule-double pb-4">
        <Skeleton className="h-8 w-40" />
        <Skeleton className="mt-2 h-4 w-80 max-w-full" />
      </div>

      <div className="mt-6 flex gap-4 border-b border-border pb-3">
        <Skeleton className="h-4 w-16" />
        <Skeleton className="h-4 w-20" />
        <Skeleton className="h-4 w-24" />
      </div>

      <div className="mt-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-5">
        <Skeleton className="h-11 w-full xl:col-start-1" />
        <Skeleton className="h-11 w-full" />
        <Skeleton className="h-11 w-full" />
        <Skeleton className="h-11 w-full" />
        <Skeleton className="h-11 w-full" />
      </div>

      <div className="mt-6 overflow-hidden rounded-lg border border-border bg-card">
        <div className="border-b border-border bg-muted/40 px-4 py-3">
          <Skeleton className="h-4 w-full max-w-3xl" />
        </div>
        {Array.from({ length: 6 }).map((_, index) => (
          <div
            key={index}
            className="flex items-center gap-4 border-b border-border/70 px-4 py-4 last:border-b-0"
          >
            <Skeleton className="size-2 rounded-full" />
            <Skeleton className="h-4 w-24" />
            <div className="min-w-0 flex-1">
              <Skeleton className="h-4 w-2/3" />
              <Skeleton className="mt-2 h-3 w-1/3" />
            </div>
            <Skeleton className="hidden h-4 w-24 lg:block" />
            <Skeleton className="hidden h-5 w-16 lg:block" />
            <Skeleton className="hidden h-5 w-20 lg:block" />
          </div>
        ))}
      </div>
    </div>
  );
}
