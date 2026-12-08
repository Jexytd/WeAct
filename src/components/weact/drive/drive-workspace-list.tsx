import Link from "next/link";
import { Building2, HardDrive } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import {
  DRIVE_ROLE_LABELS,
  DRIVE_WORKSPACE_KIND_LABELS,
  driveWorkspaceHref,
  type DriveWorkspaceSummary,
} from "@/lib/drive";

export function DriveWorkspaceGrid({
  workspaces,
  emptyNote,
}: {
  workspaces: DriveWorkspaceSummary[];
  emptyNote?: string;
}) {
  if (workspaces.length === 0) {
    return (
      <p className="rounded-lg border border-dashed border-border bg-card px-4 py-6 text-center text-xs text-muted-foreground">
        {emptyNote ?? "Belum ada ruang kerja yang dapat Anda akses."}
      </p>
    );
  }

  return (
    <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
      {workspaces.map((workspace) => (
        <li key={workspace.id}>
          <Link
            href={driveWorkspaceHref(workspace.id)}
            className="group flex h-full items-start gap-3 rounded-lg border border-border bg-card px-3.5 py-3 transition-colors hover:border-primary/40 hover:bg-muted/40 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
          >
            <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground">
              {workspace.kind === "leadership" ? (
                <HardDrive className="size-4" aria-hidden="true" />
              ) : (
                <Building2 className="size-4" aria-hidden="true" />
              )}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium text-foreground">
                {workspace.name}
              </span>
              <span className="mt-0.5 block text-[11px] text-muted-foreground">
                {DRIVE_WORKSPACE_KIND_LABELS[workspace.kind]}
              </span>
            </span>
            {workspace.role ? (
              <Badge variant="secondary" className="shrink-0">
                {DRIVE_ROLE_LABELS[workspace.role]}
              </Badge>
            ) : null}
          </Link>
        </li>
      ))}
    </ul>
  );
}
