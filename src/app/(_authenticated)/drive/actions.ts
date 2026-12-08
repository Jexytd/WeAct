"use server";

import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireProfile } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import type { Database } from "@/lib/database.types";
import {
  DRIVE_BUCKET,
  MAX_DRIVE_FILE_SIZE,
  canContributeDrive,
  canEditDrive,
  canOwnDrive,
  copyDriveFileSchema,
  createDriveFolderSchema,
  createTaskFolderSchema,
  deleteDriveItemsSchema,
  discardDriveUploadSchema,
  driveFileNameSchema,
  driveFolderNameSchema,
  finalizeDriveUploadSchema,
  moveDriveItemsSchema,
  newDriveVersionSchema,
  permanentDeleteSchema,
  prepareDriveUploadSchema,
  renameDriveItemSchema,
  requestDriveAccessSchema,
  requestTaskFolderAccessSchema,
  resolveDriveMime,
  restoreDriveItemsSchema,
  revokeDrivePermissionSchema,
  setDriveInheritanceSchema,
  shareDriveTargetSchema,
  starDriveItemSchema,
  taskDeviceUploadSchema,
  taskFileLinkSchema,
  taskFolderLinkSchema,
  unlinkTaskFileSchema,
  unlinkTaskFolderSchema,
  updateTaskFileLinkSchema,
  uniqueDriveName,
  type DriveFileDetail,
  type DriveFolderOption,
  type DriveMimeType,
  type DriveRole,
  type DriveShareTargetData,
  type DriveTaskFolderLink,
  type TaskFolderCreateLocation,
} from "@/lib/drive";
import {
  getDriveDownloadUrl,
  getDriveFileDetail,
  getDriveFolderLinkedTasks,
  getDriveFolderOptions,
  getDriveFolderTaskLinkCount,
  getDriveShareData,
  getTaskAttachmentSummary,
  getTaskFolderCreateLocation,
  getTaskFolderLinks,
  searchDriveFilesForTask,
  searchDriveFoldersForTask,
  type DriveFolderLinkedTask,
  type TaskAttachmentSummary,
} from "@/lib/drive.server";

type Client = SupabaseClient<Database>;

type ActionResult = { ok: true } | { ok: false; error: string };

type FolderRecord = {
  id: string;
  workspace_id: string;
  parent_id: string | null;
  name: string;
  created_by: string | null;
  deleted_at: string | null;
  inherits_permissions: boolean;
};

type FileRecord = {
  id: string;
  workspace_id: string;
  folder_id: string;
  name: string;
  description: string | null;
  owner_id: string;
  current_version_id: string | null;
  deleted_at: string | null;
};

type VersionRecord = {
  id: string;
  file_id: string;
  version_number: number;
  storage_bucket: string;
  storage_path: string;
  file_name: string;
  size: number;
  mime_type: string;
  uploaded_by: string;
  note: string | null;
};

export type DrivePreparedUpload = {
  file_id: string;
  version_id: string;
  version_number: number;
  path: string;
  signed_url: string;
  file_name: string;
  is_new_file: boolean;
  task_id: string | null;
};

export type DriveUploadConflict = {
  file_id: string | null;
  name: string;
};

export type PrepareDriveUploadResult =
  | { ok: true; upload: DrivePreparedUpload }
  | { ok: false; error: string; conflict?: DriveUploadConflict };

export type FinalizeDriveUploadResult =
  | { ok: true; file_id: string; version_id: string; version_number: number }
  | { ok: false; error: string };

export type PermanentDeleteResult =
  | { ok: true; deleted: number }
  | { ok: false; error: string; task_link_count?: number };

const FOLDER_SELECT =
  "id, workspace_id, parent_id, name, created_by, deleted_at, inherits_permissions";
const FILE_SELECT =
  "id, workspace_id, folder_id, name, description, owner_id, current_version_id, deleted_at";
const VERSION_SELECT =
  "id, file_id, version_number, storage_bucket, storage_path, file_name, size, mime_type, uploaded_by, note";

function describeError(
  error: { code?: string; message: string } | null,
  fallback: string,
) {
  if (!error) return fallback;

  if (error.code === "42501" || error.message.includes("row-level security")) {
    return "Anda tidak berwenang melakukan tindakan ini.";
  }

  if (error.code === "23505") {
    return error.message.includes("Nama")
      ? error.message
      : "Nama tersebut sudah dipakai di folder ini.";
  }

  if (error.code === "P0001" && error.message) {
    return error.message;
  }

  return fallback;
}

function firstIssue(error: z.ZodError) {
  return error.issues[0]?.message ?? "Data yang dikirim tidak valid.";
}

async function loadFolder(
  supabase: Client,
  folderId: string,
): Promise<FolderRecord | null> {
  const { data, error } = await supabase
    .from("drive_folders")
    .select(FOLDER_SELECT)
    .eq("id", folderId)
    .maybeSingle();

  if (error) {
    console.error("loadFolder: failed", error.message);
    return null;
  }

  return data;
}

async function loadFile(
  supabase: Client,
  fileId: string,
): Promise<FileRecord | null> {
  const { data, error } = await supabase
    .from("drive_files")
    .select(FILE_SELECT)
    .eq("id", fileId)
    .maybeSingle();

  if (error) {
    console.error("loadFile: failed", error.message);
    return null;
  }

  return data;
}

async function loadVersion(
  supabase: Client,
  versionId: string,
): Promise<VersionRecord | null> {
  const { data, error } = await supabase
    .from("drive_file_versions")
    .select(VERSION_SELECT)
    .eq("id", versionId)
    .maybeSingle();

  if (error) {
    console.error("loadVersion: failed", error.message);
    return null;
  }

  return data;
}

async function loadRole(
  supabase: Client,
  folderId: string | null,
  fileId: string | null,
): Promise<DriveRole | null> {
  const { data, error } = await supabase.rpc("drive_effective_roles", {
    p_folder_ids: folderId ? [folderId] : [],
    p_file_ids: fileId ? [fileId] : [],
  });

  if (error) {
    console.error("loadRole: failed", error.message);
    return null;
  }

  return data?.[0]?.role ?? null;
}

type SiblingEntries = {
  folders: { id: string; name: string }[];
  files: { id: string; name: string }[];
};

async function loadSiblings(
  supabase: Client,
  folderId: string,
): Promise<SiblingEntries> {
  const [folderResult, fileResult] = await Promise.all([
    supabase
      .from("drive_folders")
      .select("id, name")
      .eq("parent_id", folderId)
      .is("deleted_at", null),
    supabase
      .from("drive_files")
      .select("id, name")
      .eq("folder_id", folderId)
      .is("deleted_at", null),
  ]);

  if (folderResult.error) {
    console.error("loadSiblings: folders", folderResult.error.message);
  }
  if (fileResult.error) {
    console.error("loadSiblings: files", fileResult.error.message);
  }

  return {
    folders: folderResult.data ?? [],
    files: fileResult.data ?? [],
  };
}

function siblingNames(entries: SiblingEntries, exceptFileId?: string) {
  return [
    ...entries.folders.map((folder) => folder.name),
    ...entries.files
      .filter((file) => file.id !== exceptFileId)
      .map((file) => file.name),
  ];
}

function versionPath(workspaceId: string, fileId: string, versionId: string) {
  return `${workspaceId}/${fileId}/${versionId}`;
}

async function removeStorageObjects(
  objects: { bucket: string; path: string }[],
) {
  if (objects.length === 0) return;

  try {
    const admin = createAdminClient();
    const buckets = new Set(objects.map((object) => object.bucket));

    for (const bucket of buckets) {
      const paths = objects
        .filter((object) => object.bucket === bucket)
        .map((object) => object.path);

      const { error } = await admin.storage.from(bucket).remove(paths);

      if (error) {
        console.error(
          "removeStorageObjects: failed",
          bucket,
          error.message,
        );
      }
    }
  } catch (error) {
    console.error(
      "removeStorageObjects: failed",
      error instanceof Error ? error.message : error,
    );
  }
}

/**
 * Hapus baris versi yang belum selesai diunggah beserta berkasnya bila berkas
 * itu tidak lagi memiliki versi lain. Berjalan dengan service role karena
 * klien tidak memiliki hak DELETE pada drive_file_versions.
 */
