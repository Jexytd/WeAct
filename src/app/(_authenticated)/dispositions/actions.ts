"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireProfile } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import {
  LETTERS_BUCKET,
  SIGNED_URL_TTL,
  completionNoteSchema,
  dispositionDraftSchema,
  instructionDraftSchema,
  letterRegistrarAssignmentSchema,
  prepareLetterUploadSchema,
  registerLetterSchema,
  reopenNoteSchema,
  resolveLetterMime,
  uuidSchema,
  type PrepareLetterUploadInput,
} from "@/lib/dispositions";
import {
  letterStoragePath,
  validLetterStoragePath,
} from "@/lib/letter-storage";

type DbError = { code?: string; message: string; details?: string } | null;

type ActionResult = { ok: true } | { ok: false; error: string };

function describeDispositionError(error: DbError, fallback: string) {
  if (!error) return fallback;

  if (error.code === "42501" || /row-level security/i.test(error.message)) {
    return "Anda tidak berwenang melakukan tindakan ini.";
  }

  if (error.code === "23505") {
    return "Data ini sudah ada.";
  }

  if (error.code === "P0001" || /^[A-Z][^:]*[.!]$/.test(error.message)) {
    return error.message;
  }

  return fallback;
}

function revalidateDispositions(letterId?: string) {
  revalidatePath("/dispositions");
  revalidatePath("/tugas");

  if (letterId) revalidatePath(`/dispositions/letters/${letterId}`);

  revalidatePath("/", "layout");
}

async function removeLetterObjects(paths: string[]) {
  const unique = [...new Set(paths.filter(Boolean))];
  if (unique.length === 0) return;

  try {
    const admin = createAdminClient();
    const { error } = await admin.storage.from(LETTERS_BUCKET).remove(unique);

    if (error) {
      console.error("removeLetterObjects: failed", error.message);
    }
  } catch (error) {
    console.error(
      "removeLetterObjects: failed",
      error instanceof Error ? error.message : error,
    );
  }
}

async function removeLetterPrefix(unitId: string, letterId: string) {
  try {
    const admin = createAdminClient();
    const prefix = `${unitId}/${letterId}`;
    const { data, error } = await admin.storage
      .from(LETTERS_BUCKET)
      .list(prefix, { limit: 1000 });

    if (error) {
      console.error("removeLetterPrefix: failed", error.message);
      return;
    }

    const paths = (data ?? [])
      .filter((item) => item.id !== null)
      .map((item) => `${prefix}/${item.name}`);

    await removeLetterObjects(paths);
  } catch (error) {
    console.error(
      "removeLetterPrefix: failed",
      error instanceof Error ? error.message : error,
    );
  }
}

// ---------------------------------------------------------------------------
// Unggah berkas surat
// ---------------------------------------------------------------------------

export type PreparedLetterUpload = {
  unit_id: string;
  letter_id: string;
  path: string;
  signed_url: string;
  token: string;
};

export async function prepareLetterUpload(
  input: PrepareLetterUploadInput,
): Promise<
  { ok: true; upload: PreparedLetterUpload } | { ok: false; error: string }
> {
  const parsed = prepareLetterUploadSchema.safeParse(input);

  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Berkas tidak valid.",
    };
  }

  const profile = await requireProfile();
  const supabase = await createClient();
  const isAdmin = profile.role === "kepala_kantor";

  if (!isAdmin) {
    const { data: registrar, error: registrarError } = await supabase
      .from("letter_registrars")
      .select("unit_id")
      .eq("unit_id", parsed.data.unit_id)
      .eq("profile_id", profile.id)
      .maybeSingle();

    if (registrarError) {
      console.error("prepareLetterUpload: registrar", registrarError.message);
      return { ok: false, error: "Akses registrar belum dapat diperiksa." };
    }

    if (!registrar) {
      return {
        ok: false,
        error: "Anda bukan registrar untuk unit tujuan ini.",
      };
    }
  }

  const letterId = parsed.data.letter_id ?? crypto.randomUUID();

  const admin = createAdminClient();
  const { data: existing } = await admin
    .from("incoming_letters")
    .select("id")
    .eq("id", letterId)
    .maybeSingle();

  if (existing) {
    return { ok: false, error: "Surat ini sudah tercatat." };
  }

  const path = letterStoragePath(
    parsed.data.unit_id,
    letterId,
    parsed.data.file_name,
  );

  const { data: signed, error } = await admin.storage
    .from(LETTERS_BUCKET)
    .createSignedUploadUrl(path);

  if (error || !signed) {
    console.error("prepareLetterUpload: sign", error?.message);
    return {
      ok: false,
      error: "Unggahan belum dapat disiapkan. Coba lagi.",
    };
  }

  return {
    ok: true,
    upload: {
      unit_id: parsed.data.unit_id,
      letter_id: letterId,
      path,
      signed_url: signed.signedUrl,
      token: signed.token,
    },
  };
}

