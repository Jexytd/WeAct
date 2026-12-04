"use server";

import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireProfile } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import type { Database } from "@/lib/database.types";
import {
  DOCUMENTS_BUCKET,
  MAX_DOCUMENT_SIZE,
  canManageDocument,
  canUploadToUnit,
  createFolderSchema,
  documentStoragePath,
  documentTitleSchema,
  finalizeUploadSchema,
  prepareUploadSchema,
  resolveDocumentMime,
  type DocumentDetail,
  type DocumentSearchItem,
  type PrepareUploadInput,
  type FinalizeUploadInput,
  type UploadableFolder,
} from "@/lib/documents";
import {
  getDocumentDetail,
  getDocumentDownloadUrl,
  getUploadableFolders,
  searchDocuments,
} from "@/lib/documents.server";
import { TASK_ATTACHMENT_BUCKET } from "@/lib/task-comments";

type Client = SupabaseClient<Database>;

type ActionResult = { ok: true } | { ok: false; error: string };

const uuid = z.uuid("Data yang dikirim tidak valid.");

function describeError(error: { code?: string; message: string } | null, fallback: string) {
  if (!error) return fallback;

  if (
    error.code === "42501" ||
    error.message.includes("row-level security")
  ) {
    return "Anda tidak berwenang melakukan tindakan ini.";
  }

  if (error.code === "23505") {
    return "Data dengan nama yang sama sudah ada.";
  }

  return fallback;
}

function documentPathPrefix(unitId: string, documentId: string) {
  return `${unitId}/${documentId}/`;
}

function validDocumentPath(path: string, unitId: string, documentId: string) {
  return (
    path.startsWith(documentPathPrefix(unitId, documentId)) &&
    path.length > documentPathPrefix(unitId, documentId).length &&
    !path.includes("\\") &&
    !path.split("/").includes("..")
  );
}

async function removeStorageObjects(paths: string[]) {
  const unique = [...new Set(paths.filter(Boolean))];
  if (unique.length === 0) return;

  try {
    const admin = createAdminClient();
    const { error } = await admin.storage
      .from(DOCUMENTS_BUCKET)
      .remove(unique);

    if (error) {
      console.error("removeStorageObjects: failed", error.message);
    }
  } catch (error) {
    console.error(
      "removeStorageObjects: failed",
      error instanceof Error ? error.message : error,
    );
  }
}

async function removeDocumentPrefix(unitId: string, documentId: string) {
  try {
    const admin = createAdminClient();
    const prefix = `${unitId}/${documentId}`;
    const { data, error } = await admin.storage
      .from(DOCUMENTS_BUCKET)
      .list(prefix, { limit: 1000 });

    if (error) {
      console.error("removeDocumentPrefix: failed to list", error.message);
      return;
    }

    const paths = (data ?? [])
      .filter((item) => item.id !== null)
      .map((item) => `${prefix}/${item.name}`);

    await removeStorageObjects(paths);
  } catch (error) {
    console.error(
      "removeDocumentPrefix: failed",
      error instanceof Error ? error.message : error,
    );
  }
}

async function discardEmptyDocument(documentId: string) {
  try {
    const admin = createAdminClient();
    await admin.from("documents").delete().eq("id", documentId);
  } catch (error) {
    console.error(
      "discardEmptyDocument: failed",
      error instanceof Error ? error.message : error,
    );
  }
}

async function loadDocumentWithUnit(
  supabase: Client,
  documentId: string,
) {
  const { data, error } = await supabase
    .from("documents")
    .select(
      `id, title, description, folder_id, created_by, current_version_id,
       deleted_at,
       folder:doc_folders!documents_folder_id_fkey(id, name, unit_id)`,
    )
    .eq("id", documentId)
    .maybeSingle();

  if (error) {
    console.error("loadDocumentWithUnit: failed", error.message);
    return null;
  }

  if (!data) return null;

  const folder = Array.isArray(data.folder) ? data.folder[0] : data.folder;

  return {
    ...data,
    folder: folder ?? null,
  };
}

// ---------------------------------------------------------------------------
// Folder
// ---------------------------------------------------------------------------