async function removePreparedVersion(
  fileId: string,
  versionId: string,
  storageBucket: string,
  storagePath: string,
) {
  try {
    const admin = createAdminClient();

    if (storagePath) {
      const { error } = await admin.storage
        .from(storageBucket)
        .remove([storagePath]);

      if (error) {
        console.error("removePreparedVersion: storage", error.message);
      }
    }

    await admin.from("drive_file_versions").delete().eq("id", versionId);

    const { count, error: countError } = await admin
      .from("drive_file_versions")
      .select("id", { count: "exact", head: true })
      .eq("file_id", fileId);

    if (countError) {
      console.error(
        "removePreparedVersion: count",
        countError.message,
      );
      return;
    }

    if ((count ?? 0) === 0) {
      await admin.from("drive_files").delete().eq("id", fileId);
    }
  } catch (error) {
    console.error(
      "removePreparedVersion: failed",
      error instanceof Error ? error.message : error,
    );
  }
}

type UploadTicket = {
  version_id: string;
  version_number: number;
  path: string;
  signed_url: string;
};

async function createUploadTicket(
  supabase: Client,
  params: {
    uploadedBy: string;
    workspaceId: string;
    fileId: string;
    fileName: string;
    size: number;
    mimeType: DriveMimeType;
    note: string | null;
  },
): Promise<{ ok: true; ticket: UploadTicket } | { ok: false; error: string }> {
  const versionId = randomUUID();
  const path = versionPath(params.workspaceId, params.fileId, versionId);

  const { data: version, error } = await supabase
    .from("drive_file_versions")
    .insert({
      id: versionId,
      file_id: params.fileId,
      version_number: 1,
      storage_path: path,
      file_name: params.fileName,
      size: params.size,
      mime_type: params.mimeType,
      uploaded_by: params.uploadedBy,
      note: params.note,
    })
    .select("id, version_number, storage_path")
    .single();

  if (error || !version) {
    console.error("createUploadTicket: insert", error?.message);
    return {
      ok: false,
      error: describeError(error, "Unggahan belum dapat disiapkan. Coba lagi."),
    };
  }

  const { data: signed, error: signError } = await supabase.storage
    .from(DRIVE_BUCKET)
    .createSignedUploadUrl(version.storage_path);

  if (signError || !signed) {
    console.error("createUploadTicket: sign", signError?.message);
    await removePreparedVersion(
      params.fileId,
      versionId,
      DRIVE_BUCKET,
      version.storage_path,
    );
    return {
      ok: false,
      error: "Unggahan belum dapat disiapkan. Coba lagi.",
    };
  }

  return {
    ok: true,
    ticket: {
      version_id: version.id,
      version_number: version.version_number,
      path: version.storage_path,
      signed_url: signed.signedUrl,
    },
  };
}

async function createFileWithTicket(
  supabase: Client,
  params: {
    profileId: string;
    folder: FolderRecord;
    name: string;
    fileName: string;
    size: number;
    mimeType: DriveMimeType;
    note: string | null;
    description?: string | null;
  },
): Promise<PrepareDriveUploadResult> {
  const { data: file, error } = await supabase
    .from("drive_files")
    .insert({
      workspace_id: params.folder.workspace_id,
      folder_id: params.folder.id,
      name: params.name,
      description: params.description ?? null,
      owner_id: params.profileId,
    })
    .select("id")
    .single();

  if (error || !file) {
    console.error("createFileWithTicket: insert file", error?.message);
    return {
      ok: false,
      error: describeError(error, "Berkas gagal disiapkan. Coba lagi."),
    };
  }

  const ticketResult = await createUploadTicket(supabase, {
    uploadedBy: params.profileId,
    workspaceId: params.folder.workspace_id,
    fileId: file.id,
    fileName: params.fileName,
    size: params.size,
    mimeType: params.mimeType,
    note: params.note,
  });

  if (!ticketResult.ok) {
    try {
      const admin = createAdminClient();
      await admin.from("drive_files").delete().eq("id", file.id);
    } catch (cleanupError) {
      console.error(
        "createFileWithTicket: cleanup",
        cleanupError instanceof Error ? cleanupError.message : cleanupError,
      );
    }

    return ticketResult;
  }

  return {
    ok: true,
    upload: {
      file_id: file.id,
      version_id: ticketResult.ticket.version_id,
      version_number: ticketResult.ticket.version_number,
      path: ticketResult.ticket.path,
      signed_url: ticketResult.ticket.signed_url,
      file_name: params.name,
      is_new_file: true,
      task_id: null,
    },
  };
}

// ---------------------------------------------------------------------------
// Folder dan berkas
// ---------------------------------------------------------------------------

export async function createDriveFolder(
  input: z.input<typeof createDriveFolderSchema>,
): Promise<{ ok: true; folder_id: string } | { ok: false; error: string }> {
  const parsed = createDriveFolderSchema.safeParse(input);

  if (!parsed.success) {
    return { ok: false, error: firstIssue(parsed.error) };
  }

  const profile = await requireProfile();
  const supabase = await createClient();
  const folder = await loadFolder(supabase, parsed.data.parent_id);

  if (
    !folder ||
    folder.deleted_at ||
    folder.workspace_id !== parsed.data.workspace_id
  ) {
    return { ok: false, error: "Folder tidak ditemukan." };
  }

  const role = await loadRole(supabase, folder.id, null);

  if (!canContributeDrive(role)) {
    return {
      ok: false,
      error: "Anda tidak memiliki akses untuk membuat folder di lokasi ini.",
    };
  }

  const { data, error } = await supabase
    .from("drive_folders")
    .insert({
      workspace_id: folder.workspace_id,
      parent_id: folder.id,
      name: parsed.data.name,
      created_by: profile.id,
    })
    .select("id")
    .single();

  if (error || !data) {
    console.error("createDriveFolder: failed", error?.message);
    return {
      ok: false,
      error: describeError(error, "Folder gagal dibuat. Coba lagi."),
    };
  }

  return { ok: true, folder_id: data.id };
}

export async function renameDriveItem(
  input: z.input<typeof renameDriveItemSchema>,
): Promise<ActionResult> {
  const parsed = renameDriveItemSchema.safeParse(input);

  if (!parsed.success) {
    return { ok: false, error: firstIssue(parsed.error) };
  }

  const nameResult =
    parsed.data.target_type === "folder"
      ? driveFolderNameSchema.safeParse(parsed.data.name)
      : driveFileNameSchema.safeParse(parsed.data.name);

  if (!nameResult.success) {
    return { ok: false, error: firstIssue(nameResult.error) };
  }

  const profile = await requireProfile();
  const supabase = await createClient();

  if (parsed.data.target_type === "folder") {
    const folder = await loadFolder(supabase, parsed.data.id);

    if (!folder || folder.deleted_at) {
      return { ok: false, error: "Folder tidak ditemukan." };
    }

    if (folder.parent_id === null) {
      return {
        ok: false,
        error: "Folder akar tidak dapat diubah namanya.",
      };
    }

    const role = await loadRole(supabase, folder.id, null);

    if (
      !canEditDrive(role) &&
      !(role === "contributor" && folder.created_by === profile.id)
    ) {
      return {
        ok: false,
        error: "Anda tidak memiliki akses untuk mengganti nama folder ini.",
      };
    }

    const { data, error } = await supabase
      .from("drive_folders")
      .update({ name: nameResult.data })
      .eq("id", folder.id)
      .select("id")
      .maybeSingle();

    if (error || !data) {
      console.error("renameDriveItem: folder", error?.message);
      return {
        ok: false,
        error: describeError(error, "Nama folder gagal disimpan. Coba lagi."),
      };
    }

    return { ok: true };
  }

  const file = await loadFile(supabase, parsed.data.id);

  if (!file || file.deleted_at) {
    return { ok: false, error: "Berkas tidak ditemukan." };
  }

  const role = await loadRole(supabase, null, file.id);

  if (
    !canEditDrive(role) &&
    !(role === "contributor" && file.owner_id === profile.id)
  ) {
    return {
      ok: false,
      error: "Anda tidak memiliki akses untuk mengganti nama berkas ini.",
    };
  }

  const { data, error } = await supabase
    .from("drive_files")
    .update({ name: nameResult.data })
    .eq("id", file.id)
    .select("id")
    .maybeSingle();

  if (error || !data) {
    console.error("renameDriveItem: file", error?.message);
    return {
      ok: false,
      error: describeError(error, "Nama berkas gagal disimpan. Coba lagi."),
    };
  }

  return { ok: true };
}

