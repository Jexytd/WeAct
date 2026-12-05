"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

type ActionResult = { ok: true } | { ok: false; error: string };

const viewerSchema = z.object({
  userId: z.uuid("Pengguna tidak valid."),
  scopeUnitId: z.uuid("Unit tidak valid.").nullable(),
});

async function requireAdmin() {
  const profile = await requireProfile();

  if (profile.role !== "kepala_kantor") {
    return null;
  }

  return profile;
}

export async function addAuditViewer(input: {
  userId: string;
  scopeUnitId: string | null;
}): Promise<ActionResult> {
  const profile = await requireAdmin();
  if (!profile) {
    return { ok: false, error: "Anda tidak memiliki akses." };
  }

  const parsed = viewerSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: "Data auditor tidak valid." };
  }

  const supabase = await createClient();
  const { error } = await supabase.from("audit_viewers").insert({
    user_id: parsed.data.userId,
    scope_unit_id: parsed.data.scopeUnitId,
    created_by: profile.id,
  });

  if (error) {
    console.error("addAuditViewer: failed", error.message);
    return {
      ok: false,
      error:
        error.code === "23505"
          ? "Pengguna sudah menjadi auditor untuk cakupan ini."
          : "Auditor belum dapat ditambahkan. Coba lagi.",
    };
  }

  revalidatePath("/admin/audit");
  return { ok: true };
}

export async function removeAuditViewer(input: {
  userId: string;
  scopeUnitId: string | null;
}): Promise<ActionResult> {
  const profile = await requireAdmin();
  if (!profile) {
    return { ok: false, error: "Anda tidak memiliki akses." };
  }

  const parsed = viewerSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: "Data auditor tidak valid." };
  }

  const supabase = await createClient();
  let query = supabase
    .from("audit_viewers")
    .delete()
    .eq("user_id", parsed.data.userId);

  query = parsed.data.scopeUnitId
    ? query.eq("scope_unit_id", parsed.data.scopeUnitId)
    : query.is("scope_unit_id", null);

  const { error } = await query;

  if (error) {
    console.error("removeAuditViewer: failed", error.message);
    return {
      ok: false,
      error: "Auditor belum dapat dihapus. Coba lagi.",
    };
  }

  revalidatePath("/admin/audit");
  return { ok: true };
}