export async function createFolder(input: {
  name: string;
  unit_id: string;
  parent_id: string | null;
}): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  const parsed = createFolderSchema.safeParse(input);

  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Folder tidak valid.",
    };
  }

  const profile = await requireProfile();
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("doc_folders")
    .insert({
      name: parsed.data.name,
      unit_id: parsed.data.unit_id,
      parent_id: parsed.data.parent_id,
      created_by: profile.id,
    })
    .select("id")
    .single();

  if (error || !data) {
    console.error("createFolder: failed", error?.message);
    return {
      ok: false,
      error:
        error?.code === "23505"
          ? "Nama folder sudah dipakai pada tingkat yang sama."
          : error?.message.includes("Folder induk")
            ? "Folder induk harus berada pada unit yang sama."
            : describeError(error, "Folder gagal dibuat. Coba lagi."),
    };
  }

  return { ok: true, id: data.id };
}

export async function deleteFolder(folderId: string): Promise<ActionResult> {
  if (!uuid.safeParse(folderId).success) {
    return { ok: false, error: "Folder tidak valid." };
  }

  await requireProfile();
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("doc_folders")
    .delete()
    .eq("id", folderId)
    .select("id")
    .maybeSingle();

  if (error) {
    console.error("deleteFolder: failed", error.message);
    return {
      ok: false,
      error: error.message.includes("masih berisi")
        ? "Folder masih berisi dokumen atau subfolder."
        : describeError(error, "Folder gagal dihapus. Coba lagi."),
    };
  }

  if (!data) {
    return {
      ok: false,
      error: "Folder tidak dapat dihapus. Pastikan Anda berwenang dan folder sudah kosong.",
    };
  }

  return { ok: true };
}

// ---------------------------------------------------------------------------
// Unggah dokumen dan versi
// ---------------------------------------------------------------------------

export type PreparedUpload = {
  document_id: string;
  path: string;
  signed_url: string;
  is_new_document: boolean;
};

export async function prepareDocumentUpload(
  input: PrepareUploadInput,
): Promise<{ ok: true; upload: PreparedUpload } | { ok: false; error: string }> {
  const parsed = prepareUploadSchema.safeParse(input);

  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Berkas tidak valid.",
    };
  }

  const profile = await requireProfile();
  const supabase = await createClient();

  const { data: folder, error: folderError } = await supabase
    .from("doc_folders")
    .select("id, unit_id, name")
    .eq("id", parsed.data.folder_id)
    .maybeSingle();

  if (folderError) {
    console.error("prepareDocumentUpload: failed to read folder", folderError.message);
    return { ok: false, error: "Folder belum dapat dibaca. Coba lagi." };
  }

  if (!folder) {
    return { ok: false, error: "Folder tidak ditemukan." };
  }

  if (
    !canUploadToUnit(profile.role, profile.unit_id, folder.unit_id)
  ) {
    return {
      ok: false,
      error: "Anda hanya dapat mengunggah dokumen ke unit Anda sendiri.",
    };
  }

  let documentId: string;
  let isNewDocument: boolean;

  if (parsed.data.document_id) {
    const document = await loadDocumentWithUnit(
      supabase,
      parsed.data.document_id,
    );

    if (!document || document.deleted_at) {
      return { ok: false, error: "Dokumen tidak ditemukan." };
    }

    if (document.folder_id !== folder.id) {
      return { ok: false, error: "Dokumen tidak berada di folder ini." };
    }

    if (!document.folder || document.folder.unit_id !== folder.unit_id) {
      return { ok: false, error: "Dokumen tidak valid." };
    }

    documentId = document.id;
    isNewDocument = false;
  } else {
    const { data: created, error: insertError } = await supabase
      .from("documents")
      .insert({
        folder_id: folder.id,
        title: parsed.data.title,
        description: null,
        created_by: profile.id,
      })
      .select("id")
      .single();

    if (insertError || !created) {
      console.error("prepareDocumentUpload: failed to create document", insertError?.message);
      return {
        ok: false,
        error: describeError(insertError, "Dokumen gagal disiapkan. Coba lagi."),
      };
    }

    documentId = created.id;
    isNewDocument = true;
  }

  const path = documentStoragePath(
    folder.unit_id,
    documentId,
    parsed.data.file_name,
  );

  const { data: signed, error: signError } = await supabase.storage
    .from(DOCUMENTS_BUCKET)
    .createSignedUploadUrl(path);

  if (signError || !signed) {
    console.error("prepareDocumentUpload: failed to sign", signError?.message);
    if (isNewDocument) {
      try {
        const admin = createAdminClient();
        await admin.from("documents").delete().eq("id", documentId);
      } catch (error) {
        console.error(
          "prepareDocumentUpload: failed to roll back document",
          error instanceof Error ? error.message : error,
        );
      }
    }
    return {
      ok: false,
      error: "Unggahan belum dapat disiapkan. Coba lagi.",
    };
  }

  return {
    ok: true,
    upload: {
      document_id: documentId,
      path,
      signed_url: signed.signedUrl,
      is_new_document: isNewDocument,
    },
  };
}