export async function moveDriveItems(
  input: z.input<typeof moveDriveItemsSchema>,
): Promise<ActionResult> {
  const parsed = moveDriveItemsSchema.safeParse(input);

  if (!parsed.success) {
    return { ok: false, error: firstIssue(parsed.error) };
  }

  const profile = await requireProfile();
  const supabase = await createClient();
  const target = await loadFolder(supabase, parsed.data.target_folder_id);

  if (!target || target.deleted_at) {
    return { ok: false, error: "Folder tujuan tidak ditemukan." };
  }

  const ids = [...new Set(parsed.data.ids)];

  const [folderResult, fileResult] = await Promise.all([
    supabase.from("drive_folders").select(FOLDER_SELECT).in("id", ids),
    supabase.from("drive_files").select(FILE_SELECT).in("id", ids),
  ]);

  if (folderResult.error || fileResult.error) {
    console.error(
      "moveDriveItems: load",
      folderResult.error?.message ?? fileResult.error?.message,
    );
    return { ok: false, error: "Sebagian item tidak dapat dimuat. Coba lagi." };
  }

  const folders = (folderResult.data ?? []).filter(
    (folder) => folder.deleted_at === null,
  );
  const files = (fileResult.data ?? []).filter(
    (file) => file.deleted_at === null,
  );

  if (folders.length + files.length !== ids.length) {
    return { ok: false, error: "Sebagian item tidak ditemukan." };
  }

  const { data: roleRows, error: roleError } = await supabase.rpc(
    "drive_effective_roles",
    {
      p_folder_ids: [...folders.map((folder) => folder.id), target.id],
      p_file_ids: files.map((file) => file.id),
    },
  );

  if (roleError) {
    console.error("moveDriveItems: roles", roleError.message);
    return { ok: false, error: "Akses item tidak dapat diperiksa. Coba lagi." };
  }

  const roles = new Map<string, DriveRole>();
  for (const row of roleRows ?? []) {
    if (row.folder_id && row.role) roles.set(`folder:${row.folder_id}`, row.role);
    if (row.file_id && row.role) roles.set(`file:${row.file_id}`, row.role);
  }

  const targetRole = roles.get(`folder:${target.id}`) ?? null;

  if (!canContributeDrive(targetRole)) {
    return {
      ok: false,
      error: "Anda tidak memiliki akses tulis ke folder tujuan.",
    };
  }

  for (const folder of folders) {
    if (folder.parent_id === null) {
      return { ok: false, error: "Folder akar tidak dapat dipindahkan." };
    }

    if (!canEditDrive(roles.get(`folder:${folder.id}`))) {
      return {
        ok: false,
        error: "Anda tidak memiliki akses untuk memindahkan folder ini.",
      };
    }

    if (
      folder.workspace_id !== target.workspace_id &&
      !canEditDrive(targetRole)
    ) {
      return {
        ok: false,
        error:
          "Pemindahan lintas ruang kerja memerlukan akses editor di sumber dan tujuan.",
      };
    }
  }

  for (const file of files) {
    const sourceRole = roles.get(`file:${file.id}`) ?? null;

    if (
      !canEditDrive(sourceRole) &&
      !(sourceRole === "contributor" && file.owner_id === profile.id)
    ) {
      return {
        ok: false,
        error: "Anda tidak memiliki akses untuk memindahkan berkas ini.",
      };
    }

    if (file.workspace_id !== target.workspace_id && !canEditDrive(sourceRole)) {
      return {
        ok: false,
        error:
          "Pemindahan lintas ruang kerja memerlukan akses editor di sumber dan tujuan.",
      };
    }
  }

  for (const folder of folders) {
    const { error } = await supabase.rpc("drive_move_folder", {
      p_folder: folder.id,
      p_parent: target.id,
    });

    if (error) {
      console.error("moveDriveItems: folder", error.message);
      return {
        ok: false,
        error: describeError(error, "Folder gagal dipindahkan. Coba lagi."),
      };
    }
  }

  for (const file of files) {
    const { error } = await supabase.rpc("drive_move_file", {
      p_file: file.id,
      p_folder: target.id,
    });

    if (error) {
      console.error("moveDriveItems: file", error.message);
      return {
        ok: false,
        error: describeError(error, "Berkas gagal dipindahkan. Coba lagi."),
      };
    }
  }

  return { ok: true };
}

export async function copyDriveFile(
  input: z.input<typeof copyDriveFileSchema>,
): Promise<{ ok: true; file_id: string } | { ok: false; error: string }> {
  const parsed = copyDriveFileSchema.safeParse(input);

  if (!parsed.success) {
    return { ok: false, error: firstIssue(parsed.error) };
  }

  const profile = await requireProfile();
  const supabase = await createClient();

  const [source, target] = await Promise.all([
    loadFile(supabase, parsed.data.file_id),
    loadFolder(supabase, parsed.data.target_folder_id),
  ]);

  if (!source || source.deleted_at) {
    return { ok: false, error: "Berkas sumber tidak ditemukan." };
  }

  if (!target || target.deleted_at) {
    return { ok: false, error: "Folder tujuan tidak ditemukan." };
  }

  const sourceRole = await loadRole(supabase, null, source.id);

  if (!sourceRole) {
    return { ok: false, error: "Berkas sumber tidak ditemukan." };
  }

  const targetRole = await loadRole(supabase, target.id, null);

  if (!canContributeDrive(targetRole)) {
    return {
      ok: false,
      error: "Anda tidak memiliki akses untuk menyalin berkas ke folder ini.",
    };
  }

  const { data: version, error: versionError } = source.current_version_id
    ? await supabase
        .from("drive_file_versions")
        .select(VERSION_SELECT)
        .eq("id", source.current_version_id)
        .maybeSingle()
    : { data: null, error: null };

  if (versionError || !version) {
    console.error("copyDriveFile: version", versionError?.message);
    return { ok: false, error: "Berkas sumber tidak memiliki versi." };
  }

  const requestedName = parsed.data.name
    ? driveFileNameSchema.safeParse(parsed.data.name)
    : null;

  if (requestedName && !requestedName.success) {
    return { ok: false, error: firstIssue(requestedName.error) };
  }

  const siblings = await loadSiblings(supabase, target.id);
  const name = requestedName
    ? requestedName.data
    : uniqueDriveName(source.name, siblingNames(siblings));

  if (
    siblingNames(siblings).some(
      (existing) => existing.trim().toLowerCase() === name.toLowerCase(),
    )
  ) {
    return {
      ok: false,
      error: "Nama tersebut sudah dipakai di folder tujuan.",
    };
  }

  const { data: copy, error: insertError } = await supabase
    .from("drive_files")
    .insert({
      workspace_id: target.workspace_id,
      folder_id: target.id,
      name,
      description: source.description,
      owner_id: profile.id,
    })
    .select("id")
    .single();

  if (insertError || !copy) {
    console.error("copyDriveFile: insert file", insertError?.message);
    return {
      ok: false,
      error: describeError(insertError, "Berkas gagal disalin. Coba lagi."),
    };
  }

  const versionId = randomUUID();
  const path = versionPath(target.workspace_id, copy.id, versionId);

  const { error: copyVersionError } = await supabase
    .from("drive_file_versions")
    .insert({
      id: versionId,
      file_id: copy.id,
      version_number: 1,
      storage_path: path,
      file_name: version.file_name,
      size: Number(version.size),
      mime_type: version.mime_type as DriveMimeType,
      uploaded_by: profile.id,
      note: null,
    });

  if (copyVersionError) {
    console.error("copyDriveFile: insert version", copyVersionError.message);
    await removePreparedVersion(copy.id, versionId, DRIVE_BUCKET, path);
    return {
      ok: false,
      error: describeError(
        copyVersionError,
        "Berkas gagal disalin. Coba lagi.",
      ),
    };
  }

  try {
    const admin = createAdminClient();
    const { data: blob, error: downloadError } = await admin.storage
      .from(version.storage_bucket)
      .download(version.storage_path);

    if (downloadError || !blob) {
      console.error("copyDriveFile: download", downloadError?.message);
      await removePreparedVersion(copy.id, versionId, DRIVE_BUCKET, path);
      return {
        ok: false,
        error: "Berkas sumber gagal dibaca. Coba lagi.",
      };
    }

    const bytes = await blob.arrayBuffer();

    if (bytes.byteLength > MAX_DRIVE_FILE_SIZE) {
      await removePreparedVersion(copy.id, versionId, DRIVE_BUCKET, path);
      return { ok: false, error: "Ukuran melebihi 20 MB." };
    }

    const { error: uploadError } = await admin.storage
      .from(DRIVE_BUCKET)
      .upload(path, bytes, {
        contentType: version.mime_type,
        upsert: false,
      });

    if (uploadError) {
      console.error("copyDriveFile: upload", uploadError.message);
      await removePreparedVersion(copy.id, versionId, DRIVE_BUCKET, path);
      return {
        ok: false,
        error: "Salinan berkas gagal disimpan. Coba lagi.",
      };
    }
  } catch (error) {
    console.error(
      "copyDriveFile: failed",
      error instanceof Error ? error.message : error,
    );
    await removePreparedVersion(copy.id, versionId, DRIVE_BUCKET, path);
    return { ok: false, error: "Berkas gagal disalin. Coba lagi." };
  }

  return { ok: true, file_id: copy.id };
}