export type RegisterLetterResult =
  | { ok: true; letter_id: string; agenda_number: string }
  | {
      ok: false;
      error: string;
      code?: "duplicate";
      prior_agenda?: string;
    };

export async function registerLetter(
  input: z.input<typeof registerLetterSchema>,
): Promise<RegisterLetterResult> {
  const parsed = registerLetterSchema.safeParse(input);

  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Surat tidak valid.",
    };
  }

  const profile = await requireProfile();
  const supabase = await createClient();
  const isAdmin = profile.role === "kepala_kantor";

  if (!isAdmin) {
    const { data: registrar, error: registrarError } = await supabase
      .from("letter_registrars")
      .select("unit_id")
      .eq("unit_id", parsed.data.destination_unit_id)
      .eq("profile_id", profile.id)
      .maybeSingle();

    if (registrarError) {
      console.error("registerLetter: registrar", registrarError.message);
      return { ok: false, error: "Akses registrar belum dapat diperiksa." };
    }

    if (!registrar) {
      return {
        ok: false,
        error: "Hanya registrar unit tujuan yang dapat mencatat surat.",
      };
    }
  }

  // Pastikan setiap berkas benar-benar ada di bucket dan metadatanya cocok.
  const admin = createAdminClient();
  const paths = parsed.data.files.map((file) => file.path);

  for (const file of parsed.data.files) {
    if (
      !validLetterStoragePath(
        file.path,
        parsed.data.destination_unit_id,
        parsed.data.letter_id,
      )
    ) {
      await removeLetterObjects(paths);
      return { ok: false, error: "Lokasi berkas surat tidak valid." };
    }

    const canonicalMime = resolveLetterMime({
      name: file.file_name,
      type: file.mime_type,
    });

    if (!canonicalMime || canonicalMime !== file.mime_type) {
      await removeLetterObjects(paths);
      return { ok: false, error: "Jenis berkas surat tidak didukung." };
    }

    const { data: info, error: infoError } = await admin.storage
      .from(LETTERS_BUCKET)
      .info(file.path);

    if (infoError || !info) {
      console.error("registerLetter: inspect", infoError?.message);
      await removeLetterObjects(paths);
      return {
        ok: false,
        error: "Berkas belum selesai diunggah. Coba lagi.",
      };
    }

    const size = Number(info.size ?? 0);

    if (!Number.isFinite(size) || size <= 0) {
      await removeLetterObjects(paths);
      return { ok: false, error: "Berkas kosong tidak dapat disimpan." };
    }

    if (size !== file.size) {
      await removeLetterObjects(paths);
      return {
        ok: false,
        error: "Ukuran berkas tidak cocok. Unggah ulang berkas.",
      };
    }
  }

  const { data, error } = await supabase.rpc("register_letter", {
    p_letter_id: parsed.data.letter_id,
    p_letter_number: parsed.data.letter_number,
    p_letter_date: parsed.data.letter_date,
    p_received_date: parsed.data.received_date,
    p_sender: parsed.data.sender,
    p_subject: parsed.data.subject,
    // Tipe hasil generate menandai argumen uuid/text sebagai non-null;
    // RPC sendiri menerima null untuk ringkasan kosong.
    p_summary: parsed.data.summary ?? "",
    p_classification: parsed.data.classification,
    p_destination_unit_id: parsed.data.destination_unit_id,
    p_first_addressee_id: parsed.data.first_addressee_id,
    p_files: parsed.data.files,
    p_confirm_duplicate: parsed.data.confirm_duplicate,
  });

  if (error) {
    const duplicate = /^DUPLICATE_LETTER:(.+)$/.exec(error.message);

    if (duplicate) {
      return {
        ok: false,
        code: "duplicate",
        error:
          "Nomor surat dan pengirim ini sudah pernah dicatat. Periksa agenda sebelumnya.",
        prior_agenda: duplicate[1],
      };
    }

    console.error("registerLetter: rpc", error.message);
    await removeLetterObjects(paths);

    return {
      ok: false,
      error: describeDispositionError(
        error,
        "Surat gagal dicatat. Coba lagi.",
      ),
    };
  }

  if (!data) {
    await removeLetterObjects(paths);
    return { ok: false, error: "Surat gagal dicatat. Coba lagi." };
  }

  revalidateDispositions(data.id);

  return {
    ok: true,
    letter_id: data.id,
    agenda_number: data.agenda_number,
  };
}

