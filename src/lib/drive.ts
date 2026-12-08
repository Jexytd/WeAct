import { z } from "zod";
import type { Database } from "@/lib/database.types";

export const DRIVE_BUCKET = "drive";
export const DRIVE_LEGACY_BUCKET = "documents";
export const MAX_DRIVE_FILE_SIZE = 20 * 1024 * 1024;
/** Signed URLs are only valid for five minutes. */
export const DRIVE_SIGNED_URL_TTL = 5 * 60;
export const MAX_DRIVE_FOLDER_NAME = 120;
export const MAX_DRIVE_FILE_NAME = 255;
export const MAX_DRIVE_DESCRIPTION = 2000;
export const MAX_DRIVE_VERSION_NOTE = 500;
export const DRIVE_TRASH_DAYS = 30;
export const DRIVE_SEARCH_LIMIT = 50;

export const DRIVE_MIME_TYPES = [
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-powerpoint",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "text/csv",
  "text/plain",
  "image/png",
  "image/jpeg",
] as const;

export type DriveMimeType = (typeof DRIVE_MIME_TYPES)[number];

export const DRIVE_MIME_BY_EXTENSION: Record<string, DriveMimeType> = {
  pdf: "application/pdf",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ppt: "application/vnd.ms-powerpoint",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  csv: "text/csv",
  txt: "text/plain",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
};

export const DRIVE_ACCEPT =
  ".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.csv,.txt,.png,.jpg,.jpeg";

const ALLOWED_MIME = new Set<string>(DRIVE_MIME_TYPES);

export function driveExtension(name: string) {
  const index = name.lastIndexOf(".");
  if (index < 0 || index === name.length - 1) return "";
  return name.slice(index + 1).toLowerCase();
}

export function resolveDriveMime(file: {
  name: string;
  type?: string;
}): DriveMimeType | null {
  const fromExtension = DRIVE_MIME_BY_EXTENSION[driveExtension(file.name)];
  if (fromExtension) return fromExtension;
  if (file.type && ALLOWED_MIME.has(file.type)) {
    return file.type as DriveMimeType;
  }
  return null;
}

export type DriveFileValidation =
  | { ok: true; mimeType: DriveMimeType }
  | { ok: false; error: string };

export function validateDriveFile(file: {
  name: string;
  size: number;
  type?: string;
}): DriveFileValidation {
  if (file.size > MAX_DRIVE_FILE_SIZE) {
    return { ok: false, error: "Ukuran melebihi 20 MB" };
  }

  if (file.size <= 0) {
    return { ok: false, error: "Berkas kosong tidak dapat diunggah" };
  }

  const mimeType = resolveDriveMime(file);

  if (!mimeType) {
    return { ok: false, error: "Jenis berkas tidak didukung" };
  }

  return { ok: true, mimeType };
}

export type DriveFileKind =
  | "pdf"
  | "word"
  | "excel"
  | "powerpoint"
  | "text"
  | "image";

export const DRIVE_KIND_LABELS: Record<DriveFileKind, string> = {
  pdf: "PDF",
  word: "Word",
  excel: "Excel",
  powerpoint: "PowerPoint",
  text: "Teks",
  image: "Gambar",
};

/** Functional file colors, tuned for the warm paper background. */
export const DRIVE_KIND_COLORS: Record<DriveFileKind, string> = {
  pdf: "text-[#a63a2f]",
  word: "text-[#2f5d8a]",
  excel: "text-[#2f6b4a]",
  powerpoint: "text-[#b05a24]",
  text: "text-muted-foreground",
  image: "text-[#6a4b8a]",
};

const MIME_KIND: Record<string, DriveFileKind> = {
  "application/pdf": "pdf",
  "application/msword": "word",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document":
    "word",
  "application/vnd.ms-excel": "excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "excel",
  "text/csv": "excel",
  "application/vnd.ms-powerpoint": "powerpoint",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation":
    "powerpoint",
  "text/plain": "text",
  "image/png": "image",
  "image/jpeg": "image",
};

