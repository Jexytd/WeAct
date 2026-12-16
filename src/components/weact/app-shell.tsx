"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import {
  BarChart3,
  CalendarDays,
  ChevronDown,
  ClipboardCheck,
  Compass,
  FileText,
  FolderKanban,
  Inbox,
  ListChecks,
  LogOut,
  Menu,
  Network,
  Settings,
  ShieldCheck,
  Users,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useMediaQuery } from "@/lib/use-media-query";
import {
  ROLE_LABELS,
  canManageUsers,
  isLeader,
  type AppRole,
} from "@/lib/roles";
import { InitialAvatar } from "@/components/weact/initial-avatar";
import { DevBadge } from "@/components/weact/dev-badge";
import { ProductTour } from "@/components/weact/product-tour";
import { NotificationBell } from "@/components/weact/notifications/notification-bell";
import type { NotificationItem } from "@/lib/notifications";
import { TOUR_START_EVENT } from "@/lib/product-tour";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";

type ShellProfile = {
  id: string;
  full_name: string;
  email: string;
  role: AppRole;
};

type NavItem = {
  href: string;
  label: string;
  icon: typeof CalendarDays;
};

function navItems(role: AppRole, isAuditor: boolean): NavItem[] {
  const items: NavItem[] = [
    { href: "/mulai", label: "Mulai", icon: Compass },
    { href: "/kalender", label: "Kalender", icon: CalendarDays },
    ...(isLeader(role)
      ? [
          {
            href: "/pimpinan",
            label: "Dashboard Pimpinan",
            icon: BarChart3,
          } satisfies NavItem,
        ]
      : []),
    { href: "/tugas", label: "Tugas", icon: ListChecks },
    { href: "/projects", label: "Proyek", icon: FolderKanban },
    { href: "/approvals", label: "Persetujuan", icon: ClipboardCheck },
    { href: "/dispositions", label: "Disposisi", icon: Inbox },
    { href: "/drive", label: "Drive", icon: FileText },
    { href: "/organisasi", label: "Organisasi", icon: Network },
  ];

  if (canManageUsers(role)) {
    items.push({ href: "/pengguna", label: "Pengguna", icon: Users });
  }

  if (canManageUsers(role) || isAuditor) {
    items.push({ href: "/admin/audit", label: "Audit", icon: ShieldCheck });
  }

  return items;
}

function isActive(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(`${href}/`);
}