export async function discardLetterUpload(
  unitId: string,
  letterId: string,
): Promise<ActionResult> {
  if (!uuidSchema.safeParse(unitId).success || !uuidSchema.safeParse(letterId).success) {
    return { ok: false, error: "Data yang dikirim tidak valid." };
  }

  const profile = await requireProfile();
  const supabase = await createClient();
  const isAdmin = profile.role === "kepala_kantor";

  if (!isAdmin) {
    const { data: registrar } = await supabase
      .from("letter_registrars")
      .select("unit_id")
      .eq("unit_id", unitId)
      .eq("profile_id", profile.id)
      .maybeSingle();

    if (!registrar) {
      return { ok: false, error: "Anda tidak berwenang membatalkan unggahan ini." };
    }
  }

  const admin = createAdminClient();
  const { data: existing } = await admin
    .from("incoming_letters")
    .select("id")
    .eq("id", letterId)
    .maybeSingle();

  if (existing) {
    return { ok: false, error: "Surat sudah tercatat dan tidak dapat dibatalkan." };
  }

  await removeLetterPrefix(unitId, letterId);
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Tindakan disposisi
// ---------------------------------------------------------------------------

export async function createDisposition(
  input: z.input<typeof dispositionDraftSchema>,
): Promise<
  { ok: true; disposition_id: string } | { ok: false; error: string }
> {
  const parsed = dispositionDraftSchema.safeParse(input);

  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Disposisi tidak valid.",
    };
  }

  await requireProfile();
  const supabase = await createClient();

  const { data, error } = await supabase.rpc("create_disposition", {
    p_letter: parsed.data.letter_id,
    // Posisi akar mengirim null; posisi turunan mengirim baris penerima milik
    // pengguna. Tipe generate menandainya non-null.
    p_parent_recipient: parsed.data.parent_recipient_id as string,
    p_note: parsed.data.note,
    p_due_date: parsed.data.due_date,
    p_instruction_ids: parsed.data.instruction_ids,
    p_recipient_ids: parsed.data.recipient_ids,
  });

  if (error || !data) {
    if (error) {
      console.error("createDisposition: rpc", error.message);
    }
    return {
      ok: false,
      error: describeDispositionError(
        error,
        "Disposisi gagal dibuat. Coba lagi.",
      ),
    };
  }

  revalidateDispositions(parsed.data.letter_id);

  return { ok: true, disposition_id: data };
}

export async function markDispositionRead(
  recipientId: string,
): Promise<ActionResult> {
  if (!uuidSchema.safeParse(recipientId).success) {
    return { ok: false, error: "Data yang dikirim tidak valid." };
  }

  await requireProfile();
  const supabase = await createClient();

  const { error } = await supabase.rpc("mark_read", {
    p_recipient: recipientId,
  });

  if (error) {
    console.error("markDispositionRead: rpc", error.message);
    return {
      ok: false,
      error: describeDispositionError(
        error,
        "Status baca gagal disimpan.",
      ),
    };
  }

  revalidateDispositions();

  return { ok: true };
}

export async function convertDispositionToTask(
  recipientId: string,
): Promise<{ ok: true; task_id: string } | { ok: false; error: string }> {
  if (!uuidSchema.safeParse(recipientId).success) {
    return { ok: false, error: "Data yang dikirim tidak valid." };
  }

  await requireProfile();
  const supabase = await createClient();

  const { data, error } = await supabase.rpc("convert_to_task", {
    p_recipient: recipientId,
  });

  if (error || !data) {
    if (error) {
      console.error("convertDispositionToTask: rpc", error.message);
    }
    return {
      ok: false,
      error: describeDispositionError(
        error,
        "Tugas gagal dibuat dari disposisi ini.",
      ),
    };
  }

  revalidateDispositions();
  revalidatePath(`/tugas/${data}`);

  return { ok: true, task_id: data };
}

export async function completeDispositionRecipient(
  recipientId: string,
  note: string,
): Promise<ActionResult> {
  if (!uuidSchema.safeParse(recipientId).success) {
    return { ok: false, error: "Data yang dikirim tidak valid." };
  }

  const parsedNote = completionNoteSchema.safeParse(note);

  if (!parsedNote.success) {
    return {
      ok: false,
      error:
        parsedNote.error.issues[0]?.message ??
        "Catatan penyelesaian wajib diisi.",
    };
  }

  await requireProfile();
  const supabase = await createClient();

  const { error } = await supabase.rpc("complete_recipient", {
    p_recipient: recipientId,
    p_note: parsedNote.data,
  });

  if (error) {
    console.error("completeDispositionRecipient: rpc", error.message);
    return {
      ok: false,
      error: describeDispositionError(
        error,
        "Disposisi gagal diselesaikan. Coba lagi.",
      ),
    };
  }

  revalidateDispositions();
  return { ok: true };
}

