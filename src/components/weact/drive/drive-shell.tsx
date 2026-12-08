"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import {
  Building2,
  Clock3,
  HardDrive,
  Menu,
  Star,
  Trash2,
  Users,
} from "lucide-react";
import {
  DRIVE_SECTIONS,
  driveWorkspaceHref as workspaceHref,
  type DriveWorkspaceSummary,
} from "@/lib/drive";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { cn } from "@/lib/utils";

const SECTION_ICONS = {
  mine: HardDrive,
  shared: Users,
  recent: Clock3,
  starred: Star,
  workspaces: Building2,
  trash: Trash2,
} as const;

function isSectionActive(
  pathname: string,
  key: (typeof DRIVE_SECTIONS)[number]["key"],
  href: string,
) {
  if (key === "mine") {
    return (
      pathname === "/drive" ||
      pathname.startsWith("/drive/folder/") ||
      pathname.startsWith("/drive/file/") ||
      pathname.startsWith("/drive/workspace/") ||
      pathname.startsWith("/drive/search")
    );
  }

  if (key === "workspaces") {
    return pathname.startsWith("/drive/workspaces");
  }

  return pathname === href || pathname.startsWith(`${href}/`);
}

function currentSectionLabel(pathname: string) {
  if (pathname.startsWith("/drive/shared")) return "Dibagikan dengan saya";
  if (pathname.startsWith("/drive/recent")) return "Terbaru";
  if (pathname.startsWith("/drive/starred")) return "Berbintang";
  if (pathname.startsWith("/drive/workspaces")) return "Ruang kerja";
  if (pathname.startsWith("/drive/trash")) return "Tempat sampah";
  if (pathname.startsWith("/drive/search")) return "Pencarian";
  if (pathname.startsWith("/drive/file/")) return "Berkas";
  if (pathname.startsWith("/drive/folder/")) return "Folder";
  if (pathname.startsWith("/drive/workspace/")) return "Ruang kerja";
  return "Drive saya";
}

function DriveNav({
  workspaces,
  onNavigate,
}: {
  workspaces: DriveWorkspaceSummary[];
  onNavigate?: () => void;
}) {
  const pathname = usePathname();

  return (
    <nav aria-label="Navigasi WeAct Drive" className="space-y-1">
      <p className="px-2 pb-1 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
        Drive
      </p>
      <ul className="space-y-0.5">
        {DRIVE_SECTIONS.filter((section) => section.key !== "workspaces").map(
          (section) => {
            const Icon = SECTION_ICONS[section.key];
            const active = isSectionActive(
              pathname,
              section.key,
              section.href,
            );

            return (
              <li key={section.key}>
                <Link
                  href={section.href}
                  onClick={onNavigate}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex min-h-9 items-center gap-2.5 rounded-md px-2 text-[13px] transition-colors",
                    active
                      ? "bg-secondary font-medium text-foreground"
                      : "text-foreground/80 hover:bg-muted hover:text-foreground",
                  )}
                >
                  <Icon
                    className="size-4 shrink-0 text-muted-foreground"
                    aria-hidden="true"
                  />
                  <span className="truncate">{section.label}</span>
                </Link>
              </li>
            );
          },
        )}
      </ul>

      <div className="pt-3">
        <div className="flex items-center justify-between px-2 pb-1">
          <p className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
            Ruang kerja
          </p>
          <Link
            href="/drive/workspaces"
            onClick={onNavigate}
            className="text-[11px] text-muted-foreground hover:text-foreground"
          >
            Lihat semua
          </Link>
        </div>
        {workspaces.length === 0 ? (
          <p className="px-2 py-1 text-xs text-muted-foreground">
            Belum ada ruang kerja.
          </p>
        ) : (
          <ul className="space-y-0.5">
            {workspaces.map((workspace) => {
              const href = workspaceHref(workspace.id);
              const active =
                pathname === href ||
                pathname.startsWith(`/drive/workspace/${workspace.id}/`);

              return (
                <li key={workspace.id}>
                  <Link
                    href={href}
                    onClick={onNavigate}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "flex min-h-8 items-center gap-2 rounded-md px-2 text-[13px] transition-colors",
                      active
                        ? "bg-secondary font-medium text-foreground"
                        : "text-foreground/80 hover:bg-muted hover:text-foreground",
                    )}
                    title={workspace.name}
                  >
                    <Building2
                      className="size-4 shrink-0 text-muted-foreground"
                      aria-hidden="true"
                    />
                    <span className="truncate">{workspace.name}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </nav>
  );
}

export function DriveShell({
  workspaces,
  children,
}: {
  workspaces: DriveWorkspaceSummary[];
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const label = currentSectionLabel(pathname);

  return (
    <div className="lg:flex lg:items-start lg:gap-8">
      <aside className="hidden shrink-0 lg:block lg:w-[236px]">
        <div className="sticky top-8">
          <DriveNav workspaces={workspaces} />
        </div>
      </aside>

      <div className="min-w-0 flex-1">
        <div className="mb-4 flex items-center gap-2 lg:hidden">
          <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
            <SheetTrigger asChild>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-9 gap-1.5"
              >
                <Menu className="size-4" aria-hidden="true" />
                Menu Drive
              </Button>
            </SheetTrigger>
            <SheetContent side="left" className="w-[17rem] p-0">
              <SheetHeader className="border-b border-border px-4 py-4">
                <SheetTitle className="font-heading text-lg">
                  WeAct Drive
                </SheetTitle>
              </SheetHeader>
              <div className="h-[calc(100%-4.5rem)] overflow-y-auto p-3">
                <DriveNav
                  workspaces={workspaces}
                  onNavigate={() => setMobileOpen(false)}
                />
              </div>
            </SheetContent>
          </Sheet>
          <span className="text-sm font-medium text-muted-foreground">
            {label}
          </span>
        </div>

        {children}
      </div>
    </div>
  );
}
