import "server-only";

import { cache } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/database.types";
import { requireProfile, type Profile } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { subtreeIds } from "@/lib/tree";
import {
  DRIVE_LEGACY_BUCKET,
  DRIVE_SEARCH_LIMIT,
  DRIVE_SIGNED_URL_TTL,
  canContributeDrive,
  canEditDrive,
  driveCapabilities,
  driveRoleRank,
  isDrivePreviewable,
  isDriveTextPreview,
  type DriveBreadcrumb,
  type DriveBreadcrumbItem,
  type DriveCapabilities,
  type DriveFileDetail,
  type DriveFileRow,
  type DriveFolderOption,
  type DriveFolderRow,
  type DriveHomeData,
  type DriveListEntry,
  type DriveMigrationRun,
  type DrivePermissionCandidate,
  type DrivePermissionItem,
  type DriveRole,
  type DriveSearchResults,
  type DriveShareTargetData,
  type DriveTaskAttachment,
  type DriveTaskFolderLink,
  type DriveTrashEntry,
  type DriveVersionItem,
  type DriveWorkspaceKind,
  type DriveWorkspaceSummary,
  type TaskDriveAttachmentData,
  type TaskFolderCreateLocation,
  type TaskFolderLinkStatus,
} from "@/lib/drive";

type Client = SupabaseClient<Database>;

type PersonJoin =
  | { id: string; full_name: string }
  | { id: string; full_name: string }[]
  | null;

type WorkspaceJoin =
  | { id: string; name: string; kind: DriveWorkspaceKind }
  | { id: string; name: string; kind: DriveWorkspaceKind }[]
  | null;

type FolderJoin =
  | { id: string; name: string }
  | { id: string; name: string }[]
  | null;

type VersionJoin =
  | {
      id: string;
      version_number: number;
      file_name: string;
      size: number;
      mime_type: string;
      storage_bucket: string;
      storage_path: string;
    }
  | {
      id: string;
      version_number: number;
      file_name: string;
      size: number;
      mime_type: string;
      storage_bucket: string;
      storage_path: string;
    }[]
  | null;

type FolderQueryRow = {
  id: string;
  name: string;
  parent_id: string | null;
  workspace_id: string;
  inherits_permissions: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  deleted_batch_id: string | null;
  workspace: WorkspaceJoin;
  creator: PersonJoin;
};

type FileQueryRow = {
  id: string;
  name: string;
  folder_id: string;
  workspace_id: string;
  owner_id: string;
  description: string | null;
  current_version_id: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  deleted_batch_id: string | null;
  folder: FolderJoin;
  workspace: WorkspaceJoin;
  owner: PersonJoin;
  current_version: VersionJoin;
};

type FolderPathNode = {
  id: string;
  name: string;
  parent_id: string | null;
  inherits_permissions: boolean;
  workspace_id: string;
};

const FOLDER_SELECT = `id, name, parent_id, workspace_id, inherits_permissions,
  created_by, created_at, updated_at, deleted_at, deleted_batch_id,
  workspace:drive_workspaces!drive_folders_workspace_id_fkey(id, name, kind),
  creator:profiles!drive_folders_created_by_fkey(id, full_name)`;

const FILE_SELECT = `id, name, folder_id, workspace_id, owner_id, description,
  current_version_id, created_at, updated_at, deleted_at, deleted_batch_id,
  folder:drive_folders!drive_files_folder_id_fkey(id, name),
  workspace:drive_workspaces!drive_files_workspace_id_fkey(id, name, kind),
  owner:profiles!drive_files_owner_id_fkey(id, full_name),
  current_version:drive_file_versions!drive_files_current_version_fkey(
    id, version_number, file_name, size, mime_type, storage_bucket, storage_path
  )`;

function first<T>(value: T | T[] | null | undefined): T | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

function uniqueIds(values: (string | null | undefined)[]) {
  return [...new Set(values.filter((value): value is string => Boolean(value)))];
}

function roleKey(type: "folder" | "file", id: string) {
  return `${type}:${id}`;
}

function sortName(a: { name: string }, b: { name: string }) {
  return a.name.localeCompare(b.name, "id", { sensitivity: "base" });
}

// ---------------------------------------------------------------------------
// Konteks pengguna dan ruang kerja
// ---------------------------------------------------------------------------

export type DriveContextData = {
  profile: Profile;
  workspaces: DriveWorkspaceSummary[];
};

/**
 * Ruang kerja yang boleh dilihat pengguna. RLS hanya mengembalikan workspace
 * yang peran akarnya tidak null, jadi daftar ini tidak perlu disaring lagi.
 */
export const getDriveContext = cache(async (): Promise<DriveContextData> => {
  const profile = await requireProfile();
  const supabase = await createClient();

  const { data: workspaceRows, error } = await supabase
    .from("drive_workspaces")
    .select("id, kind, name, team_id, unit_id, is_active")
    .eq("is_active", true)
    .order("name");

  if (error) {
    throw new Error(`getDriveContext: ${error.message}`);
  }

  const rows = workspaceRows ?? [];
  const workspaceIds = rows.map((row) => row.id);

  const rootResult =
    workspaceIds.length > 0
      ? await supabase
          .from("drive_folders")
          .select("id, workspace_id, name")
          .in("workspace_id", workspaceIds)
          .is("parent_id", null)
          .is("deleted_at", null)
      : { data: [], error: null };

  if (rootResult.error) {
    throw new Error(`getDriveContext roots: ${rootResult.error.message}`);
  }

  const roots = rootResult.data ?? [];
  const rootByWorkspace = new Map(
    roots.map((root) => [root.workspace_id, root]),
  );
  const roles = await loadRoleMap(
    supabase,
    roots.map((root) => root.id),
    [],
  );

  const kindOrder: Record<DriveWorkspaceKind, number> = {
    leadership: 0,
    unit: 1,
    team: 2,
  };

  const workspaces: DriveWorkspaceSummary[] = rows
    .map((row) => {
      const root = rootByWorkspace.get(row.id) ?? null;
      return {
        id: row.id,
        kind: row.kind,
        name: row.name,
        team_id: row.team_id,
        unit_id: row.unit_id,
        root_id: root?.id ?? null,
        role: root ? roles.get(roleKey("folder", root.id)) ?? null : null,
      };
    })
    .sort(
      (a, b) =>
        kindOrder[a.kind] - kindOrder[b.kind] || sortName(a, b),
    );

  return { profile, workspaces };
});

export async function getDriveWorkspaces(): Promise<DriveWorkspaceSummary[]> {
  return (await getDriveContext()).workspaces;
}

// ---------------------------------------------------------------------------
// Pemuatan peran, bintang, dan jumlah tugas
// ---------------------------------------------------------------------------

async function loadRoleMap(
  supabase: Client,
  folderIds: string[],
  fileIds: string[],
): Promise<Map<string, DriveRole>> {
  const folders = uniqueIds(folderIds);
  const files = uniqueIds(fileIds);
  const map = new Map<string, DriveRole>();

  if (folders.length === 0 && files.length === 0) return map;

  const { data, error } = await supabase.rpc("drive_effective_roles", {
    p_folder_ids: folders,
    p_file_ids: files,
  });

  if (error) {
    console.error("loadRoleMap: failed to read effective roles", error.message);
    return map;
  }

  for (const row of data ?? []) {
    if (row.folder_id && row.role) {
      map.set(roleKey("folder", row.folder_id), row.role);
    }
    if (row.file_id && row.role) {
      map.set(roleKey("file", row.file_id), row.role);
    }
  }

  return map;
}

async function loadStars(
  supabase: Client,
  profileId: string,
  folderIds: string[],
  fileIds: string[],
): Promise<{ folders: Set<string>; files: Set<string> }> {
  const folders = new Set<string>();
  const files = new Set<string>();
  const uniqueFolders = uniqueIds(folderIds);
  const uniqueFiles = uniqueIds(fileIds);

  const queries: PromiseLike<unknown>[] = [];

  if (uniqueFolders.length > 0) {
    queries.push(
      supabase
        .from("drive_stars")
        .select("folder_id")
        .eq("user_id", profileId)
        .in("folder_id", uniqueFolders),
    );
  }

  if (uniqueFiles.length > 0) {
    queries.push(
      supabase
        .from("drive_stars")
        .select("file_id")
        .eq("user_id", profileId)
        .in("file_id", uniqueFiles),
    );
  }

  const results = await Promise.all(queries);

  for (const result of results) {
    const rows =
      (result as { data?: { folder_id?: string | null; file_id?: string | null }[] })
        .data ?? [];
    for (const row of rows) {
      if (row.folder_id) folders.add(row.folder_id);
      if (row.file_id) files.add(row.file_id);
    }
  }

  return { folders, files };
}

async function loadTaskCounts(
  supabase: Client,
  fileIds: string[],
): Promise<Map<string, number>> {
  const counts = new Map<string, number>();
  const ids = uniqueIds(fileIds);
  if (ids.length === 0) return counts;

  const { data, error } = await supabase
    .from("task_file_links")
    .select("file_id")
    .in("file_id", ids);

  if (error) {
    console.error("loadTaskCounts: failed to read task links", error.message);
    return counts;
  }

  for (const row of data ?? []) {
    if (!row.file_id) continue;
    counts.set(row.file_id, (counts.get(row.file_id) ?? 0) + 1);
  }

  return counts;
}

/**
 * Apakah item tampil sebagai "Dibagikan". Izin pada akar ruang kerja adalah
 * akses bawaan, bukan berbagi; izin pada folder/berkas di bawahnya dihitung.
 */
