"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireProfile } from "@/lib/auth";
import {
  membershipDraftSchema,
  positionDraftSchema,
  teamDraftSchema,
  unitDraftSchema,
  type MembershipDraft,
  type OrgResult,
  type PositionDraft,
  type TeamDraft,
  type UnitDraft,
} from "@/lib/org";
import {
  canManageOrg,
  canManageUsers,
  roleDraftSchema,
  type AppRole,
  type RoleDraft,
} from "@/lib/roles";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

type SupabaseError = { code?: string; message: string };

export type MembershipSaveResult =
  | { ok: true; id: string; suggestedRole: AppRole | null }
  | { ok: false; error: string };

function firstIssue(error: { issues: { message: string }[] }) {
  return error.issues[0]?.message ?? "Data yang dikirim tidak valid.";
}

const MEMBERSHIP_ERRORS = [
  "Tim ini sudah memiliki ketua aktif.",
  "Unit ini sudah memiliki pemimpin aktif.",
  "Sudah ada pimpinan organisasi aktif (Kepala atau Plt.).",
  "Jabatan pelaksana tugas (Plt.) wajib memiliki tanggal selesai.",
  "Keanggotaan mahasiswa magang wajib memiliki tanggal selesai.",
  "Pegawai sudah memiliki keanggotaan utama aktif.",
  "Pegawai sudah memiliki keanggotaan aktif yang sama.",
  "Jabatan pemimpin pada node ini sudah terisi. Konfirmasi pengakhiran pemimpin saat ini.",
  "Tanggal mulai harus setelah tanggal mulai pemimpin saat ini.",
  "Jabatan sudah nonaktif dan tidak dapat dipakai.",
  "Pegawai tidak ditemukan atau tidak aktif.",
  "Tim sudah nonaktif.",
  "Unit tidak ditemukan atau sudah nonaktif.",
  "Unit keanggotaan harus sama dengan unit tim.",
  "Jabatan pimpinan organisasi tidak boleh terikat unit atau tim.",
  "Jabatan unit wajib memiliki unit.",
  "Jabatan unit tidak boleh memiliki tim.",
  "Jabatan tim wajib memiliki tim.",
  "Jabatan tidak ditemukan.",
  "Tim tidak ditemukan.",
  "Jabatan wajib dipilih.",
  "Anda tidak berwenang mengubah keanggotaan organisasi.",
  "Keanggotaan tidak ditemukan atau sudah berakhir.",
  "Anda tidak berwenang mengakhiri keanggotaan organisasi.",
];

function mappedError(
  error: SupabaseError,
  context: "unit" | "team" | "position" | "role" | "membership",
  fallback: string,
) {
  if (error.code === "23505") {
    if (context === "unit") {
      return "Kode unit sudah dipakai, atau nama unit sama pada induk yang sama.";
    }
    if (context === "team") {
      return "Kode tim sudah dipakai, atau nama tim sama pada unit yang sama.";
    }
    if (context === "position") {
      return "Kode jabatan sudah dipakai.";
    }
    if (context === "role") {
      return "Nama peran sudah dipakai.";
    }
    return "Keanggotaan yang sama sudah tercatat.";
  }

  if (error.code === "23503") {
    return context === "role"
      ? "Peran masih dipakai oleh pengguna."
      : "Data masih dipakai oleh bagian lain. Nonaktifkan data ini bila perlu.";
  }

  const known = MEMBERSHIP_ERRORS.find((message) =>
    error.message.includes(message),
  );

  if (known) return known;

  if (context === "membership" && error.message.includes("org_memberships_dates_check")) {
    return "Tanggal selesai tidak boleh sebelum tanggal mulai.";
  }

  return fallback;
}

async function guard() {
  const profile = await requireProfile();

  if (!canManageOrg(profile.role)) {
    return {
      profile: null,
      error: "Anda tidak berwenang mengubah struktur organisasi.",
    } as const;
  }

  return { profile, error: null } as const;
}

