import "server-only";

import { cache } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { requireProfile, type Profile } from "@/lib/auth";
import {
  DOCUMENTS_BUCKET,
  SIGNED_URL_TTL,
  canManageDocument,
  canManageFolder,
  canUploadToUnit,
  documentKind,
  folderBreadcrumb,
  folderPath,
  isPreviewableKind,
  type DocumentCapabilities,
  type DocumentDetail,
  type DocumentFolder,
  type DocumentLinkedTask,
  type DocumentListItem,
  type DocumentSearchItem,
  type DocumentUnit,
  type DocumentVersionItem,
  type DocumentsNav,
  type DocumentsNavGroup,
  type UploadableFolder,
} from "@/lib/documents";
import { isLeader, seesAllTasks } from "@/lib/roles";
import { createClient } from "@/lib/supabase/server";
import { flattenUnits } from "@/lib/org";
import { subtreeIds } from "@/lib/tree";

type Client = SupabaseClient<Database>;

type PersonJoin =
  | { id: string; full_name: string }
  | { id: string; full_name: string }[]
  | null;

type FolderJoin =
  | { id: string; name: string; unit_id: string }
  | { id: string; name: string; unit_id: string }[]
  | null;

type VersionJoin =
  | {
      id: string;
      version_number: number;
      file_path: string;
      file_name: string;
      size: number;
      mime_type: string;
      note: string | null;
      created_at: string;
      uploaded_by: string;
      uploader: PersonJoin;
    }
  | {
      id: string;
      version_number: number;
      file_path: string;
      file_name: string;
      size: number;
      mime_type: string;
      note: string | null;
      created_at: string;
      uploaded_by: string;
      uploader: PersonJoin;
    }[]
  | null;

type DocumentQueryRow = {
  id: string;
  title: string;
  description: string | null;
  folder_id: string;
  created_by: string;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  folder: FolderJoin;
  creator: PersonJoin;
  current_version: VersionJoin;
};

const DOCUMENT_SELECT = `id, title, description, folder_id, created_by,
  created_at, updated_at, deleted_at,
  folder:doc_folders!documents_folder_id_fkey(id, name, unit_id),
  creator:profiles!documents_created_by_fkey(id, full_name),
  current_version:document_versions!documents_current_version_fkey(
    id, version_number, file_path, file_name, size, mime_type, note, created_at,
    uploaded_by,
    uploader:profiles!document_versions_uploaded_by_fkey(id, full_name)
  )`;

function first<T>(value: T | T[] | null | undefined): T | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

function mapDocumentRow(
  row: DocumentQueryRow,
  unitName: string,
  previewUrl: string | null,
): DocumentListItem {
  const folder = first(row.folder);
  const creator = first(row.creator);
  const version = first(row.current_version);
  const uploader = version ? first(version.uploader) : null;

  return {
    id: row.id,
    folder_id: row.folder_id,
    folder_name: folder?.name ?? "Folder",
    unit_id: folder?.unit_id ?? "",
    unit_name: unitName,
    title: row.title,
    description: row.description,
    created_by: row.created_by,
    creator_name: creator?.full_name ?? null,
    created_at: row.created_at,
    updated_at: row.updated_at,
    deleted_at: row.deleted_at,
    version_id: version?.id ?? null,
    version_number: version?.version_number ?? null,
    file_name: version?.file_name ?? null,
    file_path: version?.file_path ?? null,
    size: version ? Number(version.size) : null,
    mime_type: version?.mime_type ?? null,
    note: version?.note ?? null,
    version_created_at: version?.created_at ?? null,
    uploaded_by: version?.uploaded_by ?? null,
    uploader_name: uploader?.full_name ?? null,
    preview_url: previewUrl,
  };
}

export type DocumentsContext = {
  profile: Profile;
  isAdmin: boolean;
  units: DocumentUnit[];
  folders: DocumentFolder[];
  accessibleUnitIds: string[];
  nav: DocumentsNav;
};

/**
 * One shared read per request for the folder tree and unit names. RLS already
 * limits folders to accessible units; the unit list is filtered with the same
 * hierarchy rule the task pages use.
 */