export async function finalizeDocumentUpload(
  input: FinalizeUploadInput,
): Promise<
  | { ok: true; document_id: string; version_number: number }
  | { ok: false; error: string }
> {
  const parsed = finalizeUploadSchema.safeParse(input);

  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Berkas tidak valid.",
    };
  }

  const profile = await requireProfile();
  const supabase = await createClient();

  const document = await loadDocumentWithUnit(
    supabase,
    parsed.data.document_id,
  );

  if (!document || document.deleted_at) {
    return { ok: false, error: "Dokumen tidak ditemukan." };
  }

  if (!document.folder) {
    return { ok: false, error: "Dokumen tidak valid." };
  }

  if (
    !canUploadToUnit(
      profile.role,
      profile.unit_id,
      document.folder.unit_id,
    )
  ) {
    return {
      ok: false,
      error: "Anda tidak berwenang menambah versi dokumen ini.",
    };
  }

  if (parsed.data.is_new_document) {
    if (document.created_by !== profile.id) {
      return { ok: false, error: "Dokumen ini bukan milik Anda." };
    }

    if (document.current_version_id) {
      return { ok: false, error: "Dokumen sudah memiliki versi." };
    }
  }

  if (
    !validDocumentPath(
      parsed.data.path,
      document.folder.unit_id,
      document.id,
    )
  ) {
    return { ok: false, error: "Lokasi berkas tidak valid." };
  }

  const canonicalMime = resolveDocumentMime({
    name: parsed.data.file_name,
    type: parsed.data.mime_type,
  });

  if (!canonicalMime || canonicalMime !== parsed.data.mime_type) {
    return { ok: false, error: "Jenis berkas tidak didukung." };
  }

  const { data: info, error: infoError } = await supabase.storage
    .from(DOCUMENTS_BUCKET)
    .info(parsed.data.path);

  if (infoError || !info) {
    console.error("finalizeDocumentUpload: failed to inspect", infoError?.message);
    if (parsed.data.is_new_document) {
      await discardEmptyDocument(document.id);
    }
    return {
      ok: false,
      error: "Berkas belum selesai diunggah. Coba lagi.",
    };
  }

  const infoRecord = info as unknown as Record<string, unknown>;
  const size = Number(infoRecord.size ?? 0);

  if (!Number.isFinite(size) || size <= 0) {
    if (parsed.data.is_new_document) {
      await discardEmptyDocument(document.id);
    }
    return { ok: false, error: "Berkas kosong tidak dapat disimpan." };
  }

  if (size > MAX_DOCUMENT_SIZE) {
    await removeStorageObjects([parsed.data.path]);
    if (parsed.data.is_new_document) {
      await discardEmptyDocument(document.id);
    }
    return { ok: false, error: "Ukuran melebihi 20 MB." };
  }

  const { data: version, error: insertError } = await supabase
    .from("document_versions")
    .insert({
      document_id: document.id,
      version_number: 1,
      file_path: parsed.data.path,
      file_name: parsed.data.file_name,
      size,
      mime_type: canonicalMime,
      uploaded_by: profile.id,
      note: parsed.data.note ?? null,
    })
    .select("id, version_number")
    .single();

  if (insertError || !version) {
    console.error("finalizeDocumentUpload: failed to insert", insertError?.message);
    await removeStorageObjects([parsed.data.path]);
    if (parsed.data.is_new_document) {
      await discardEmptyDocument(document.id);
    }
    return {
      ok: false,
      error: describeError(insertError, "Versi dokumen gagal disimpan. Coba lagi."),
    };
  }

  return {
    ok: true,
    document_id: document.id,
    version_number: version.version_number,
  };
}

