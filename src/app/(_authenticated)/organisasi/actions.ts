"use server";

import { revalidatePath } from "next/cache";
import { requireProfile } from "@/lib/auth";
import {
  positionDraftSchema,
  unitDraftSchema,
  type OrgResult,
  type PositionDraft,
  type UnitDraft,
} from "@/lib/org";
import {
  canManageOrg,
  canManageUsers,
  roleDraftSchema,
  type RoleDraft,
} from "@/lib/roles";
import { createClient } from "@/lib/supabase/server";

type SupabaseError = { code?: string; message: string };

function firstIssue(error: { issues: { message: string }[] }) {
  return error.issues[0]?.message ?? "Data yang dikirim tidak valid.";
}

function mappedError(
  error: SupabaseError,
  context: "unit" | "position" | "role",
  fallback: string,
) {
  if (error.code === "23505") {
    if (context === "unit") {
      return "Nama unit sudah dipakai pada induk yang sama.";
    }
    if (context === "role") {
      return "Nama peran sudah dipakai.";
    }
    return "Data jabatan sudah ada.";
  }

  if (error.code === "23503") {
    return context === "role"
      ? "Peran masih dipakai oleh pengguna."
      : "Data masih dipakai oleh bagian lain.";
  }

  const known = [
    "Unit tidak boleh menjadi induk dirinya sendiri.",
    "Induk unit tidak boleh berasal dari turunan unit ini.",
    "Jabatan tidak boleh menjadi atasan dirinya sendiri.",
    "Atasan jabatan tidak boleh berasal dari bawahan jabatan ini.",
    "Peran sistem tidak dapat dihapus.",
    "Nama dan level akses peran sistem tidak dapat diubah.",
    "Peran buatan tidak dapat dijadikan peran sistem.",
    "Peran akses tidak ditemukan.",
    "Minimal satu Kepala Kantor aktif harus tetap ada.",
  ].find((message) => error.message.includes(message));

  return known ?? fallback;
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

async function hasAncestor(
  table: "units" | "positions",
  parentId: string | null,
  candidateId: string,
) {
  if (!parentId) return false;
  if (parentId === candidateId) return true;

  const supabase = await createClient();
  const { data, error } = await supabase
    .from(table)
    .select("id, parent_id");

  if (error) {
    console.error(`hasAncestor(${table}): failed to read tree`, error.message);
    // Let the database trigger make the final call.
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

export async function createUnit(draft: UnitDraft): Promise<OrgResult> {
  const access = await guard();
  if (!access.profile) return { ok: false, error: access.error };

  const parsed = unitDraftSchema.safeParse(draft);
  if (!parsed.success) {
    return { ok: false, error: firstIssue(parsed.error) };
  }

  const supabase = await createClient();
  const { error } = await supabase.from("units").insert({
    name: parsed.data.name,
    short_name: parsed.data.short_name || null,
    parent_id: parsed.data.parent_id,
    sort_order: parsed.data.sort_order,
  });

  if (error) {
    console.error("createUnit failed", error.message);
    return {
      ok: false,
      error: mappedError(error, "unit", "Unit gagal disimpan. Coba lagi."),
    };
  }

  revalidatePath("/organisasi");
  return { ok: true };
}

export async function updateUnit(
  id: string,
  draft: UnitDraft,
): Promise<OrgResult> {
  const access = await guard();
  if (!access.profile) return { ok: false, error: access.error };

  const parsed = unitDraftSchema.safeParse(draft);
  if (!parsed.success) {
    return { ok: false, error: firstIssue(parsed.error) };
  }

  if (
    await hasAncestor("units", parsed.data.parent_id, id)
  ) {
    return {
      ok: false,
      error: "Induk unit tidak boleh berasal dari turunan unit ini.",
    };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("units")
    .update({
      name: parsed.data.name,
      short_name: parsed.data.short_name || null,
      parent_id: parsed.data.parent_id,
      sort_order: parsed.data.sort_order,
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

  revalidatePath("/organisasi");
  return { ok: true };
}

export async function deleteUnit(id: string): Promise<OrgResult> {
  const access = await guard();
  if (!access.profile) return { ok: false, error: access.error };

  const supabase = await createClient();

  const [children, tasks, people, positions] = await Promise.all([
    supabase
      .from("units")
      .select("id", { count: "exact", head: true })
      .eq("parent_id", id),
    supabase
      .from("tasks")
      .select("id", { count: "exact", head: true })
      .eq("unit_id", id),
    supabase
      .from("profiles")
      .select("id", { count: "exact", head: true })
      .eq("unit_id", id),
    supabase
      .from("positions")
      .select("id", { count: "exact", head: true })
      .eq("unit_id", id),
  ]);

  if (children.error || tasks.error || people.error || positions.error) {
    console.error(
      "deleteUnit precheck failed",
      children.error?.message ??
        tasks.error?.message ??
        people.error?.message ??
        positions.error?.message,
    );
    return {
      ok: false,
      error: "Unit tidak dapat diperiksa. Coba lagi.",
    };
  }

  if ((children.count ?? 0) > 0) {
    return { ok: false, error: "Unit masih memiliki sub-unit." };
  }
  if ((tasks.count ?? 0) > 0) {
    return { ok: false, error: "Unit masih dipakai oleh tugas." };
  }
  if ((people.count ?? 0) > 0) {
    return { ok: false, error: "Unit masih dipakai oleh pegawai." };
  }
  if ((positions.count ?? 0) > 0) {
    return { ok: false, error: "Unit masih dipakai oleh jabatan." };
  }

  const { error } = await supabase.from("units").delete().eq("id", id);

  if (error) {
    console.error("deleteUnit failed", error.message);
    return {
      ok: false,
      error: mappedError(error, "unit", "Unit gagal dihapus. Coba lagi."),
    };
  }

  revalidatePath("/organisasi");
  return { ok: true };
}

export async function createPosition(
  draft: PositionDraft,
): Promise<OrgResult> {
  const access = await guard();
  if (!access.profile) return { ok: false, error: access.error };

  const parsed = positionDraftSchema.safeParse(draft);
  if (!parsed.success) {
    return { ok: false, error: firstIssue(parsed.error) };
  }

  const supabase = await createClient();
  const { error } = await supabase.from("positions").insert({
    title: parsed.data.title,
    unit_id: parsed.data.unit_id,
    parent_id: parsed.data.parent_id,
    sort_order: parsed.data.sort_order,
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

  revalidatePath("/organisasi");
  return { ok: true };
}

export async function updatePosition(
  id: string,
  draft: PositionDraft,
): Promise<OrgResult> {
  const access = await guard();
  if (!access.profile) return { ok: false, error: access.error };

  const parsed = positionDraftSchema.safeParse(draft);
  if (!parsed.success) {
    return { ok: false, error: firstIssue(parsed.error) };
  }

  if (await hasAncestor("positions", parsed.data.parent_id, id)) {
    return {
      ok: false,
      error: "Atasan jabatan tidak boleh berasal dari bawahan jabatan ini.",
    };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("positions")
    .update({
      title: parsed.data.title,
      unit_id: parsed.data.unit_id,
      parent_id: parsed.data.parent_id,
      sort_order: parsed.data.sort_order,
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

  revalidatePath("/organisasi");
  return { ok: true };
}

export async function deletePosition(id: string): Promise<OrgResult> {
  const access = await guard();
  if (!access.profile) return { ok: false, error: access.error };

  const supabase = await createClient();

  const [children, people] = await Promise.all([
    supabase
      .from("positions")
      .select("id", { count: "exact", head: true })
      .eq("parent_id", id),
    supabase
      .from("profiles")
      .select("id", { count: "exact", head: true })
      .eq("position_id", id),
  ]);

  if (children.error || people.error) {
    console.error(
      "deletePosition precheck failed",
      children.error?.message ?? people.error?.message,
    );
    return {
      ok: false,
      error: "Jabatan tidak dapat diperiksa. Coba lagi.",
    };
  }

  if ((children.count ?? 0) > 0) {
    return { ok: false, error: "Jabatan masih memiliki bawahan." };
  }
  if ((people.count ?? 0) > 0) {
    return { ok: false, error: "Jabatan masih dipegang pegawai." };
  }

  const { error } = await supabase.from("positions").delete().eq("id", id);

  if (error) {
    console.error("deletePosition failed", error.message);
    return {
      ok: false,
      error: mappedError(
        error,
        "position",
        "Jabatan gagal dihapus. Coba lagi.",
      ),
    };
  }

  revalidatePath("/organisasi");
  return { ok: true };
}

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

  revalidatePath("/organisasi");
  revalidatePath("/pengguna");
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

  revalidatePath("/organisasi");
  revalidatePath("/pengguna");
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

  revalidatePath("/organisasi");
  revalidatePath("/pengguna");
  return { ok: true };
}