export const getDocumentsContext = cache(
  async (): Promise<DocumentsContext> => {
    const profile = await requireProfile();
    const supabase = await createClient();

    const [unitsResult, foldersResult] = await Promise.all([
      supabase
        .from("units")
        .select("id, name, short_name, parent_id, sort_order")
        .order("sort_order")
        .order("name"),
      supabase
        .from("doc_folders")
        .select("id, unit_id, parent_id, name, created_by, created_at")
        .order("name"),
    ]);

    if (unitsResult.error) {
      throw new Error(`getDocumentsContext: ${unitsResult.error.message}`);
    }

    if (foldersResult.error) {
      throw new Error(`getDocumentsContext: ${foldersResult.error.message}`);
    }

    const units = (unitsResult.data ?? []) as DocumentUnit[];
    const isAdmin = profile.role === "kepala_kantor";
    const accessible = seesAllTasks(profile.role)
      ? new Set(units.map((unit) => unit.id))
      : subtreeIds(units, profile.unit_id);

    const folders = ((foldersResult.data ?? []) as DocumentFolder[]).filter(
      (folder) => accessible.has(folder.unit_id),
    );

    const foldersByUnit = new Map<string, DocumentFolder[]>();
    for (const folder of folders) {
      const list = foldersByUnit.get(folder.unit_id) ?? [];
      list.push(folder);
      foldersByUnit.set(folder.unit_id, list);
    }

    const orderedUnits = flattenUnits(units)
      .map((entry) => entry.unit)
      .filter((unit) => accessible.has(unit.id));

    const groups: DocumentsNavGroup[] = orderedUnits
      .filter((unit) => (foldersByUnit.get(unit.id)?.length ?? 0) > 0)
      .map((unit) => ({
        unit,
        folders: foldersByUnit.get(unit.id) ?? [],
        canCreate: isLeader(profile.role),
      }));

    const nav: DocumentsNav = {
      groups,
      canCreateFolder: isLeader(profile.role),
      createUnits: isLeader(profile.role) ? orderedUnits : [],
    };

    return {
      profile,
      isAdmin,
      units,
      folders,
      accessibleUnitIds: orderedUnits.map((unit) => unit.id),
      nav,
    };
  },
);

async function signPaths(
  supabase: Client,
  paths: string[],
): Promise<Map<string, string>> {
  const signed = new Map<string, string>();
  const unique = [...new Set(paths)];
  if (unique.length === 0) return signed;

  const { data, error } = await supabase.storage
    .from(DOCUMENTS_BUCKET)
    .createSignedUrls(unique, SIGNED_URL_TTL);

  if (error) {
    console.error("signPaths: failed to sign document files", error.message);
    return signed;
  }

  for (const item of data ?? []) {
    if (item.path && item.signedUrl) {
      signed.set(item.path, item.signedUrl);
    }
  }

  return signed;
}

function unitNameMap(units: DocumentUnit[]) {
  return new Map(units.map((unit) => [unit.id, unit.name]));
}

export type FolderPageData = {
  folder: DocumentFolder;
  unit_name: string;
  breadcrumb: DocumentFolder[];
  documents: DocumentListItem[];
  siblingFolders: DocumentFolder[];
  capabilities: DocumentCapabilities;
};

export async function getFolderPageData(
  supabase: Client,
  folderId: string,
): Promise<FolderPageData | null> {
  const context = await getDocumentsContext();
  const folder = context.folders.find((item) => item.id === folderId);

  if (!folder) return null;

  const { data, error } = await supabase
    .from("documents")
    .select(DOCUMENT_SELECT)
    .eq("folder_id", folderId)
    .is("deleted_at", null)
    .order("updated_at", { ascending: false });

  if (error) {
    throw new Error(`getFolderPageData: ${error.message}`);
  }

  const rows = (data ?? []) as unknown as DocumentQueryRow[];
  const names = unitNameMap(context.units);
  const signed = await signPaths(
    supabase,
    rows
      .map((row) => first(row.current_version)?.file_path)
      .filter((path): path is string => Boolean(path))
      .filter((path) => {
        const row = rows.find(
          (item) => first(item.current_version)?.file_path === path,
        );
        const mime = row ? first(row.current_version)?.mime_type : null;
        return mime ? isPreviewableKind(documentKind(mime)) : false;
      }),
  );

  const documents = rows.map((row) => {
    const version = first(row.current_version);
    const preview = version ? signed.get(version.file_path) ?? null : null;
    return mapDocumentRow(row, names.get(folder.unit_id) ?? "Unit", preview);
  });

  const canUpload = canUploadToUnit(
    context.profile.role,
    context.profile.unit_id,
    folder.unit_id,
  );

  return {
    folder,
    unit_name: names.get(folder.unit_id) ?? "Unit",
    breadcrumb: folderBreadcrumb(context.folders, folder.id),
    documents,
    siblingFolders: context.folders.filter(
      (item) => item.unit_id === folder.unit_id,
    ),
    capabilities: {
      canUpload,
      canManage: isLeader(context.profile.role),
      canManageFolder: canManageFolder(
        context.profile.role,
        context.accessibleUnitIds.includes(folder.unit_id),
      ),
      canPermanentDelete: context.isAdmin,
    },
  };
}