export async function discardDocumentUpload(
  documentId: string,
): Promise<ActionResult> {
  if (!uuid.safeParse(documentId).success) {
    return { ok: false, error: "Dokumen tidak valid." };
  }

  const profile = await requireProfile();
  const supabase = await createClient();
  const document = await loadDocumentWithUnit(supabase, documentId);

  if (!document || !document.folder) {
    return { ok: true };
  }

  if (document.created_by !== profile.id) {
    return { ok: false, error: "Dokumen ini bukan milik Anda." };
  }

  const { count, error: countError } = await supabase
    .from("document_versions")
    .select("id", { count: "exact", head: true })
    .eq("document_id", documentId);

  if (countError) {
    console.error("discardDocumentUpload: failed to count", countError.message);
    return { ok: false, error: "Dokumen belum dapat dibatalkan. Coba lagi." };
  }

  if ((count ?? 0) > 0) {
    return { ok: false, error: "Dokumen sudah memiliki versi." };
  }

  await removeDocumentPrefix(document.folder.unit_id, documentId);

  try {
    const admin = createAdminClient();
    const { error } = await admin
      .from("documents")
      .delete()
      .eq("id", documentId);

    if (error) {
      console.error("discardDocumentUpload: failed to delete", error.message);
      return { ok: false, error: "Dokumen gagal dibatalkan." };
    }
  } catch (error) {
    console.error(
      "discardDocumentUpload: failed",
      error instanceof Error ? error.message : error,
    );
    return { ok: false, error: "Dokumen gagal dibatalkan." };
  }

  return { ok: true };
}

// ---------------------------------------------------------------------------
// Tindakan dokumen
// ---------------------------------------------------------------------------

export async function renameDocument(
  documentId: string,
  title: string,
): Promise<ActionResult> {
  if (!uuid.safeParse(documentId).success) {
    return { ok: false, error: "Dokumen tidak valid." };
  }

  const parsedTitle = documentTitleSchema.safeParse(title);

  if (!parsedTitle.success) {
    return {
      ok: false,
      error: parsedTitle.error.issues[0]?.message ?? "Judul tidak valid.",
    };
  }

  await requireProfile();
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("documents")
    .update({ title: parsedTitle.data })
    .eq("id", documentId)
    .select("id")
    .maybeSingle();

  if (error || !data) {
    console.error("renameDocument: failed", error?.message);
    return {
      ok: false,
      error: describeError(error, "Judul dokumen gagal disimpan. Coba lagi."),
    };
  }

  return { ok: true };
}

export async function moveDocument(
  documentId: string,
  folderId: string,
): Promise<ActionResult> {
  if (!uuid.safeParse(documentId).success || !uuid.safeParse(folderId).success) {
    return { ok: false, error: "Data yang dikirim tidak valid." };
  }

  await requireProfile();
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("documents")
    .update({ folder_id: folderId })
    .eq("id", documentId)
    .select("id")
    .maybeSingle();

  if (error || !data) {
    console.error("moveDocument: failed", error?.message);
    return {
      ok: false,
      error: error?.message.includes("unit yang sama")
        ? "Dokumen hanya dapat dipindahkan ke folder pada unit yang sama."
        : describeError(error, "Dokumen gagal dipindahkan. Coba lagi."),
    };
  }

  return { ok: true };
}

export async function deleteDocument(
  documentId: string,
): Promise<ActionResult> {
  if (!uuid.safeParse(documentId).success) {
    return { ok: false, error: "Dokumen tidak valid." };
  }

  await requireProfile();
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("documents")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", documentId)
    .is("deleted_at", null)
    .select("id")
    .maybeSingle();

  if (error || !data) {
    console.error("deleteDocument: failed", error?.message);
    return {
      ok: false,
      error: describeError(error, "Dokumen gagal dihapus. Coba lagi."),
    };
  }

  return { ok: true };
}

export async function restoreDocument(
  documentId: string,
): Promise<ActionResult> {
  if (!uuid.safeParse(documentId).success) {
    return { ok: false, error: "Dokumen tidak valid." };
  }

  await requireProfile();
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("documents")
    .update({ deleted_at: null })
    .eq("id", documentId)
    .not("deleted_at", "is", null)
    .select("id")
    .maybeSingle();

  if (error || !data) {
    console.error("restoreDocument: failed", error?.message);
    return {
      ok: false,
      error: describeError(error, "Dokumen gagal dipulihkan. Coba lagi."),
    };
  }

  return { ok: true };
}

