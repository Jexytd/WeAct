import type { Metadata } from "next";
import Link from "next/link";
import { ShieldX, TriangleAlert } from "lucide-react";
import { requireProfile } from "@/lib/auth";
import { canManageUsers, type OrgRole } from "@/lib/roles";
import { createClient } from "@/lib/supabase/server";
import type { ManagedUser, ManagedUserMembership } from "@/lib/user";
import { PageHeader } from "@/components/weact/page-header";
import { EmptyState } from "@/components/weact/empty-state";
import { UserManager } from "@/components/weact/users/user-manager";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = {
  title: "Pengguna",
};

type MembershipRow = {
  id: string;
  user_id: string;
  unit_id: string | null;
  team_id: string | null;
  position_id: string;
  is_primary: boolean;
  start_date: string;
  end_date: string | null;
};

export default async function PenggunaPage() {
  const profile = await requireProfile();

  if (!canManageUsers(profile.role)) {
    return (
      <>
        <PageHeader
          title="Pengguna"
          description="Akun pegawai, peran, dan keanggotaannya."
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

  const [
    profilesResult,
    membershipsResult,
    positionsResult,
    unitsResult,
    teamsResult,
    rolesResult,
  ] = await Promise.all([
    supabase
      .from("profiles")
      .select("id, full_name, email, role, role_id, is_active")
      .order("is_active", { ascending: false })
      .order("full_name"),
    supabase
      .from("org_memberships")
      .select(
        "id, user_id, unit_id, team_id, position_id, is_primary, start_date, end_date",
      )
      .order("start_date", { ascending: false }),
    supabase
      .from("positions")
      .select("id, title, is_leader")
      .order("sort_order")
      .order("title"),
    supabase.from("units").select("id, name").order("name"),
    supabase.from("teams").select("id, name").order("name"),
    supabase
      .from("roles")
      .select("id, name, description, base_role, sort_order, is_system")
      .order("sort_order")
      .order("name"),
  ]);

  if (
    profilesResult.error ||
    membershipsResult.error ||
    positionsResult.error ||
    unitsResult.error ||
    teamsResult.error ||
    rolesResult.error
  ) {
    console.error(
      "PenggunaPage: failed to load user data",
      profilesResult.error?.message ??
        membershipsResult.error?.message ??
        positionsResult.error?.message ??
        unitsResult.error?.message ??
        teamsResult.error?.message ??
        rolesResult.error?.message,
    );

    return (
      <>
        <PageHeader
          title="Pengguna"
          description="Akun pegawai, peran, dan keanggotaannya."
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

  const roles: OrgRole[] = rolesResult.data ?? [];
  const roleNames = new Map(roles.map((role) => [role.id, role.name]));

  const positionById = new Map(
    (positionsResult.data ?? []).map((position) => [position.id, position]),
  );
  const unitNames = new Map(
    (unitsResult.data ?? []).map((unit) => [unit.id, unit.name]),
  );
  const teamNames = new Map(
    (teamsResult.data ?? []).map((team) => [team.id, team.name]),
  );

  const today = new Date().toISOString().slice(0, 10);
  const membershipsByUser = new Map<string, ManagedUserMembership[]>();

  for (const row of (membershipsResult.data ?? []) as MembershipRow[]) {
    if (row.start_date > today) continue;
    if (row.end_date !== null && row.end_date < today) continue;

    const position = positionById.get(row.position_id);
    if (!position) continue;

    const membership: ManagedUserMembership = {
      id: row.id,
      position_title: position.title,
      unit_id: row.unit_id,
      unit_name: row.unit_id ? (unitNames.get(row.unit_id) ?? null) : null,
      team_name: row.team_id ? (teamNames.get(row.team_id) ?? null) : null,
      is_primary: row.is_primary,
      is_leader: position.is_leader,
    };

    const list = membershipsByUser.get(row.user_id) ?? [];
    list.push(membership);
    membershipsByUser.set(row.user_id, list);
  }

  const users: ManagedUser[] = (profilesResult.data ?? []).map((row) => ({
    id: row.id,
    full_name: row.full_name,
    email: row.email,
    role: row.role,
    role_id: row.role_id,
    role_name: row.role_id ? (roleNames.get(row.role_id) ?? null) : null,
    is_active: row.is_active,
    memberships: (membershipsByUser.get(row.id) ?? []).sort((a, b) =>
      a.is_primary === b.is_primary ? 0 : a.is_primary ? -1 : 1,
    ),
  }));

  const activeCount = users.filter((user) => user.is_active).length;

  return (
    <>
      <PageHeader
        title="Pengguna"
        description="Akun pegawai, peran, dan keanggotaannya."
        meta={
          <span>
            {users.length} akun · {activeCount} aktif
          </span>
        }
      />

      <UserManager
        users={users}
        roles={roles}
        currentUserId={profile.id}
      />
    </>
  );
}