export async function getFirstFolderId(): Promise<string | null> {
  const context = await getDocumentsContext();
  return context.folders[0]?.id ?? null;
}

export type TrashPageData = {
  documents: DocumentListItem[];
  canPermanentDelete: boolean;
  profileId: string;
};

export async function getTrashPageData(
  supabase: Client,
): Promise<TrashPageData> {
  const context = await getDocumentsContext();

  let query = supabase
    .from("documents")
    .select(DOCUMENT_SELECT)
    .not("deleted_at", "is", null)
    .order("deleted_at", { ascending: false });

  if (!context.isAdmin) {
    query = query.eq("created_by", context.profile.id);
  }

  const { data, error } = await query;

  if (error) {
    throw new Error(`getTrashPageData: ${error.message}`);
  }

  const rows = (data ?? []) as unknown as DocumentQueryRow[];
  const names = unitNameMap(context.units);

  return {
    documents: rows.map((row) =>
      mapDocumentRow(row, names.get(first(row.folder)?.unit_id ?? "") ?? "Unit", null),
    ),
    canPermanentDelete: context.isAdmin,
    profileId: context.profile.id,
  };
}

export type DocumentDetailResult =
  | { ok: true; detail: DocumentDetail }
  | { ok: false; error: string };

export async function getDocumentDetail(
  supabase: Client,
  documentId: string,
): Promise<DocumentDetailResult> {
  const context = await getDocumentsContext();

  const { data, error } = await supabase
    .from("documents")
    .select(DOCUMENT_SELECT)
    .eq("id", documentId)
    .maybeSingle();

  if (error) {
    console.error("getDocumentDetail: failed to read", error.message);
    return { ok: false, error: "Dokumen belum dapat dimuat. Coba lagi." };
  }

  if (!data) {
    return { ok: false, error: "Dokumen tidak ditemukan." };
  }

  const row = data as unknown as DocumentQueryRow;
  const folder = first(row.folder);

  const [versionsResult, tasksResult] = await Promise.all([
    supabase
      .from("document_versions")
      .select(
        `id, version_number, file_name, size, mime_type, note, created_at,
         uploader:profiles!document_versions_uploaded_by_fkey(full_name)`,
      )
      .eq("document_id", documentId)
      .order("version_number", { ascending: false }),
    supabase
      .from("task_documents")
      .select("task:tasks!task_documents_task_id_fkey(id, title, status)")
      .eq("document_id", documentId),
  ]);

  if (versionsResult.error) {
    console.error(
      "getDocumentDetail: failed to read versions",
      versionsResult.error.message,
    );
    return { ok: false, error: "Riwayat versi belum dapat dimuat. Coba lagi." };
  }

  if (tasksResult.error) {
    console.error(
      "getDocumentDetail: failed to read tasks",
      tasksResult.error.message,
    );
    return { ok: false, error: "Tugas terkait belum dapat dimuat. Coba lagi." };
  }

  const version = first(row.current_version);
  const mime = version?.mime_type ?? null;
  const canPreview = mime ? isPreviewableKind(documentKind(mime)) : false;
  const signed = version
    ? await signPaths(supabase, canPreview ? [version.file_path] : [])
    : new Map<string, string>();
  const previewUrl = version ? signed.get(version.file_path) ?? null : null;

  let downloadUrl: string | null = null;

  if (version) {
    const { data: signedDownload, error: downloadError } = await supabase.storage
      .from(DOCUMENTS_BUCKET)
      .createSignedUrl(version.file_path, SIGNED_URL_TTL, {
        download: version.file_name,
      });

    if (downloadError) {
      console.error(
        "getDocumentDetail: failed to sign download",
        downloadError.message,
      );
    } else {
      downloadUrl = signedDownload.signedUrl;
    }
  }

  const unitName = folder
    ? unitNameMap(context.units).get(folder.unit_id) ?? "Unit"
    : "Unit";

  const versions: DocumentVersionItem[] = (versionsResult.data ?? []).map(
    (item) => {
      const uploader = first(
        item.uploader as unknown as PersonJoin,
      );
      return {
        id: item.id,
        version_number: item.version_number,
        file_name: item.file_name,
        size: Number(item.size),
        mime_type: item.mime_type,
        note: item.note,
        created_at: item.created_at,
        uploader_name: uploader?.full_name ?? null,
      };
    },
  );

  const tasks: DocumentLinkedTask[] = (tasksResult.data ?? [])
    .map((item) => first(item.task as unknown as DocumentLinkedTask | DocumentLinkedTask[]))
    .filter((item): item is DocumentLinkedTask => item !== null);

  const capabilities: DocumentCapabilities = {
    canUpload: folder
      ? canUploadToUnit(
          context.profile.role,
          context.profile.unit_id,
          folder.unit_id,
        )
      : false,
    canManage: canManageDocument(
      context.profile.role,
      context.profile.id,
      row.created_by,
    ),
    canManageFolder: folder
      ? canManageFolder(
          context.profile.role,
          context.accessibleUnitIds.includes(folder.unit_id),
        )
      : false,
    canPermanentDelete: context.isAdmin,
  };

  return {
    ok: true,
    detail: {
      item: mapDocumentRow(row, unitName, previewUrl),
      capabilities,
      preview_url: previewUrl,
      download_url: downloadUrl,
      versions,
      tasks,
    },
  };
}