// ---------------------------------------------------------------------------
// Unggahan
// ---------------------------------------------------------------------------

export async function prepareDriveUpload(
  input: z.input<typeof prepareDriveUploadSchema>,
): Promise<PrepareDriveUploadResult> {
  const parsed = prepareDriveUploadSchema.safeParse(input);

  if (!parsed.success) {
    return { ok: false, error: firstIssue(parsed.error) };
  }

  const profile = await requireProfile();
  const supabase = await createClient();
  const data = parsed.data;
  const mime = resolveDriveMime({ name: data.file_name, type: data.mime_type });

  if (!mime || mime !== data.mime_type) {
    return { ok: false, error: "Jenis berkas tidak didukung." };
  }

  if (data.conflict === "version") {
    const target = data.existing_file_id
      ? await loadFile(supabase, data.existing_file_id)
      : null;

    if (!target || target.deleted_at) {
      return { ok: false, error: "Berkas tujuan versi baru tidak ditemukan." };
    }

    const role = await loadRole(supabase, null, target.id);

    if (!canContributeDrive(role)) {
      return {
        ok: false,
        error: "Anda tidak memiliki akses untuk menambah versi berkas ini.",
      };
    }

    const ticketResult = await createUploadTicket(supabase, {
      uploadedBy: profile.id,
      workspaceId: target.workspace_id,
      fileId: target.id,
      fileName: data.file_name,
      size: data.size,
      mimeType: data.mime_type,
      note: data.note,
    });

    if (!ticketResult.ok) {
      return ticketResult;
    }

    return {
      ok: true,
      upload: {
        file_id: target.id,
        version_id: ticketResult.ticket.version_id,
        version_number: ticketResult.ticket.version_number,
        path: ticketResult.ticket.path,
        signed_url: ticketResult.ticket.signed_url,
        file_name: data.file_name,
        is_new_file: false,
        task_id: null,
      },
    };
  }

  const folder = await loadFolder(supabase, data.folder_id);

  if (!folder || folder.deleted_at) {
    return { ok: false, error: "Folder tidak ditemukan." };
  }

  const role = await loadRole(supabase, folder.id, null);

  if (!canContributeDrive(role)) {
    return {
      ok: false,
      error: "Anda tidak memiliki akses untuk mengunggah ke folder ini.",
    };
  }

  const siblings = await loadSiblings(supabase, folder.id);
  const nameKey = data.file_name.trim().toLowerCase();
  const existingFile =
    siblings.files.find((file) => file.name.trim().toLowerCase() === nameKey) ??
    null;
  const folderConflict = siblings.folders.find(
    (item) => item.name.trim().toLowerCase() === nameKey,
  );

  if (data.conflict === null) {
    if (existingFile) {
      return {
        ok: false,
        error: `Berkas "${existingFile.name}" sudah ada di folder ini.`,
        conflict: { file_id: existingFile.id, name: existingFile.name },
      };
    }

    if (folderConflict) {
      return {
        ok: false,
        error: `Nama "${folderConflict.name}" sudah dipakai folder di lokasi ini.`,
        conflict: { file_id: null, name: folderConflict.name },
      };
    }
  }

  const name =
    data.conflict === "auto"
      ? uniqueDriveName(data.file_name, siblingNames(siblings))
      : data.file_name;

  return createFileWithTicket(supabase, {
    profileId: profile.id,
    folder,
    name,
    fileName: data.file_name,
    size: data.size,
    mimeType: data.mime_type,
    note: data.note,
  });
}

export async function prepareDriveVersionUpload(
  input: z.input<typeof newDriveVersionSchema>,
): Promise<PrepareDriveUploadResult> {
  const parsed = newDriveVersionSchema.safeParse(input);

  if (!parsed.success) {
    return { ok: false, error: firstIssue(parsed.error) };
  }

  const profile = await requireProfile();
  const supabase = await createClient();
  const data = parsed.data;
  const mime = resolveDriveMime({ name: data.file_name, type: data.mime_type });

  if (!mime || mime !== data.mime_type) {
    return { ok: false, error: "Jenis berkas tidak didukung." };
  }

  const file = await loadFile(supabase, data.file_id);

  if (!file || file.deleted_at) {
    return { ok: false, error: "Berkas tidak ditemukan." };
  }

  const role = await loadRole(supabase, null, file.id);

  if (!canContributeDrive(role)) {
    return {
      ok: false,
      error: "Anda tidak memiliki akses untuk menambah versi berkas ini.",
    };
  }

  const ticketResult = await createUploadTicket(supabase, {
    uploadedBy: profile.id,
    workspaceId: file.workspace_id,
    fileId: file.id,
    fileName: data.file_name,
    size: data.size,
    mimeType: data.mime_type,
    note: data.note,
  });

  if (!ticketResult.ok) {
    return ticketResult;
  }

  return {
    ok: true,
    upload: {
      file_id: file.id,
      version_id: ticketResult.ticket.version_id,
      version_number: ticketResult.ticket.version_number,
      path: ticketResult.ticket.path,
      signed_url: ticketResult.ticket.signed_url,
      file_name: data.file_name,
      is_new_file: false,
      task_id: null,
    },
  };
}

export async function finalizeDriveUpload(
  input: z.input<typeof finalizeDriveUploadSchema>,
): Promise<FinalizeDriveUploadResult> {
  const parsed = finalizeDriveUploadSchema.safeParse(input);

  if (!parsed.success) {
    return { ok: false, error: firstIssue(parsed.error) };
  }

  const profile = await requireProfile();
  const supabase = await createClient();
  const data = parsed.data;

  const version = await loadVersion(supabase, data.version_id);

  if (
    !version ||
    version.file_id !== data.file_id ||
    version.uploaded_by !== profile.id
  ) {
    return { ok: false, error: "Unggahan tidak ditemukan." };
  }

  const file = await loadFile(supabase, data.file_id);

  if (!file || file.deleted_at) {
    return { ok: false, error: "Berkas tidak ditemukan." };
  }

  const expectedPath = versionPath(file.workspace_id, file.id, version.id);

  if (version.storage_path !== expectedPath || data.path !== expectedPath) {
    return { ok: false, error: "Lokasi berkas tidak valid." };
  }

  const role = await loadRole(supabase, null, file.id);

  if (!canContributeDrive(role)) {
    return {
      ok: false,
      error: "Anda tidak memiliki akses untuk menyimpan versi berkas ini.",
    };
  }

  const { data: info, error: infoError } = await supabase.storage
    .from(DRIVE_BUCKET)
    .info(data.path);

  if (infoError || !info) {
    console.error("finalizeDriveUpload: info", infoError?.message);
    await removePreparedVersion(
      file.id,
      version.id,
      DRIVE_BUCKET,
      data.path,
    );
    return {
      ok: false,
      error: "Berkas belum selesai diunggah. Coba lagi.",
    };
  }

  const infoRecord = info as unknown as Record<string, unknown>;
  const size = Number(infoRecord.size ?? 0);

  if (!Number.isFinite(size) || size <= 0) {
    await removePreparedVersion(
      file.id,
      version.id,
      DRIVE_BUCKET,
      data.path,
    );
    return { ok: false, error: "Berkas kosong tidak dapat disimpan." };
  }

  if (size > MAX_DRIVE_FILE_SIZE) {
    await removePreparedVersion(
      file.id,
      version.id,
      DRIVE_BUCKET,
      data.path,
    );
    return { ok: false, error: "Ukuran melebihi 20 MB." };
  }

  return {
    ok: true,
    file_id: file.id,
    version_id: version.id,
    version_number: version.version_number,
  };
}