export async function permanentlyDeleteDocument(
  documentId: string,
): Promise<ActionResult> {
  if (!uuid.safeParse(documentId).success) {
    return { ok: false, error: "Dokumen tidak valid." };
  }

  const profile = await requireProfile();

  if (profile.role !== "kepala_kantor") {
    return {
      ok: false,
      error: "Hanya Kepala Kantor yang dapat menghapus permanen.",
    };
  }

  const supabase = await createClient();
  const document = await loadDocumentWithUnit(supabase, documentId);

  if (!document || !document.folder) {
    return { ok: false, error: "Dokumen tidak ditemukan." };
  }

  const { data: versions, error: versionError } = await supabase
    .from("document_versions")
    .select("file_path")
    .eq("document_id", documentId);

  if (versionError) {
    console.error(
      "permanentlyDeleteDocument: failed to read versions",
      versionError.message,
    );
    return { ok: false, error: "Dokumen belum dapat dihapus. Coba lagi." };
  }

  await removeStorageObjects((versions ?? []).map((item) => item.file_path));
  await removeDocumentPrefix(document.folder.unit_id, documentId);

  try {
    const admin = createAdminClient();
    const { error } = await admin
      .from("documents")
      .delete()
      .eq("id", documentId);

    if (error) {
      console.error("permanentlyDeleteDocument: failed", error.message);
      return { ok: false, error: "Dokumen gagal dihapus permanen." };
    }
  } catch (error) {
    console.error(
      "permanentlyDeleteDocument: failed",
      error instanceof Error ? error.message : error,
    );
    return { ok: false, error: "Dokumen gagal dihapus permanen." };
  }

  return { ok: true };
}

export async function makeVersionCurrent(
  documentId: string,
  versionId: string,
): Promise<{ ok: true; version_number: number } | { ok: false; error: string }> {
  if (!uuid.safeParse(documentId).success || !uuid.safeParse(versionId).success) {
    return { ok: false, error: "Data yang dikirim tidak valid." };
  }

  const profile = await requireProfile();
  const supabase = await createClient();
  const document = await loadDocumentWithUnit(supabase, documentId);

  if (!document || document.deleted_at || !document.folder) {
    return { ok: false, error: "Dokumen tidak ditemukan." };
  }

  if (
    !canManageDocument(profile.role, profile.id, document.created_by)
  ) {
    return {
      ok: false,
      error: "Hanya pembuat dokumen yang dapat mengubah versi terkini.",
    };
  }

  const { data: source, error: sourceError } = await supabase
    .from("document_versions")
    .select("id, version_number, file_path, file_name, size, mime_type")
    .eq("id", versionId)
    .eq("document_id", document.id)
    .maybeSingle();

  if (sourceError) {
    console.error("makeVersionCurrent: failed to read version", sourceError.message);
    return { ok: false, error: "Versi belum dapat dibaca. Coba lagi." };
  }

  if (!source) {
    return { ok: false, error: "Versi dokumen tidak ditemukan." };
  }

  if (document.current_version_id === source.id) {
    return { ok: false, error: "Versi ini sudah menjadi versi terkini." };
  }

  const copyPath = `${document.folder.unit_id}/${document.id}/${randomUUID()}_${source.file_name.replace(/[^\w.\- ]+/g, "_")}`;

  const { error: copyError } = await supabase.storage
    .from(DOCUMENTS_BUCKET)
    .copy(source.file_path, copyPath);

  if (copyError) {
    console.error("makeVersionCurrent: failed to copy", copyError.message);
    return {
      ok: false,
      error: "Berkas versi lama gagal disalin. Coba lagi.",
    };
  }

  const { data: version, error: insertError } = await supabase
    .from("document_versions")
    .insert({
      document_id: document.id,
      version_number: 1,
      file_path: copyPath,
      file_name: source.file_name,
      size: source.size,
      mime_type: source.mime_type,
      uploaded_by: profile.id,
      note: `Dipulihkan dari versi ${source.version_number}.`,
    })
    .select("version_number")
    .single();

  if (insertError || !version) {
    console.error("makeVersionCurrent: failed to insert", insertError?.message);
    await removeStorageObjects([copyPath]);
    return {
      ok: false,
      error: describeError(insertError, "Versi baru gagal dibuat. Coba lagi."),
    };
  }

  return { ok: true, version_number: version.version_number };
}