async function loadSharedFlags(
  supabase: Client,
  folderIds: string[],
  fileIds: string[],
  scopeFolderIds: string[],
): Promise<{
  folders: Set<string>;
  files: Set<string>;
  scopeShared: boolean;
}> {
  const folders = new Set<string>();
  const files = new Set<string>();
  const scope = uniqueIds(scopeFolderIds);
  const folderTargets = uniqueIds([...folderIds, ...scope]);
  const fileTargets = uniqueIds(fileIds);

  const folderPerms =
    folderTargets.length > 0
      ? await supabase
          .from("drive_permissions")
          .select("folder_id")
          .in("folder_id", folderTargets)
      : { data: [], error: null };
  const filePerms =
    fileTargets.length > 0
      ? await supabase
          .from("drive_permissions")
          .select("file_id")
          .in("file_id", fileTargets)
      : { data: [], error: null };
  const taskShares =
    fileTargets.length > 0
      ? await supabase
          .from("task_file_links")
          .select("file_id")
          .eq("share_with_task_viewers", true)
          .in("file_id", fileTargets)
      : { data: [], error: null };

  if (folderPerms.error) {
    console.error(
      "loadSharedFlags: failed to read folder permissions",
      folderPerms.error.message,
    );
  }
  if (filePerms.error) {
    console.error(
      "loadSharedFlags: failed to read file permissions",
      filePerms.error.message,
    );
  }
  if (taskShares.error) {
    console.error(
      "loadSharedFlags: failed to read task shares",
      taskShares.error.message,
    );
  }

  const scopeSet = new Set(scope);
  let scopeShared = false;

  for (const row of folderPerms.data ?? []) {
    if (!row.folder_id) continue;
    if (scopeSet.has(row.folder_id)) scopeShared = true;
    else folders.add(row.folder_id);
  }

  for (const row of filePerms.data ?? []) {
    if (row.file_id) files.add(row.file_id);
  }

  for (const row of taskShares.data ?? []) {
    if (row.file_id) files.add(row.file_id);
  }

  return { folders, files, scopeShared };
}

// ---------------------------------------------------------------------------
// Pemetaan baris
// ---------------------------------------------------------------------------

function mapFolderRow(
  row: FolderQueryRow,
  role: DriveRole | null,
  starred: boolean,
  shared: boolean,
): DriveFolderRow {
  const workspace = first(row.workspace);
  const creator = first(row.creator);

  return {
    id: row.id,
    workspace_id: row.workspace_id,
    workspace_name: workspace?.name ?? "Ruang kerja",
    workspace_kind: workspace?.kind ?? "team",
    parent_id: row.parent_id,
    name: row.name,
    created_by: row.created_by,
    created_at: row.created_at,
    updated_at: row.updated_at,
    inherits_permissions: row.inherits_permissions,
    owner_name: creator?.full_name ?? "-",
    role,
    starred,
    shared,
    deleted_at: row.deleted_at,
  };
}

function mapFileRow(
  row: FileQueryRow,
  role: DriveRole | null,
  starred: boolean,
  shared: boolean,
  taskCount: number,
): DriveFileRow {
  const workspace = first(row.workspace);
  const folder = first(row.folder);
  const owner = first(row.owner);
  const version = first(row.current_version);

  return {
    id: row.id,
    workspace_id: row.workspace_id,
    workspace_name: workspace?.name ?? "Ruang kerja",
    workspace_kind: workspace?.kind ?? "team",
    folder_id: row.folder_id,
    folder_name: folder?.name ?? "Folder",
    name: row.name,
    owner_id: row.owner_id,
    owner_name: owner?.full_name ?? "-",
    created_at: row.created_at,
    updated_at: row.updated_at,
    size: version ? Number(version.size) : 0,
    mime_type: version?.mime_type ?? "application/octet-stream",
    version_id: version?.id ?? null,
    version_number: version?.version_number ?? null,
    description: row.description,
    role,
    starred,
    shared,
    task_count: taskCount,
    deleted_at: row.deleted_at,
    deleted_batch_id: row.deleted_batch_id,
  };
}

// ---------------------------------------------------------------------------
// Folder: path, daftar isi, dan aksi halaman
// ---------------------------------------------------------------------------

async function loadFolderPath(
  supabase: Client,
  folder: FolderPathNode,
): Promise<FolderPathNode[]> {
  const path: FolderPathNode[] = [folder];
  let current = folder;
  let guard = 0;

  while (current.parent_id && guard < 100) {
    const { data, error } = await supabase
      .from("drive_folders")
      .select(
        "id, name, parent_id, inherits_permissions, workspace_id",
      )
      .eq("id", current.parent_id)
      .maybeSingle();

    if (error || !data) break;

    const parent = data as FolderPathNode;
    path.unshift(parent);
    current = parent;
    guard += 1;
  }

  return path;
}

/** Folder yang izinnya berlaku bagi isi folder ini (berhenti saat dibatasi). */
function applicableShareScopeIds(
  path: FolderPathNode[],
  rootId: string | null,
): string[] {
  const ids: string[] = [];

  for (let index = path.length - 1; index >= 0; index -= 1) {
    const node = path[index];
    if (node.id !== rootId) ids.push(node.id);
    if (!node.inherits_permissions) break;
  }

  return ids;
}

async function loadEntries(
  supabase: Client,
  folderId: string,
  profileId: string,
  scopeFolderIds: string[],
): Promise<DriveListEntry[]> {
  const [folderResult, fileResult] = await Promise.all([
    supabase
      .from("drive_folders")
      .select(FOLDER_SELECT)
      .eq("parent_id", folderId)
      .is("deleted_at", null),
    supabase
      .from("drive_files")
      .select(FILE_SELECT)
      .eq("folder_id", folderId)
      .is("deleted_at", null),
  ]);

  if (folderResult.error) {
    throw new Error(`loadEntries folders: ${folderResult.error.message}`);
  }

  if (fileResult.error) {
    throw new Error(`loadEntries files: ${fileResult.error.message}`);
  }

  const folders = (folderResult.data ?? []) as unknown as FolderQueryRow[];
  const files = (fileResult.data ?? []) as unknown as FileQueryRow[];

  const roles = await loadRoleMap(
    supabase,
    folders.map((folder) => folder.id),
    files.map((file) => file.id),
  );
  const stars = await loadStars(
    supabase,
    profileId,
    folders.map((folder) => folder.id),
    files.map((file) => file.id),
  );
  const taskCounts = await loadTaskCounts(
    supabase,
    files.map((file) => file.id),
  );
  const shared = await loadSharedFlags(
    supabase,
    folders.map((folder) => folder.id),
    files.map((file) => file.id),
    scopeFolderIds,
  );

  const folderEntries: DriveListEntry[] = folders
    .map((folder) => ({
      type: "folder" as const,
      folder: mapFolderRow(
        folder,
        roles.get(roleKey("folder", folder.id)) ?? null,
        stars.folders.has(folder.id),
        shared.folders.has(folder.id) || shared.scopeShared,
      ),
    }))
    .filter((entry) => entry.folder.role !== null)
    .sort((a, b) => sortName(a.folder, b.folder));

  const fileEntries: DriveListEntry[] = files
    .map((file) => ({
      type: "file" as const,
      file: mapFileRow(
        file,
        roles.get(roleKey("file", file.id)) ?? null,
        stars.files.has(file.id),
        shared.files.has(file.id) || shared.scopeShared,
        taskCounts.get(file.id) ?? 0,
      ),
    }))
    .filter((entry) => entry.file.role !== null)
    .sort((a, b) => sortName(a.file, b.file));

  return [...folderEntries, ...fileEntries];
}

export type DriveFolderPageData = {
  folder: DriveFolderRow;
  workspace: { id: string; name: string; kind: DriveWorkspaceKind };
  breadcrumb: DriveBreadcrumb;
  entries: DriveListEntry[];
  capabilities: DriveCapabilities;
  profile_id: string;
};

export async function getDriveFolderPageData(
  supabase: Client,
  folderId: string,
): Promise<DriveFolderPageData | null> {
  const profile = await requireProfile();

  const { data, error } = await supabase
    .from("drive_folders")
    .select(FOLDER_SELECT)
    .eq("id", folderId)
    .is("deleted_at", null)
    .maybeSingle();

  if (error) {
    console.error("getDriveFolderPageData: failed to read folder", error.message);
    return null;
  }

  if (!data) return null;

  const folder = data as unknown as FolderQueryRow;
  const workspace = first(folder.workspace);
  if (!workspace) return null;

  const roles = await loadRoleMap(supabase, [folder.id], []);
  const role = roles.get(roleKey("folder", folder.id)) ?? null;
  if (!role) return null;

  const path = await loadFolderPath(supabase, {
    id: folder.id,
    name: folder.name,
    parent_id: folder.parent_id,
    inherits_permissions: folder.inherits_permissions,
    workspace_id: folder.workspace_id,
  });
  const rootId = path[0]?.parent_id === null ? path[0].id : null;
  const scopeIds = applicableShareScopeIds(path, rootId);
  const entries = await loadEntries(
    supabase,
    folder.id,
    profile.id,
    scopeIds,
  );

  const scopeShared =
    scopeIds.length > 0
      ? (
          await loadSharedFlags(supabase, [], [], scopeIds)
        ).scopeShared
      : false;

  const breadcrumb: DriveBreadcrumb = {
    workspace: {
      id: workspace.id,
      name: workspace.name,
      kind: workspace.kind,
    },
    items: path.map((node) => ({ id: node.id, name: node.name })),
  };

  return {
    folder: mapFolderRow(folder, role, false, scopeShared),
    workspace: {
      id: workspace.id,
      name: workspace.name,
      kind: workspace.kind,
    },
    breadcrumb,
    entries,
    capabilities: driveCapabilities(role),
    profile_id: profile.id,
  };
}

const PERMISSION_SELECT =
  "id, folder_id, file_id, principal_type, principal_id, role, granted_by, created_at";

type PermissionRow = {
  id: string;
  folder_id: string | null;
  file_id: string | null;
  principal_type: DrivePermissionItem["principal_type"];
  principal_id: string | null;
  role: DriveRole;
  granted_by: string | null;
  created_at: string;
};

async function mapPermissionRows(
  rows: PermissionRow[],
  candidates: DrivePermissionCandidate[],
  directFolderId: string | null,
  directFileId: string | null,
): Promise<DrivePermissionItem[]> {
  const names = candidateNameMap(candidates);

  return rows
    .map((permission) => ({
      id: permission.id,
      target_type: permission.file_id ? ("file" as const) : ("folder" as const),
      target_id: permission.file_id ?? permission.folder_id ?? "",
      principal_type: permission.principal_type,
      principal_id: permission.principal_id,
      principal_name:
        permission.principal_type === "organization"
          ? "Seluruh organisasi"
          : names.get(
              `${permission.principal_type}:${permission.principal_id ?? ""}`,
            ) ?? "Penerima izin",
      role: permission.role,
      granted_by: permission.granted_by,
      granter_name: permission.granted_by
        ? names.get(`user:${permission.granted_by}`) ?? null
        : null,
      created_at: permission.created_at,
      inherited: directFileId
        ? permission.file_id === null
        : permission.folder_id !== directFolderId,
    }))
    .sort(
      (a, b) =>
        Number(a.inherited) - Number(b.inherited) ||
        a.principal_name.localeCompare(b.principal_name, "id"),
    );
}