export function driveFileKind(mimeType: string | null | undefined) {
  if (!mimeType) return "word" as const;
  return MIME_KIND[mimeType] ?? ("word" as const);
}

export function isDrivePreviewable(mimeType: string | null | undefined) {
  const kind = driveFileKind(mimeType);
  return kind === "pdf" || kind === "image" || kind === "text";
}

export function isDriveTextPreview(mimeType: string | null | undefined) {
  return driveFileKind(mimeType) === "text";
}

export function formatDriveSize(bytes: number | null | undefined) {
  if (bytes === null || bytes === undefined || bytes <= 0) return "-";

  const units = ["B", "KB", "MB", "GB"];
  let value = bytes;
  let unit = 0;

  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }

  const formatted = new Intl.NumberFormat("id-ID", {
    maximumFractionDigits: value >= 10 || unit === 0 ? 0 : 1,
  }).format(value);

  return `${formatted} ${units[unit]}`;
}

export function driveCountLabel(count: number, singular: string, plural: string) {
  return `${count} ${count === 1 ? singular : plural}`;
}

// ---------------------------------------------------------------------------
// Peran dan izin
// ---------------------------------------------------------------------------

export type DriveRole = Database["public"]["Enums"]["drive_role"];
export type DrivePrincipalType =
  Database["public"]["Enums"]["drive_principal_type"];
export type DriveWorkspaceKind =
  Database["public"]["Enums"]["drive_workspace_kind"];

export const DRIVE_ROLES: DriveRole[] = [
  "viewer",
  "contributor",
  "editor",
  "owner",
];

export const DRIVE_ROLE_LABELS: Record<DriveRole, string> = {
  viewer: "Penonton",
  contributor: "Kontributor",
  editor: "Editor",
  owner: "Pemilik",
};

export const DRIVE_ROLE_DESCRIPTIONS: Record<DriveRole, string> = {
  viewer: "Dapat melihat dan mengunduh berkas.",
  contributor: "Dapat mengunggah serta mengubah berkas dan folder miliknya.",
  editor: "Dapat mengubah, memindahkan, dan membagikan semua isi folder.",
  owner: "Kendali penuh, termasuk menghapus permanen dan mengatur pemilik.",
};

export const DRIVE_PRINCIPAL_LABELS: Record<DrivePrincipalType, string> = {
  user: "Pengguna",
  team: "Tim",
  unit: "Unit",
  organization: "Seluruh organisasi",
};

export const DRIVE_WORKSPACE_KIND_LABELS: Record<DriveWorkspaceKind, string> = {
  team: "Ruang kerja tim",
  unit: "Ruang kerja unit",
  leadership: "Ruang kerja Pimpinan",
};

const ROLE_RANK: Record<DriveRole, number> = {
  viewer: 1,
  contributor: 2,
  editor: 3,
  owner: 4,
};

export function driveRoleRank(role: DriveRole | null | undefined) {
  if (!role) return 0;
  return ROLE_RANK[role];
}

export function highestDriveRole(
  roles: (DriveRole | null | undefined)[],
): DriveRole | null {
  let best: DriveRole | null = null;

  for (const role of roles) {
    if (role && driveRoleRank(role) > driveRoleRank(best)) {
      best = role;
    }
  }

  return best;
}

export function canViewDrive(role: DriveRole | null | undefined) {
  return driveRoleRank(role) >= 1;
}

export function canContributeDrive(role: DriveRole | null | undefined) {
  return driveRoleRank(role) >= 2;
}

export function canEditDrive(role: DriveRole | null | undefined) {
  return driveRoleRank(role) >= 3;
}

export function canOwnDrive(role: DriveRole | null | undefined) {
  return driveRoleRank(role) >= 4;
}