export async function getDocumentDownloadUrl(
  supabase: Client,
  documentId: string,
  versionId: string | null,
): Promise<{ ok: true; url: string } | { ok: false; error: string }> {
  const { data: document, error: documentError } = await supabase
    .from("documents")
    .select(
      "id, current_version_id, folder:doc_folders!documents_folder_id_fkey(unit_id)",
    )
    .eq("id", documentId)
    .maybeSingle();

  if (documentError) {
    console.error(
      "getDocumentDownloadUrl: failed to read document",
      documentError.message,
    );
    return { ok: false, error: "Berkas belum dapat diunduh. Coba lagi." };
  }

  if (!document) {
    return { ok: false, error: "Dokumen tidak ditemukan." };
  }

  const targetVersion = versionId ?? document.current_version_id;

  if (!targetVersion) {
    return { ok: false, error: "Dokumen belum memiliki berkas." };
  }

  const { data: version, error: versionError } = await supabase
    .from("document_versions")
    .select("id, file_path, file_name")
    .eq("id", targetVersion)
    .eq("document_id", documentId)
    .maybeSingle();

  if (versionError) {
    console.error(
      "getDocumentDownloadUrl: failed to read version",
      versionError.message,
    );
    return { ok: false, error: "Berkas belum dapat diunduh. Coba lagi." };
  }

  if (!version) {
    return { ok: false, error: "Versi dokumen tidak ditemukan." };
  }

  const { data, error } = await supabase.storage
    .from(DOCUMENTS_BUCKET)
    .createSignedUrl(version.file_path, SIGNED_URL_TTL, {
      download: version.file_name,
    });

  if (error) {
    console.error("getDocumentDownloadUrl: failed to sign", error.message);
    return { ok: false, error: "Berkas belum dapat diunduh. Coba lagi." };
  }

  const folder = Array.isArray(document.folder)
    ? document.folder[0]
    : document.folder;

  const { error: logError } = await supabase.rpc("log_event", {
    p_action: "file_access",
    p_entity_type: "document",
    p_entity_id: documentId,
    p_unit_id: folder?.unit_id ?? undefined,
    p_changed_fields: ["file_access"],
    p_new_values: {
      file_name: version.file_name,
      version_id: version.id,
    },
  });

  if (logError) {
    console.error(
      "getDocumentDownloadUrl: failed to log file access",
      logError.message,
    );
  }

  return { ok: true, url: data.signedUrl };
}