async function roleGuard() {
  const profile = await requireProfile();

  if (!canManageUsers(profile.role)) {
    return {
      profile: null,
      error: "Hanya Kepala Kantor yang dapat mengelola peran akses.",
    } as const;
  }

  return { profile, error: null } as const;
}

async function unitHasAncestor(
  parentId: string | null,
  candidateId: string,
) {
  if (!parentId) return false;
  if (parentId === candidateId) return true;

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("units")
    .select("id, parent_id");

  if (error) {
    console.error("unitHasAncestor: failed to read tree", error.message);
    return false;
  }

  const parents = new Map<string, string | null>(
    (data ?? []).map((row) => [row.id, row.parent_id]),
  );

  const seen = new Set<string>();
  let cursor: string | null = parentId;

  while (cursor) {
    if (cursor === candidateId) return true;
    if (seen.has(cursor)) break;
    seen.add(cursor);
    cursor = parents.get(cursor) ?? null;
  }

  return false;
}

function revalidateOrg() {
  revalidatePath("/organisasi");
  revalidatePath("/pengguna");
  revalidatePath("/pimpinan");
  revalidatePath("/tugas");
}

// Unit -----------------------------------------------------------------------

export async function createUnit(draft: UnitDraft): Promise<OrgResult> {
  const access = await guard();
  if (!access.profile) return { ok: false, error: access.error };

  const parsed = unitDraftSchema.safeParse(draft);
  if (!parsed.success) {
    return { ok: false, error: firstIssue(parsed.error) };
  }

  const supabase = await createClient();
  const { error } = await supabase.from("units").insert({
    code: parsed.data.code,
    name: parsed.data.name,
    short_name: parsed.data.short_name || null,
    parent_id: parsed.data.parent_id,
    sort_order: parsed.data.sort_order,
    is_active: parsed.data.is_active,
  });

  if (error) {
    console.error("createUnit failed", error.message);
    return {
      ok: false,
      error: mappedError(error, "unit", "Unit gagal disimpan. Coba lagi."),
    };
  }

  revalidateOrg();
  return { ok: true };
}