/** Pemilik/editor boleh memindahkan; kontributor hanya miliknya sendiri. */
export function canMoveDriveItem(
  role: DriveRole | null | undefined,
  actorId: string,
  ownerId: string,
) {
  if (canEditDrive(role)) return true;
  return role === "contributor" && actorId === ownerId;
}

export function canDeleteDriveItem(
  role: DriveRole | null | undefined,
  actorId: string,
  ownerId: string,
) {
  return canMoveDriveItem(role, actorId, ownerId);
}

/** Peran yang boleh diberikan aktor pada sebuah target. */
export function assignableDriveRoles(role: DriveRole | null | undefined) {
  if (role === "owner") return DRIVE_ROLES.slice();
  if (role === "editor") return ["viewer", "contributor", "editor"] as DriveRole[];
  return [] as DriveRole[];
}

// ---------------------------------------------------------------------------
// Nama, konflik, dan path
// ---------------------------------------------------------------------------

export const driveFolderNameSchema = z
  .string({ error: "Nama folder wajib diisi." })
  .trim()
  .min(1, "Nama folder wajib diisi.")
  .max(MAX_DRIVE_FOLDER_NAME, "Nama folder maksimal 120 karakter.")
  .refine((value) => !/[/\\]/.test(value), {
    error: "Nama folder tidak boleh mengandung / atau \\.",
  })
  .refine((value) => value !== "." && value !== "..", {
    error: "Nama folder tidak valid.",
  });

export const driveFileNameSchema = z
  .string({ error: "Nama berkas wajib diisi." })
  .trim()
  .min(1, "Nama berkas wajib diisi.")
  .max(MAX_DRIVE_FILE_NAME, "Nama berkas maksimal 255 karakter.")
  .refine((value) => !/[/\\]/.test(value), {
    error: "Nama berkas tidak boleh mengandung / atau \\.",
  });

export const driveDescriptionSchema = z
  .string()
  .trim()
  .max(MAX_DRIVE_DESCRIPTION, "Deskripsi maksimal 2000 karakter.");

export const driveVersionNoteSchema = z
  .string()
  .trim()
  .max(MAX_DRIVE_VERSION_NOTE, "Catatan versi maksimal 500 karakter.");

/** Pisahkan ekstensi tanpa memecah nama berawalan titik. */
export function splitDriveExtension(name: string) {
  const index = name.lastIndexOf(".");
  if (index <= 0 || index === name.length - 1) {
    return { base: name, extension: "" };
  }
  return { base: name.slice(0, index), extension: name.slice(index) };
}

/**
 * Nama unik di antara saudara sekandung, mis. "Laporan (2).pdf".
 * Perbandingan tidak peka huruf besar/kecil.
 */
export function uniqueDriveName(desired: string, existing: Iterable<string>) {
  const taken = new Set(
    Array.from(existing, (name) => name.trim().toLowerCase()),
  );

  const clean = desired.trim();
  if (!taken.has(clean.toLowerCase())) return clean;

  const { base, extension } = splitDriveExtension(clean);
  let counter = 2;

  while (counter < 10_000) {
    const candidate = `${base} (${counter})${extension}`;
    if (!taken.has(candidate.toLowerCase())) return candidate;
    counter += 1;
  }

  return `${base} (${Date.now()})${extension}`;
}

/** Nama folder awal dari judul tugas, dipangkas ke batas nama folder. */
export function defaultTaskFolderName(title: string) {
  const clean = title.trim();
  if (clean.length <= MAX_DRIVE_FOLDER_NAME) return clean;
  return clean.slice(0, MAX_DRIVE_FOLDER_NAME).trimEnd();
}

/** Saran nama saat nama folder sudah dipakai di folder induk. */
export function suggestTaskFolderName(name: string) {
  const suffix = " (2)";
  const clean = name.trim();
  if (clean.length + suffix.length <= MAX_DRIVE_FOLDER_NAME) {
    return `${clean}${suffix}`;
  }
  return `${clean
    .slice(0, MAX_DRIVE_FOLDER_NAME - suffix.length)
    .trimEnd()}${suffix}`;
}

