import type { Metadata } from "next";
import Link from "next/link";
import { Info, TriangleAlert } from "lucide-react";
import { requireProfile } from "@/lib/auth";
import {
  canManageOrg,
  canManageUsers,
  type OrgRole,
} from "@/lib/roles";
import { createClient } from "@/lib/supabase/server";
import type { OrgPerson, OrgPosition, OrgUnit } from "@/lib/org";
import { PageHeader } from "@/components/weact/page-header";
import { EmptyState } from "@/components/weact/empty-state";
import { OrgManager } from "@/components/weact/org/org-manager";
import { OrgChart } from "@/components/weact/org/org-chart";
import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Organisasi",
};

type OrganisasiPageProps = {
  searchParams: Promise<{ tampilan?: string | string[] }>;
};

const TABS = [
  { value: "susunan", label: "Susunan", href: "/organisasi" },
  { value: "bagan", label: "Bagan", href: "/organisasi?tampilan=bagan" },
] as const;

export default async function OrganisasiPage({
  searchParams,
}: OrganisasiPageProps) {
  const profile = await requireProfile();
  const supabase = await createClient();
  const params = await searchParams;

  const requested = Array.isArray(params.tampilan)
    ? params.tampilan[0]
    : params.tampilan;
  const view = requested === "bagan" ? "bagan" : "susunan";

  const [
    unitsResult,
    positionsResult,
    peopleResult,
    rolesResult,
    roleUsageResult,
  ] = await Promise.all([
    supabase
      .from("units")
      .select("id, name, short_name, parent_id, sort_order")
      .order("sort_order")
      .order("name"),
    supabase
      .from("positions")
      .select("id, title, unit_id, parent_id, sort_order")
      .order("sort_order")
      .order("title"),
    supabase
      .from("profiles")
      .select("id, full_name, role, role_id, unit_id, position_id")
      .eq("is_active", true)
      .order("full_name"),
    supabase
      .from("roles")
      .select("id, name, description, base_role, sort_order, is_system")
      .order("sort_order")
      .order("name"),
    // Pemakaian peran mencakup akun nonaktif karena penghapusan peran juga
    // menolak peran yang masih terpasang pada akun mana pun.
    supabase.from("profiles").select("role_id"),
  ]);

  if (
    unitsResult.error ||
    positionsResult.error ||
    peopleResult.error ||
    rolesResult.error ||
    roleUsageResult.error
  ) {
    console.error(
      "OrganisasiPage: failed to load organisation data",
      unitsResult.error?.message ??
        positionsResult.error?.message ??
        peopleResult.error?.message ??
        rolesResult.error?.message ??
        roleUsageResult.error?.message,
    );

    return (
      <>
        <PageHeader
          title="Organisasi"
          description="Susunan unit, jabatan, dan peran kantor."
        />
        <EmptyState
          className="mt-6"
          icon={<TriangleAlert className="size-5" aria-hidden="true" />}
          title="Struktur belum dapat dimuat"
          description="Terjadi kendala saat mengambil data. Muat ulang halaman untuk mencoba lagi."
        />
      </>
    );
  }

  const units: OrgUnit[] = unitsResult.data ?? [];
  const positions: OrgPosition[] = positionsResult.data ?? [];
  const people: OrgPerson[] = peopleResult.data ?? [];
  const roles: OrgRole[] = rolesResult.data ?? [];
  const canEdit = canManageOrg(profile.role);
  const canManageRoles = canManageUsers(profile.role);

  const roleUsage = new Map<string, number>();
  for (const row of roleUsageResult.data ?? []) {
    roleUsage.set(row.role_id, (roleUsage.get(row.role_id) ?? 0) + 1);
  }

  return (
    <>
      <PageHeader
        title="Organisasi"
        description="Susunan unit, jabatan, dan peran kantor."
        meta={
          <span>
            {units.length} unit · {positions.length} jabatan · {roles.length}{" "}
            peran · {people.length} pegawai
          </span>
        }
        actions={
          <nav
            aria-label="Tampilan organisasi"
            className="inline-flex rounded-md border border-border bg-muted/50 p-0.5"
          >
            {TABS.map((tab) => {
              const active = view === tab.value;

              return (
                <Link
                  key={tab.value}
                  href={tab.href}
                  scroll={false}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "inline-flex h-11 items-center rounded-[5px] px-3 text-sm font-medium transition-colors md:h-8",
                    active
                      ? "bg-primary text-primary-foreground"
                      : "text-muted-foreground hover:bg-muted hover:text-foreground",
                  )}
                >
                  {tab.label}
                </Link>
              );
            })}
          </nav>
        }
      />

      {!canEdit && view === "susunan" ? (
        <p className="mt-4 flex items-start gap-2 text-xs text-muted-foreground">
          <Info className="mt-px size-3.5 shrink-0" aria-hidden="true" />
          Anda dapat melihat susunan organisasi. Unit dan jabatan dapat diubah
          oleh Kepala Kantor dan Wakil Kepala; peran akses hanya oleh Kepala
          Kantor.
        </p>
      ) : null}

      {view === "bagan" ? (
        <OrgChart
          units={units}
          positions={positions}
          people={people}
          roles={roles}
        />
      ) : (
        <OrgManager
          units={units}
          positions={positions}
          people={people}
          roles={roles}
          roleUsage={roleUsage}
          canEdit={canEdit}
          canManageRoles={canManageRoles}
        />
      )}
    </>
  );
}