export async function searchDocuments(
  supabase: Client,
  query: string,
): Promise<DocumentSearchItem[]> {
  const needle = query.trim();

  const SEARCH_SELECT = `id, title, folder_id, updated_at,
    folder:doc_folders!documents_folder_id_fkey(id, name, unit_id),
    current_version:document_versions!documents_current_version_fkey(
      version_number, file_name, mime_type
    )`;

  type SearchRow = {
    id: string;
    title: string;
    folder_id: string;
    updated_at: string;
    folder: FolderJoin;
    current_version: {
      version_number: number;
      file_name: string;
      mime_type: string;
    } | null;
  };

  const titleResult = await (needle
    ? supabase
        .from("documents")
        .select(SEARCH_SELECT)
        .is("deleted_at", null)
        .ilike("title", `%${needle}%`)
        .order("updated_at", { ascending: false })
        .limit(20)
    : supabase
        .from("documents")
        .select(SEARCH_SELECT)
        .is("deleted_at", null)
        .order("updated_at", { ascending: false })
        .limit(20));

  if (titleResult.error) {
    console.error("searchDocuments: failed to search", titleResult.error.message);
    return [];
  }

  const rows = [...((titleResult.data ?? []) as unknown as SearchRow[])];

  if (needle) {
    const { data: fileRows, error: fileError } = await supabase
      .from("document_versions")
      .select("document_id")
      .ilike("file_name", `%${needle}%`)
      .limit(40);

    if (fileError) {
      console.error(
        "searchDocuments: failed to search files",
        fileError.message,
      );
    }

    const known = new Set(rows.map((row) => row.id));
    const extraIds = [
      ...new Set(
        (fileRows ?? [])
          .map((row) => row.document_id)
          .filter((id) => !known.has(id)),
      ),
    ].slice(0, 20 - rows.length);

    if (extraIds.length > 0) {
      const { data: extraRows, error: extraError } = await supabase
        .from("documents")
        .select(SEARCH_SELECT)
        .is("deleted_at", null)
        .in("id", extraIds)
        .order("updated_at", { ascending: false })
        .limit(extraIds.length);

      if (extraError) {
        console.error(
          "searchDocuments: failed to load filename matches",
          extraError.message,
        );
      } else {
        rows.push(...((extraRows ?? []) as unknown as SearchRow[]));
      }
    }
  }

  const context = await getDocumentsContext();
  const units = new Map(context.units.map((unit) => [unit.id, unit.name]));

  rows.sort((a, b) => b.updated_at.localeCompare(a.updated_at));

  return rows.slice(0, 20).map((row) => {
    const folder = first(row.folder);
    const version = first(row.current_version);

    return {
      id: row.id,
      title: row.title,
      folder_id: row.folder_id,
      folder_name: folder?.name ?? "Folder",
      unit_name: folder ? units.get(folder.unit_id) ?? "Unit" : "Unit",
      version_number: version?.version_number ?? null,
      file_name: version?.file_name ?? null,
      mime_type: version?.mime_type ?? null,
      updated_at: row.updated_at,
    };
  });
}

export async function getUploadableFolders(): Promise<UploadableFolder[]> {
  const context = await getDocumentsContext();
  const names = unitNameMap(context.units);

  return context.folders
    .filter((folder) =>
      canUploadToUnit(
        context.profile.role,
        context.profile.unit_id,
        folder.unit_id,
      ),
    )
    .map((folder) => ({
      id: folder.id,
      name: folder.name,
      path: folderPath(context.folders, folder.id),
      unit_id: folder.unit_id,
      unit_name: names.get(folder.unit_id) ?? "Unit",
    }))
    .sort(
      (a, b) =>
        a.unit_name.localeCompare(b.unit_name, "id") ||
        a.path.localeCompare(b.path, "id"),
    );
}

export type LinkedDocumentItem = {
  id: string;
  title: string;
  folder_id: string;
  folder_name: string;
  version_number: number | null;
  mime_type: string | null;
  updated_at: string;
};

export async function getLinkedDocuments(
  supabase: Client,
  taskId: string,
): Promise<LinkedDocumentItem[]> {
  const { data, error } = await supabase
    .from("task_documents")
    .select(
      `document:documents!task_documents_document_id_fkey(
         id, title, folder_id, updated_at,
         folder:doc_folders!documents_folder_id_fkey(id, name),
         current_version:document_versions!documents_current_version_fkey(
           version_number, mime_type
         )
       )`,
    )
    .eq("task_id", taskId);

  if (error) {
    throw new Error(`getLinkedDocuments: ${error.message}`);
  }

  type LinkRow = {
    document: {
      id: string;
      title: string;
      folder_id: string;
      updated_at: string;
      folder: { id: string; name: string } | { id: string; name: string }[] | null;
      current_version:
        | { version_number: number; mime_type: string }
        | { version_number: number; mime_type: string }[]
        | null;
    } | null;
  };

  return ((data ?? []) as unknown as LinkRow[])
    .map((row) => row.document)
    .filter(
      (document): document is NonNullable<LinkRow["document"]> =>
        document !== null,
    )
    .map((document) => {
      const folder = first(document.folder);
      const version = first(document.current_version);

      return {
        id: document.id,
        title: document.title,
        folder_id: document.folder_id,
        folder_name: folder?.name ?? "Folder",
        version_number: version?.version_number ?? null,
        mime_type: version?.mime_type ?? null,
        updated_at: document.updated_at,
      };
    });
}