export type DriveConflictStrategy = "auto" | "version" | "cancel";

// ---------------------------------------------------------------------------
// Breadcrumb
// ---------------------------------------------------------------------------

export type DriveBreadcrumbItem = { id: string; name: string };

type FolderParent = {
  id: string;
  name: string;
  parent_id: string | null;
  workspace_id?: string;
};

/**
 * Rantai folder dari akar sampai folder target. Bila sebagian leluhur tidak
 * terlihat (akses dibatasi), rantai dimulai dari leluhur pertama yang terlihat.
 */
export function buildDriveBreadcrumb(
  folders: FolderParent[],
  folderId: string,
): DriveBreadcrumbItem[] {
  const byId = new Map(folders.map((folder) => [folder.id, folder]));
  const chain: DriveBreadcrumbItem[] = [];

  let current = byId.get(folderId);
  let guard = 0;

  while (current && guard < 500) {
    chain.push({ id: current.id, name: current.name });
    current = current.parent_id ? byId.get(current.parent_id) : undefined;
    guard += 1;
  }

  return chain.reverse();
}

/** Semua id folder keturunan (termasuk dirinya) berdasarkan parent_id. */
export function driveDescendantIds(
  folders: Pick<FolderParent, "id" | "parent_id">[],
  folderId: string,
) {
  const byParent = new Map<string | null, string[]>();

  for (const folder of folders) {
    const list = byParent.get(folder.parent_id) ?? [];
    list.push(folder.id);
    byParent.set(folder.parent_id, list);
  }

  const result = new Set<string>([folderId]);
  const queue = [folderId];

  while (queue.length > 0) {
    const next = queue.shift();
    if (!next) continue;

    for (const child of byParent.get(next) ?? []) {
      if (!result.has(child)) {
        result.add(child);
        queue.push(child);
      }
    }
  }

  return result;
}

// ---------------------------------------------------------------------------
// Skema masukan server action
// ---------------------------------------------------------------------------

export const driveIdSchema = z.uuid("ID tidak valid.");

export const createDriveFolderSchema = z.object({
  workspace_id: driveIdSchema,
  parent_id: driveIdSchema,
  name: driveFolderNameSchema,
});

/** Folder baru langsung dari tugas: dibuat dan ditautkan dalam satu RPC. */
export const createTaskFolderSchema = z.object({
  task_id: driveIdSchema,
  parent_id: driveIdSchema,
  name: driveFolderNameSchema,
  description: driveDescriptionSchema.nullable().default(null),
});

export const renameDriveItemSchema = z.object({
  target_type: z.enum(["folder", "file"]),
  id: driveIdSchema,
  name: z.string().trim().min(1).max(MAX_DRIVE_FILE_NAME),
});

export const moveDriveItemsSchema = z.object({
  ids: z.array(driveIdSchema).min(1, "Pilih minimal satu item.").max(100),
  target_folder_id: driveIdSchema,
});

export const copyDriveFileSchema = z.object({
  file_id: driveIdSchema,
  target_folder_id: driveIdSchema,
  name: z.string().trim().min(1).max(MAX_DRIVE_FILE_NAME).optional(),
});

export const prepareDriveUploadSchema = z
  .object({
    folder_id: driveIdSchema,
    file_name: driveFileNameSchema,
    size: z
      .number({ error: "Ukuran berkas tidak valid." })
      .int()
      .min(1, "Berkas kosong tidak dapat diunggah")
      .max(MAX_DRIVE_FILE_SIZE, "Ukuran melebihi 20 MB"),
    mime_type: z.enum(DRIVE_MIME_TYPES, { error: "Jenis berkas tidak didukung" }),
    /** Null berarti klien belum memutuskan; server melaporkan konflik dulu. */
    conflict: z.enum(["auto", "version"]).nullable().default(null),
    existing_file_id: driveIdSchema.nullable().default(null),
    note: driveVersionNoteSchema.nullable().default(null),
  })
  .superRefine((value, context) => {
    if (value.conflict === "version" && value.existing_file_id === null) {
      context.addIssue({
        code: "custom",
        path: ["existing_file_id"],
        message: "Berkas tujuan versi baru wajib dipilih.",
      });
    }
  });