/**
 * Izin langsung dan warisan untuk dialog Bagikan pada folder atau berkas,
 * tanpa mencatat akses pratinjau seperti getDriveFileDetail.
 */
export async function getDriveShareData(
  supabase: Client,
  targetType: "folder" | "file",
  targetId: string,
): Promise<DriveShareTargetData | null> {
  await requireProfile();

  let workspaceId: string;
  let targetName: string;
  let inheritsPermissions: boolean | null;
  let scopeIds: string[] = [];
  let directFolderId: string | null = null;
  let directFileId: string | null = null;
  let permissionRows: PermissionRow[] = [];

  if (targetType === "folder") {
    const { data, error } = await supabase
      .from("drive_folders")
      .select("id, name, workspace_id, parent_id, inherits_permissions, deleted_at")
      .eq("id", targetId)
      .maybeSingle();

    if (error || !data || data.deleted_at) return null;

    const roles = await loadRoleMap(supabase, [data.id], []);
    const role = roles.get(roleKey("folder", data.id)) ?? null;
    if (!role) return null;

    workspaceId = data.workspace_id;
    targetName = data.name;
    inheritsPermissions = data.inherits_permissions;
    directFolderId = data.id;

    const path = await loadFolderPath(supabase, {
      id: data.id,
      name: data.name,
      parent_id: data.parent_id,
      inherits_permissions: data.inherits_permissions,
      workspace_id: data.workspace_id,
    });
    const rootId = path[0]?.parent_id === null ? path[0].id : null;
    scopeIds = applicableShareScopeIds(path, rootId);
    const queryIds = scopeIds.length > 0 ? scopeIds : [data.id];

    const { data: perms, error: permsError } = await supabase
      .from("drive_permissions")
      .select(PERMISSION_SELECT)
      .in("folder_id", queryIds);

    if (permsError) {
      console.error("getDriveShareData: folder perms", permsError.message);
    }

    permissionRows = (perms ?? []) as PermissionRow[];
  } else {
    const { data: file, error } = await supabase
      .from("drive_files")
      .select("id, name, workspace_id, folder_id, deleted_at")
      .eq("id", targetId)
      .maybeSingle();

    if (error || !file || file.deleted_at) return null;

    const roles = await loadRoleMap(supabase, [], [file.id]);
    const role = roles.get(roleKey("file", file.id)) ?? null;
    if (!role) return null;

    workspaceId = file.workspace_id;
    targetName = file.name;
    inheritsPermissions = null;
    directFileId = file.id;

    const { data: folder } = await supabase
      .from("drive_folders")
      .select("id, name, parent_id, inherits_permissions, workspace_id")
      .eq("id", file.folder_id)
      .maybeSingle();

    if (folder) {
      const path = await loadFolderPath(
        supabase,
        folder as FolderPathNode,
      );
      const rootId = path[0]?.parent_id === null ? path[0].id : null;
      scopeIds = applicableShareScopeIds(path, rootId);
    }

    const [filePerms, folderPerms] = await Promise.all([
      supabase
        .from("drive_permissions")
        .select(PERMISSION_SELECT)
        .eq("file_id", file.id),
      scopeIds.length > 0
        ? supabase
            .from("drive_permissions")
            .select(PERMISSION_SELECT)
            .in("folder_id", scopeIds)
        : Promise.resolve({ data: [], error: null }),
    ]);

    if (filePerms.error || folderPerms.error) {
      console.error(
        "getDriveShareData: file perms",
        filePerms.error?.message ?? folderPerms.error?.message,
      );
    }

    permissionRows = [
      ...((filePerms.data ?? []) as PermissionRow[]),
      ...((folderPerms.data ?? []) as PermissionRow[]),
    ];
    targetId = file.id;
  }

  const roleRows = await loadRoleMap(
    supabase,
    directFolderId ? [directFolderId] : [],
    directFileId ? [directFileId] : [],
  );
  const role =
    (directFolderId
      ? roleRows.get(roleKey("folder", directFolderId))
      : roleRows.get(roleKey("file", directFileId ?? ""))) ?? null;

  if (!role) return null;

  const candidates = await loadPermissionCandidates(supabase);
  const permissions = await mapPermissionRows(
    permissionRows,
    candidates,
    directFolderId,
    directFileId,
  );

  const { data: ownerRows, error: ownerError } = await supabase.rpc(
    "drive_workspace_owner",
    { p_workspace: workspaceId },
  );

  if (ownerError) {
    console.error("getDriveShareData: owner", ownerError.message);
  }

  return {
    target_type: targetType,
    target_id: targetId,
    target_name: targetName,
    workspace_id: workspaceId,
    role,
    inherits_permissions: inheritsPermissions,
    permissions,
    candidates,
    owner: ownerRows?.[0] ?? null,
  };
}

export type DriveWorkspacePageData = {
  workspace: DriveWorkspaceSummary;
  page: DriveFolderPageData;
};

export async function getDriveWorkspacePageData(
  workspaceId: string,
): Promise<DriveWorkspacePageData | null> {
  const context = await getDriveContext();
  const workspace = context.workspaces.find((item) => item.id === workspaceId);

  if (!workspace?.root_id) return null;

  const supabase = await createClient();
  const page = await getDriveFolderPageData(supabase, workspace.root_id);
  if (!page) return null;

  return { workspace, page };
}

// ---------------------------------------------------------------------------
// Beranda, bintang, terbaru, dan berbagi
// ---------------------------------------------------------------------------

export async function getDriveHomeData(): Promise<DriveHomeData> {
  const context = await getDriveContext();
  const supabase = await createClient();
  const mine = context.workspaces.filter(
    (workspace) => driveRoleRank(workspace.role) >= 3,
  );
  const workspaceIds = mine.map((workspace) => workspace.id);

  if (workspaceIds.length === 0) {
    return { workspaces: mine, recent: [] };
  }

  const { data, error } = await supabase
    .from("drive_files")
    .select(FILE_SELECT)
    .in("workspace_id", workspaceIds)
    .is("deleted_at", null)
    .order("updated_at", { ascending: false })
    .limit(12);

  if (error) {
    console.error("getDriveHomeData: failed to read recent files", error.message);
    return { workspaces: mine, recent: [] };
  }

  const rows = (data ?? []) as unknown as FileQueryRow[];
  const roles = await loadRoleMap(
    supabase,
    [],
    rows.map((row) => row.id),
  );
  const taskCounts = await loadTaskCounts(
    supabase,
    rows.map((row) => row.id),
  );

  return {
    workspaces: mine,
    recent: rows.map((row) =>
      mapFileRow(
        row,
        roles.get(roleKey("file", row.id)) ?? null,
        false,
        false,
        taskCounts.get(row.id) ?? 0,
      ),
    ),
  };
}

export async function getDriveStarredData(): Promise<DriveListEntry[]> {
  const context = await getDriveContext();
  const supabase = await createClient();

  const { data: stars, error } = await supabase
    .from("drive_stars")
    .select("folder_id, file_id, created_at")
    .eq("user_id", context.profile.id)
    .order("created_at", { ascending: false });

  if (error) {
    console.error("getDriveStarredData: failed to read stars", error.message);
    return [];
  }

  const folderIds = uniqueIds((stars ?? []).map((row) => row.folder_id));
  const fileIds = uniqueIds((stars ?? []).map((row) => row.file_id));

  const [folderResult, fileResult] = await Promise.all([
    folderIds.length > 0
      ? supabase
          .from("drive_folders")
          .select(FOLDER_SELECT)
          .in("id", folderIds)
          .is("deleted_at", null)
      : { data: [], error: null },
    fileIds.length > 0
      ? supabase
          .from("drive_files")
          .select(FILE_SELECT)
          .in("id", fileIds)
          .is("deleted_at", null)
      : { data: [], error: null },
  ]);

  if (folderResult.error) {
    console.error(
      "getDriveStarredData: failed to read folders",
      folderResult.error.message,
    );
  }
  if (fileResult.error) {
    console.error(
      "getDriveStarredData: failed to read files",
      fileResult.error.message,
    );
  }

  const folders = (folderResult.data ?? []) as unknown as FolderQueryRow[];
  const files = (fileResult.data ?? []) as unknown as FileQueryRow[];
  const roles = await loadRoleMap(
    supabase,
    folders.map((row) => row.id),
    files.map((row) => row.id),
  );
  const taskCounts = await loadTaskCounts(
    supabase,
    files.map((row) => row.id),
  );

  const folderMap = new Map(folders.map((row) => [row.id, row]));
  const fileMap = new Map(files.map((row) => [row.id, row]));
  const entries: DriveListEntry[] = [];

  for (const star of stars ?? []) {
    if (star.folder_id) {
      const row = folderMap.get(star.folder_id);
      if (!row) continue;
      const role = roles.get(roleKey("folder", row.id)) ?? null;
      if (!role) continue;
      entries.push({
        type: "folder",
        folder: mapFolderRow(row, role, true, false),
      });
    } else if (star.file_id) {
      const row = fileMap.get(star.file_id);
      if (!row) continue;
      const role = roles.get(roleKey("file", row.id)) ?? null;
      if (!role) continue;
      entries.push({
        type: "file",
        file: mapFileRow(
          row,
          role,
          true,
          false,
          taskCounts.get(row.id) ?? 0,
        ),
      });
    }
  }

  return entries;
}