export async function updateUnit(
  id: string,
  draft: UnitDraft,
): Promise<OrgResult> {
  const access = await guard();
  if (!access.profile) return { ok: false, error: access.error };

  if (!z.uuid().safeParse(id).success) {
    return { ok: false, error: "Unit tidak ditemukan." };
  }

  const parsed = unitDraftSchema.safeParse(draft);
  if (!parsed.success) {
    return { ok: false, error: firstIssue(parsed.error) };
  }

  if (await unitHasAncestor(parsed.data.parent_id, id)) {
    return {
      ok: false,
      error: "Induk unit tidak boleh berasal dari turunan unit ini.",
    };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("units")
    .update({
      code: parsed.data.code,
      name: parsed.data.name,
      short_name: parsed.data.short_name || null,
      parent_id: parsed.data.parent_id,
      sort_order: parsed.data.sort_order,
      is_active: parsed.data.is_active,
    })
    .eq("id", id)
    .select("id")
    .maybeSingle();

  if (error) {
    console.error("updateUnit failed", error.message);
    return {
      ok: false,
      error: mappedError(error, "unit", "Unit gagal diperbarui. Coba lagi."),
    };
  }

  if (!data) {
    return { ok: false, error: "Unit tidak ditemukan." };
  }

  revalidateOrg();
  return { ok: true };
}

export async function deleteUnit(id: string): Promise<OrgResult> {
  const access = await guard();
  if (!access.profile) return { ok: false, error: access.error };

  const supabase = await createClient();
  const count = (table: "units" | "teams" | "org_memberships" | "tasks" | "profiles" | "positions", column: string) =>
    supabase
      .from(table)
      .select("id", { count: "exact", head: true })
      .eq(column, id);

  const [children, teams, memberships, tasks, people, positions] =
    await Promise.all([
      count("units", "parent_id"),
      count("teams", "unit_id"),
      count("org_memberships", "unit_id"),
      count("tasks", "unit_id"),
      count("profiles", "unit_id"),
      count("positions", "unit_id"),
    ]);

  const failed = [
    children,
    teams,
    memberships,
    tasks,
    people,
    positions,
  ].find((result) => result.error);

  if (failed?.error) {
    console.error("deleteUnit precheck failed", failed.error.message);
    return { ok: false, error: "Unit tidak dapat diperiksa. Coba lagi." };
  }

  if ((children.count ?? 0) > 0) {
    return { ok: false, error: "Unit masih memiliki sub-unit." };
  }
  if ((teams.count ?? 0) > 0) {
    return { ok: false, error: "Unit masih memiliki tim." };
  }
  if ((memberships.count ?? 0) > 0) {
    return { ok: false, error: "Unit masih memiliki keanggotaan." };
  }
  if ((tasks.count ?? 0) > 0) {
    return { ok: false, error: "Unit masih dipakai oleh tugas." };
  }
  if ((people.count ?? 0) > 0) {
    return { ok: false, error: "Unit masih dipakai oleh profil pegawai." };
  }
  if ((positions.count ?? 0) > 0) {
    return { ok: false, error: "Unit masih dipakai oleh jabatan lama." };
  }

  const { error } = await supabase.from("units").delete().eq("id", id);

  if (error) {
    console.error("deleteUnit failed", error.message);
    return {
      ok: false,
      error: mappedError(
        error,
        "unit",
        "Unit masih dipakai data lain. Nonaktifkan unit ini.",
      ),
    };
  }

  revalidateOrg();
  return { ok: true };
}

// Tim ------------------------------------------------------------------------

export async function createTeam(draft: TeamDraft): Promise<OrgResult> {
  const access = await guard();
  if (!access.profile) return { ok: false, error: access.error };

  const parsed = teamDraftSchema.safeParse(draft);
  if (!parsed.success) {
    return { ok: false, error: firstIssue(parsed.error) };
  }

  const supabase = await createClient();
  const { data: unit, error: unitError } = await supabase
    .from("units")
    .select("id, is_active")
    .eq("id", parsed.data.unit_id)
    .maybeSingle();

  if (unitError) {
    console.error("createTeam unit lookup failed", unitError.message);
    return { ok: false, error: "Unit tidak dapat diperiksa. Coba lagi." };
  }

  if (!unit) {
    return { ok: false, error: "Unit tidak ditemukan." };
  }

  if (!unit.is_active) {
    return { ok: false, error: "Unit sudah nonaktif." };
  }

  const { error } = await supabase.from("teams").insert({
    unit_id: parsed.data.unit_id,
    code: parsed.data.code,
    name: parsed.data.name,
    short_name: parsed.data.short_name || null,
    sort_order: parsed.data.sort_order,
    is_active: parsed.data.is_active,
  });

  if (error) {
    console.error("createTeam failed", error.message);
    return {
      ok: false,
      error: mappedError(error, "team", "Tim gagal disimpan. Coba lagi."),
    };
  }

  revalidateOrg();
  return { ok: true };
}

export async function updateTeam(
  id: string,
  draft: TeamDraft,
): Promise<OrgResult> {
  const access = await guard();
  if (!access.profile) return { ok: false, error: access.error };

  if (!z.uuid().safeParse(id).success) {
    return { ok: false, error: "Tim tidak ditemukan." };
  }

  const parsed = teamDraftSchema.safeParse(draft);
  if (!parsed.success) {
    return { ok: false, error: firstIssue(parsed.error) };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("teams")
    .update({
      unit_id: parsed.data.unit_id,
      code: parsed.data.code,
      name: parsed.data.name,
      short_name: parsed.data.short_name || null,
      sort_order: parsed.data.sort_order,
      is_active: parsed.data.is_active,
    })
    .eq("id", id)
    .select("id")
    .maybeSingle();

  if (error) {
    console.error("updateTeam failed", error.message);
    return {
      ok: false,
      error: mappedError(error, "team", "Tim gagal diperbarui. Coba lagi."),
    };
  }

  if (!data) {
    return { ok: false, error: "Tim tidak ditemukan." };
  }

  revalidateOrg();
  return { ok: true };
}

export async function deleteTeam(id: string): Promise<OrgResult> {
  const access = await guard();
  if (!access.profile) return { ok: false, error: access.error };

  const supabase = await createClient();
  const [memberships, tasks] = await Promise.all([
    supabase
      .from("org_memberships")
      .select("id", { count: "exact", head: true })
      .eq("team_id", id),
    supabase
      .from("tasks")
      .select("id", { count: "exact", head: true })
      .eq("team_id", id),
  ]);

  if (memberships.error || tasks.error) {
    console.error(
      "deleteTeam precheck failed",
      memberships.error?.message ?? tasks.error?.message,
    );
    return { ok: false, error: "Tim tidak dapat diperiksa. Coba lagi." };
  }

  if ((memberships.count ?? 0) > 0) {
    return {
      ok: false,
      error: "Tim masih memiliki keanggotaan. Akhiri keanggotaan atau nonaktifkan tim.",
    };
  }

  if ((tasks.count ?? 0) > 0) {
    return {
      ok: false,
      error: "Tim masih dipakai oleh tugas. Nonaktifkan tim ini.",
    };
  }

  const { error } = await supabase.from("teams").delete().eq("id", id);

  if (error) {
    console.error("deleteTeam failed", error.message);
    return {
      ok: false,
      error: mappedError(error, "team", "Tim gagal dihapus. Coba lagi."),
    };
  }

  revalidateOrg();
  return { ok: true };
}

// Jabatan --------------------------------------------------------------------

export async function createPosition(
  draft: PositionDraft,
): Promise<OrgResult> {
  const access = await guard();
  if (!access.profile) return { ok: false, error: access.error };

  const parsed = positionDraftSchema.safeParse(draft);
  if (!parsed.success) {
    return { ok: false, error: firstIssue(parsed.error) };
  }

  if (parsed.data.is_acting && parsed.data.scope !== "organization") {
    return {
      ok: false,
      error: "Pelaksana tugas (Plt.) hanya berlaku untuk jabatan pimpinan.",
    };
  }

  const supabase = await createClient();
  const { error } = await supabase.from("positions").insert({
    code: parsed.data.code,
    title: parsed.data.title,
    scope: parsed.data.scope,
    is_leader: parsed.data.is_leader,
    is_acting: parsed.data.is_acting,
    default_role: parsed.data.default_role,
    sort_order: parsed.data.sort_order,
    is_active: parsed.data.is_active,
    parent_id: null,
    unit_id: null,
  });

  if (error) {
    console.error("createPosition failed", error.message);
    return {
      ok: false,
      error: mappedError(
        error,
        "position",
        "Jabatan gagal disimpan. Coba lagi.",
      ),
    };
  }

  revalidateOrg();
  return { ok: true };
}

export async function updatePosition(
  id: string,
  draft: PositionDraft,
): Promise<OrgResult> {
  const access = await guard();
  if (!access.profile) return { ok: false, error: access.error };

  if (!z.uuid().safeParse(id).success) {
    return { ok: false, error: "Jabatan tidak ditemukan." };
  }

  const parsed = positionDraftSchema.safeParse(draft);
  if (!parsed.success) {
    return { ok: false, error: firstIssue(parsed.error) };
  }

  if (parsed.data.is_acting && parsed.data.scope !== "organization") {
    return {
      ok: false,
      error: "Pelaksana tugas (Plt.) hanya berlaku untuk jabatan pimpinan.",
    };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("positions")
    .update({
      code: parsed.data.code,
      title: parsed.data.title,
      scope: parsed.data.scope,
      is_leader: parsed.data.is_leader,
      is_acting: parsed.data.is_acting,
      default_role: parsed.data.default_role,
      sort_order: parsed.data.sort_order,
      is_active: parsed.data.is_active,
    })
    .eq("id", id)
    .select("id")
    .maybeSingle();

  if (error) {
    console.error("updatePosition failed", error.message);
    return {
      ok: false,
      error: mappedError(
        error,
        "position",
        "Jabatan gagal diperbarui. Coba lagi.",
      ),
    };
  }

  if (!data) {
    return { ok: false, error: "Jabatan tidak ditemukan." };
  }

  revalidateOrg();
  return { ok: true };
}

export async function deletePosition(id: string): Promise<OrgResult> {
  const access = await guard();
  if (!access.profile) return { ok: false, error: access.error };

  const supabase = await createClient();
  const [memberships, profiles] = await Promise.all([
    supabase
      .from("org_memberships")
      .select("id", { count: "exact", head: true })
      .eq("position_id", id),
    supabase
      .from("profiles")
      .select("id", { count: "exact", head: true })
      .eq("position_id", id),
  ]);

  if (memberships.error || profiles.error) {
    console.error(
      "deletePosition precheck failed",
      memberships.error?.message ?? profiles.error?.message,
    );
    return { ok: false, error: "Jabatan tidak dapat diperiksa. Coba lagi." };
  }

  if ((memberships.count ?? 0) > 0) {
    return {
      ok: false,
      error:
        "Jabatan masih dipakai riwayat keanggotaan. Nonaktifkan jabatan ini.",
    };
  }

  if ((profiles.count ?? 0) > 0) {
    return {
      ok: false,
      error: "Jabatan masih dipakai profil pegawai. Nonaktifkan jabatan ini.",
    };
  }

  const { error } = await supabase.from("positions").delete().eq("id", id);

  if (error) {
    console.error("deletePosition failed", error.message);
    return {
      ok: false,
      error: mappedError(
        error,
        "position",
        "Jabatan masih dipakai data lain. Nonaktifkan jabatan ini.",
      ),
    };
  }

  revalidateOrg();
  return { ok: true };
}

// Keanggotaan ----------------------------------------------------------------

export async function saveMembership(
  draft: MembershipDraft,
  replaceCurrentLeader = false,
): Promise<MembershipSaveResult> {
  const access = await guard();
  if (!access.profile) return { ok: false, error: access.error };

  const parsed = membershipDraftSchema.safeParse(draft);
  if (!parsed.success) {
    return { ok: false, error: firstIssue(parsed.error) };
  }

  const supabase = await createClient();
  const { data: position, error: positionError } = await supabase
    .from("positions")
    .select("id, code, scope, is_leader, is_acting, default_role, is_active")
    .eq("id", parsed.data.position_id)
    .maybeSingle();

  if (positionError) {
    console.error("saveMembership position lookup failed", positionError.message);
    return { ok: false, error: "Jabatan tidak dapat diperiksa. Coba lagi." };
  }

  if (!position) {
    return { ok: false, error: "Jabatan tidak ditemukan." };
  }

  let unitId = parsed.data.unit_id;
  let teamId = parsed.data.team_id;

  if (position.scope === "organization") {
    unitId = null;
    teamId = null;
  } else if (position.scope === "unit") {
    if (!unitId) {
      return { ok: false, error: "Pilih unit untuk jabatan ini." };
    }
    teamId = null;
  } else {
    if (!teamId) {
      return { ok: false, error: "Pilih tim untuk jabatan ini." };
    }
    unitId = null;
  }

  const { data, error } = await supabase.rpc("save_org_membership", {
    p_user_id: parsed.data.user_id,
    p_unit_id: unitId as unknown as string,
    p_team_id: teamId as unknown as string,
    p_position_id: parsed.data.position_id,
    p_is_primary: parsed.data.is_primary,
    p_start_date: parsed.data.start_date,
    p_end_date: (parsed.data.end_date ?? null) as unknown as string,
    p_note: parsed.data.note,
    p_replace_current_leader: replaceCurrentLeader,
  });

  if (error) {
    console.error("saveMembership failed", error.message);
    return {
      ok: false,
      error: mappedError(
        error,
        "membership",
        "Keanggotaan gagal disimpan. Coba lagi.",
      ),
    };
  }

  const [personResult] = await Promise.all([
    supabase
      .from("profiles")
      .select("role")
      .eq("id", parsed.data.user_id)
      .maybeSingle(),
  ]);

  const currentRole = personResult.data?.role ?? null;
  const suggestedRole =
    position.default_role && position.default_role !== currentRole
      ? position.default_role
      : null;

  revalidateOrg();
  return { ok: true, id: data, suggestedRole };
}

export async function endMembership(
  membershipId: string,
  endDate: string,
): Promise<OrgResult> {
  const access = await guard();
  if (!access.profile) return { ok: false, error: access.error };

  const parsedId = z.uuid().safeParse(membershipId);
  const parsedDate = z.iso.date().safeParse(endDate);

  if (!parsedId.success) {
    return { ok: false, error: "Keanggotaan tidak ditemukan." };
  }

  if (!parsedDate.success) {
    return { ok: false, error: "Tanggal selesai tidak valid." };
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("end_org_membership", {
    p_membership_id: parsedId.data,
    p_end_date: parsedDate.data,
  });

  if (error) {
    console.error("endMembership failed", error.message);
    return {
      ok: false,
      error: mappedError(
        error,
        "membership",
        "Keanggotaan gagal diakhiri. Coba lagi.",
      ),
    };
  }

  revalidateOrg();
  return { ok: true };
}

export async function applyMembershipRoleSuggestion(
  userId: string,
  role: AppRole,
): Promise<OrgResult> {
  const access = await roleGuard();
  if (!access.profile) return { ok: false, error: access.error };

  if (!z.uuid().safeParse(userId).success) {
    return { ok: false, error: "Pengguna tidak ditemukan." };
  }

  if (userId === access.profile.id) {
    return { ok: false, error: "Peran Anda sendiri tidak dapat diubah." };
  }

  const parsedRole = z
    .enum([
      "kepala_kantor",
      "wakil_kepala",
      "kepala_bagian",
      "kepala_subbagian",
      "ketua_tim",
      "staf",
    ] as [AppRole, ...AppRole[]])
    .safeParse(role);

  if (!parsedRole.success) {
    return { ok: false, error: "Peran akses tidak valid." };
  }

  const admin = createAdminClient();
  const { data: roleRow, error: roleError } = await admin
    .from("roles")
    .select("id, base_role")
    .eq("base_role", parsedRole.data)
    .eq("is_system", true)
    .maybeSingle();

  if (roleError) {
    console.error("applyMembershipRoleSuggestion role lookup failed", roleError.message);
    return { ok: false, error: "Peran akses tidak dapat diperiksa. Coba lagi." };
  }

  if (!roleRow) {
    return { ok: false, error: "Peran akses sistem tidak ditemukan." };
  }

  const { data, error } = await admin
    .from("profiles")
    .update({ role: roleRow.base_role, role_id: roleRow.id })
    .eq("id", userId)
    .select("id")
    .maybeSingle();

  if (error) {
    console.error("applyMembershipRoleSuggestion failed", error.message);
    return {
      ok: false,
      error: "Peran pengguna gagal diubah. Coba lagi.",
    };
  }

  if (!data) {
    return { ok: false, error: "Pengguna tidak ditemukan." };
  }

  revalidateOrg();
  return { ok: true };
}

// Peran akses -----------------------------------------------------------------

export async function createRole(draft: RoleDraft): Promise<OrgResult> {
  const access = await roleGuard();
  if (!access.profile) return { ok: false, error: access.error };

  const parsed = roleDraftSchema.safeParse(draft);
  if (!parsed.success) {
    return { ok: false, error: firstIssue(parsed.error) };
  }

  const supabase = await createClient();
  const { error } = await supabase.from("roles").insert({
    name: parsed.data.name,
    description: parsed.data.description || null,
    base_role: parsed.data.base_role,
    sort_order: parsed.data.sort_order,
    is_system: false,
  });

  if (error) {
    console.error("createRole failed", error.message);
    return {
      ok: false,
      error: mappedError(error, "role", "Peran gagal disimpan. Coba lagi."),
    };
  }

  revalidateOrg();
  return { ok: true };
}

export async function updateRole(
  id: string,
  draft: RoleDraft,
): Promise<OrgResult> {
  const access = await roleGuard();
  if (!access.profile) return { ok: false, error: access.error };

  const parsed = roleDraftSchema.safeParse(draft);
  if (!parsed.success) {
    return { ok: false, error: firstIssue(parsed.error) };
  }

  const supabase = await createClient();
  const { data: existing, error: readError } = await supabase
    .from("roles")
    .select("id, name, base_role, is_system")
    .eq("id", id)
    .maybeSingle();

  if (readError) {
    console.error("updateRole read failed", readError.message);
    return { ok: false, error: "Peran tidak dapat diperiksa. Coba lagi." };
  }

  if (!existing) {
    return { ok: false, error: "Peran tidak ditemukan." };
  }

  if (
    existing.is_system &&
    (parsed.data.name !== existing.name ||
      parsed.data.base_role !== existing.base_role)
  ) {
    return {
      ok: false,
      error: "Nama dan level akses peran sistem tidak dapat diubah.",
    };
  }

  const { data, error } = await supabase
    .from("roles")
    .update({
      name: parsed.data.name,
      description: parsed.data.description || null,
      base_role: parsed.data.base_role,
      sort_order: parsed.data.sort_order,
    })
    .eq("id", id)
    .select("id")
    .maybeSingle();

  if (error) {
    console.error("updateRole failed", error.message);
    return {
      ok: false,
      error: mappedError(error, "role", "Peran gagal diperbarui. Coba lagi."),
    };
  }

  if (!data) {
    return { ok: false, error: "Peran tidak ditemukan." };
  }

  revalidateOrg();
  return { ok: true };
}

export async function deleteRole(id: string): Promise<OrgResult> {
  const access = await roleGuard();
  if (!access.profile) return { ok: false, error: access.error };

  const supabase = await createClient();
  const { data: existing, error: readError } = await supabase
    .from("roles")
    .select("id, name, is_system")
    .eq("id", id)
    .maybeSingle();

  if (readError) {
    console.error("deleteRole read failed", readError.message);
    return { ok: false, error: "Peran tidak dapat diperiksa. Coba lagi." };
  }

  if (!existing) {
    return { ok: false, error: "Peran tidak ditemukan." };
  }

  if (existing.is_system) {
    return { ok: false, error: "Peran sistem tidak dapat dihapus." };
  }

  const { count, error: usageError } = await supabase
    .from("profiles")
    .select("id", { count: "exact", head: true })
    .eq("role_id", id);

  if (usageError) {
    console.error("deleteRole precheck failed", usageError.message);
    return { ok: false, error: "Peran tidak dapat diperiksa. Coba lagi." };
  }

  if ((count ?? 0) > 0) {
    return {
      ok: false,
      error: `Peran masih dipakai oleh ${count} pengguna.`,
    };
  }

  const { error } = await supabase.from("roles").delete().eq("id", id);

  if (error) {
    console.error("deleteRole failed", error.message);
    return {
      ok: false,
      error: mappedError(error, "role", "Peran gagal dihapus. Coba lagi."),
    };
  }

  revalidateOrg();
  return { ok: true };
}