export const finalizeDriveUploadSchema = z.object({
  file_id: driveIdSchema,
  version_id: driveIdSchema,
  path: z.string().trim().min(1).max(800),
});

export const discardDriveUploadSchema = z.object({
  file_id: driveIdSchema,
  version_id: driveIdSchema.nullable().default(null),
});

export const newDriveVersionSchema = z.object({
  file_id: driveIdSchema,
  file_name: driveFileNameSchema,
  size: z
    .number({ error: "Ukuran berkas tidak valid." })
    .int()
    .min(1, "Berkas kosong tidak dapat diunggah")
    .max(MAX_DRIVE_FILE_SIZE, "Ukuran melebihi 20 MB"),
  mime_type: z.enum(DRIVE_MIME_TYPES, { error: "Jenis berkas tidak didukung" }),
  note: driveVersionNoteSchema.nullable().default(null),
});

export const deleteDriveItemsSchema = z.object({
  ids: z.array(driveIdSchema).min(1, "Pilih minimal satu item.").max(100),
});

export const restoreDriveItemsSchema = z.object({
  items: z
    .array(
      z.object({
        target_type: z.enum(["folder", "file"]),
        id: driveIdSchema,
      }),
    )
    .min(1, "Pilih minimal satu item."),
  target_folder_id: driveIdSchema.nullable().default(null),
});

export const permanentDeleteSchema = z.object({
  items: z
    .array(
      z.object({
        target_type: z.enum(["folder", "file"]),
        id: driveIdSchema,
      }),
    )
    .min(1, "Pilih minimal satu item."),
  acknowledge_task_links: z.boolean(),
});

export const shareDriveTargetSchema = z
  .object({
    target_type: z.enum(["folder", "file"]),
    target_id: driveIdSchema,
    principal_type: z.enum(["user", "team", "unit", "organization"]),
    principal_id: driveIdSchema.nullable(),
    role: z.enum(["viewer", "contributor", "editor", "owner"]),
  })
  .refine(
    (value) =>
      (value.principal_type === "organization" && value.principal_id === null) ||
      (value.principal_type !== "organization" && value.principal_id !== null),
    { error: "Penerima izin tidak valid.", path: ["principal_id"] },
  );

export const revokeDrivePermissionSchema = z.object({
  permission_id: driveIdSchema,
});

export const setDriveInheritanceSchema = z.object({
  folder_id: driveIdSchema,
  restrict: z.boolean(),
});

export const requestDriveAccessSchema = z.object({
  file_id: driveIdSchema,
  task_id: driveIdSchema.nullable().default(null),
});

export const starDriveItemSchema = z.object({
  target_type: z.enum(["folder", "file"]),
  target_id: driveIdSchema,
  starred: z.boolean(),
});

export const taskFileLinkSchema = z.object({
  task_id: driveIdSchema,
  file_id: driveIdSchema,
  version_id: driveIdSchema.nullable().default(null),
  share_with_task_viewers: z.boolean().default(false),
});

export const updateTaskFileLinkSchema = z.object({
  link_id: driveIdSchema,
  version_id: driveIdSchema.nullable().default(null),
  share_with_task_viewers: z.boolean(),
});

export const taskFolderLinkSchema = z.object({
  task_id: driveIdSchema,
  folder_id: driveIdSchema,
});

export const unlinkTaskFolderSchema = z.object({
  link_id: driveIdSchema,
});