export async function discardDriveUpload(
  input: z.input<typeof discardDriveUploadSchema>,
): Promise<ActionResult> {
  const parsed = discardDriveUploadSchema.safeParse(input);

  if (!parsed.success) {
    return { ok: false, error: firstIssue(parsed.error) };
  }

  const profile = await requireProfile();

  if (!parsed.data.version_id) {
    return { ok: false, error: "Unggahan tidak ditemukan." };
  }

  try {
    const admin = createAdminClient();
    const { data: version, error } = await admin
      .from("drive_file_versions")
      .select("id, file_id, storage_bucket, storage_path, uploaded_by")
      .eq("file_id", parsed.data.file_id)
      .eq("id", parsed.data.version_id)
      .maybeSingle();

    if (error || !version || version.uploaded_by !== profile.id) {
      return { ok: false, error: "Unggahan tidak ditemukan." };
    }

    await removePreparedVersion(
      version.file_id,
      version.id,
      version.storage_bucket,
      version.storage_path,
    );

    return { ok: true };
  } catch (error) {
    console.error(
      "discardDriveUpload: failed",
      error instanceof Error ? error.message : error,
    );
    return { ok: false, error: "Unggahan gagal dibatalkan." };
  }
}

// ---------------------------------------------------------------------------
// Izin dan pewarisan
// ---------------------------------------------------------------------------

async function loadTarget(
  supabase: Client,
  targetType: "folder" | "file",
  targetId: string,
) {
  if (targetType === "folder") {
    const folder = await loadFolder(supabase, targetId);
    return folder && !folder.deleted_at
      ? { id: folder.id, workspace_id: folder.workspace_id }
      : null;
  }

  const file = await loadFile(supabase, targetId);
  return file && !file.deleted_at
    ? { id: file.id, workspace_id: file.workspace_id }
    : null;
}

export async function shareDriveTarget(
  input: z.input<typeof shareDriveTargetSchema>,
): Promise<ActionResult> {
  const parsed = shareDriveTargetSchema.safeParse(input);

  if (!parsed.success) {
    return { ok: false, error: firstIssue(parsed.error) };
  }

  const profile = await requireProfile();
  const supabase = await createClient();
  const data = parsed.data;
  const target = await loadTarget(supabase, data.target_type, data.target_id);

  if (!target) {
    return {
      ok: false,
      error: "Folder tidak ditemukan atau Anda tidak memiliki akses.",
    };
  }

  const callerRole = await loadRole(
    supabase,
    data.target_type === "folder" ? target.id : null,
    data.target_type === "file" ? target.id : null,
  );

  if (!canEditDrive(callerRole)) {
    return {
      ok: false,
      error: "Hanya pemilik atau editor yang dapat membagikan item ini.",
    };
  }

  if (data.role === "owner" && !canOwnDrive(callerRole)) {
    return {
      ok: false,
      error: "Hanya pemilik yang dapat memberikan peran pemilik.",
    };
  }

  let existingQuery = supabase
    .from("drive_permissions")
    .select("id")
    .eq("workspace_id", target.workspace_id)
    .eq("principal_type", data.principal_type);

  existingQuery =
    data.target_type === "folder"
      ? existingQuery.eq("folder_id", target.id)
      : existingQuery.eq("file_id", target.id);

  existingQuery =
    data.principal_id === null
      ? existingQuery.is("principal_id", null)
      : existingQuery.eq("principal_id", data.principal_id);

  const { data: existing, error: existingError } =
    await existingQuery.maybeSingle();

  if (existingError) {
    console.error("shareDriveTarget: existing", existingError.message);
    return { ok: false, error: "Izin gagal dibagikan. Coba lagi." };
  }

  if (existing?.id) {
    const { error } = await supabase
      .from("drive_permissions")
      .update({ role: data.role, granted_by: profile.id })
      .eq("id", existing.id);

    if (error) {
      console.error("shareDriveTarget: update", error.message);
      return {
        ok: false,
        error: describeError(error, "Izin gagal diperbarui. Coba lagi."),
      };
    }

    return { ok: true };
  }

  const { error } = await supabase.from("drive_permissions").insert({
    workspace_id: target.workspace_id,
    folder_id: data.target_type === "folder" ? target.id : null,
    file_id: data.target_type === "file" ? target.id : null,
    principal_type: data.principal_type,
    principal_id: data.principal_id,
    role: data.role,
    granted_by: profile.id,
  });

  if (error) {
    console.error("shareDriveTarget: insert", error.message);
    return {
      ok: false,
      error: describeError(error, "Izin gagal dibagikan. Coba lagi."),
    };
  }

  return { ok: true };
}

export async function revokeDrivePermission(
  input: z.input<typeof revokeDrivePermissionSchema>,
): Promise<ActionResult> {
  const parsed = revokeDrivePermissionSchema.safeParse(input);

  if (!parsed.success) {
    return { ok: false, error: firstIssue(parsed.error) };
  }

  await requireProfile();
  const supabase = await createClient();

  const { data: permission, error: loadError } = await supabase
    .from("drive_permissions")
    .select("id, folder_id, file_id, role")
    .eq("id", parsed.data.permission_id)
    .maybeSingle();

  if (loadError || !permission) {
    return { ok: false, error: "Izin tidak ditemukan." };
  }

  const callerRole = await loadRole(
    supabase,
    permission.folder_id,
    permission.file_id,
  );

  if (!canEditDrive(callerRole)) {
    return {
      ok: false,
      error: "Hanya pemilik atau editor yang dapat mencabut izin ini.",
    };
  }

  if (permission.role === "owner" && !canOwnDrive(callerRole)) {
    return {
      ok: false,
      error: "Hanya pemilik yang dapat mencabut peran pemilik.",
    };
  }

  const { error } = await supabase
    .from("drive_permissions")
    .delete()
    .eq("id", permission.id);

  if (error) {
    console.error("revokeDrivePermission: delete", error.message);
    return {
      ok: false,
      error: describeError(error, "Izin gagal dicabut. Coba lagi."),
    };
  }

  return { ok: true };
}

export async function setDriveInheritance(
  input: z.input<typeof setDriveInheritanceSchema>,
): Promise<ActionResult> {
  const parsed = setDriveInheritanceSchema.safeParse(input);

  if (!parsed.success) {
    return { ok: false, error: firstIssue(parsed.error) };
  }

  await requireProfile();
  const supabase = await createClient();

  const { error } = await supabase.rpc("drive_set_inheritance", {
    p_folder: parsed.data.folder_id,
    p_restrict: parsed.data.restrict,
  });

  if (error) {
    console.error("setDriveInheritance: failed", error.message);
    return {
      ok: false,
      error: describeError(
        error,
        "Pewarisan akses gagal diubah. Coba lagi.",
      ),
    };
  }

  return { ok: true };
}

export async function requestDriveAccess(
  input: z.input<typeof requestDriveAccessSchema>,
): Promise<ActionResult> {
  const parsed = requestDriveAccessSchema.safeParse(input);

  if (!parsed.success) {
    return { ok: false, error: firstIssue(parsed.error) };
  }

  await requireProfile();
  const supabase = await createClient();

  const { error } = await supabase.rpc("drive_request_access", {
    p_file: parsed.data.file_id,
    p_task: parsed.data.task_id ?? undefined,
  });

  if (error) {
    console.error("requestDriveAccess: failed", error.message);
    return {
      ok: false,
      error: describeError(error, "Permintaan akses gagal dikirim. Coba lagi."),
    };
  }

  return { ok: true };
}

// ---------------------------------------------------------------------------
// Bintang, tempat sampah, dan pemulihan
// ---------------------------------------------------------------------------