export async function reopenDisposition(
  dispositionId: string,
  note: string,
): Promise<ActionResult> {
  if (!uuidSchema.safeParse(dispositionId).success) {
    return { ok: false, error: "Data yang dikirim tidak valid." };
  }

  const parsedNote = reopenNoteSchema.safeParse(note);

  if (!parsedNote.success) {
    return {
      ok: false,
      error:
        parsedNote.error.issues[0]?.message ??
        "Alasan membuka kembali wajib diisi.",
    };
  }

  await requireProfile();
  const supabase = await createClient();

  const { error } = await supabase.rpc("reopen_disposition", {
    p_disposition: dispositionId,
    p_note: parsedNote.data,
  });

  if (error) {
    console.error("reopenDisposition: rpc", error.message);
    return {
      ok: false,
      error: describeDispositionError(
        error,
        "Disposisi gagal dibuka kembali. Coba lagi.",
      ),
    };
  }

  revalidateDispositions();
  return { ok: true };
}

export async function archiveLetter(letterId: string): Promise<ActionResult> {
  if (!uuidSchema.safeParse(letterId).success) {
    return { ok: false, error: "Data yang dikirim tidak valid." };
  }

  await requireProfile();
  const supabase = await createClient();

  const { error } = await supabase.rpc("archive_letter", {
    p_letter: letterId,
  });

  if (error) {
    console.error("archiveLetter: rpc", error.message);
    return {
      ok: false,
      error: describeDispositionError(
        error,
        "Surat gagal diarsipkan. Coba lagi.",
      ),
    };
  }

  revalidateDispositions(letterId);
  return { ok: true };
}

export async function createLetterFileUrl(
  fileId: string,
  options?: { download?: boolean },
): Promise<{ ok: true; url: string } | { ok: false; error: string }> {
  if (!uuidSchema.safeParse(fileId).success) {
    return { ok: false, error: "Data yang dikirim tidak valid." };
  }

  await requireProfile();
  const supabase = await createClient();

  const { data: file, error: fileError } = await supabase
    .from("incoming_letter_files")
    .select("file_path, file_name, letter_id")
    .eq("id", fileId)
    .maybeSingle();

  if (fileError) {
    console.error("createLetterFileUrl: file", fileError.message);
    return { ok: false, error: "Berkas belum dapat dibaca. Coba lagi." };
  }

  if (!file) {
    return { ok: false, error: "Berkas tidak ditemukan atau tidak dapat diakses." };
  }

  const { data: allowed, error: allowedError } = await supabase.rpc(
    "can_view_letter_secrets",
    { p_letter: file.letter_id },
  );

  if (allowedError || !allowed) {
    return { ok: false, error: "Anda tidak berwenang mengunduh berkas ini." };
  }

  const { data: signed, error } = await supabase.storage
    .from(LETTERS_BUCKET)
    .createSignedUrl(
      file.file_path,
      SIGNED_URL_TTL,
      options?.download ? { download: file.file_name } : undefined,
    );

  if (error || !signed) {
    console.error("createLetterFileUrl: sign", error?.message);
    return { ok: false, error: "Tautan berkas gagal dibuat. Coba lagi." };
  }

  return { ok: true, url: signed.signedUrl };
}

// ---------------------------------------------------------------------------
// Pengaturan admin
// ---------------------------------------------------------------------------

function requireAdmin(profile: { role: string }) {
  if (profile.role !== "kepala_kantor") {
    return { ok: false as const, error: "Hanya Kepala Kantor yang dapat mengubah pengaturan ini." };
  }
  return { ok: true as const };
}

export async function assignLetterRegistrar(
  input: z.input<typeof letterRegistrarAssignmentSchema>,
): Promise<ActionResult> {
  const parsed = letterRegistrarAssignmentSchema.safeParse(input);

  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Data yang dikirim tidak valid.",
    };
  }

  const profile = await requireProfile();
  const guard = requireAdmin(profile);
  if (!guard.ok) return guard;

  const supabase = await createClient();

  const { error } = await supabase.from("letter_registrars").insert({
    unit_id: parsed.data.unit_id,
    profile_id: parsed.data.profile_id,
    created_by: profile.id,
  });

  if (error) {
    console.error("assignLetterRegistrar: insert", error.message);
    return {
      ok: false,
      error:
        error.code === "23505"
          ? "Pengguna ini sudah menjadi registrar unit tersebut."
          : describeDispositionError(
              error,
              "Registrar gagal ditambahkan. Coba lagi.",
            ),
    };
  }

  revalidatePath("/admin/letter-registrars");
  revalidateDispositions();
  return { ok: true };
}