export const requestTaskFolderAccessSchema = z.object({
  folder_id: driveIdSchema,
  task_id: driveIdSchema.nullable().default(null),
});

export const unlinkTaskFileSchema = z.object({
  link_id: driveIdSchema,
});

export const taskDeviceUploadSchema = z.object({
  task_id: driveIdSchema,
  folder_id: driveIdSchema,
  file_name: driveFileNameSchema,
  size: z
    .number({ error: "Ukuran berkas tidak valid." })
    .int()
    .min(1, "Berkas kosong tidak dapat diunggah")
    .max(MAX_DRIVE_FILE_SIZE, "Ukuran melebihi 20 MB"),
  mime_type: z.enum(DRIVE_MIME_TYPES, { error: "Jenis berkas tidak didukung" }),
  share_with_task_viewers: z.boolean().default(false),
});

export type CreateDriveFolderInput = z.infer<typeof createDriveFolderSchema>;
export type RenameDriveItemInput = z.infer<typeof renameDriveItemSchema>;
export type MoveDriveItemsInput = z.infer<typeof moveDriveItemsSchema>;
export type PrepareDriveUploadInput = z.infer<typeof prepareDriveUploadSchema>;
export type FinalizeDriveUploadInput = z.infer<
  typeof finalizeDriveUploadSchema
>;
export type NewDriveVersionInput = z.infer<typeof newDriveVersionSchema>;
export type ShareDriveTargetInput = z.infer<typeof shareDriveTargetSchema>;

// ---------------------------------------------------------------------------
// Model tampilan
// ---------------------------------------------------------------------------

export type DriveWorkspaceSummary = {
  id: string;
  kind: DriveWorkspaceKind;
  name: string;
  team_id: string | null;
  unit_id: string | null;
  root_id: string | null;
  role: DriveRole | null;
};

export type DriveFolderRow = {
  id: string;
  workspace_id: string;
  workspace_name: string;
  workspace_kind: DriveWorkspaceKind;
  parent_id: string | null;
  name: string;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  inherits_permissions: boolean;
  owner_name: string;
  role: DriveRole | null;
  starred: boolean;
  shared: boolean;
  deleted_at: string | null;
};

export type DriveFileRow = {
  id: string;
  workspace_id: string;
  workspace_name: string;
  workspace_kind: DriveWorkspaceKind;
  folder_id: string;
  folder_name: string;
  name: string;
  owner_id: string;
  owner_name: string;
  created_at: string;
  updated_at: string;
  size: number;
  mime_type: string;
  version_id: string | null;
  version_number: number | null;
  description: string | null;
  role: DriveRole | null;
  starred: boolean;
  shared: boolean;
  task_count: number;
  deleted_at: string | null;
  deleted_batch_id: string | null;
};

export type DriveListEntry =
  | { type: "folder"; folder: DriveFolderRow }
  | { type: "file"; file: DriveFileRow };

export type DriveCapabilities = {
  canUpload: boolean;
  canCreateFolder: boolean;
  canEdit: boolean;
  canShare: boolean;
  canDelete: boolean;
  canPermanentDelete: boolean;
};

export const EMPTY_DRIVE_CAPABILITIES: DriveCapabilities = {
  canUpload: false,
  canCreateFolder: false,
  canEdit: false,
  canShare: false,
  canDelete: false,
  canPermanentDelete: false,
};

export function driveCapabilities(role: DriveRole | null | undefined): DriveCapabilities {
  return {
    canUpload: canContributeDrive(role),
    canCreateFolder: canContributeDrive(role),
    canEdit: canEditDrive(role),
    canShare: canEditDrive(role),
    canDelete: canContributeDrive(role),
    canPermanentDelete: canOwnDrive(role),
  };
}

export type DriveBreadcrumb = {
  workspace: { id: string; name: string; kind: DriveWorkspaceKind } | null;
  items: DriveBreadcrumbItem[];
};

