import { isDevelopmentEnvironment } from "@/lib/env";
import { cn } from "@/lib/utils";

export function DevBadge({
  tone = "sidebar",
  className,
}: {
  tone?: "sidebar" | "light";
  className?: string;
}) {
  if (!isDevelopmentEnvironment) {
    return null;
  }

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] leading-4 font-medium",
        tone === "sidebar"
          ? "border-sidebar-primary/35 bg-sidebar-primary/10 text-sidebar-primary"
          : "border-primary/25 bg-primary/5 text-primary",
        className,
      )}
    >
      <span className="size-1.5 rounded-full bg-current" aria-hidden="true" />
      Mode pengembangan
    </span>
  );
}