export async function getDriveRecentData(): Promise<DriveFileRow[]> {
  const context = await getDriveContext();
  const supabase = await createClient();

  const { data: recent, error } = await supabase
    .from("drive_recent")
    .select("file_id, opened_at")
    .eq("user_id", context.profile.id)
    .order("opened_at", { ascending: false })
    .limit(50);

  if (error) {
    console.error("getDriveRecentData: failed to read recent", error.message);
    return [];
  }

  const fileIds = uniqueIds((recent ?? []).map((row) => row.file_id));
  if (fileIds.length === 0) return [];

  const { data, error: fileError } = await supabase
    .from("drive_files")
    .select(FILE_SELECT)
    .in("id", fileIds)
    .is("deleted_at", null);

  if (fileError) {
    console.error(
      "getDriveRecentData: failed to read files",
      fileError.message,
    );
    return [];
  }

  const rows = (data ?? []) as unknown as FileQueryRow[];
  const roles = await loadRoleMap(
    supabase,
    [],
    rows.map((row) => row.id),
  );
  const taskCounts = await loadTaskCounts(
    supabase,
    rows.map((row) => row.id),
  );
  const rowMap = new Map(rows.map((row) => [row.id, row]));

  return (recent ?? [])
    .map((entry) => {
      const row = rowMap.get(entry.file_id);
      if (!row) return null;
      const role = roles.get(roleKey("file", row.id)) ?? null;
      if (!role) return null;
      return mapFileRow(
        row,
        role,
        false,
        false,
        taskCounts.get(row.id) ?? 0,
      );
    })
    .filter((row): row is DriveFileRow => row !== null);
}

async function loadUnitScopeIds(profileId: string): Promise<{
  unitIds: string[];
  teamIds: string[];
}> {
  const supabase = await createClient();

  const [membershipResult, unitResult] = await Promise.all([
    supabase
      .from("org_memberships")
      .select("unit_id, team_id, start_date, end_date")
      .eq("user_id", profileId),
    supabase.from("units").select("id, parent_id"),
  ]);

  if (membershipResult.error) {
    console.error(
      "loadUnitScopeIds: failed to read memberships",
      membershipResult.error.message,
    );
  }
  if (unitResult.error) {
    console.error(
      "loadUnitScopeIds: failed to read units",
      unitResult.error.message,
    );
  }

  const today = new Date().toISOString().slice(0, 10);
  const active = (membershipResult.data ?? []).filter(
    (row) =>
      row.start_date <= today &&
      (row.end_date === null || row.end_date >= today),
  );
  const teams = uniqueIds(active.map((row) => row.team_id));
  const units = (
    unitResult.data ?? []
  ) as { id: string; parent_id: string | null }[];

  const unitIds = new Set<string>();
  for (const row of active) {
    if (!row.unit_id) continue;
    for (const id of subtreeIds(units, row.unit_id)) unitIds.add(id);
  }

  return { unitIds: [...unitIds], teamIds: teams };
}

export async function getDriveSharedData(): Promise<DriveListEntry[]> {
  const context = await getDriveContext();
  const supabase = await createClient();
  const { unitIds, teamIds } = await loadUnitScopeIds(context.profile.id);
  const rootIds = new Set(uniqueIds(context.workspaces.map((row) => row.root_id)));

  const queries: PromiseLike<{
    data:
      | {
          folder_id: string | null;
          file_id: string | null;
          created_at: string;
        }[]
      | null;
    error: { message: string } | null;
  }>[] = [];

  const baseSelect = "folder_id, file_id, created_at";

  queries.push(
    supabase
      .from("drive_permissions")
      .select(baseSelect)
      .eq("principal_type", "user")
      .eq("principal_id", context.profile.id)
      .order("created_at", { ascending: false })
      .limit(200),
  );

  if (teamIds.length > 0) {
    queries.push(
      supabase
        .from("drive_permissions")
        .select(baseSelect)
        .eq("principal_type", "team")
        .in("principal_id", teamIds)
        .order("created_at", { ascending: false })
        .limit(200),
    );
  }

  if (unitIds.length > 0) {
    queries.push(
      supabase
        .from("drive_permissions")
        .select(baseSelect)
        .eq("principal_type", "unit")
        .in("principal_id", unitIds)
        .order("created_at", { ascending: false })
        .limit(200),
    );
  }

  queries.push(
    supabase
      .from("drive_permissions")
      .select(baseSelect)
      .eq("principal_type", "organization")
      .order("created_at", { ascending: false })
      .limit(200),
  );

  const results = await Promise.all(queries);
  const folderOrder: string[] = [];
  const fileOrder: string[] = [];
  const seen = new Set<string>();

  for (const result of results) {
    if (result.error) {
      console.error(
        "getDriveSharedData: failed to read permissions",
        result.error.message,
      );
      continue;
    }

    for (const row of result.data ?? []) {
      if (row.folder_id) {
        if (rootIds.has(row.folder_id)) continue;
        const key = roleKey("folder", row.folder_id);
        if (seen.has(key)) continue;
        seen.add(key);
        folderOrder.push(row.folder_id);
      } else if (row.file_id) {
        const key = roleKey("file", row.file_id);
        if (seen.has(key)) continue;
        seen.add(key);
        fileOrder.push(row.file_id);
      }
    }
  }

  const [folderResult, fileResult] = await Promise.all([
    folderOrder.length > 0
      ? supabase
          .from("drive_folders")
          .select(FOLDER_SELECT)
          .in("id", folderOrder)
          .is("deleted_at", null)
      : { data: [], error: null },
    fileOrder.length > 0
      ? supabase
          .from("drive_files")
          .select(FILE_SELECT)
          .in("id", fileOrder)
          .is("deleted_at", null)
      : { data: [], error: null },
  ]);

  if (folderResult.error) {
    console.error(
      "getDriveSharedData: failed to read folders",
      folderResult.error.message,
    );
  }
  if (fileResult.error) {
    console.error(
      "getDriveSharedData: failed to read files",
      fileResult.error.message,
    );
  }

  const folders = (folderResult.data ?? []) as unknown as FolderQueryRow[];
  const files = (fileResult.data ?? []) as unknown as FileQueryRow[];
  const roles = await loadRoleMap(
    supabase,
    folders.map((row) => row.id),
    files.map((row) => row.id),
  );
  const taskCounts = await loadTaskCounts(
    supabase,
    files.map((row) => row.id),
  );
  const folderMap = new Map(folders.map((row) => [row.id, row]));
  const fileMap = new Map(files.map((row) => [row.id, row]));
  const entries: DriveListEntry[] = [];

  for (const id of folderOrder) {
    const row = folderMap.get(id);
    if (!row) continue;
    const role = roles.get(roleKey("folder", id)) ?? null;
    if (!role) continue;
    entries.push({
      type: "folder",
      folder: mapFolderRow(row, role, false, true),
    });
  }

  for (const id of fileOrder) {
    const row = fileMap.get(id);
    if (!row) continue;
    const role = roles.get(roleKey("file", id)) ?? null;
    if (!role) continue;
    entries.push({
      type: "file",
      file: mapFileRow(row, role, false, true, taskCounts.get(id) ?? 0),
    });
  }

  return entries;
}

// ---------------------------------------------------------------------------
// Pencarian
// ---------------------------------------------------------------------------

function escapeLike(value: string) {
  return value.replace(/\\/g, "\\\\").replace(/%/g, "\\%").replace(/_/g, "\\_");
}

export async function searchDrive(
  supabase: Client,
  input: {
    query: string;
    workspaceId?: string | null;
    folderId?: string | null;
  },
): Promise<DriveSearchResults> {
  const needle = input.query.trim();
  if (!needle) return { files: [], folders: [] };

  const pattern = `%${escapeLike(needle)}%`;
  const context = await getDriveContext();
  const profileId = context.profile.id;

  let folderWorkspaceId = input.workspaceId ?? null;
  let workspaceIds: string[] = [];

  if (input.folderId) {
    const { data: folder } = await supabase
      .from("drive_folders")
      .select("workspace_id")
      .eq("id", input.folderId)
      .maybeSingle();

    if (!folder) return { files: [], folders: [] };
    folderWorkspaceId = folder.workspace_id;
    workspaceIds = [folder.workspace_id];
  } else if (input.workspaceId) {
    workspaceIds = [input.workspaceId];
  } else {
    workspaceIds = context.workspaces.map((workspace) => workspace.id);
  }

  const folderQuery = supabase
    .from("drive_folders")
    .select(FOLDER_SELECT)
    .is("deleted_at", null)
    .ilike("name", pattern)
    .limit(20);

  if (input.folderId) folderQuery.eq("parent_id", input.folderId);
  else if (folderWorkspaceId) folderQuery.eq("workspace_id", folderWorkspaceId);

  // Tipe hasil generate menandai p_folder wajib walau SQL menerima null.
  const scopeFolderId = (input.folderId ?? null) as unknown as string;

  const [folderResult, ...fileResults] = await Promise.all([
    folderQuery,
    ...workspaceIds.map((workspaceId) =>
      supabase.rpc("drive_search_files", {
        p_workspace: workspaceId,
        p_folder: scopeFolderId,
        p_query: needle,
        p_limit: DRIVE_SEARCH_LIMIT,
      }),
    ),
  ]);

  if (folderResult.error) {
    console.error("searchDrive: failed to search folders", folderResult.error.message);
  }

  const fileIds: string[] = [];
  const seenFiles = new Set<string>();

  for (const result of fileResults) {
    if (result.error) {
      console.error("searchDrive: failed to search files", result.error.message);
      continue;
    }

    for (const row of (result.data ?? []) as { id: string }[]) {
      if (seenFiles.has(row.id)) continue;
      seenFiles.add(row.id);
      fileIds.push(row.id);
    }
  }

  const folders = (folderResult.data ?? []) as unknown as FolderQueryRow[];
  const folderRoles = await loadRoleMap(
    supabase,
    folders.map((row) => row.id),
    [],
  );

  let files: FileQueryRow[] = [];

  if (fileIds.length > 0) {
    const { data, error } = await supabase
      .from("drive_files")
      .select(FILE_SELECT)
      .in("id", fileIds)
      .is("deleted_at", null);

    if (error) {
      console.error("searchDrive: failed to load files", error.message);
    } else {
      files = (data ?? []) as unknown as FileQueryRow[];
    }
  }

  const roles = await loadRoleMap(
    supabase,
    [],
    files.map((row) => row.id),
  );
  const stars = await loadStars(
    supabase,
    profileId,
    folders.map((row) => row.id),
    files.map((row) => row.id),
  );
  const taskCounts = await loadTaskCounts(
    supabase,
    files.map((row) => row.id),
  );

  return {
    folders: folders
      .map((row) =>
        mapFolderRow(
          row,
          folderRoles.get(roleKey("folder", row.id)) ?? null,
          stars.folders.has(row.id),
          false,
        ),
      )
      .filter((row) => row.role !== null)
      .sort(sortName)
      .slice(0, 20),
    files: files
      .map((row) =>
        mapFileRow(
          row,
          roles.get(roleKey("file", row.id)) ?? null,
          stars.files.has(row.id),
          false,
          taskCounts.get(row.id) ?? 0,
        ),
      )
      .filter((row) => row.role !== null)
      .sort(sortName)
      .slice(0, DRIVE_SEARCH_LIMIT),
  };
}