export type DriveVersionItem = {
  id: string;
  version_number: number;
  file_name: string;
  size: number;
  mime_type: string;
  note: string | null;
  uploaded_by: string;
  uploader_name: string;
  created_at: string;
  is_current: boolean;
};

export type DrivePermissionItem = {
  id: string;
  target_type: "folder" | "file";
  target_id: string;
  principal_type: DrivePrincipalType;
  principal_id: string | null;
  principal_name: string;
  role: DriveRole;
  granted_by: string | null;
  granter_name: string | null;
  created_at: string;
  inherited: boolean;
};

export type DrivePermissionCandidate = {
  type: DrivePrincipalType;
  id: string | null;
  name: string;
  description?: string;
};

export type DriveShareTargetData = {
  target_type: "folder" | "file";
  target_id: string;
  target_name: string;
  workspace_id: string;
  role: DriveRole;
  inherits_permissions: boolean | null;
  permissions: DrivePermissionItem[];
  candidates: DrivePermissionCandidate[];
  owner: DriveWorkspaceOwner | null;
};

export type DriveWorkspaceOwner = {
  owner_id: string | null;
  owner_name: string | null;
  position_title: string | null;
  source: string;
};

export type DriveAuditItem = {
  id: number;
  action: string;
  actor_name: string | null;
  occurred_at: string;
  changed_fields: string[] | null;
};

export type DriveTaskLinkInfo = {
  id: string;
  task_id: string;
  task_title: string;
  task_status: string;
  version_id: string | null;
  version_number: number | null;
  share_with_task_viewers: boolean;
};

export type DriveFileDetail = {
  file: DriveFileRow;
  versions: DriveVersionItem[];
  permissions: DrivePermissionItem[];
  candidates: DrivePermissionCandidate[];
  audit: DriveAuditItem[];
  task_links: DriveTaskLinkInfo[];
  folder_path: DriveBreadcrumbItem[];
  preview_url: string | null;
  download_url: string | null;
  text_preview: string | null;
};

export type DriveTaskAttachment = {
  link_id: string | null;
  file_id: string | null;
  name: string;
  version_number: number | null;
  version_id: string | null;
  locked_version: boolean;
  share_with_task_viewers: boolean;
  updated_at: string;
  mime_type: string | null;
  size: number | null;
  accessible: boolean;
  deleted: boolean;
  role: DriveRole | null;
  can_share: boolean;
  used_in_tasks: number;
  task_link_count: number;
};

export type DriveLegacyAttachment = {
  id: string;
  file_name: string;
  mime_type: string;
  size: number;
  created_at: string;
};

export type TaskDriveAttachmentData = {
  items: DriveTaskAttachment[];
  legacy: DriveLegacyAttachment[];
  folders: DriveTaskFolderLink[];
  canShare: boolean;
  default_workspace_id: string | null;
  default_folder_id: string | null;
  default_folder: DriveFolderOption | null;
  default_breadcrumb: DriveBreadcrumb | null;
};

export type TaskFolderLinkStatus =
  | "tersedia"
  | "akses_diperlukan"
  | "di_sampah"
  | "dihapus";

export type DriveTaskFolderLink = {
  link_id: string;
  folder_id: string | null;
  name: string;
  status: TaskFolderLinkStatus;
  workspace_id: string | null;
  workspace_name: string | null;
  workspace_kind: DriveWorkspaceKind | null;
  parent_id: string | null;
  breadcrumb: DriveBreadcrumbItem[] | null;
  subfolder_count: number | null;
  document_count: number | null;
  updated_at: string | null;
  owner_name: string | null;
  role: DriveRole | null;
  linked_at: string;
};

export type DriveTrashEntry = {
  type: "folder" | "file";
  id: string;
  name: string;
  workspace_id: string;
  workspace_name: string;
  parent_id: string | null;
  parent_name: string | null;
  deleted_at: string;
  size: number | null;
  mime_type: string | null;
  role: DriveRole | null;
  task_count: number;
};

