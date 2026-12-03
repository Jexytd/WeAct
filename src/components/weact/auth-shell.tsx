import Link from "next/link";
import { DevBadge } from "@/components/weact/dev-badge";
import { formatFullDate } from "@/lib/format";

export function AuthShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-svh lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)]">
      <aside className="relative hidden flex-col justify-between overflow-hidden bg-sidebar px-10 py-10 text-sidebar-foreground lg:flex xl:px-14">
        <Link href="/" className="w-fit">
          <span className="font-heading text-2xl font-semibold tracking-tight">
            WeAct
          </span>
        </Link>
        <DevBadge className="mt-3" />

        <div className="max-w-md py-10">
          <p className="font-heading text-[2rem] leading-[1.22] font-medium xl:text-[2.4rem]">
            Catatan kerja kantor, dari tugas sampai kalender.
          </p>
          <p className="mt-4 max-w-sm text-sm leading-relaxed text-sidebar-foreground/75">
            Satu tempat untuk struktur organisasi, pembagian tugas, dan jadwal
            kerja.
          </p>

          <div className="mt-12 border-t border-sidebar-border pt-5">
            <div className="flex items-baseline justify-between gap-4 text-xs text-sidebar-foreground/70">
              <span>Hari ini</span>
              <span className="tnum">{formatFullDate(new Date())}</span>
            </div>
            <div className="mt-5 space-y-3.5" aria-hidden="true">
              <div className="h-px w-full bg-sidebar-border/80" />
              <div className="h-px w-11/12 bg-sidebar-border/60" />
              <div className="h-px w-4/5 bg-sidebar-border/40" />
            </div>
          </div>
        </div>

        <p className="text-xs text-sidebar-foreground/60">
          Ruang kerja internal kantor
        </p>
      </aside>

      <main className="flex flex-col px-5 py-8 sm:px-8">
        <div className="lg:hidden">
          <Link href="/" className="inline-flex min-h-11 w-fit items-center">
            <span className="font-heading text-xl font-semibold tracking-tight">
              WeAct
            </span>
          </Link>
          <DevBadge tone="light" className="mt-1" />
        </div>
        <div className="flex flex-1 items-center justify-center py-10">
          <div className="w-full max-w-sm">{children}</div>
        </div>
        <p className="text-center text-xs text-muted-foreground lg:text-left">
          WeAct · ruang kerja internal kantor
        </p>
      </main>
    </div>
  );
}