export async function toggleDriveStar(
  input: z.input<typeof starDriveItemSchema>,
): Promise<{ ok: true; starred: boolean } | { ok: false; error: string }> {
  const parsed = starDriveItemSchema.safeParse(input);

  if (!parsed.success) {
    return { ok: false, error: firstIssue(parsed.error) };
  }

  const profile = await requireProfile();
  const supabase = await createClient();
  const data = parsed.data;
  const column = data.target_type === "folder" ? "folder_id" : "file_id";
  const role = await loadRole(
    supabase,
    data.target_type === "folder" ? data.target_id : null,
    data.target_type === "file" ? data.target_id : null,
  );

  if (!role) {
    return {
      ok: false,
      error: "Folder tidak ditemukan atau Anda tidak memiliki akses.",
    };
  }

  const { data: existing, error: existingError } = await supabase
    .from("drive_stars")
    .select("user_id")
    .eq("user_id", profile.id)
    .eq(column, data.target_id)
    .maybeSingle();

  if (existingError) {
    console.error("toggleDriveStar: existing", existingError.message);
    return { ok: false, error: "Bintang gagal diubah. Coba lagi." };
  }

  if (data.starred && !existing) {
    const { error } = await supabase.from("drive_stars").insert({
      user_id: profile.id,
      folder_id: data.target_type === "folder" ? data.target_id : null,
      file_id: data.target_type === "file" ? data.target_id : null,
    });

    if (error && error.code !== "23505") {
      console.error("toggleDriveStar: insert", error.message);
      return { ok: false, error: "Bintang gagal disimpan. Coba lagi." };
    }
  }

  if (!data.starred && existing) {
    const { error } = await supabase
      .from("drive_stars")
      .delete()
      .eq("user_id", profile.id)
      .eq(column, data.target_id);

    if (error) {
      console.error("toggleDriveStar: delete", error.message);
      return { ok: false, error: "Bintang gagal dihapus. Coba lagi." };
    }
  }

  return { ok: true, starred: data.starred };
}

export async function deleteDriveItems(
  input: z.input<typeof deleteDriveItemsSchema>,
): Promise<ActionResult> {
  const parsed = deleteDriveItemsSchema.safeParse(input);

  if (!parsed.success) {
    return { ok: false, error: firstIssue(parsed.error) };
  }

  await requireProfile();
  const supabase = await createClient();
  const ids = [...new Set(parsed.data.ids)];

  const [folderResult, fileResult] = await Promise.all([
    supabase.from("drive_folders").select("id").in("id", ids),
    supabase.from("drive_files").select("id").in("id", ids),
  ]);

  if (folderResult.error || fileResult.error) {
    console.error(
      "deleteDriveItems: load",
      folderResult.error?.message ?? fileResult.error?.message,
    );
    return { ok: false, error: "Sebagian item tidak dapat dimuat. Coba lagi." };
  }

  const folderIds = new Set((folderResult.data ?? []).map((row) => row.id));
  const fileIds = new Set((fileResult.data ?? []).map((row) => row.id));

  if (folderIds.size + fileIds.size !== ids.length) {
    return { ok: false, error: "Sebagian item tidak ditemukan." };
  }

  const batch = randomUUID();

  for (const id of ids) {
    const { error } = folderIds.has(id)
      ? await supabase.rpc("drive_soft_delete_folder", {
          p_folder: id,
          p_batch: batch,
        })
      : await supabase.rpc("drive_soft_delete_file", {
          p_file: id,
          p_batch: batch,
        });

    if (error) {
      console.error("deleteDriveItems: rpc", error.message);
      return {
        ok: false,
        error: describeError(
          error,
          "Item gagal dipindahkan ke tempat sampah. Coba lagi.",
        ),
      };
    }
  }

  return { ok: true };
}

export async function restoreDriveItems(
  input: z.input<typeof restoreDriveItemsSchema>,
): Promise<{ ok: true; restored: number } | { ok: false; error: string }> {
  const parsed = restoreDriveItemsSchema.safeParse(input);

  if (!parsed.success) {
    return { ok: false, error: firstIssue(parsed.error) };
  }

  await requireProfile();
  const supabase = await createClient();
  const target = parsed.data.target_folder_id ?? undefined;
  let restored = 0;

  for (const item of parsed.data.items) {
    const { error } =
      item.target_type === "folder"
        ? await supabase.rpc("drive_restore_folder", {
            p_folder: item.id,
            p_parent: target,
          })
        : await supabase.rpc("drive_restore_file", {
            p_file: item.id,
            p_folder: target,
          });

    if (error) {
      console.error("restoreDriveItems: rpc", error.message);
      return {
        ok: false,
        error: describeError(error, "Item gagal dipulihkan. Coba lagi."),
      };
    }

    restored += 1;
  }

  return { ok: true, restored };
}

export async function permanentlyDeleteDriveItems(
  input: z.input<typeof permanentDeleteSchema>,
): Promise<PermanentDeleteResult> {
  const parsed = permanentDeleteSchema.safeParse(input);

  if (!parsed.success) {
    return { ok: false, error: firstIssue(parsed.error) };
  }

  await requireProfile();
  const supabase = await createClient();

  let taskLinkCount = 0;
  const validated: { type: "folder" | "file"; id: string }[] = [];

  for (const item of parsed.data.items) {
    if (item.target_type === "folder") {
      const folder = await loadFolder(supabase, item.id);

      if (!folder || folder.deleted_at === null) {
        return {
          ok: false,
          error: "Folder tidak ditemukan di tempat sampah.",
        };
      }

      const role = await loadRole(supabase, folder.id, null);

      if (!canOwnDrive(role)) {
        return {
          ok: false,
          error: "Hanya pemilik yang dapat menghapus permanen.",
        };
      }

      taskLinkCount += await getDriveFolderTaskLinkCount(supabase, [folder.id]);

      try {
        const admin = createAdminClient();
        const { data: descendants } = await admin
          .from("drive_folder_closure")
          .select("descendant_id")
          .eq("ancestor_id", folder.id);

        const folderIds = (descendants ?? []).map(
          (row) => row.descendant_id,
        );

        if (folderIds.length > 0) {
          const { data: files } = await admin
            .from("drive_files")
            .select("id")
            .in("folder_id", folderIds);

          const fileIds = (files ?? []).map((row) => row.id);

          if (fileIds.length > 0) {
            const { count } = await admin
              .from("task_file_links")
              .select("id", { count: "exact", head: true })
              .in("file_id", fileIds);

            taskLinkCount += count ?? 0;
          }
        }
      } catch (error) {
        console.error(
          "permanentlyDeleteDriveItems: count folder",
          error instanceof Error ? error.message : error,
        );
      }
    } else {
      const file = await loadFile(supabase, item.id);

      if (!file || file.deleted_at === null) {
        return {
          ok: false,
          error: "Berkas tidak ditemukan di tempat sampah.",
        };
      }

      const role = await loadRole(supabase, null, file.id);

      if (!canOwnDrive(role)) {
        return {
          ok: false,
          error: "Hanya pemilik yang dapat menghapus permanen.",
        };
      }

      try {
        const admin = createAdminClient();
        const { count } = await admin
          .from("task_file_links")
          .select("id", { count: "exact", head: true })
          .eq("file_id", file.id);

        taskLinkCount += count ?? 0;
      } catch (error) {
        console.error(
          "permanentlyDeleteDriveItems: count file",
          error instanceof Error ? error.message : error,
        );
      }
    }

    validated.push({ type: item.target_type, id: item.id });
  }

  if (taskLinkCount > 0 && !parsed.data.acknowledge_task_links) {
    return {
      ok: false,
      error: `Item ini masih dipakai di ${taskLinkCount} tugas. Hapus permanen tetap akan memutus lampiran tugas.`,
      task_link_count: taskLinkCount,
    };
  }

  const objects: { bucket: string; path: string }[] = [];

  for (const item of validated) {
    const { data, error } =
      item.type === "folder"
        ? await supabase.rpc("drive_permanently_delete_folder", {
            p_folder: item.id,
          })
        : await supabase.rpc("drive_permanently_delete_file", {
            p_file: item.id,
          });

    if (error) {
      console.error("permanentlyDeleteDriveItems: rpc", error.message);
      return {
        ok: false,
        error: describeError(error, "Item gagal dihapus permanen. Coba lagi."),
      };
    }

    for (const row of data ?? []) {
      objects.push({ bucket: row.storage_bucket, path: row.storage_path });
    }
  }

  await removeStorageObjects(objects);

  return { ok: true, deleted: validated.length };
}