// ---------------------------------------------------------------------------
// Data untuk panel dan pemilih
// ---------------------------------------------------------------------------

export async function loadDocumentDetail(
  documentId: string,
): Promise<
  { ok: true; detail: DocumentDetail } | { ok: false; error: string }
> {
  if (!uuid.safeParse(documentId).success) {
    return { ok: false, error: "Dokumen tidak valid." };
  }

  await requireProfile();
  const supabase = await createClient();
  return getDocumentDetail(supabase, documentId);
}

export async function getDownloadUrl(
  documentId: string,
  versionId: string | null,
): Promise<{ ok: true; url: string } | { ok: false; error: string }> {
  if (!uuid.safeParse(documentId).success) {
    return { ok: false, error: "Dokumen tidak valid." };
  }

  if (versionId && !uuid.safeParse(versionId).success) {
    return { ok: false, error: "Versi dokumen tidak valid." };
  }

  await requireProfile();
  const supabase = await createClient();
  return getDocumentDownloadUrl(supabase, documentId, versionId);
}

export async function searchAccessibleDocuments(
  query: string,
): Promise<DocumentSearchItem[]> {
  await requireProfile();
  const supabase = await createClient();
  return searchDocuments(supabase, query);
}

export async function listUploadableFolders(): Promise<UploadableFolder[]> {
  await requireProfile();
  return getUploadableFolders();
}

// ---------------------------------------------------------------------------
// Tautan tugas
// ---------------------------------------------------------------------------

export async function linkTaskDocument(
  taskId: string,
  documentId: string,
): Promise<ActionResult> {
  if (!uuid.safeParse(taskId).success || !uuid.safeParse(documentId).success) {
    return { ok: false, error: "Data yang dikirim tidak valid." };
  }

  await requireProfile();
  const supabase = await createClient();

  const { error } = await supabase.from("task_documents").insert({
    task_id: taskId,
    document_id: documentId,
  });

  if (error) {
    console.error("linkTaskDocument: failed", error.message);
    return {
      ok: false,
      error:
        error.code === "23505"
          ? "Dokumen sudah tertaut ke tugas ini."
          : describeError(error, "Dokumen gagal ditautkan. Coba lagi."),
    };
  }

  return { ok: true };
}

export async function unlinkTaskDocument(
  taskId: string,
  documentId: string,
): Promise<ActionResult> {
  if (!uuid.safeParse(taskId).success || !uuid.safeParse(documentId).success) {
    return { ok: false, error: "Data yang dikirim tidak valid." };
  }

  await requireProfile();
  const supabase = await createClient();

  const { error } = await supabase
    .from("task_documents")
    .delete()
    .eq("task_id", taskId)
    .eq("document_id", documentId);

  if (error) {
    console.error("unlinkTaskDocument: failed", error.message);
    return {
      ok: false,
      error: describeError(error, "Tautan dokumen gagal dihapus. Coba lagi."),
    };
  }

  return { ok: true };
}

const saveAttachmentSchema = z.object({
  task_id: z.uuid("Tugas tidak valid."),
  attachment_id: z.uuid("Lampiran tidak valid."),
  folder_id: z.uuid("Folder tidak valid."),
});

export async function saveTaskAttachmentToDocument(input: {
  task_id: string;
  attachment_id: string;
  folder_id: string;
}): Promise<
  { ok: true; document_id: string; folder_id: string } | { ok: false; error: string }