export type DriveSearchResults = {
  files: DriveFileRow[];
  folders: DriveFolderRow[];
};

export type DriveHomeData = {
  workspaces: DriveWorkspaceSummary[];
  recent: DriveFileRow[];
};

export type DriveFolderOption = {
  id: string;
  name: string;
  parent_id: string | null;
  workspace_id: string;
  workspace_name: string;
  role: DriveRole | null;
  /** Leluhur folder ini yang terlihat, dipakai untuk catatan penautan. */
  ancestor_ids?: string[];
};

/** Rantai folder tujuan dari akar ruang kerja sampai folder terpilih. */
export type DriveFolderTrailItem = {
  id: string;
  name: string;
};

/** Lokasi awal pembuatan folder dari tugas beserta rantai breadcrumb-nya. */
export type TaskFolderCreateLocation = {
  folder: DriveFolderOption;
  trail: DriveFolderTrailItem[];
};

export type DriveMigrationMetric = {
  metric: string;
  before: number;
  after: number;
};

export type DriveMigrationRun = {
  run_at: string;
  conflicts: number;
  report: DriveMigrationMetric[];
};

export const DRIVE_EMPTY_TITLE = "Folder ini masih kosong";
export const DRIVE_EMPTY_DESCRIPTION =
  "Folder ini masih kosong. Seret file ke sini atau buat folder baru.";
export const DRIVE_DENIED_MESSAGE =
  "Folder tidak ditemukan atau Anda tidak memiliki akses";
export const DRIVE_ROOT_NAME = "Berkas";

export function driveWorkspaceHref(workspaceId: string) {
  return `/drive/workspace/${workspaceId}`;
}

export function driveFolderHref(folderId: string) {
  return `/drive/folder/${folderId}`;
}

export function driveFileHref(fileId: string) {
  return `/drive/file/${fileId}`;
}

export function driveItemHref(item: {
  type: "folder" | "file";
  id: string;
}) {
  return item.type === "folder"
    ? driveFolderHref(item.id)
    : driveFileHref(item.id);
}

export const DRIVE_SECTIONS = [
  { key: "mine", label: "Drive saya", href: "/drive" },
  { key: "shared", label: "Dibagikan dengan saya", href: "/drive/shared" },
  { key: "recent", label: "Terbaru", href: "/drive/recent" },
  { key: "starred", label: "Berbintang", href: "/drive/starred" },
  { key: "workspaces", label: "Ruang kerja", href: "/drive/workspaces" },
  { key: "trash", label: "Tempat sampah", href: "/drive/trash" },
] as const;

export type DriveSectionKey = (typeof DRIVE_SECTIONS)[number]["key"];

export function driveSectionFromPath(pathname: string): DriveSectionKey {
  if (pathname.startsWith("/drive/shared")) return "shared";
  if (pathname.startsWith("/drive/recent")) return "recent";
  if (pathname.startsWith("/drive/starred")) return "starred";
  if (pathname.startsWith("/drive/workspaces")) return "workspaces";
  if (pathname.startsWith("/drive/trash")) return "trash";
  return "mine";
}

/** Nama folder/berkas untuk dialog dan notifikasi. */
export function driveTargetLabel(
  target:
    | { type: "folder"; folder: { name: string } }
    | { type: "file"; file: { name: string } },
) {
  return target.type === "folder" ? target.folder.name : target.file.name;
}

export const DRIVE_UPLOAD_LABEL = "Unggah dari perangkat";
export const DRIVE_PICK_LABEL = "Pilih dari Drive";
export const DRIVE_RESTRICTED_LABEL = "File terbatas";
export const DRIVE_LEGACY_LABEL = "Lampiran lama";
export const DRIVE_ASK_OWNER_LABEL = "Minta pemilik membagikan";