/** Pencarian untuk dialog "Pilih dari Drive" pada tugas. */
export async function searchDriveFilesForTask(
  supabase: Client,
  query: string,
): Promise<DriveFileRow[]> {
  const needle = query.trim();

  if (!needle) {
    const { data, error } = await supabase
      .from("drive_files")
      .select(FILE_SELECT)
      .is("deleted_at", null)
      .order("updated_at", { ascending: false })
      .limit(40);

    if (error) {
      console.error(
        "searchDriveFilesForTask: failed to read files",
        error.message,
      );
      return [];
    }

    const rows = (data ?? []) as unknown as FileQueryRow[];
    const roles = await loadRoleMap(
      supabase,
      [],
      rows.map((row) => row.id),
    );
    const taskCounts = await loadTaskCounts(
      supabase,
      rows.map((row) => row.id),
    );

    return rows
      .map((row) =>
        mapFileRow(
          row,
          roles.get(roleKey("file", row.id)) ?? null,
          false,
          false,
          taskCounts.get(row.id) ?? 0,
        ),
      )
      .filter((row) => canContributeDrive(row.role))
      .slice(0, 30);
  }

  const results = await searchDrive(supabase, { query: needle });
  return results.files
    .filter((row) => canContributeDrive(row.role))
    .slice(0, 30);
}

// ---------------------------------------------------------------------------
// Tempat sampah
// ---------------------------------------------------------------------------

export async function getDriveTrashData(): Promise<DriveTrashEntry[]> {
  const supabase = await createClient();

  const [folderResult, fileResult] = await Promise.all([
    supabase
      .from("drive_folders")
      .select(FOLDER_SELECT)
      .not("deleted_at", "is", null)
      .order("deleted_at", { ascending: false }),
    supabase
      .from("drive_files")
      .select(FILE_SELECT)
      .not("deleted_at", "is", null)
      .order("deleted_at", { ascending: false }),
  ]);

  if (folderResult.error) {
    console.error("getDriveTrashData: failed to read folders", folderResult.error.message);
  }
  if (fileResult.error) {
    console.error("getDriveTrashData: failed to read files", fileResult.error.message);
  }

  const folders = (folderResult.data ?? []) as unknown as FolderQueryRow[];
  const files = (fileResult.data ?? []) as unknown as FileQueryRow[];
  const folderIds = new Set(folders.map((row) => row.id));

  const visibleFolders = folders.filter(
    (row) => !row.parent_id || !folderIds.has(row.parent_id),
  );
  const visibleFiles = files.filter((row) => !folderIds.has(row.folder_id));

  const parentIds = uniqueIds(visibleFolders.map((row) => row.parent_id));
  const parentResult =
    parentIds.length > 0
      ? await supabase
          .from("drive_folders")
          .select("id, name")
          .in("id", parentIds)
      : { data: [], error: null };

  if (parentResult.error) {
    console.error(
      "getDriveTrashData: failed to read parent folders",
      parentResult.error.message,
    );
  }

  const parentNames = new Map<string, string>();
  for (const row of folders) parentNames.set(row.id, row.name);
  for (const row of parentResult.data ?? []) parentNames.set(row.id, row.name);

  const roles = await loadRoleMap(
    supabase,
    visibleFolders.map((row) => row.id),
    visibleFiles.map((row) => row.id),
  );
  const taskCounts = await loadTaskCounts(
    supabase,
    visibleFiles.map((row) => row.id),
  );

  const entries: DriveTrashEntry[] = [
    ...visibleFolders.map((row) => {
      const workspace = first(row.workspace);
      return {
        type: "folder" as const,
        id: row.id,
        name: row.name,
        workspace_id: row.workspace_id,
        workspace_name: workspace?.name ?? "Ruang kerja",
        parent_id: row.parent_id,
        parent_name: row.parent_id
          ? parentNames.get(row.parent_id) ?? null
          : null,
        deleted_at: row.deleted_at ?? row.updated_at,
        size: null,
        mime_type: null,
        role: roles.get(roleKey("folder", row.id)) ?? null,
        task_count: 0,
      };
    }),
    ...visibleFiles.map((row) => {
      const workspace = first(row.workspace);
      const folder = first(row.folder);
      const version = first(row.current_version);
      return {
        type: "file" as const,
        id: row.id,
        name: row.name,
        workspace_id: row.workspace_id,
        workspace_name: workspace?.name ?? "Ruang kerja",
        parent_id: row.folder_id,
        parent_name: folder?.name ?? parentNames.get(row.folder_id) ?? null,
        deleted_at: row.deleted_at ?? row.updated_at,
        size: version ? Number(version.size) : null,
        mime_type: version?.mime_type ?? null,
        role: roles.get(roleKey("file", row.id)) ?? null,
        task_count: taskCounts.get(row.id) ?? 0,
      };
    }),
  ];

  return entries
    .filter((entry) => entry.role !== null)
    .sort((a, b) => b.deleted_at.localeCompare(a.deleted_at));
}

// ---------------------------------------------------------------------------
// Detail berkas
// ---------------------------------------------------------------------------

export type DriveFileDetailResult =
  | { ok: true; detail: DriveFileDetail }
  | { ok: false; error: string };

async function logDriveAccess(
  supabase: Client,
  fileId: string,
  values: Json,
) {
  const { error } = await supabase.rpc("log_event", {
    p_action: "file_access",
    p_entity_type: "drive_file",
    p_entity_id: fileId,
    p_changed_fields: ["file_access"],
    p_new_values: values,
  });

  if (error) {
    console.error("logDriveAccess: failed to log access", error.message);
  }
}

function storageClientFor(
  supabase: Client,
  bucket: string,
) {
  // Versi hasil migrasi berada di bucket lama. Pemeriksaan peran Drive sudah
  // dilakukan di server, jadi bucket lama dibaca dengan service role agar
  // penerima berbagi Drive tidak bergantung pada policy dokumen lama.
  return bucket === DRIVE_LEGACY_BUCKET ? createAdminClient() : supabase;
}

async function signVersion(
  supabase: Client,
  version: {
    storage_bucket: string;
    storage_path: string;
    file_name: string;
  },
  download: boolean,
) {
  const client = storageClientFor(supabase, version.storage_bucket);
  const { data, error } = await client.storage
    .from(version.storage_bucket)
    .createSignedUrl(
      version.storage_path,
      DRIVE_SIGNED_URL_TTL,
      download ? { download: version.file_name } : undefined,
    );

  if (error) {
    console.error("signVersion: failed to sign", error.message);
    return null;
  }

  return data.signedUrl;
}

async function readVersionText(
  supabase: Client,
  version: { storage_bucket: string; storage_path: string },
) {
  const client = storageClientFor(supabase, version.storage_bucket);
  const { data, error } = await client.storage
    .from(version.storage_bucket)
    .download(version.storage_path);

  if (error) {
    console.error("readVersionText: failed to download", error.message);
    return null;
  }

  const text = await data.text();
  return text.split(/\r?\n/).slice(0, 200).join("\n");
}

