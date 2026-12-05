import { Skeleton } from "@/components/ui/skeleton";

export default function LetterDetailLoading() {
  return (
    <div>
      <Skeleton className="h-3 w-24" />
      <div className="rule-double mt-3 pb-4">
        <Skeleton className="h-8 w-2/3 max-w-xl" />
        <Skeleton className="mt-2 h-4 w-48" />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start">
        <div className="space-y-6">
          <div className="rounded-lg border border-border bg-card">
            <div className="border-b border-border px-4 py-3">
              <Skeleton className="h-5 w-40" />
            </div>
            <div className="grid gap-4 px-4 py-4 sm:grid-cols-2 xl:grid-cols-3">
              {Array.from({ length: 8 }).map((_, index) => (
                <div key={index}>
                  <Skeleton className="h-3 w-16" />
                  <Skeleton className="mt-1.5 h-4 w-full max-w-40" />
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-lg border border-border bg-card px-4 py-4">
            <Skeleton className="h-5 w-32" />
            <Skeleton className="mt-3 h-12 w-full" />
          </div>

          <div className="rounded-lg border border-border bg-card">
            <div className="border-b border-border px-4 py-3">
              <Skeleton className="h-5 w-28" />
            </div>
            <div className="space-y-3 px-4 py-4">
              {Array.from({ length: 3 }).map((_, index) => (
                <div
                  key={index}
                  className="rounded-md border border-border/70 px-3 py-2.5"
                >
                  <Skeleton className="h-4 w-40" />
                  <Skeleton className="mt-2 h-3 w-full max-w-md" />
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="hidden rounded-lg border border-border bg-card md:block">
          <div className="border-b border-border px-4 py-3">
            <Skeleton className="h-5 w-24" />
          </div>
          <div className="space-y-2 px-4 py-4">
            <Skeleton className="h-11 w-full" />
            <Skeleton className="h-11 w-full" />
            <Skeleton className="h-11 w-full" />
          </div>
        </div>
      </div>
    </div>
  );
}
