import Link from "next/link";
import { cn } from "@/lib/utils";

type DashboardSectionProps = {
  title: string;
  description?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  bodyClassName?: string;
};

/** Kartu bagian dashboard dengan judul, keterangan, dan aksi opsional. */
export function DashboardSection({
  title,
  description,
  action,
  children,
  className,
  bodyClassName,
}: DashboardSectionProps) {
  return (
    <section
      className={cn(
        "overflow-hidden rounded-lg border border-border bg-card print:break-inside-avoid",
        className,
      )}
    >
      <header className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1 border-b border-border px-4 py-3">
        <div className="min-w-0">
          <h2 className="font-heading text-base font-semibold text-foreground">
            {title}
          </h2>
          {description ? (
            <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>
          ) : null}
        </div>
        {action ? <div className="shrink-0">{action}</div> : null}
      </header>
      <div className={cn("p-4", bodyClassName)}>{children}</div>
    </section>
  );
}

type SectionLinkProps = {
  href: string;
  children: React.ReactNode;
  className?: string;
};

/** Tautan kecil "Lihat semua" yang konsisten di kepala bagian. */
export function SectionLink({ href, children, className }: SectionLinkProps) {
  return (
    <Link
      href={href}
      className={cn(
        "inline-flex min-h-9 items-center text-xs font-medium text-foreground underline-offset-4 hover:underline",
        className,
      )}
    >
      {children}
    </Link>
  );
}