export async function getDriveFileDetail(
  supabase: Client,
  fileId: string,
): Promise<DriveFileDetailResult> {
  const { data, error } = await supabase
    .from("drive_files")
    .select(FILE_SELECT)
    .eq("id", fileId)
    .is("deleted_at", null)
    .maybeSingle();

  if (error) {
    console.error("getDriveFileDetail: failed to read file", error.message);
    return { ok: false, error: "Berkas belum dapat dimuat. Coba lagi." };
  }

  if (!data) {
    return {
      ok: false,
      error: "Berkas tidak ditemukan atau Anda tidak memiliki akses.",
    };
  }

  const row = data as unknown as FileQueryRow;
  const workspace = first(row.workspace);
  const folder = first(row.folder);
  const currentVersion = first(row.current_version);

  if (!workspace || !folder) {
    return {
      ok: false,
      error: "Berkas tidak ditemukan atau Anda tidak memiliki akses.",
    };
  }

  const roles = await loadRoleMap(supabase, [], [row.id]);
  const role = roles.get(roleKey("file", row.id)) ?? null;

  if (!role) {
    return {
      ok: false,
      error: "Berkas tidak ditemukan atau Anda tidak memiliki akses.",
    };
  }

  const path = await loadFolderPath(supabase, {
    id: folder.id,
    name: folder.name,
    parent_id: null,
    inherits_permissions: true,
    workspace_id: row.workspace_id,
  });

  // loadFolderPath needs the real parent chain; the folder join above only has
  // id and name. Reload the folder row so parent_id and inheritance are real.
  const { data: folderData, error: folderError } = await supabase
    .from("drive_folders")
    .select(
      "id, name, parent_id, inherits_permissions, workspace_id",
    )
    .eq("id", row.folder_id)
    .maybeSingle();

  if (folderError) {
    console.error(
      "getDriveFileDetail: failed to read folder",
      folderError.message,
    );
  }

  const fullPath = folderData
    ? await loadFolderPath(supabase, folderData as FolderPathNode)
    : path;
  const rootId =
    fullPath[0]?.parent_id === null ? fullPath[0].id : null;
  const scopeIds = applicableShareScopeIds(fullPath, rootId);

  const [versionsResult, filePermsResult, folderPermsResult, linksResult] =
    await Promise.all([
      supabase
        .from("drive_file_versions")
        .select(
          `id, version_number, file_name, size, mime_type, note, uploaded_by,
           created_at,
           uploader:profiles!drive_file_versions_uploaded_by_fkey(full_name)`,
        )
        .eq("file_id", row.id)
        .order("version_number", { ascending: false }),
      supabase
        .from("drive_permissions")
        .select("id, folder_id, file_id, principal_type, principal_id, role, granted_by, created_at")
        .eq("file_id", row.id),
      scopeIds.length > 0
        ? supabase
            .from("drive_permissions")
            .select("id, folder_id, file_id, principal_type, principal_id, role, granted_by, created_at")
            .in("folder_id", scopeIds)
        : { data: [], error: null },
      supabase
        .from("task_file_links")
        .select(
          `id, task_id, version_id, share_with_task_viewers, created_at,
           task:tasks!task_file_links_task_id_fkey(id, title, status),
           version:drive_file_versions!task_file_links_version_id_fkey(version_number)`,
        )
        .eq("file_id", row.id)
        .order("created_at", { ascending: true }),
    ]);

  if (versionsResult.error) {
    console.error(
      "getDriveFileDetail: failed to read versions",
      versionsResult.error.message,
    );
    return { ok: false, error: "Riwayat versi belum dapat dimuat. Coba lagi." };
  }

  if (filePermsResult.error || folderPermsResult.error) {
    console.error(
      "getDriveFileDetail: failed to read permissions",
      filePermsResult.error?.message ??
        folderPermsResult.error?.message ??
        "unknown",
    );
  }

  if (linksResult.error) {
    console.error(
      "getDriveFileDetail: failed to read task links",
      linksResult.error.message,
    );
  }

  const candidates = await loadPermissionCandidates(supabase);
  const names = candidateNameMap(candidates);

  const versions: DriveVersionItem[] = (versionsResult.data ?? []).map(
    (version) => {
      const uploader = first(
        version.uploader as unknown as PersonJoin,
      );
      return {
        id: version.id,
        version_number: version.version_number,
        file_name: version.file_name,
        size: Number(version.size),
        mime_type: version.mime_type,
        note: version.note,
        uploaded_by: version.uploaded_by,
        uploader_name: uploader?.full_name ?? "-",
        created_at: version.created_at,
        is_current: version.id === row.current_version_id,
      };
    },
  );

  const permissionRows = [
    ...(filePermsResult.data ?? []),
    ...(folderPermsResult.data ?? []),
  ];
  const permissions: DrivePermissionItem[] = permissionRows
    .map((permission) => ({
      id: permission.id,
      target_type: permission.file_id ? ("file" as const) : ("folder" as const),
      target_id: permission.file_id ?? permission.folder_id ?? "",
      principal_type: permission.principal_type,
      principal_id: permission.principal_id,
      principal_name:
        permission.principal_type === "organization"
          ? "Seluruh organisasi"
          : names.get(
              `${permission.principal_type}:${permission.principal_id ?? ""}`,
            ) ?? "Penerima izin",
      role: permission.role,
      granted_by: permission.granted_by,
      granter_name: permission.granted_by
        ? names.get(`user:${permission.granted_by}`) ?? null
        : null,
      created_at: permission.created_at,
      inherited: permission.file_id === null,
    }))
    .sort(
      (a, b) =>
        Number(a.inherited) - Number(b.inherited) ||
        a.principal_name.localeCompare(b.principal_name, "id"),
    );

  const auditResult = await supabase.rpc("entity_history", {
    p_entity_type: "drive_file",
    p_entity_id: row.id,
    p_limit: 20,
    p_offset: 0,
  });

  if (auditResult.error) {
    console.error(
      "getDriveFileDetail: failed to read audit",
      auditResult.error.message,
    );
  }

  const taskLinks = (linksResult.data ?? [])
    .map((link) => {
      const task = first(link.task as unknown as {
        id: string;
        title: string;
        status: string;
      } | { id: string; title: string; status: string }[] | null);
      const version = first(
        link.version as unknown as { version_number: number } | { version_number: number }[] | null,
      );

      if (!task) return null;

      return {
        id: link.id,
        task_id: task.id,
        task_title: task.title,
        task_status: task.status,
        version_id: link.version_id,
        version_number: version?.version_number ?? null,
        share_with_task_viewers: link.share_with_task_viewers,
      };
    })
    .filter((link): link is NonNullable<typeof link> => link !== null);

  let previewUrl: string | null = null;
  let textPreview: string | null = null;

  if (currentVersion && isDrivePreviewable(currentVersion.mime_type)) {
    if (isDriveTextPreview(currentVersion.mime_type)) {
      textPreview = await readVersionText(supabase, currentVersion);
    } else {
      previewUrl = await signVersion(supabase, currentVersion, false);
    }

    await logDriveAccess(supabase, row.id, {
      action: "preview",
      version_id: currentVersion.id,
      file_name: currentVersion.file_name,
      version_number: currentVersion.version_number,
    });
  }

  // Mencatat berkas yang baru dibuka untuk daftar Terbaru.
  const { error: recentError } = await supabase.rpc("drive_touch_recent", {
    p_file: row.id,
  });

  if (recentError) {
    console.error(
      "getDriveFileDetail: failed to touch recent",
      recentError.message,
    );
  }

  const taskCounts = await loadTaskCounts(supabase, [row.id]);

  return {
    ok: true,
    detail: {
      file: mapFileRow(
        row,
        role,
        false,
        false,
        taskCounts.get(row.id) ?? 0,
      ),
      versions,
      permissions,
      candidates,
      audit: (auditResult.data ?? []).map((item) => ({
        id: Number(item.id),
        action: item.action,
        actor_name: item.actor_name,
        occurred_at: item.occurred_at,
        changed_fields: item.changed_fields,
      })),
      task_links: taskLinks,
      folder_path: fullPath.map((node) => ({
        id: node.id,
        name: node.name,
      })),
      preview_url: previewUrl,
      download_url: null,
      text_preview: textPreview,
    },
  };
}

export async function getDriveDownloadUrl(
  supabase: Client,
  fileId: string,
  versionId: string | null,
): Promise<{ ok: true; url: string } | { ok: false; error: string }> {
  const roles = await loadRoleMap(supabase, [], [fileId]);
  if (!roles.get(roleKey("file", fileId))) {
    return { ok: false, error: "Anda tidak memiliki akses ke berkas ini." };
  }

  const { data: file, error: fileError } = await supabase
    .from("drive_files")
    .select("id, current_version_id, name")
    .eq("id", fileId)
    .is("deleted_at", null)
    .maybeSingle();

  if (fileError) {
    console.error(
      "getDriveDownloadUrl: failed to read file",
      fileError.message,
    );
    return { ok: false, error: "Berkas belum dapat diunduh. Coba lagi." };
  }

  if (!file) {
    return { ok: false, error: "Berkas tidak ditemukan." };
  }

  const targetVersion = versionId ?? file.current_version_id;
  if (!targetVersion) {
    return { ok: false, error: "Berkas belum memiliki berkas." };
  }

  const { data: version, error: versionError } = await supabase
    .from("drive_file_versions")
    .select("id, file_name, storage_bucket, storage_path")
    .eq("id", targetVersion)
    .eq("file_id", fileId)
    .maybeSingle();

  if (versionError) {
    console.error(
      "getDriveDownloadUrl: failed to read version",
      versionError.message,
    );
    return { ok: false, error: "Berkas belum dapat diunduh. Coba lagi." };
  }

  if (!version) {
    return { ok: false, error: "Versi berkas tidak ditemukan." };
  }

  const url = await signVersion(supabase, version, true);
  if (!url) {
    return { ok: false, error: "Berkas belum dapat diunduh. Coba lagi." };
  }

  await logDriveAccess(supabase, fileId, {
    action: "download",
    version_id: version.id,
    file_name: version.file_name,
  });

  return { ok: true, url };
}

// ---------------------------------------------------------------------------
// Izin: kandidat dan nama penerima
// ---------------------------------------------------------------------------

async function loadPermissionCandidates(
  supabase: Client,
): Promise<DrivePermissionCandidate[]> {
  const [profileResult, teamResult, unitResult] = await Promise.all([
    supabase
      .from("profiles")
      .select("id, full_name")
      .eq("is_active", true)
      .order("full_name")
      .limit(500),
    supabase
      .from("teams")
      .select("id, name, unit_id")
      .eq("is_active", true)
      .order("name"),
    supabase.from("units").select("id, name, parent_id").order("name"),
  ]);

  if (profileResult.error) {
    console.error(
      "loadPermissionCandidates: failed to read profiles",
      profileResult.error.message,
    );
  }
  if (teamResult.error) {
    console.error(
      "loadPermissionCandidates: failed to read teams",
      teamResult.error.message,
    );
  }
  if (unitResult.error) {
    console.error(
      "loadPermissionCandidates: failed to read units",
      unitResult.error.message,
    );
  }

  const units = unitResult.data ?? [];
  const unitNames = new Map(units.map((unit) => [unit.id, unit.name]));

  return [
    { type: "organization" as const, id: null, name: "Seluruh organisasi" },
    ...(profileResult.data ?? []).map((profile) => ({
      type: "user" as const,
      id: profile.id,
      name: profile.full_name,
    })),
    ...(teamResult.data ?? []).map((team) => ({
      type: "team" as const,
      id: team.id,
      name: team.name,
      description: team.unit_id
        ? unitNames.get(team.unit_id) ?? undefined
        : undefined,
    })),
    ...units.map((unit) => ({
      type: "unit" as const,
      id: unit.id,
      name: unit.name,
    })),
  ];
}

function candidateNameMap(candidates: DrivePermissionCandidate[]) {
  const map = new Map<string, string>();
  for (const candidate of candidates) {
    if (candidate.type === "organization") continue;
    if (candidate.id) map.set(`${candidate.type}:${candidate.id}`, candidate.name);
  }
  return map;
}

// ---------------------------------------------------------------------------
// Pilihan folder (dialog pindah/pulihkan)
// ---------------------------------------------------------------------------