// ---------------------------------------------------------------------------
// Integrasi tugas
// ---------------------------------------------------------------------------

async function canEditTask(supabase: Client, taskId: string) {
  const { data, error } = await supabase.rpc("can_edit_task", {
    target_task: taskId,
  });

  if (error) {
    console.error("canEditTask: failed", error.message);
    return false;
  }

  return data === true;
}

export async function linkTaskDriveFile(
  input: z.input<typeof taskFileLinkSchema>,
): Promise<{ ok: true; link_id: string } | { ok: false; error: string }> {
  const parsed = taskFileLinkSchema.safeParse(input);

  if (!parsed.success) {
    return { ok: false, error: firstIssue(parsed.error) };
  }

  const profile = await requireProfile();
  const supabase = await createClient();
  const data = parsed.data;

  if (!(await canEditTask(supabase, data.task_id))) {
    return {
      ok: false,
      error: "Anda tidak memiliki akses untuk mengubah lampiran tugas ini.",
    };
  }

  const file = await loadFile(supabase, data.file_id);

  if (!file || file.deleted_at) {
    return { ok: false, error: "Berkas tidak ditemukan." };
  }

  const role = await loadRole(supabase, null, file.id);

  if (!canContributeDrive(role)) {
    return {
      ok: false,
      error: "Anda tidak memiliki akses untuk melampirkan berkas ini.",
    };
  }

  if (data.share_with_task_viewers && !canEditDrive(role)) {
    return {
      ok: false,
      error:
        "Hanya pemilik atau editor yang dapat membagikan berkas ke pengikut tugas.",
    };
  }

  if (data.version_id) {
    const version = await loadVersion(supabase, data.version_id);

    if (!version || version.file_id !== file.id) {
      return { ok: false, error: "Versi berkas tidak valid." };
    }
  }

  const { data: existing, error: existingError } = await supabase
    .from("task_file_links")
    .select("id")
    .eq("task_id", data.task_id)
    .eq("file_id", file.id)
    .maybeSingle();

  if (existingError) {
    console.error("linkTaskDriveFile: existing", existingError.message);
    return { ok: false, error: "Lampiran gagal disimpan. Coba lagi." };
  }

  if (existing?.id) {
    const { error } = await supabase
      .from("task_file_links")
      .update({
        version_id: data.version_id,
        share_with_task_viewers: data.share_with_task_viewers,
      })
      .eq("id", existing.id);

    if (error) {
      console.error("linkTaskDriveFile: update", error.message);
      return {
        ok: false,
        error: describeError(error, "Lampiran gagal disimpan. Coba lagi."),
      };
    }

    return { ok: true, link_id: existing.id };
  }

  const { data: link, error } = await supabase
    .from("task_file_links")
    .insert({
      task_id: data.task_id,
      file_id: file.id,
      version_id: data.version_id,
      share_with_task_viewers: data.share_with_task_viewers,
      linked_by: profile.id,
    })
    .select("id")
    .single();

  if (error || !link) {
    console.error("linkTaskDriveFile: insert", error?.message);
    return {
      ok: false,
      error: describeError(error, "Lampiran gagal disimpan. Coba lagi."),
    };
  }

  return { ok: true, link_id: link.id };
}

export async function updateTaskFileLink(
  input: z.input<typeof updateTaskFileLinkSchema>,
): Promise<ActionResult> {
  const parsed = updateTaskFileLinkSchema.safeParse(input);

  if (!parsed.success) {
    return { ok: false, error: firstIssue(parsed.error) };
  }

  await requireProfile();
  const supabase = await createClient();
  const data = parsed.data;

  const { data: link, error: loadError } = await supabase
    .from("task_file_links")
    .select("id, task_id, file_id")
    .eq("id", data.link_id)
    .maybeSingle();

  if (loadError || !link) {
    return { ok: false, error: "Lampiran tidak ditemukan." };
  }

  if (!(await canEditTask(supabase, link.task_id))) {
    return {
      ok: false,
      error: "Anda tidak memiliki akses untuk mengubah lampiran tugas ini.",
    };
  }

  const role = await loadRole(supabase, null, link.file_id);

  if (!canContributeDrive(role)) {
    return {
      ok: false,
      error: "Anda tidak memiliki akses untuk mengubah lampiran ini.",
    };
  }

  if (data.share_with_task_viewers && !canEditDrive(role)) {
    return {
      ok: false,
      error:
        "Hanya pemilik atau editor yang dapat membagikan berkas ke pengikut tugas.",
    };
  }

  if (data.version_id) {
    const version = await loadVersion(supabase, data.version_id);

    if (!version || version.file_id !== link.file_id) {
      return { ok: false, error: "Versi berkas tidak valid." };
    }
  }

  const { error } = await supabase
    .from("task_file_links")
    .update({
      version_id: data.version_id,
      share_with_task_viewers: data.share_with_task_viewers,
    })
    .eq("id", link.id);

  if (error) {
    console.error("updateTaskFileLink: update", error.message);
    return {
      ok: false,
      error: describeError(error, "Lampiran gagal diperbarui. Coba lagi."),
    };
  }

  return { ok: true };
}

export async function unlinkTaskFile(
  input: z.input<typeof unlinkTaskFileSchema>,
): Promise<ActionResult> {
  const parsed = unlinkTaskFileSchema.safeParse(input);

  if (!parsed.success) {
    return { ok: false, error: firstIssue(parsed.error) };
  }

  await requireProfile();
  const supabase = await createClient();

  const { error } = await supabase
    .from("task_file_links")
    .delete()
    .eq("id", parsed.data.link_id);

  if (error) {
    console.error("unlinkTaskFile: delete", error.message);
    return {
      ok: false,
      error: describeError(error, "Lampiran gagal dilepas. Coba lagi."),
    };
  }

  return { ok: true };
}

/**
 * Unggah dari perangkat untuk lampiran tugas. Folder tujuan wajib dipilih
 * pengguna dan harus berada di ruang kerja tempat ia dapat berkontribusi.
 */
export async function prepareTaskDeviceUpload(
  input: z.input<typeof taskDeviceUploadSchema>,
): Promise<PrepareDriveUploadResult> {
  const parsed = taskDeviceUploadSchema.safeParse(input);

  if (!parsed.success) {
    return { ok: false, error: firstIssue(parsed.error) };
  }

  const profile = await requireProfile();
  const supabase = await createClient();
  const data = parsed.data;

  const { data: task, error: taskError } = await supabase
    .from("tasks")
    .select("id, team_id, unit_id")
    .eq("id", data.task_id)
    .maybeSingle();

  if (taskError || !task) {
    return { ok: false, error: "Tugas tidak ditemukan." };
  }

  if (!(await canEditTask(supabase, task.id))) {
    return {
      ok: false,
      error: "Anda tidak memiliki akses untuk mengubah lampiran tugas ini.",
    };
  }

  const mime = resolveDriveMime({ name: data.file_name, type: data.mime_type });

  if (!mime || mime !== data.mime_type) {
    return { ok: false, error: "Jenis berkas tidak didukung." };
  }

  const folder = await loadFolder(supabase, data.folder_id);

  if (!folder || folder.deleted_at) {
    return {
      ok: false,
      error: "Folder tujuan unggahan tidak ditemukan.",
    };
  }

  const folderRole = await loadRole(supabase, folder.id, null);

  if (!canContributeDrive(folderRole)) {
    return {
      ok: false,
      error: "Anda tidak dapat mengunggah ke folder tujuan ini.",
    };
  }

  const siblings = await loadSiblings(supabase, folder.id);
  const name = uniqueDriveName(data.file_name, siblingNames(siblings));
  const result = await createFileWithTicket(supabase, {
    profileId: profile.id,
    folder,
    name,
    fileName: data.file_name,
    size: data.size,
    mimeType: data.mime_type,
    note: null,
  });

  if (!result.ok) {
    return result;
  }

  return {
    ok: true,
    upload: { ...result.upload, task_id: task.id },
  };
}

// ---------------------------------------------------------------------------
// Data untuk dialog dan pencarian
// ---------------------------------------------------------------------------

export type DriveShareDataResult =
  | { ok: true; data: DriveShareTargetData }
  | { ok: false; error: string };