> {
  const parsed = saveAttachmentSchema.safeParse(input);

  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Lampiran tidak valid.",
    };
  }

  const profile = await requireProfile();
  const supabase = await createClient();

  const { data: attachment, error: attachmentError } = await supabase
    .from("task_comment_attachments")
    .select(
      `id, file_path, file_name, size, mime_type,
       comment:task_comments!task_comment_attachments_comment_id_fkey(task_id)`,
    )
    .eq("id", parsed.data.attachment_id)
    .maybeSingle();

  if (attachmentError) {
    console.error(
      "saveTaskAttachmentToDocument: failed to read attachment",
      attachmentError.message,
    );
    return { ok: false, error: "Lampiran belum dapat dibaca. Coba lagi." };
  }

  const comment = attachment
    ? Array.isArray(attachment.comment)
      ? attachment.comment[0]
      : attachment.comment
    : null;

  if (!attachment || !comment || comment.task_id !== parsed.data.task_id) {
    return { ok: false, error: "Lampiran tidak ditemukan." };
  }

  const { data: canView, error: viewError } = await supabase.rpc(
    "can_view_task",
    { target_task: parsed.data.task_id },
  );

  if (viewError || !canView) {
    return { ok: false, error: "Anda tidak berwenang melihat lampiran ini." };
  }

  const mime = resolveDocumentMime({
    name: attachment.file_name,
    type: attachment.mime_type,
  });

  if (!mime) {
    return {
      ok: false,
      error: "Jenis berkas lampiran ini tidak didukung sebagai dokumen.",
    };
  }

  const { data: folder, error: folderError } = await supabase
    .from("doc_folders")
    .select("id, unit_id, name")
    .eq("id", parsed.data.folder_id)
    .maybeSingle();

  if (folderError) {
    console.error(
      "saveTaskAttachmentToDocument: failed to read folder",
      folderError.message,
    );
    return { ok: false, error: "Folder belum dapat dibaca. Coba lagi." };
  }

  if (!folder) {
    return { ok: false, error: "Folder tidak ditemukan." };
  }

  if (!canUploadToUnit(profile.role, profile.unit_id, folder.unit_id)) {
    return {
      ok: false,
      error: "Anda hanya dapat menyimpan ke folder pada unit Anda.",
    };
  }

  const { data: file, error: downloadError } = await supabase.storage
    .from(TASK_ATTACHMENT_BUCKET)
    .download(attachment.file_path);

  if (downloadError || !file) {
    console.error(
      "saveTaskAttachmentToDocument: failed to download",
      downloadError?.message,
    );
    return { ok: false, error: "Lampiran gagal diunduh. Coba lagi." };
  }

  if (file.size > MAX_DOCUMENT_SIZE) {
    return { ok: false, error: "Ukuran melebihi 20 MB." };
  }

  const { data: created, error: createError } = await supabase
    .from("documents")
    .insert({
      folder_id: folder.id,
      title: attachment.file_name.slice(0, 200),
      description: null,
      created_by: profile.id,
    })
    .select("id")
    .single();

  if (createError || !created) {
    console.error(
      "saveTaskAttachmentToDocument: failed to create document",
      createError?.message,
    );
    return {
      ok: false,
      error: describeError(createError, "Dokumen gagal dibuat. Coba lagi."),
    };
  }

  const path = documentStoragePath(
    folder.unit_id,
    created.id,
    attachment.file_name,
  );

  const { error: uploadError } = await supabase.storage
    .from(DOCUMENTS_BUCKET)
    .upload(path, file, { contentType: mime, upsert: false });

  if (uploadError) {
    console.error(
      "saveTaskAttachmentToDocument: failed to upload",
      uploadError.message,
    );
    try {
      const admin = createAdminClient();
      await admin.from("documents").delete().eq("id", created.id);
    } catch (error) {
      console.error(
        "saveTaskAttachmentToDocument: cleanup failed",
        error instanceof Error ? error.message : error,
      );
    }
    return { ok: false, error: "Berkas gagal disimpan. Coba lagi." };
  }

  const { error: versionError } = await supabase
    .from("document_versions")
    .insert({
      document_id: created.id,
      version_number: 1,
      file_path: path,
      file_name: attachment.file_name,
      size: file.size,
      mime_type: mime,
      uploaded_by: profile.id,
      note: null,
    });

  if (versionError) {
    console.error(
      "saveTaskAttachmentToDocument: failed to insert version",
      versionError.message,
    );
    await removeStorageObjects([path]);
    try {
      const admin = createAdminClient();
      await admin.from("documents").delete().eq("id", created.id);
    } catch (error) {
      console.error(
        "saveTaskAttachmentToDocument: cleanup failed",
        error instanceof Error ? error.message : error,
      );
    }
    return {
      ok: false,
      error: describeError(versionError, "Dokumen gagal disimpan. Coba lagi."),
    };
  }

  return { ok: true, document_id: created.id, folder_id: folder.id };
}
