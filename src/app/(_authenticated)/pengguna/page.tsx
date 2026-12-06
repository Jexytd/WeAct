import type { Metadata } from "next";
import Link from "next/link";
import { ShieldX, TriangleAlert } from "lucide-react";
import { requireProfile } from "@/lib/auth";
import { canManageUsers, type OrgRole } from "@/lib/roles";
import { createClient } from "@/lib/supabase/server";
import type { ManagedUser } from "@/lib/user";
import type { OrgPosition, OrgUnit } from "@/lib/org";
import { PageHeader } from "@/components/weact/page-header";
import { EmptyState } from "@/components/weact/empty-state";
import { UserManager } from "@/components/weact/users/user-manager";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = {
  title: "Pengguna",
};

export default async function PenggunaPage() {
  const profile = await requireProfile();

  if (!canManageUsers(profile.role)) {
    return (
      <>
        <PageHeader
          title="Pengguna"
          description="Akun pegawai, peran, dan penempatannya."
        />
        <EmptyState
          className="mt-6"
          icon={<ShieldX className="size-5" aria-hidden="true" />}
          title="Halaman ini untuk Kepala Kantor"
          description="Pengelolaan akun pengguna hanya dapat dilakukan oleh Kepala Kantor."
          action={
            <Button asChild variant="outline" className="h-11 md:h-9">
              <Link href="/kalender">Kembali ke kalender</Link>
            </Button>
          }
        />
      </>
    );
  }

  const supabase = await createClient();

  const [profilesResult, unitsResult, positionsResult, rolesResult] =
    await Promise.all([
      supabase
        .from("profiles")
        .select(
          "id, full_name, email, role, role_id, unit_id, position_id, is_active",
        )
        .order("is_active", { ascending: false })
        .order("full_name"),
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
        .from("roles")
        .select("id, name, description, base_role, sort_order, is_system")
        .order("sort_order")
        .order("name"),
    ]);

  if (
    profilesResult.error ||
    unitsResult.error ||
    positionsResult.error ||
    rolesResult.error
  ) {
    console.error(
      "PenggunaPage: failed to load user data",
      profilesResult.error?.message ??
        unitsResult.error?.message ??
        positionsResult.error?.message ??
        rolesResult.error?.message,
    );

    return (
      <>
        <PageHeader
          title="Pengguna"
          description="Akun pegawai, peran, dan penempatannya."
        />
        <EmptyState
          className="mt-6"
          icon={<TriangleAlert className="size-5" aria-hidden="true" />}
          title="Data pengguna belum dapat dimuat"
          description="Terjadi kendala saat mengambil data. Muat ulang halaman untuk mencoba lagi."
        />
      </>
    );
  }

  const units: OrgUnit[] = unitsResult.data ?? [];
  const positions: OrgPosition[] = positionsResult.data ?? [];
  const roles: OrgRole[] = rolesResult.data ?? [];
  const unitNames = new Map(units.map((unit) => [unit.id, unit.name]));
  const positionTitles = new Map(
    positions.map((position) => [position.id, position.title]),
  );
  const roleNames = new Map(roles.map((role) => [role.id, role.name]));

  const users: ManagedUser[] = (profilesResult.data ?? []).map((row) => ({
    id: row.id,
    full_name: row.full_name,
    email: row.email,
    role: row.role,
    role_id: row.role_id,
    role_name: row.role_id ? (roleNames.get(row.role_id) ?? null) : null,
    unit_id: row.unit_id,
    position_id: row.position_id,
    is_active: row.is_active,
    unit_name: row.unit_id ? (unitNames.get(row.unit_id) ?? null) : null,
    position_title: row.position_id
      ? (positionTitles.get(row.position_id) ?? null)
      : null,
  }));

  const activeCount = users.filter((user) => user.is_active).length;

  return (
    <>
      <PageHeader
        title="Pengguna"
        description="Akun pegawai, peran, dan penempatannya."
        meta={
          <span>
            {users.length} akun · {activeCount} aktif
          </span>
        }
      />

      <UserManager
        users={users}
        units={units}
        positions={positions}
        roles={roles}
        currentUserId={profile.id}
      />
    </>
  );
}