export async function loadDriveShareData(
  targetType: "folder" | "file",
  targetId: string,
): Promise<DriveShareDataResult> {
  if (!z.uuid().safeParse(targetId).success) {
    return { ok: false, error: "Data yang dikirim tidak valid." };
  }

  const supabase = await createClient();
  const data = await getDriveShareData(supabase, targetType, targetId);

  if (!data) {
    return {
      ok: false,
      error: "Folder tidak ditemukan atau Anda tidak memiliki akses.",
    };
  }

  return { ok: true, data };
}

export type DriveFileDetailResult =
  | { ok: true; detail: DriveFileDetail }
  | { ok: false; error: string };

export async function loadDriveFileDetail(
  fileId: string,
): Promise<DriveFileDetailResult> {
  if (!z.uuid().safeParse(fileId).success) {
    return { ok: false, error: "Data yang dikirim tidak valid." };
  }

  const supabase = await createClient();
  return getDriveFileDetail(supabase, fileId);
}

export async function loadDriveDownloadUrl(
  fileId: string,
  versionId: string | null,
): Promise<{ ok: true; url: string } | { ok: false; error: string }> {
  if (!z.uuid().safeParse(fileId).success) {
    return { ok: false, error: "Data yang dikirim tidak valid." };
  }

  if (versionId && !z.uuid().safeParse(versionId).success) {
    return { ok: false, error: "Data yang dikirim tidak valid." };
  }

  const supabase = await createClient();
  return getDriveDownloadUrl(supabase, fileId, versionId);
}

export async function loadDriveFolderOptions(
  parentId: string | null,
): Promise<DriveFolderOption[]> {
  if (parentId && !z.uuid().safeParse(parentId).success) {
    return [];
  }

  const supabase = await createClient();
  return getDriveFolderOptions(supabase, parentId);
}

export async function searchTaskDriveFiles(
  query: string,
): Promise<DriveFileDetail["file"][]> {
  const supabase = await createClient();
  return searchDriveFilesForTask(supabase, query);
}

export async function searchTaskDriveFolders(
  query: string,
): Promise<DriveFolderOption[]> {
  const supabase = await createClient();
  return searchDriveFoldersForTask(supabase, query);
}

export type LinkTaskFolderResult =
  | { ok: true; link_id: string }
  | { ok: false; error: string };

export async function linkTaskDriveFolder(
  input: z.input<typeof taskFolderLinkSchema>,
): Promise<LinkTaskFolderResult> {
  const parsed = taskFolderLinkSchema.safeParse(input);

  if (!parsed.success) {
    return { ok: false, error: firstIssue(parsed.error) };
  }

  const profile = await requireProfile();
  const supabase = await createClient();
  const data = parsed.data;

  if (!(await canEditTask(supabase, data.task_id))) {
    return {
      ok: false,
      error: "Anda tidak memiliki akses untuk mengubah lampiran tugas ini.",
    };
  }

  const folder = await loadFolder(supabase, data.folder_id);

  if (!folder || folder.deleted_at) {
    return { ok: false, error: "Folder tidak ditemukan." };
  }

  const role = await loadRole(supabase, folder.id, null);

  if (!role) {
    return {
      ok: false,
      error: "Anda tidak memiliki akses ke folder ini.",
    };
  }

  const { data: link, error } = await supabase
    .from("task_folder_links")
    .insert({
      task_id: data.task_id,
      folder_id: folder.id,
      linked_by: profile.id,
    })
    .select("id")
    .single();

  if (error) {
    console.error("linkTaskDriveFolder: insert", error.message);

    if (error.code === "23505") {
      return {
        ok: false,
        error: "Folder ini sudah ditautkan ke tugas.",
      };
    }

    return {
      ok: false,
      error: describeError(error, "Folder gagal ditautkan. Coba lagi."),
    };
  }

  return { ok: true, link_id: link.id };
}

export type CreateTaskDriveFolderResult =
  | { ok: true; link_id: string; folder_id: string }
  | { ok: false; error: string };

/**
 * Buat folder di dalam folder tujuan lalu tautkan ke tugas dalam satu RPC,
 * sehingga folder tidak tertinggal bila penautan gagal.
 */
export async function createTaskDriveFolder(
  input: z.input<typeof createTaskFolderSchema>,
): Promise<CreateTaskDriveFolderResult> {
  const parsed = createTaskFolderSchema.safeParse(input);

  if (!parsed.success) {
    return { ok: false, error: firstIssue(parsed.error) };
  }

  await requireProfile();
  const supabase = await createClient();
  const data = parsed.data;

  const { data: rows, error } = await supabase.rpc(
    "create_task_drive_folder",
    {
      p_task: data.task_id,
      p_parent: data.parent_id,
      p_name: data.name,
      p_description: data.description,
    },
  );

  if (error) {
    console.error("createTaskDriveFolder: failed", error.message);
    return {
      ok: false,
      error: describeError(
        error,
        "Folder gagal dibuat dan ditautkan. Coba lagi.",
      ),
    };
  }

  const row = rows?.[0];

  if (!row?.link_id || !row.folder_id) {
    return {
      ok: false,
      error: "Folder gagal dibuat dan ditautkan. Coba lagi.",
    };
  }

  return { ok: true, link_id: row.link_id, folder_id: row.folder_id };
}

export async function unlinkTaskDriveFolder(
  input: z.input<typeof unlinkTaskFolderSchema>,
): Promise<ActionResult> {
  const parsed = unlinkTaskFolderSchema.safeParse(input);

  if (!parsed.success) {
    return { ok: false, error: firstIssue(parsed.error) };
  }

  await requireProfile();
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("task_folder_links")
    .delete()
    .eq("id", parsed.data.link_id)
    .select("id");

  if (error) {
    console.error("unlinkTaskDriveFolder: delete", error.message);
    return {
      ok: false,
      error: describeError(error, "Tautan folder gagal dilepas. Coba lagi."),
    };
  }

  if (!data || data.length === 0) {
    return {
      ok: false,
      error: "Anda tidak memiliki akses untuk melepas tautan folder ini.",
    };
  }

  return { ok: true };
}

export async function requestTaskFolderAccess(
  input: z.input<typeof requestTaskFolderAccessSchema>,
): Promise<ActionResult> {
  const parsed = requestTaskFolderAccessSchema.safeParse(input);

  if (!parsed.success) {
    return { ok: false, error: firstIssue(parsed.error) };
  }

  await requireProfile();
  const supabase = await createClient();

  const { error } = await supabase.rpc("drive_request_folder_access", {
    p_folder: parsed.data.folder_id,
    p_task: parsed.data.task_id ?? undefined,
  });

  if (error) {
    console.error("requestTaskFolderAccess: failed", error.message);
    return {
      ok: false,
      error: describeError(error, "Permintaan akses gagal dikirim. Coba lagi."),
    };
  }

  return { ok: true };
}

export async function loadTaskFolderLinks(
  taskId: string,
): Promise<DriveTaskFolderLink[]> {
  if (!z.uuid().safeParse(taskId).success) return [];

  const supabase = await createClient();
  return getTaskFolderLinks(supabase, taskId);
}

export async function loadTaskFolderCreateLocation(
  taskId: string,
): Promise<TaskFolderCreateLocation | null> {
  if (!z.uuid().safeParse(taskId).success) return null;

  const supabase = await createClient();
  return getTaskFolderCreateLocation(supabase, taskId);
}

export async function loadTaskAttachmentSummary(
  taskId: string,
): Promise<TaskAttachmentSummary> {
  if (!z.uuid().safeParse(taskId).success) {
    return { folders: [], files: [] };
  }

  const supabase = await createClient();
  return getTaskAttachmentSummary(supabase, taskId);
}

export async function loadDriveFolderLinkedTasks(
  folderId: string,
): Promise<DriveFolderLinkedTask[]> {
  if (!z.uuid().safeParse(folderId).success) return [];

  const supabase = await createClient();
  return getDriveFolderLinkedTasks(supabase, folderId);
}

export async function loadDriveFolderLinkCount(
  folderIds: string[],
): Promise<number> {
  const ids = folderIds.filter((id) => z.uuid().safeParse(id).success);

  if (ids.length === 0) return 0;

  const supabase = await createClient();
  return getDriveFolderTaskLinkCount(supabase, ids);
}