export async function removeLetterRegistrar(
  input: z.input<typeof letterRegistrarAssignmentSchema>,
): Promise<ActionResult> {
  const parsed = letterRegistrarAssignmentSchema.safeParse(input);

  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Data yang dikirim tidak valid.",
    };
  }

  const profile = await requireProfile();
  const guard = requireAdmin(profile);
  if (!guard.ok) return guard;

  const supabase = await createClient();

  const { error } = await supabase
    .from("letter_registrars")
    .delete()
    .eq("unit_id", parsed.data.unit_id)
    .eq("profile_id", parsed.data.profile_id);

  if (error) {
    console.error("removeLetterRegistrar: delete", error.message);
    return {
      ok: false,
      error: describeDispositionError(
        error,
        "Registrar gagal dihapus. Coba lagi.",
      ),
    };
  }

  revalidatePath("/admin/letter-registrars");
  revalidateDispositions();
  return { ok: true };
}

export async function saveDispositionInstruction(
  input: z.input<typeof instructionDraftSchema>,
): Promise<
  { ok: true; instruction_id: string } | { ok: false; error: string }
> {
  const parsed = instructionDraftSchema.safeParse(input);

  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Instruksi tidak valid.",
    };
  }

  const profile = await requireProfile();
  const guard = requireAdmin(profile);
  if (!guard.ok) return { ok: false, error: guard.error };

  const supabase = await createClient();

  if (parsed.data.id) {
    const { error } = await supabase
      .from("disposition_instructions")
      .update({
        name: parsed.data.name,
        sort_order: parsed.data.sort_order,
        is_active: parsed.data.is_active,
      })
      .eq("id", parsed.data.id);

    if (error) {
      console.error("saveDispositionInstruction: update", error.message);
      return {
        ok: false,
        error:
          error.code === "23505"
            ? "Nama instruksi sudah dipakai."
            : describeDispositionError(
                error,
                "Instruksi gagal disimpan. Coba lagi.",
              ),
      };
    }

    revalidatePath("/admin/disposition-instructions");
    revalidateDispositions();
    return { ok: true, instruction_id: parsed.data.id };
  }

  const { data, error } = await supabase
    .from("disposition_instructions")
    .insert({
      name: parsed.data.name,
      sort_order: parsed.data.sort_order,
      is_active: parsed.data.is_active,
    })
    .select("id")
    .single();

  if (error || !data) {
    console.error("saveDispositionInstruction: insert", error?.message);
    return {
      ok: false,
      error:
        error?.code === "23505"
          ? "Nama instruksi sudah dipakai."
          : describeDispositionError(
              error,
              "Instruksi gagal disimpan. Coba lagi.",
            ),
    };
  }

  revalidatePath("/admin/disposition-instructions");
  revalidateDispositions();
  return { ok: true, instruction_id: data.id };
}

export async function deleteDispositionInstruction(
  instructionId: string,
): Promise<ActionResult> {
  if (!uuidSchema.safeParse(instructionId).success) {
    return { ok: false, error: "Data yang dikirim tidak valid." };
  }

  const profile = await requireProfile();
  const guard = requireAdmin(profile);
  if (!guard.ok) return guard;

  const supabase = await createClient();

  const { count, error: usageError } = await supabase
    .from("disposition_instruction_links")
    .select("disposition_id", { count: "exact", head: true })
    .eq("instruction_id", instructionId);

  if (usageError) {
    console.error("deleteDispositionInstruction: usage", usageError.message);
    return {
      ok: false,
      error: "Instruksi gagal dihapus. Coba lagi.",
    };
  }

  if ((count ?? 0) > 0) {
    return {
      ok: false,
      error:
        "Instruksi sudah dipakai pada disposisi. Nonaktifkan saja agar tidak dapat dipilih lagi.",
    };
  }

  const { error } = await supabase
    .from("disposition_instructions")
    .delete()
    .eq("id", instructionId);

  if (error) {
    console.error("deleteDispositionInstruction: delete", error.message);
    return {
      ok: false,
      error:
        error.code === "23503"
          ? "Instruksi sudah dipakai pada disposisi. Nonaktifkan saja."
          : describeDispositionError(
              error,
              "Instruksi gagal dihapus. Coba lagi.",
            ),
    };
  }

  revalidatePath("/admin/disposition-instructions");
  revalidateDispositions();
  return { ok: true };
}
