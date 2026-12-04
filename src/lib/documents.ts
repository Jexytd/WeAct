import { z } from "zod";
import type { AppRole } from "@/lib/roles";
import { sanitizeFileName } from "@/lib/task-comment-text";

export const DOCUMENTS_BUCKET = "documents";
export const MAX_DOCUMENT_SIZE = 20 * 1024 * 1024;
/** Signed URLs are only valid for five minutes. */
export const SIGNED_URL_TTL = 5 * 60;
export const MAX_DOCUMENT_TITLE = 200;
export const MAX_DOCUMENT_DESCRIPTION = 2000;
export const MAX_VERSION_NOTE = 500;
export const MAX_FOLDER_NAME = 120;

export const DOCUMENT_MIME_TYPES = [
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-powerpoint",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "text/csv",
  "image/png",
  "image/jpeg",
] as const;

export type DocumentMimeType = (typeof DOCUMENT_MIME_TYPES)[number];

export const DOCUMENT_MIME_BY_EXTENSION: Record<string, DocumentMimeType> = {
  pdf: "application/pdf",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ppt: "application/vnd.ms-powerpoint",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  csv: "text/csv",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
};

const ALLOWED_MIME = new Set<DocumentMimeType>(DOCUMENT_MIME_TYPES);

export const DOCUMENT_ACCEPT =
  ".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.csv,.png,.jpg,.jpeg";

export type DocumentKind =
  | "pdf"
  | "word"
  | "excel"
  | "powerpoint"
  | "image";

export const DOCUMENT_KIND_LABELS: Record<DocumentKind, string> = {
  pdf: "PDF",
  word: "Word",
  excel: "Excel",
  powerpoint: "PowerPoint",
  image: "Gambar",
};

/** Functional file colors, tuned for the warm paper background. */
export const DOCUMENT_KIND_COLORS: Record<DocumentKind, string> = {
  pdf: "text-[#a63a2f]",
  word: "text-[#2f5d8a]",
  excel: "text-[#2f6b4a]",
  powerpoint: "text-[#b05a24]",
  image: "text-[#6a4b8a]",
};

const MIME_KIND: Record<string, DocumentKind> = {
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
  "image/png": "image",
  "image/jpeg": "image",
};

export function documentKind(mimeType: string | null | undefined): DocumentKind {
  if (!mimeType) return "word";
  return MIME_KIND[mimeType] ?? "word";
}

export function documentExtension(name: string) {
  const index = name.lastIndexOf(".");
  if (index < 0 || index === name.length - 1) return "";
  return name.slice(index + 1).toLowerCase();
}

/** MIME type derived from the extension, so the stored type is canonical. */
export function resolveDocumentMime(file: {
  name: string;
  type?: string;
}): DocumentMimeType | null {
  const fromExtension = DOCUMENT_MIME_BY_EXTENSION[documentExtension(file.name)];
  if (fromExtension) return fromExtension;
  if (file.type && ALLOWED_MIME.has(file.type as DocumentMimeType)) {
    return file.type as DocumentMimeType;
  }
  return null;
}

export type DocumentFileValidation =
  | { ok: true; mimeType: DocumentMimeType }
  | { ok: false; error: string };

export function validateDocumentFile(file: {
  name: string;
  size: number;
  type?: string;
}): DocumentFileValidation {
  if (file.size > MAX_DOCUMENT_SIZE) {
    return { ok: false, error: "Ukuran melebihi 20 MB" };
  }

  if (file.size <= 0) {
    return { ok: false, error: "Berkas kosong tidak dapat diunggah" };
  }

  const mimeType = resolveDocumentMime(file);

  if (!mimeType) {
    return { ok: false, error: "Jenis berkas tidak didukung" };
  }

  return { ok: true, mimeType };
}

export function documentTitleFromFile(fileName: string) {
  const title = fileName.trim();
  return title.slice(0, MAX_DOCUMENT_TITLE);
}

export function documentStoragePath(
  unitId: string,
  documentId: string,
  fileName: string,
) {
  const safe = sanitizeFileName(fileName);
  return `${unitId}/${documentId}/${crypto.randomUUID()}_${safe}`;
}

export function isPreviewableKind(kind: DocumentKind) {
  return kind === "pdf" || kind === "image";
}

export function canUploadToUnit(
  role: AppRole,
  unitId: string | null,
  folderUnitId: string,
) {
  return role === "kepala_kantor" || (unitId !== null && unitId === folderUnitId);
}

export function canManageDocument(
  role: AppRole,
  profileId: string,
  creatorId: string,
) {
  return role === "kepala_kantor" || profileId === creatorId;
}

export function canManageFolder(role: AppRole, unitAccessible: boolean) {
  return unitAccessible && role !== "staf";
}

export const folderNameSchema = z
  .string({ error: "Nama folder wajib diisi." })
  .trim()
  .min(1, "Nama folder wajib diisi.")
  .max(MAX_FOLDER_NAME, "Nama folder maksimal 120 karakter.");

export const createFolderSchema = z.object({
  name: folderNameSchema,
  unit_id: z.uuid("Unit tidak valid."),
  parent_id: z.uuid("Folder induk tidak valid.").nullable(),
});

export const documentTitleSchema = z
  .string({ error: "Judul dokumen wajib diisi." })
  .trim()
  .min(1, "Judul dokumen wajib diisi.")
  .max(MAX_DOCUMENT_TITLE, "Judul dokumen maksimal 200 karakter.");

export const documentDescriptionSchema = z
  .string()
  .trim()
  .max(MAX_DOCUMENT_DESCRIPTION, "Deskripsi maksimal 2000 karakter.");

export const versionNoteSchema = z
  .string()
  .trim()
  .max(MAX_VERSION_NOTE, "Catatan perubahan maksimal 500 karakter.");