export async function getDriveFolderOptions(
  supabase: Client,
  parentId: string | null,
): Promise<DriveFolderOption[]> {
  let query = supabase
    .from("drive_folders")
    .select(
      `id, name, parent_id, workspace_id,
       workspace:drive_workspaces!drive_folders_workspace_id_fkey(id, name)`,
    )
    .is("deleted_at", null)
    .order("name");

  query = parentId
    ? query.eq("parent_id", parentId)
    : query.is("parent_id", null);

  const { data, error } = await query;

  if (error) {
    console.error("getDriveFolderOptions: failed to read folders", error.message);
    return [];
  }

  const rows = (data ?? []) as unknown as {
    id: string;
    name: string;
    parent_id: string | null;
    workspace_id: string;
    workspace: { id: string; name: string } | { id: string; name: string }[] | null;
  }[];

  const roles = await loadRoleMap(
    supabase,
    rows.map((row) => row.id),
    [],
  );

  const ancestors = new Map<string, string[]>();

  if (rows.length > 0) {
    const { data: closure, error: closureError } = await supabase
      .from("drive_folder_closure")
      .select("ancestor_id, descendant_id")
      .in(
        "descendant_id",
        rows.map((row) => row.id),
      )
      .gt("depth", 0);

    if (closureError) {
      console.error(
        "getDriveFolderOptions: failed to read ancestors",
        closureError.message,
      );
    }

    for (const entry of closure ?? []) {
      const list = ancestors.get(entry.descendant_id) ?? [];
      list.push(entry.ancestor_id);
      ancestors.set(entry.descendant_id, list);
    }
  }

  return rows
    .map((row) => {
      const workspace = first(row.workspace);
      return {
        id: row.id,
        name: row.name,
        parent_id: row.parent_id,
        workspace_id: row.workspace_id,
        workspace_name: workspace?.name ?? "Ruang kerja",
        role: roles.get(roleKey("folder", row.id)) ?? null,
        ancestor_ids: ancestors.get(row.id) ?? [],
      };
    })
    .filter((row) => row.role !== null)
    .sort(
      (a, b) =>
        a.workspace_name.localeCompare(b.workspace_name, "id") ||
        sortName(a, b),
    );
}

// ---------------------------------------------------------------------------
// Tautan folder tugas
// ---------------------------------------------------------------------------

/**
 * Lokasi awal pembuatan folder dari tugas: ruang kerja tim tugas, lalu unit
 * tugas, lalu ruang kerja lain yang dapat dikontribusikan. Berbeda dari tujuan
 * unggahan, fallback ke ruang kerja lain diperlukan agar tombol "Buat folder
 * baru" tetap tersedia ketika ruang kerja tim/unit hanya dapat dilihat.
 */
export async function getTaskFolderCreateLocation(
  supabase: Client,
  taskId: string,
): Promise<TaskFolderCreateLocation | null> {
  const context = await getDriveContext();

  const { data: task, error } = await supabase
    .from("tasks")
    .select("team_id, unit_id")
    .eq("id", taskId)
    .maybeSingle();

  if (error) {
    console.error(
      "getTaskFolderCreateLocation: failed to read task",
      error.message,
    );
    return null;
  }

  if (!task) return null;

  const contributions = context.workspaces.filter(
    (workspace) => workspace.root_id && canContributeDrive(workspace.role),
  );

  const workspace =
    (task.team_id
      ? contributions.find(
          (item) => item.kind === "team" && item.team_id === task.team_id,
        )
      : undefined) ??
    (task.unit_id
      ? contributions.find(
          (item) => item.kind === "unit" && item.unit_id === task.unit_id,
        )
      : undefined) ??
    contributions[0] ??
    null;

  if (!workspace?.root_id) return null;

  const { data: root, error: rootError } = await supabase
    .from("drive_folders")
    .select("id, name, parent_id, workspace_id")
    .eq("id", workspace.root_id)
    .is("deleted_at", null)
    .maybeSingle();

  if (rootError || !root) {
    console.error(
      "getTaskFolderCreateLocation: failed to read root folder",
      rootError?.message,
    );
    return null;
  }

  return {
    folder: {
      id: root.id,
      name: root.name,
      parent_id: root.parent_id,
      workspace_id: root.workspace_id,
      workspace_name: workspace.name,
      role: workspace.role,
    },
    trail: [{ id: root.id, name: root.name }],
  };
}

function parseFolderBreadcrumb(
  value: Json | null,
): DriveBreadcrumbItem[] | null {
  if (!Array.isArray(value)) return null;

  const items: DriveBreadcrumbItem[] = [];

  for (const entry of value) {
    if (
      entry &&
      typeof entry === "object" &&
      !Array.isArray(entry) &&
      typeof entry.id === "string" &&
      typeof entry.name === "string"
    ) {
      items.push({ id: entry.id, name: entry.name });
    }
  }

  return items;
}

function folderLinkStatus(value: string): DriveTaskFolderLink["status"] {
  if (
    value === "akses_diperlukan" ||
    value === "di_sampah" ||
    value === "dihapus"
  ) {
    return value;
  }

  return "tersedia";
}

/** Satu RPC: status, breadcrumb, dan hitungan isi semua folder tertaut. */
export async function getTaskFolderLinks(
  supabase: Client,
  taskId: string,
): Promise<DriveTaskFolderLink[]> {
  const { data, error } = await supabase.rpc("task_folder_link_summary", {
    p_task: taskId,
  });

  if (error) {
    console.error("getTaskFolderLinks: failed", error.message);
    return [];
  }

  return (data ?? []).map((row) => ({
    link_id: row.link_id,
    folder_id: row.folder_id,
    name: row.folder_name,
    status: folderLinkStatus(row.status),
    workspace_id: row.workspace_id,
    workspace_name: row.workspace_name,
    workspace_kind: row.workspace_kind,
    parent_id: row.parent_id,
    breadcrumb: parseFolderBreadcrumb(row.breadcrumb),
    subfolder_count: row.subfolder_count,
    document_count: row.document_count,
    updated_at: row.updated_at,
    owner_name: row.owner_name,
    role: row.role,
    linked_at: row.linked_at,
  }));
}

export type TaskAttachmentSummaryFile = {
  link_id: string;
  file_id: string | null;
  name: string;
  status: TaskFolderLinkStatus;
};

export type TaskAttachmentSummary = {
  folders: DriveTaskFolderLink[];
  files: TaskAttachmentSummaryFile[];
};

/**
 * Ringkasan satu tugas untuk modal kalender: folder dan berkas dalam satu
 * permintaan. Berkas yang tidak dapat diakses tetap tampil lewat snapshot
 * nama, tanpa membocorkan isi Drive.
 */
export async function getTaskAttachmentSummary(
  supabase: Client,
  taskId: string,
): Promise<TaskAttachmentSummary> {
  const [folders, linkResult] = await Promise.all([
    getTaskFolderLinks(supabase, taskId),
    supabase
      .from("task_file_links")
      .select("id, file_id, file_name")
      .eq("task_id", taskId)
      .order("created_at", { ascending: true }),
  ]);

  if (linkResult.error) {
    console.error(
      "getTaskAttachmentSummary: failed to read file links",
      linkResult.error.message,
    );
  }

  const links = linkResult.data ?? [];
  const fileIds = uniqueIds(
    links.flatMap((link) => (link.file_id ? [link.file_id] : [])),
  );

  const fileResult =
    fileIds.length > 0
      ? await supabase
          .from("drive_files")
          .select("id, name, deleted_at")
          .in("id", fileIds)
      : { data: null, error: null };

  if (fileResult.error) {
    console.error(
      "getTaskAttachmentSummary: failed to read files",
      fileResult.error.message,
    );
  }

  const fileMap = new Map(
    (fileResult.data ?? []).map((row) => [row.id, row]),
  );

  const files: TaskAttachmentSummaryFile[] = links.map((link) => {
    const row = link.file_id ? fileMap.get(link.file_id) : undefined;
    const status: TaskFolderLinkStatus = !link.file_id
      ? "dihapus"
      : !row
        ? "akses_diperlukan"
        : row.deleted_at
          ? "di_sampah"
          : "tersedia";

    return {
      link_id: link.id,
      file_id: link.file_id,
      name: row?.name ?? link.file_name ?? "Berkas",
      status,
    };
  });

  return { folders, files };
}

export type DriveFolderLinkedTask = {
  task_id: string;
  task_title: string;
  task_status: Database["public"]["Enums"]["task_status"];
  linked_at: string;
};

/** Tugas yang dapat dilihat pengguna dan memakai folder ini (termasuk isinya). */
export async function getDriveFolderLinkedTasks(
  supabase: Client,
  folderId: string,
): Promise<DriveFolderLinkedTask[]> {
  const { data, error } = await supabase.rpc("drive_folder_linked_tasks", {
    p_folder: folderId,
  });

  if (error) {
    console.error("getDriveFolderLinkedTasks: failed", error.message);
    return [];
  }

  return data ?? [];
}

/** Jumlah tugas (bukan judul) yang memakai folder, untuk konfirmasi hapus. */
export async function getDriveFolderTaskLinkCount(
  supabase: Client,
  folderIds: string[],
): Promise<number> {
  const ids = uniqueIds(folderIds);

  if (ids.length === 0) return 0;

  const { data, error } = await supabase.rpc("drive_folder_task_link_count", {
    p_folders: ids,
  });

  if (error) {
    console.error("getDriveFolderTaskLinkCount: failed", error.message);
    return 0;
  }

  return data ?? 0;
}

/** Pencarian folder untuk dialog "Tautkan dokumen" mode folder. */
export async function searchDriveFoldersForTask(
  supabase: Client,
  query: string,
): Promise<DriveFolderOption[]> {
  const needle = query.trim();

  if (!needle) return [];

  const results = await searchDrive(supabase, { query: needle });
  const folders = results.folders.filter((row) => row.role !== null);

  if (folders.length === 0) return [];

  const ids = folders.map((row) => row.id);
  const { data, error } = await supabase
    .from("drive_folder_closure")
    .select("ancestor_id, descendant_id")
    .in("descendant_id", ids)
    .gt("depth", 0);

  if (error) {
    console.error(
      "searchDriveFoldersForTask: failed to read ancestors",
      error.message,
    );
  }

  const ancestors = new Map<string, string[]>();

  for (const row of data ?? []) {
    const list = ancestors.get(row.descendant_id) ?? [];
    list.push(row.ancestor_id);
    ancestors.set(row.descendant_id, list);
  }

  return folders.map((row) => ({
    id: row.id,
    name: row.name,
    parent_id: row.parent_id,
    workspace_id: row.workspace_id,
    workspace_name: row.workspace_name,
    role: row.role,
    ancestor_ids: ancestors.get(row.id) ?? [],
  }));
}

// ---------------------------------------------------------------------------
// Lampiran tugas
// ---------------------------------------------------------------------------

