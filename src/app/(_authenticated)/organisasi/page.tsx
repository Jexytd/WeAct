import type { Metadata } from "next";
import Link from "next/link";
import { Info, RotateCcw, TriangleAlert } from "lucide-react";
import { requireProfile } from "@/lib/auth";
import { canManageOrg, canManageUsers, type OrgRole } from "@/lib/roles";
import { createClient } from "@/lib/supabase/server";
import type {
  OrgMember,
  OrgPerson,
  OrgPosition,
  OrgTeam,
  OrgUnit,
} from "@/lib/org";
import { PageHeader } from "@/components/weact/page-header";
import { EmptyState } from "@/components/weact/empty-state";
import { OrgManager } from "@/components/weact/org/org-manager";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = {
  title: "Organisasi",
};

export default async function OrganisasiPage() {
  const profile = await requireProfile();
  const supabase = await createClient();

  const [
    unitsResult,
    teamsResult,
    positionsResult,
    membershipsResult,
    peopleResult,
    rolesResult,
  ] = await Promise.all([
    supabase
      .from("units")
      .select("id, code, name, short_name, parent_id, sort_order, is_active")
      .order("sort_order")
      .order("name"),
    supabase
      .from("teams")
      .select("id, unit_id, code, name, short_name, sort_order, is_active")
      .order("sort_order")
      .order("name"),
    supabase
      .from("positions")
      .select(
        "id, code, title, scope, is_leader, is_acting, default_role, sort_order, is_active",
      )
      .order("sort_order")
      .order("title"),
    supabase
      .from("org_memberships")
      .select(
        "id, user_id, unit_id, team_id, position_id, is_primary, start_date, end_date, note",
      )
      .order("start_date", { ascending: false }),
    supabase
      .from("profiles")
      .select("id, full_name, role, role_id, is_active")
      .order("full_name"),
    supabase
      .from("roles")
      .select("id, name, description, base_role, sort_order, is_system")
      .order("sort_order")
      .order("name"),
  ]);

  const failed =
    unitsResult.error ??
    teamsResult.error ??
    positionsResult.error ??
    membershipsResult.error ??
    peopleResult.error ??
    rolesResult.error;

  if (failed) {
    console.error(
      "OrganisasiPage: failed to load organisation data",
      failed.message,
    );

    return (
      <>
        <PageHeader
          title="Organisasi"
          description="Susunan unit, tim, jabatan, dan keanggotaan kantor."
        />
        <EmptyState
          className="mt-6"
          icon={<TriangleAlert className="size-5" aria-hidden="true" />}
          title="Struktur belum dapat dimuat"
          description="Terjadi kendala saat mengambil data. Periksa koneksi Anda, lalu coba lagi."
          action={
            <Button asChild className="h-11 md:h-9">
              <Link href="/organisasi">
                <RotateCcw aria-hidden="true" />
                Coba lagi
              </Link>
            </Button>
          }
        />
      </>
    );
  }

  const units: OrgUnit[] = unitsResult.data ?? [];
  const teams: OrgTeam[] = teamsResult.data ?? [];
  const positions: OrgPosition[] = positionsResult.data ?? [];
  const people: OrgPerson[] = (peopleResult.data ?? []).map((person) => ({
    id: person.id,
    full_name: person.full_name,
    role: person.role,
    role_id: person.role_id,
    is_active: person.is_active,
  }));
  const roles: OrgRole[] = rolesResult.data ?? [];

  const personById = new Map(people.map((person) => [person.id, person]));
  const positionById = new Map(
    positions.map((position) => [position.id, position]),
  );
  const unitById = new Map(units.map((unit) => [unit.id, unit]));
  const teamById = new Map(teams.map((team) => [team.id, team]));

  const members: OrgMember[] = [];

  for (const row of membershipsResult.data ?? []) {
    const person = personById.get(row.user_id);
    const position = positionById.get(row.position_id);

    if (!person || !position) {
      console.error(
        "OrganisasiPage: keanggotaan menunjuk data yang tidak ditemukan",
        row.id,
      );
      continue;
    }

    members.push({
      membership: {
        id: row.id,
        user_id: row.user_id,
        unit_id: row.unit_id,
        team_id: row.team_id,
        position_id: row.position_id,
        is_primary: row.is_primary,
        start_date: row.start_date,
        end_date: row.end_date,
        note: row.note,
      },
      person,
      position,
      unit: row.unit_id ? (unitById.get(row.unit_id) ?? null) : null,
      team: row.team_id ? (teamById.get(row.team_id) ?? null) : null,
    });
  }

  const roleUsage = new Map<string, number>();
  for (const person of people) {
    if (!person.role_id) continue;
    roleUsage.set(person.role_id, (roleUsage.get(person.role_id) ?? 0) + 1);
  }

  const canEdit = canManageOrg(profile.role);
  const canManageRoles = canManageUsers(profile.role);
  const activeUnits = units.filter((unit) => unit.is_active);
  const activeTeams = teams.filter((team) => team.is_active);

  return (
    <>
      <PageHeader
        title="Organisasi"
        description="Susunan unit, tim, jabatan, dan keanggotaan kantor."
        meta={
          <span>
            {activeUnits.length} unit · {activeTeams.length} tim ·{" "}
            {positions.length} jabatan · {roles.length} peran
          </span>
        }
      />

      {!canEdit ? (
        <p className="mt-4 flex items-start gap-2 text-xs text-muted-foreground">
          <Info className="mt-px size-3.5 shrink-0" aria-hidden="true" />
          Anda dapat melihat susunan organisasi. Unit, tim, jabatan, dan
          keanggotaan dapat diubah oleh Kepala Kantor dan Wakil Kepala; peran
          akses hanya oleh Kepala Kantor.
        </p>
      ) : null}

      <OrgManager
        units={units}
        teams={teams}
        positions={positions}
        members={members}
        people={people}
        roles={roles}
        roleUsage={roleUsage}
        canEdit={canEdit}
        canManageRoles={canManageRoles}
      />
    </>
  );
}