function NavLinks({
  role,
  pendingApprovals,
  unreadDispositions,
  isAuditor,
  onNavigate,
}: {
  role: AppRole;
  pendingApprovals: number;
  unreadDispositions: number;
  isAuditor: boolean;
  onNavigate?: () => void;
}) {
  const pathname = usePathname();

  return (
    <ul className="space-y-1">
      {navItems(role, isAuditor).map((item) => {
        const active = isActive(pathname, item.href);
        const Icon = item.icon;
        const tourTarget =
          item.href === "/mulai"
            ? "nav-mulai"
            : item.href === "/kalender"
              ? "nav-kalender"
              : undefined;
        const badge =
          item.href === "/approvals" && pendingApprovals > 0
            ? pendingApprovals
            : item.href === "/dispositions" && unreadDispositions > 0
              ? unreadDispositions
              : null;

        return (
          <li key={item.href}>
            <Link
              href={item.href}
              onClick={onNavigate}
              data-tour={tourTarget}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex min-h-11 items-center gap-3 rounded-md border-l-2 px-3 text-sm transition-colors",
                active
                  ? "border-sidebar-primary bg-sidebar-accent font-medium text-sidebar-accent-foreground"
                  : "border-transparent text-sidebar-foreground/80 hover:bg-sidebar-accent/50 hover:text-sidebar-foreground",
              )}
            >
              <Icon className="size-[1.125rem]" aria-hidden="true" />
              <span className="min-w-0 flex-1 truncate">{item.label}</span>
              {badge !== null ? (
                <span
                  className="flex min-w-5 items-center justify-center rounded-full bg-primary px-1.5 py-0.5 text-[10px] leading-none font-medium text-primary-foreground tnum"
                  aria-label={
                    item.href === "/approvals"
                      ? `${badge} pengajuan perlu tindakan`
                      : `${badge} disposisi belum dibaca`
                  }
                >
                  {badge > 99 ? "99+" : badge}
                </span>
              ) : null}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

function UserMenu({
  profile,
  onTourStart,
}: {
  profile: ShellProfile;
  onTourStart?: () => void;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          data-tour="user-menu"
          className="flex min-h-11 w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left hover:bg-sidebar-accent/50 focus-visible:outline-2 focus-visible:outline-sidebar-ring"
        >
          <InitialAvatar name={profile.full_name} />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-medium text-sidebar-foreground">
              {profile.full_name}
            </span>
            <span className="block truncate text-[11px] text-sidebar-foreground/65">
              {ROLE_LABELS[profile.role]}
            </span>
          </span>
          <ChevronDown
            className="size-4 shrink-0 text-sidebar-foreground/60"
            aria-hidden="true"
          />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" side="top" className="w-56">
        <DropdownMenuLabel>
          <span className="block truncate font-medium">
            {profile.full_name}
          </span>
          <span className="block truncate text-xs font-normal text-muted-foreground">
            {profile.email}
          </span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link href="/pengaturan" className="cursor-pointer">
            <Settings className="size-4" aria-hidden="true" />
            Pengaturan
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem
          className="cursor-pointer"
          onSelect={() => {
            onTourStart?.();
            window.setTimeout(
              () => window.dispatchEvent(new Event(TOUR_START_EVENT)),
              0,
            );
          }}
        >
          <Compass className="size-4" aria-hidden="true" />
          Tur aplikasi
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <a href="/keluar" className="cursor-pointer">
            <LogOut className="size-4" aria-hidden="true" />
            Keluar
          </a>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function AppShell({
  profile,
  notifications,
  pendingApprovals,
  unreadDispositions,
  isAuditor = false,
  children,
}: {
  profile: ShellProfile;
  notifications: { items: NotificationItem[]; unreadCount: number };
  pendingApprovals: number;
  unreadDispositions: number;
  isAuditor?: boolean;
  children: React.ReactNode;
}) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const desktop = useMediaQuery("(min-width: 1024px)");

  return (
    <div className="min-h-svh" data-app-root>
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col bg-sidebar text-sidebar-foreground lg:flex print:hidden">
        <div className="px-5 pt-6 pb-5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <Link href="/kalender" className="inline-block">
                <span className="font-heading text-[1.375rem] font-semibold tracking-tight">
                  WeAct
                </span>
              </Link>
              <p className="mt-0.5 text-[11px] text-sidebar-foreground/60">
                Ruang kerja kantor
              </p>
              <DevBadge className="mt-2.5" />
            </div>
            {desktop ? (
              <div className="shrink-0" data-tour="notifications">
                <NotificationBell
                  userId={profile.id}
                  initialItems={notifications.items}
                  initialUnreadCount={notifications.unreadCount}
                  tone="sidebar"
                />
              </div>
            ) : null}
          </div>
        </div>

        <nav
          className="mt-1 flex-1 overflow-y-auto px-3"
          aria-label="Navigasi utama"
          data-tour="sidebar-nav"
        >
          <NavLinks
            role={profile.role}
            pendingApprovals={pendingApprovals}
            unreadDispositions={unreadDispositions}
            isAuditor={isAuditor}
          />
        </nav>

        <div className="border-t border-sidebar-border p-3">
          <UserMenu profile={profile} />
        </div>
      </aside>

      <div className="lg:pl-60 print:pl-0">
        <header className="sticky top-0 z-20 flex h-14 items-center gap-3 border-b border-border bg-background/95 px-4 backdrop-blur-sm lg:hidden print:hidden">
          <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
            <SheetTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className="size-11"
                aria-label="Buka navigasi"
                data-tour="mobile-menu"
              >
                <Menu className="size-5" aria-hidden="true" />
              </Button>
            </SheetTrigger>
            <SheetContent
              side="left"
              className="w-[17rem] border-sidebar-border bg-sidebar p-0 text-sidebar-foreground"
            >
              <SheetHeader className="border-b border-sidebar-border px-5 py-5">
                <SheetTitle className="font-heading text-xl font-semibold text-sidebar-foreground">
                  WeAct
                </SheetTitle>
              </SheetHeader>
              <div className="flex h-[calc(100%-5rem)] flex-col">
                <nav
                  className="flex-1 overflow-y-auto p-3"
                  aria-label="Navigasi utama"
                >
                  <NavLinks
                    role={profile.role}
                    pendingApprovals={pendingApprovals}
                    unreadDispositions={unreadDispositions}
                    isAuditor={isAuditor}
                    onNavigate={() => setMobileOpen(false)}
                  />
                </nav>
                <div className="border-t border-sidebar-border p-3">
                  <UserMenu
                    profile={profile}
                    onTourStart={() => setMobileOpen(false)}
                  />
                </div>
              </div>
            </SheetContent>
          </Sheet>

          <Link
            href="/kalender"
            className="inline-flex min-h-11 items-center font-heading text-lg font-semibold"
          >
            WeAct
          </Link>
          <DevBadge tone="light" className="ml-auto" />
          {!desktop ? (
            <div className="shrink-0" data-tour="notifications">
              <NotificationBell
                userId={profile.id}
                initialItems={notifications.items}
                initialUnreadCount={notifications.unreadCount}
                tone="header"
              />
            </div>
          ) : null}
        </header>

        <main className="mx-auto w-full max-w-[1440px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8 print:max-w-none print:px-0 print:py-0">
          {children}
        </main>
      </div>

      <ProductTour profileId={profile.id} role={profile.role} />
    </div>
  );
}