export const prepareUploadSchema = z.object({
  folder_id: z.uuid("Folder tidak valid."),
  document_id: z.uuid("Dokumen tidak valid.").nullable(),
  file_name: z.string().trim().min(1).max(255),
  title: documentTitleSchema,
  size: z
    .number({ error: "Ukuran berkas tidak valid." })
    .int()
    .min(1, "Berkas kosong tidak dapat diunggah")
    .max(MAX_DOCUMENT_SIZE, "Ukuran melebihi 20 MB"),
  mime_type: z.enum(DOCUMENT_MIME_TYPES, {
    error: "Jenis berkas tidak didukung",
  }),
});

export const finalizeUploadSchema = z.object({
  document_id: z.uuid("Dokumen tidak valid."),
  path: z.string().trim().min(1).max(600),
  file_name: z.string().trim().min(1).max(255),
  mime_type: z.enum(DOCUMENT_MIME_TYPES, {
    error: "Jenis berkas tidak didukung",
  }),
  note: versionNoteSchema.nullable(),
  is_new_document: z.boolean(),
});

export type PrepareUploadInput = z.infer<typeof prepareUploadSchema>;
export type FinalizeUploadInput = z.infer<typeof finalizeUploadSchema>;
export type CreateFolderInput = z.infer<typeof createFolderSchema>;

export type DocumentFolder = {
  id: string;
  unit_id: string;
  parent_id: string | null;
  name: string;
  created_by: string;
  created_at: string;
};

export type DocumentUnit = {
  id: string;
  name: string;
  short_name: string | null;
  parent_id: string | null;
  sort_order: number;
};

export type DocumentsNavGroup = {
  unit: DocumentUnit;
  folders: DocumentFolder[];
  canCreate: boolean;
};

export type DocumentsNav = {
  groups: DocumentsNavGroup[];
  canCreateFolder: boolean;
  createUnits: DocumentUnit[];
};

export type DocumentListItem = {
  id: string;
  folder_id: string;
  folder_name: string;
  unit_id: string;
  unit_name: string;
  title: string;
  description: string | null;
  created_by: string;
  creator_name: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  version_id: string | null;
  version_number: number | null;
  file_name: string | null;
  file_path: string | null;
  size: number | null;
  mime_type: string | null;
  note: string | null;
  version_created_at: string | null;
  uploaded_by: string | null;
  uploader_name: string | null;
  preview_url: string | null;
};

export type DocumentCapabilities = {
  canUpload: boolean;
  canManage: boolean;
  canManageFolder: boolean;
  canPermanentDelete: boolean;
};

export type DocumentVersionItem = {
  id: string;
  version_number: number;
  file_name: string;
  size: number;
  mime_type: string;
  note: string | null;
  created_at: string;
  uploader_name: string | null;
};

export type DocumentLinkedTask = {
  id: string;
  title: string;
  status: string;
};

export type DocumentDetail = {
  item: DocumentListItem;
  capabilities: DocumentCapabilities;
  preview_url: string | null;
  download_url: string | null;
  versions: DocumentVersionItem[];
  tasks: DocumentLinkedTask[];
};

export type DocumentSearchItem = {
  id: string;
  title: string;
  folder_id: string;
  folder_name: string;
  unit_name: string;
  version_number: number | null;
  file_name: string | null;
  mime_type: string | null;
  updated_at: string;
};

export type UploadableFolder = {
  id: string;
  name: string;
  path: string;
  unit_id: string;
  unit_name: string;
};

export type DocumentSort = "recent" | "name" | "size";

export const DOCUMENT_SORT_OPTIONS: {
  value: DocumentSort;
  label: string;
}[] = [
  { value: "recent", label: "Terbaru" },
  { value: "name", label: "Nama A-Z" },
  { value: "size", label: "Ukuran" },
];

export type DocumentListFilter = {
  search: string;
  kind: DocumentKind | null;
  uploaderId: string | null;
  sort: DocumentSort;
};

export function filterAndSortDocuments(
  items: DocumentListItem[],
  filter: DocumentListFilter,
): DocumentListItem[] {
  const needle = filter.search.trim().toLowerCase();

  const result = items.filter((item) => {
    if (filter.kind && documentKind(item.mime_type) !== filter.kind) {
      return false;
    }

    if (filter.uploaderId && item.uploaded_by !== filter.uploaderId) {
      return false;
    }

    if (!needle) return true;

    return (
      item.title.toLowerCase().includes(needle) ||
      (item.file_name?.toLowerCase().includes(needle) ?? false)
    );
  });

  result.sort((a, b) => {
    if (filter.sort === "name") {
      return a.title.localeCompare(b.title, "id", { sensitivity: "base" });
    }

    if (filter.sort === "size") {
      return (b.size ?? 0) - (a.size ?? 0);
    }

    return b.updated_at.localeCompare(a.updated_at);
  });

  return result;
}

/** Root-to-leaf chain for the breadcrumb. Cycle-safe. */
export function folderBreadcrumb(
  folders: DocumentFolder[],
  folderId: string,
): DocumentFolder[] {
  const byId = new Map(folders.map((folder) => [folder.id, folder]));
  const chain: DocumentFolder[] = [];
  const seen = new Set<string>();
  let current = byId.get(folderId);

  while (current && !seen.has(current.id)) {
    chain.unshift(current);
    seen.add(current.id);
    current = current.parent_id ? byId.get(current.parent_id) : undefined;
  }

  return chain;
}

/** Full display path such as "Bagian Umum / Arsip". */
export function folderPath(
  folders: DocumentFolder[],
  folderId: string,
): string {
  return folderBreadcrumb(folders, folderId)
    .map((folder) => folder.name)
    .join(" / ");
}