export async function getTaskDriveAttachments(
  supabase: Client,
  taskId: string,
): Promise<TaskDriveAttachmentData> {
  const profile = await requireProfile();
  const context = await getDriveContext();

  const [linkResult, taskResult, folders] = await Promise.all([
    supabase
      .from("task_file_links")
      .select(
        "id, file_id, file_name, version_id, share_with_task_viewers, updated_at, created_at",
      )
      .eq("task_id", taskId)
      .order("created_at", { ascending: true }),
    supabase
      .from("tasks")
      .select("team_id, unit_id")
      .eq("id", taskId)
      .maybeSingle(),
    getTaskFolderLinks(supabase, taskId),
  ]);

  if (linkResult.error) {
    console.error(
      "getTaskDriveAttachments: failed to read links",
      linkResult.error.message,
    );
  }

  if (taskResult.error) {
    console.error(
      "getTaskDriveAttachments: failed to read task",
      taskResult.error.message,
    );
  }

  const links = linkResult.data ?? [];
  const fileIds = uniqueIds(links.map((link) => link.file_id));
  const versionIds = uniqueIds(links.map((link) => link.version_id));

  const [fileResult, versionResult, countResult] = await Promise.all([
    fileIds.length > 0
      ? supabase
          .from("drive_files")
          .select(FILE_SELECT)
          .in("id", fileIds)
          .is("deleted_at", null)
      : { data: [], error: null },
    versionIds.length > 0
      ? supabase
          .from("drive_file_versions")
          .select("id, version_number")
          .in("id", versionIds)
      : { data: [], error: null },
    fileIds.length > 0
      ? supabase
          .from("task_file_links")
          .select("file_id")
          .in("file_id", fileIds)
      : { data: [], error: null },
  ]);

  if (fileResult.error) {
    console.error(
      "getTaskDriveAttachments: failed to read files",
      fileResult.error.message,
    );
  }
  if (versionResult.error) {
    console.error(
      "getTaskDriveAttachments: failed to read versions",
      versionResult.error.message,
    );
  }
  if (countResult.error) {
    console.error(
      "getTaskDriveAttachments: failed to count task links",
      countResult.error.message,
    );
  }

  const files = (fileResult.data ?? []) as unknown as FileQueryRow[];
  const fileMap = new Map(files.map((row) => [row.id, row]));
  const versionNumbers = new Map(
    (versionResult.data ?? []).map((row) => [row.id, row.version_number]),
  );
  const counts = new Map<string, number>();
  for (const row of countResult.data ?? []) {
    if (!row.file_id) continue;
    counts.set(row.file_id, (counts.get(row.file_id) ?? 0) + 1);
  }

  const roles = await loadRoleMap(supabase, [], files.map((row) => row.id));
  const task = taskResult.data;

  // Ruang kerja tujuan: tim tugas lebih dulu, lalu unit tugas. Hanya dipilih
  // bila pengguna memang dapat berkontribusi; tidak ada fallback ke ruang
  // kerja lain agar tujuan unggahan selalu jelas.
  const defaultWorkspace =
    (task?.team_id
      ? context.workspaces.find(
          (workspace) =>
            workspace.kind === "team" &&
            workspace.team_id === task.team_id &&
            canContributeDrive(workspace.role),
        )
      : undefined) ??
    (task?.unit_id
      ? context.workspaces.find(
          (workspace) =>
            workspace.kind === "unit" &&
            workspace.unit_id === task.unit_id &&
            canContributeDrive(workspace.role),
        )
      : undefined) ??
    null;

  let defaultFolderId: string | null = null;
  let defaultFolderRole: DriveRole | null = null;
  let defaultBreadcrumb: DriveBreadcrumb | null = null;
  let defaultFolderWorkspace: {
    id: string;
    name: string;
    kind: DriveWorkspaceKind;
  } | null = null;

  // Folder tertaut pertama yang dapat dikontribusikan menjadi tujuan unggah.
  const linkedDefault = folders.find(
    (folder) =>
      folder.status === "tersedia" &&
      folder.folder_id !== null &&
      folder.workspace_id !== null &&
      folder.workspace_name !== null &&
      folder.workspace_kind !== null &&
      canContributeDrive(folder.role),
  );

  if (linkedDefault) {
    defaultFolderId = linkedDefault.folder_id;
    defaultFolderRole = linkedDefault.role;
    defaultFolderWorkspace = {
      id: linkedDefault.workspace_id!,
      name: linkedDefault.workspace_name!,
      kind: linkedDefault.workspace_kind!,
    };
    defaultBreadcrumb = {
      workspace: defaultFolderWorkspace,
      items: [
        ...(linkedDefault.breadcrumb ?? []),
        { id: linkedDefault.folder_id!, name: linkedDefault.name },
      ],
    };
  } else if (defaultWorkspace?.root_id) {
    defaultFolderId = defaultWorkspace.root_id;
    defaultFolderRole = defaultWorkspace.role;

    const { data: lastFolder } = await supabase
      .from("drive_folders")
      .select("id")
      .eq("workspace_id", defaultWorkspace.id)
      .eq("created_by", profile.id)
      .is("deleted_at", null)
      .order("updated_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (lastFolder?.id) {
      const lastRoles = await loadRoleMap(supabase, [lastFolder.id], []);
      const lastRole = lastRoles.get(roleKey("folder", lastFolder.id)) ?? null;

      if (canContributeDrive(lastRole)) {
        defaultFolderId = lastFolder.id;
        defaultFolderRole = lastRole;
      }
    }

    const { data: folderRow } = await supabase
      .from("drive_folders")
      .select("id, name, parent_id, inherits_permissions, workspace_id")
      .eq("id", defaultFolderId)
      .maybeSingle();

    if (folderRow) {
      const path = await loadFolderPath(
        supabase,
        folderRow as FolderPathNode,
      );

      defaultFolderWorkspace = {
        id: defaultWorkspace.id,
        name: defaultWorkspace.name,
        kind: defaultWorkspace.kind,
      };
      defaultBreadcrumb = {
        workspace: defaultFolderWorkspace,
        items: path.map((node) => ({ id: node.id, name: node.name })),
      };
    }
  }

  const canShare = canEditDrive(linkedDefault?.role ?? defaultWorkspace?.role);

  const defaultFolder: DriveFolderOption | null =
    defaultFolderWorkspace &&
    defaultFolderId &&
    defaultFolderRole &&
    defaultBreadcrumb
      ? {
          id: defaultFolderId,
          name:
            defaultBreadcrumb.items[defaultBreadcrumb.items.length - 1]?.name ??
            defaultFolderWorkspace.name,
          parent_id:
            defaultBreadcrumb.items.length > 1
              ? defaultBreadcrumb.items[defaultBreadcrumb.items.length - 2]
                  ?.id ?? null
              : null,
          workspace_id: defaultFolderWorkspace.id,
          workspace_name: defaultFolderWorkspace.name,
          role: defaultFolderRole,
        }
      : null;

  const items: DriveTaskAttachment[] = links.map((link) => {
    if (!link.file_id) {
      return {
        link_id: link.id,
        file_id: null,
        name: link.file_name ?? "File telah dihapus",
        version_number: null,
        version_id: null,
        locked_version: false,
        share_with_task_viewers: link.share_with_task_viewers,
        updated_at: link.updated_at,
        mime_type: null,
        size: null,
        accessible: false,
        deleted: true,
        role: null,
        can_share: false,
        used_in_tasks: 0,
        task_link_count: 0,
      };
    }

    const file = fileMap.get(link.file_id);
    const role = file
      ? roles.get(roleKey("file", file.id)) ?? null
      : null;
    const accessible = Boolean(file && role);
    const version = file ? first(file.current_version) : null;
    const lockedVersionNumber = link.version_id
      ? versionNumbers.get(link.version_id) ?? null
      : null;
    const currentVersionNumber = version?.version_number ?? null;

    return {
      link_id: link.id,
      file_id: link.file_id,
      name: accessible && file ? file.name : "File terbatas",
      version_number: link.version_id
        ? lockedVersionNumber
        : currentVersionNumber,
      version_id: link.version_id,
      locked_version: link.version_id !== null,
      share_with_task_viewers: link.share_with_task_viewers,
      updated_at: link.updated_at,
      mime_type: accessible ? version?.mime_type ?? null : null,
      size: accessible && version ? Number(version.size) : null,
      accessible,
      deleted: false,
      role,
      can_share: canEditDrive(role),
      used_in_tasks: counts.get(link.file_id) ?? 0,
      task_link_count: counts.get(link.file_id) ?? 0,
    };
  });

  const { data: comments, error: commentError } = await supabase
    .from("task_comments")
    .select("id")
    .eq("task_id", taskId);

  if (commentError) {
    console.error(
      "getTaskDriveAttachments: failed to read comments",
      commentError.message,
    );
  }

  const commentIds = (comments ?? []).map((comment) => comment.id);
  let legacy: TaskDriveAttachmentData["legacy"] = [];

  if (commentIds.length > 0) {
    const { data: attachments, error: attachmentError } = await supabase
      .from("task_comment_attachments")
      .select("id, file_name, mime_type, size, created_at")
      .in("comment_id", commentIds)
      .order("created_at", { ascending: false });

    if (attachmentError) {
      console.error(
        "getTaskDriveAttachments: failed to read legacy attachments",
        attachmentError.message,
      );
    }

    legacy = (attachments ?? []).map((attachment) => ({
      id: attachment.id,
      file_name: attachment.file_name,
      mime_type: attachment.mime_type,
      size: Number(attachment.size),
      created_at: attachment.created_at,
    }));
  }

  return {
    items,
    legacy,
    folders,
    canShare,
    default_workspace_id: defaultFolderWorkspace?.id ?? null,
    default_folder_id: defaultFolderId,
    default_folder: defaultFolder,
    default_breadcrumb: defaultBreadcrumb,
  };
}

// ---------------------------------------------------------------------------
// Laporan migrasi
// ---------------------------------------------------------------------------

export async function getDriveMigrationRuns(): Promise<DriveMigrationRun[]> {
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("drive_migration_runs")
    .select("run_at, conflicts, report")
    .order("run_at", { ascending: false })
    .limit(5);

  if (error) {
    console.error("getDriveMigrationRuns: failed to read runs", error.message);
    return [];
  }

  return (data ?? []).map((run) => {
    const report = Array.isArray(run.report)
      ? (run.report as unknown as {
          metric?: string;
          before?: number;
          after?: number;
        }[])
          .filter(
            (item) =>
              typeof item.metric === "string" &&
              typeof item.before === "number" &&
              typeof item.after === "number",
          )
          .map((item) => ({
            metric: item.metric as string,
            before: item.before as number,
            after: item.after as number,
          }))
      : [];

    return {
      run_at: run.run_at,
      conflicts: run.conflicts,
      report,
    };
  });
}
