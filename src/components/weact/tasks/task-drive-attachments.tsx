"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronRight,
  Download,
  ExternalLink,
  FileLock2,
  FileX,
  FolderLock,
  FolderOpen,
  FolderPlus,
  FolderX,
  History,
  Link2,
  Loader2,
  MoreHorizontal,
  Paperclip,
  Search,
  Share2,
  Trash2,
  Unlock,
  Unlink,
  Upload,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { DriveFileIcon } from "@/components/weact/drive/drive-icons";
import { DriveFolderPicker } from "@/components/weact/drive/drive-dialogs";
import {
  discardDriveUpload,
  finalizeDriveUpload,
  linkTaskDriveFile,
  linkTaskDriveFolder,
  loadDriveFileDetail,
  loadDriveDownloadUrl,
  loadTaskFolderCreateLocation,
  loadTaskFolderLinks,
  prepareTaskDeviceUpload,
  requestDriveAccess,
  requestTaskFolderAccess,
  searchTaskDriveFiles,
  searchTaskDriveFolders,
  unlinkTaskFile,
  unlinkTaskDriveFolder,
  updateTaskFileLink,
} from "@/app/(_authenticated)/drive/actions";
import { putFileToSignedUrl } from "@/lib/documents-upload";
import {
  DRIVE_ACCEPT,
  canContributeDrive,
  driveFileHref,
  driveFolderHref,
  formatDriveSize,
  validateDriveFile,
  type DriveBreadcrumb,
  type DriveFileRow,
  type DriveFolderOption,
  type DriveFolderTrailItem,
  type DriveMimeType,
  type DriveTaskAttachment,
  type DriveTaskFolderLink,
  type TaskDriveAttachmentData,
  type TaskFolderCreateLocation,
} from "@/lib/drive";
import { formatRelative, formatShortDate } from "@/lib/format";
import { cn } from "@/lib/utils";

function newAttachmentFromFile(params: {
  linkId: string;
  fileId: string;
  name: string;
  versionNumber: number;
  mimeType: DriveMimeType;
  size: number;
  share: boolean;
  canShare: boolean;
}): DriveTaskAttachment {
  return {
    link_id: params.linkId,
    file_id: params.fileId,
    name: params.name,
    version_number: params.versionNumber,
    version_id: null,
    locked_version: false,
    share_with_task_viewers: params.share,
    updated_at: new Date().toISOString(),
    mime_type: params.mimeType,
    size: params.size,
    accessible: true,
    deleted: false,
    role: null,
    can_share: params.canShare,
    used_in_tasks: 1,
    task_link_count: 1,
  };
}

function newAttachmentFromRow(
  linkId: string,
  file: DriveFileRow,
): DriveTaskAttachment {
  return {
    link_id: linkId,
    file_id: file.id,
    name: file.name,
    version_number: file.version_number,
    version_id: null,
    locked_version: false,
    share_with_task_viewers: false,
    updated_at: new Date().toISOString(),
    mime_type: file.mime_type,
    size: file.size,
    accessible: true,
    deleted: false,
    role: file.role,
    can_share: file.role === "owner" || file.role === "editor",
    used_in_tasks: Math.max(1, file.task_count + 1),
    task_link_count: Math.max(1, file.task_count + 1),
  };
}

type UploadDestination = {
  folder: DriveFolderOption;
  workspaceName: string;
  items: DriveFolderTrailItem[];
};

function buildUploadDestination(
  folder: DriveFolderOption | null,
  breadcrumb: DriveBreadcrumb | null,
): UploadDestination | null {
  if (!folder) return null;

  return {
    folder,
    workspaceName:
      breadcrumb?.workspace?.name ?? folder.workspace_name,
    items:
      breadcrumb && breadcrumb.items.length > 0
        ? breadcrumb.items
        : [{ id: folder.id, name: folder.name }],
  };
}

const FOLDER_STATUS_LABELS: Record<DriveTaskFolderLink["status"], string> = {
  tersedia: "Tersedia",
  akses_diperlukan: "Akses diperlukan",
  di_sampah: "Di Tempat sampah",
  dihapus: "Dihapus permanen",
};

function FolderStatusIcon({
  status,
}: {
  status: DriveTaskFolderLink["status"];
}) {
  const className = "mt-0.5 size-5 shrink-0 text-muted-foreground";

  if (status === "tersedia") {
    return <FolderOpen className={className} aria-hidden="true" />;
  }

  if (status === "akses_diperlukan") {
    return <FolderLock className={className} aria-hidden="true" />;
  }

  if (status === "di_sampah") {
    return <Trash2 className={className} aria-hidden="true" />;
  }

  return <FolderX className={className} aria-hidden="true" />;
}

function TaskFolderLinkCard({
  item,
  canEditTask,
  busy,
  onRequestAccess,
  onUnlink,
}: {
  item: DriveTaskFolderLink;
  canEditTask: boolean;
  busy: boolean;
  onRequestAccess: (item: DriveTaskFolderLink) => void;
  onUnlink: (item: DriveTaskFolderLink) => void;
}) {
  const available = item.status === "tersedia" && item.folder_id !== null;
  const unavailable =
    item.status === "di_sampah" || item.status === "dihapus";
  const path = item.breadcrumb ?? [];

  return (
    <li className="group/folder flex items-start gap-2.5 px-4 py-2.5">
      <FolderStatusIcon status={item.status} />

      <div className="min-w-0 flex-1">
        {available && item.folder_id ? (
          <Link
            href={driveFolderHref(item.folder_id)}
            className="block truncate text-sm font-medium text-foreground hover:text-primary"
          >
            {item.name}
          </Link>
        ) : (
          <span
            className={cn(
              "block truncate text-sm font-medium",
              unavailable ? "text-muted-foreground" : "text-foreground",
            )}
          >
            {item.name}
          </span>
        )}

        <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[11px] text-muted-foreground">
          {available ? (
            <>
              <span>Folder</span>
              <span aria-hidden="true">·</span>
              <span>{item.document_count ?? 0} dokumen</span>
              {item.subfolder_count ? (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{item.subfolder_count} subfolder</span>
                </>
              ) : null}
              {item.updated_at ? (
                <>
                  <span aria-hidden="true">·</span>
                  <span suppressHydrationWarning>
                    diperbarui {formatRelative(item.updated_at)}
                  </span>
                </>
              ) : null}
            </>
          ) : item.status === "akses_diperlukan" ? (
            <>
              <span className="font-medium text-foreground">
                Akses diperlukan
              </span>
              <span aria-hidden="true">·</span>
              <span>Pemilik {item.owner_name ?? "folder"}</span>
            </>
          ) : (
            <span>
              {item.status === "di_sampah"
                ? "Folder berada di Tempat sampah."
                : "Folder telah dihapus permanen."}
            </span>
          )}
        </p>

        {available ? (
          <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
            {[item.workspace_name, ...path.map((crumb) => crumb.name)]
              .filter(Boolean)
              .join(" › ")}
          </p>
        ) : null}

        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
          {item.status === "akses_diperlukan" ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 px-2 text-xs"
              disabled={busy}
              onClick={() => onRequestAccess(item)}
            >
              {busy ? (
                <Loader2 className="animate-spin" aria-hidden="true" />
              ) : (
                <FolderLock aria-hidden="true" />
              )}
              Minta akses
            </Button>
          ) : null}

          {available && item.folder_id ? (
            <Button
              asChild
              variant="ghost"
              size="sm"
              className="h-7 px-2 text-xs"
            >
              <Link href={driveFolderHref(item.folder_id)}>
                <ExternalLink aria-hidden="true" />
                Buka folder
              </Link>
            </Button>
          ) : null}

          {unavailable ? (
            <Badge variant="outline">{FOLDER_STATUS_LABELS[item.status]}</Badge>
          ) : null}
        </div>
      </div>

      {canEditTask ? (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="size-7 shrink-0 text-muted-foreground opacity-100 [@media(hover:hover)]:opacity-0 group-hover/folder:opacity-100 group-focus-within/folder:opacity-100"
              aria-label={`Aksi untuk folder ${item.name}`}
            >
              {busy ? (
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <MoreHorizontal className="size-4" aria-hidden="true" />
              )}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {available && item.folder_id ? (
              <DropdownMenuItem asChild>
                <Link href={driveFolderHref(item.folder_id)}>
                  <FolderOpen aria-hidden="true" />
                  Buka folder
                </Link>
              </DropdownMenuItem>
            ) : null}
            <DropdownMenuItem
              variant="destructive"
              disabled={busy}
              onSelect={() => onUnlink(item)}
            >
              <Unlink aria-hidden="true" />
              Lepas tautan
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      ) : null}
    </li>
  );
}

export function TaskDriveAttachments({
  taskId,
  taskTitle,
  initial,
  canManage,
  canEditTask,
}: {
  taskId: string;
  taskTitle: string;
  initial: TaskDriveAttachmentData;
  canManage: boolean;
  canEditTask: boolean;
}) {
  const router = useRouter();
  const [items, setItems] = useState<DriveTaskAttachment[]>(initial.items);
  const [folders, setFolders] = useState<DriveTaskFolderLink[]>(
    initial.folders,
  );
  const [busyLinkId, setBusyLinkId] = useState<string | null>(null);
  const [busyFolderId, setBusyFolderId] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerMode, setPickerMode] = useState<"file" | "folder">("file");
  const [pickerIntent, setPickerIntent] = useState<"link" | "create">("link");
  const [createLocation, setCreateLocation] =
    useState<TaskFolderCreateLocation | null>(null);
  const [loadingLocation, setLoadingLocation] = useState(false);
  const [deviceOpen, setDeviceOpen] = useState(false);
  const [unlinkFolderTarget, setUnlinkFolderTarget] =
    useState<DriveTaskFolderLink | null>(null);

  function openLinkPicker(mode: "file" | "folder") {
    setPickerMode(mode);
    setPickerIntent("link");
    setCreateLocation(null);
    setPickerOpen(true);
  }

  async function openCreateFolderPicker() {
    if (loadingLocation) return;

    setLoadingLocation(true);

    try {
      const location = await loadTaskFolderCreateLocation(taskId);
      setCreateLocation(location);
    } catch {
      setCreateLocation(null);
    } finally {
      setLoadingLocation(false);
    }

    setPickerMode("folder");
    setPickerIntent("create");
    setPickerOpen(true);
  }

  function replaceItem(linkId: string, patch: Partial<DriveTaskAttachment>) {
    setItems((current) =>
      current.map((item) =>
        item.link_id === linkId ? { ...item, ...patch } : item,
      ),
    );
  }

  async function download(item: DriveTaskAttachment) {
    if (!item.file_id) return;

    const result = await loadDriveDownloadUrl(item.file_id, item.version_id);

    if (!result.ok) {
      toast.error(result.error);
      return;
    }

    const anchor = document.createElement("a");
    anchor.href = result.url;
    anchor.rel = "noopener";
    anchor.download = item.name;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  }

  async function toggleShare(item: DriveTaskAttachment) {
    if (!item.link_id) return;

    setBusyLinkId(item.link_id);
    const next = !item.share_with_task_viewers;
    const result = await updateTaskFileLink({
      link_id: item.link_id,
      version_id: item.version_id,
      share_with_task_viewers: next,
    });
    setBusyLinkId(null);

    if (!result.ok) {
      toast.error(result.error);
      return;
    }

    replaceItem(item.link_id, { share_with_task_viewers: next });
    toast.success(
      next
        ? "Berkas dibagikan ke pengikut tugas"
        : "Berbagi ke pengikut tugas dibatalkan",
    );
  }

  async function toggleVersionLock(item: DriveTaskAttachment) {
    if (!item.link_id || !item.file_id) return;

    setBusyLinkId(item.link_id);

    let versionId: string | null = null;
    let versionNumber: number | null = null;

    if (!item.locked_version) {
      const detail = await loadDriveFileDetail(item.file_id);

      if (!detail.ok) {
        setBusyLinkId(null);
        toast.error(detail.error);
        return;
      }

      versionId = detail.detail.file.version_id;
      versionNumber = detail.detail.file.version_number;

      if (!versionId) {
        setBusyLinkId(null);
        toast.error("Versi berkas belum tersedia.");
        return;
      }
    }

    const result = await updateTaskFileLink({
      link_id: item.link_id,
      version_id: versionId,
      share_with_task_viewers: item.share_with_task_viewers,
    });
    setBusyLinkId(null);

    if (!result.ok) {
      toast.error(result.error);
      return;
    }

    replaceItem(item.link_id, {
      version_id: versionId,
      version_number: versionId ? versionNumber : item.version_number,
      locked_version: versionId !== null,
    });
    toast.success(
      versionId
        ? `Lampiran dikunci ke versi ${versionNumber ?? ""}`.trim()
        : "Lampiran memakai versi terbaru",
    );
  }

  async function unlink(item: DriveTaskAttachment) {
    if (!item.link_id) return;

    setBusyLinkId(item.link_id);
    const result = await unlinkTaskFile({ link_id: item.link_id });
    setBusyLinkId(null);

    if (!result.ok) {
      toast.error(result.error);
      return;
    }

    setItems((current) =>
      current.filter((entry) => entry.link_id !== item.link_id),
    );
    toast.success("Lampiran dilepas dari tugas");
    router.refresh();
  }

  async function requestOwnerShare(item: DriveTaskAttachment) {
    if (!item.file_id) return;

    setBusyLinkId(item.link_id ?? item.file_id);
    const result = await requestDriveAccess({
      file_id: item.file_id,
      task_id: taskId,
    });
    setBusyLinkId(null);

    if (!result.ok) {
      toast.error(result.error);
      return;
    }

    toast.success("Permintaan dikirim ke pemilik berkas");
  }

  async function requestFolderAccess(item: DriveTaskFolderLink) {
    if (!item.folder_id || busyFolderId) return;

    setBusyFolderId(item.folder_id);
    const result = await requestTaskFolderAccess({
      folder_id: item.folder_id,
      task_id: taskId,
    });
    setBusyFolderId(null);

    if (!result.ok) {
      toast.error(result.error);
      return;
    }

    toast.success("Permintaan akses dikirim ke pemilik folder");
  }

  async function unlinkFolder(item: DriveTaskFolderLink) {
    if (busyFolderId) return;

    setBusyFolderId(item.link_id);
    const result = await unlinkTaskDriveFolder({ link_id: item.link_id });
    setBusyFolderId(null);
    setUnlinkFolderTarget(null);

    if (!result.ok) {
      toast.error(result.error);
      return;
    }

    setFolders((current) =>
      current.filter((entry) => entry.link_id !== item.link_id),
    );
    toast.success("Tautan folder dilepas dari tugas");
    router.refresh();
  }

  async function reloadFolders() {
    const rows = await loadTaskFolderLinks(taskId);
    setFolders(rows);
  }

  return (
    <>
      <section className="rounded-lg border border-border bg-card">
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
          <h2 className="font-heading text-base font-semibold">
            Dokumen dan Folder Terkait
          </h2>
          {canManage ? (
            <div className="flex items-center gap-1.5">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 px-2 text-xs"
                onClick={() => setDeviceOpen(true)}
              >
                <Upload className="size-4" aria-hidden="true" />
                Unggah dari perangkat
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 px-2 text-xs"
                onClick={() => openLinkPicker("file")}
              >
                <Link2 className="size-4" aria-hidden="true" />
                Tautkan dokumen
              </Button>
            </div>
          ) : null}
        </header>

        {folders.length === 0 && items.length === 0 ? (
          <div className="px-4 py-5 text-center">
            <Paperclip
              className="mx-auto size-5 text-muted-foreground"
              aria-hidden="true"
            />
            <p className="mt-2 text-sm text-muted-foreground">
              Belum ada dokumen atau folder terkait pada tugas ini.
            </p>
            {canManage ? (
              <div className="mt-3 flex flex-wrap justify-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-8"
                  onClick={() => openLinkPicker("folder")}
                >
                  <FolderOpen className="size-4" aria-hidden="true" />
                  Tautkan folder
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-8"
                  disabled={loadingLocation}
                  onClick={() => void openCreateFolderPicker()}
                >
                  {loadingLocation ? (
                    <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <FolderPlus className="size-4" aria-hidden="true" />
                  )}
                  Buat folder baru
                </Button>
              </div>
            ) : null}
          </div>
        ) : (
          <>
            {folders.length > 0 ? (
              <div>
                <h3 className="border-b border-border/70 px-4 py-2 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
                  {folders.length} Folder
                </h3>
                <ul className="divide-y divide-border/70">
                  {folders.map((folder) => (
                    <TaskFolderLinkCard
                      key={folder.link_id}
                      item={folder}
                      canEditTask={canEditTask}
                      busy={busyFolderId === folder.link_id}
                      onRequestAccess={(entry) => void requestFolderAccess(entry)}
                      onUnlink={(entry) => setUnlinkFolderTarget(entry)}
                    />
                  ))}
                </ul>
              </div>
            ) : null}

            {items.length > 0 ? (
              <div className={folders.length > 0 ? "border-t border-border" : ""}>
                <h3 className="border-b border-border/70 px-4 py-2 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
                  {items.length} File
                </h3>
                <ul className="divide-y divide-border/70">
            {items.map((item) => {
              const busy =
                busyLinkId === item.link_id || busyLinkId === item.file_id;

              return (
                <li
                  key={item.link_id ?? item.file_id ?? item.name}
                  className="group/link flex items-start gap-2.5 px-4 py-2.5"
                >
                  {item.deleted ? (
                    <FileX
                      className="mt-0.5 size-5 shrink-0 text-muted-foreground"
                      aria-hidden="true"
                    />
                  ) : item.accessible ? (
                    <DriveFileIcon
                      mimeType={item.mime_type}
                      className="mt-0.5"
                    />
                  ) : (
                    <FileLock2
                      className="mt-0.5 size-5 shrink-0 text-muted-foreground"
                      aria-hidden="true"
                    />
                  )}

                  <div className="min-w-0 flex-1">
                    {item.deleted ? (
                      <span className="block truncate text-sm font-medium text-muted-foreground">
                        {item.name}
                      </span>
                    ) : item.accessible && item.file_id ? (
                      <Link
                        href={driveFileHref(item.file_id)}
                        className="block truncate text-sm font-medium text-foreground hover:text-primary"
                      >
                        {item.name}
                      </Link>
                    ) : (
                      <span className="block truncate text-sm font-medium text-muted-foreground">
                        File terbatas
                      </span>
                    )}

                    <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[11px] text-muted-foreground">
                      {item.deleted ? (
                        <span>File telah dihapus — tidak lagi tersedia.</span>
                      ) : item.accessible ? (
                        <>
                          {item.version_number ? (
                            <span>v{item.version_number}</span>
                          ) : null}
                          {item.locked_version ? (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="inline-flex items-center gap-1">
                                <FileLock2
                                  className="size-3"
                                  aria-hidden="true"
                                />
                                Versi dikunci
                              </span>
                            </>
                          ) : (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>Versi terbaru</span>
                            </>
                          )}
                          {item.size ? (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>{formatDriveSize(item.size)}</span>
                            </>
                          ) : null}
                          <span aria-hidden="true">·</span>
                          <span suppressHydrationWarning>
                            diperbarui {formatRelative(item.updated_at)}
                          </span>
                        </>
                      ) : (
                        <span>
                          Anda tidak memiliki akses ke isi berkas ini.
                        </span>
                      )}
                    </p>

                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                      {!item.deleted && item.accessible ? (
                        <Badge variant="outline">
                          Dipakai di {item.used_in_tasks} tugas
                        </Badge>
                      ) : null}
                      {!item.deleted && item.share_with_task_viewers ? (
                        <Badge variant="secondary">
                          Dibagikan ke pengikut tugas
                        </Badge>
                      ) : null}
                    </div>

                    {item.accessible && !item.can_share && canManage ? (
                      <p className="mt-1.5 text-[11px] text-muted-foreground">
                        Hanya pemilik atau editor berkas yang dapat membagikan
                        ke pengikut tugas.{" "}
                        <button
                          type="button"
                          className="font-medium text-foreground underline underline-offset-2 disabled:opacity-60"
                          disabled={busy}
                          onClick={() => void requestOwnerShare(item)}
                        >
                          Minta pemilik membagikan
                        </button>
                      </p>
                    ) : null}
                  </div>

                  {item.deleted ? null : (
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        className="size-7 shrink-0 text-muted-foreground opacity-100 [@media(hover:hover)]:opacity-0 group-hover/link:opacity-100 group-focus-within/link:opacity-100"
                        aria-label={`Aksi untuk ${item.accessible ? item.name : "file terbatas"}`}
                      >
                        {busy ? (
                          <Loader2
                            className="size-4 animate-spin"
                            aria-hidden="true"
                          />
                        ) : (
                          <MoreHorizontal
                            className="size-4"
                            aria-hidden="true"
                          />
                        )}
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      {item.accessible ? (
                        <>
                          <DropdownMenuItem
                            onSelect={() => {
                              if (item.file_id) {
                                router.push(driveFileHref(item.file_id));
                              }
                            }}
                          >
                            <Link2 aria-hidden="true" />
                            Buka di Drive
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            onSelect={() => void download(item)}
                          >
                            <Download aria-hidden="true" />
                            Unduh
                          </DropdownMenuItem>
                          {canManage && item.link_id ? (
                            <DropdownMenuItem
                              disabled={busy}
                              onSelect={() => void toggleVersionLock(item)}
                            >
                              {item.locked_version ? (
                                <>
                                  <Unlock aria-hidden="true" />
                                  Gunakan versi terbaru
                                </>
                              ) : (
                                <>
                                  <FileLock2 aria-hidden="true" />
                                  Kunci versi ini
                                </>
                              )}
                            </DropdownMenuItem>
                          ) : null}
                          {canManage && item.link_id && item.can_share ? (
                            <DropdownMenuItem
                              disabled={busy}
                              onSelect={() => void toggleShare(item)}
                            >
                              <Share2 aria-hidden="true" />
                              {item.share_with_task_viewers
                                ? "Batalkan berbagi ke pengikut"
                                : "Bagikan ke pengikut tugas"}
                            </DropdownMenuItem>
                          ) : null}
                        </>
                      ) : (
                        <DropdownMenuItem
                          disabled={busy}
                          onSelect={() => void requestOwnerShare(item)}
                        >
                          <Share2 aria-hidden="true" />
                          Minta akses
                        </DropdownMenuItem>
                      )}
                      {canManage && item.link_id ? (
                        <>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem
                            variant="destructive"
                            disabled={busy}
                            onSelect={() => void unlink(item)}
                          >
                            <Unlink aria-hidden="true" />
                            Lepas dari tugas
                          </DropdownMenuItem>
                        </>
                      ) : null}
                    </DropdownMenuContent>
                  </DropdownMenu>
                  )}
                </li>
              );
            })}
                </ul>
              </div>
            ) : null}
          </>
        )}

        {initial.legacy.length > 0 ? (
          <div className="border-t border-border px-4 py-3">
            <h3 className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
              <History className="size-3.5" aria-hidden="true" />
              Lampiran lama
            </h3>
            <p className="mt-0.5 text-[11px] text-muted-foreground">
              Lampiran dari komentar sebelum WeAct Drive. Tidak dipindahkan ke
              Drive dan hanya tersedia sebagai riwayat.
            </p>
            <ul className="mt-2 space-y-1">
              {initial.legacy.map((legacy) => (
                <li
                  key={legacy.id}
                  className="flex items-center gap-2 text-xs text-muted-foreground"
                >
                  <Paperclip className="size-3.5 shrink-0" aria-hidden="true" />
                  <span className="truncate text-foreground">
                    {legacy.file_name}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{formatDriveSize(legacy.size)}</span>
                  <span aria-hidden="true">·</span>
                  <span>{formatShortDate(legacy.created_at)}</span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </section>

      <DeviceUploadDialog
        open={deviceOpen}
        onOpenChange={setDeviceOpen}
        taskId={taskId}
        canShare={initial.canShare}
        defaultFolder={initial.default_folder}
        defaultBreadcrumb={initial.default_breadcrumb}
        onUploaded={(item) =>
          setItems((current) => [item, ...current])
        }
      />

      <DriveAttachmentPickerDialog
        key={`${pickerMode}-${pickerIntent}`}
        open={pickerOpen}
        onOpenChange={setPickerOpen}
        taskId={taskId}
        taskTitle={taskTitle}
        canEditTask={canEditTask}
        initialMode={pickerMode}
        intent={pickerIntent}
        initialFolderLocation={createLocation}
        linkedFileIds={
          new Set(
            items.flatMap((item) => (item.file_id ? [item.file_id] : [])),
          )
        }
        linkedFolderIds={
          new Set(
            folders.flatMap((folder) =>
              folder.folder_id ? [folder.folder_id] : [],
            ),
          )
        }
        onLinked={(item) => setItems((current) => [item, ...current])}
        onFolderLinked={() => void reloadFolders()}
      />

      <Dialog
        open={unlinkFolderTarget !== null}
        onOpenChange={(open) => {
          if (!open) setUnlinkFolderTarget(null);
        }}
      >
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Lepas tautan folder?</DialogTitle>
            <DialogDescription>
              “{unlinkFolderTarget?.name}” tidak lagi muncul di tugas ini.
              Folder beserta isinya tetap tersimpan di WeAct Drive.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={busyFolderId !== null}
              onClick={() => setUnlinkFolderTarget(null)}
            >
              Batal
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={busyFolderId !== null}
              onClick={() => {
                if (unlinkFolderTarget) void unlinkFolder(unlinkFolderTarget);
              }}
            >
              {busyFolderId !== null ? "Melepas…" : "Lepas tautan"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

type DeviceQueueItem = {
  key: string;
  file: File;
  mimeType: DriveMimeType | null;
  status: "queued" | "uploading" | "done" | "error";
  error: string | null;
};

function DeviceUploadDialog({
  open,
  onOpenChange,
  taskId,
  canShare,
  defaultFolder,
  defaultBreadcrumb,
  onUploaded,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  taskId: string;
  canShare: boolean;
  defaultFolder: DriveFolderOption | null;
  defaultBreadcrumb: DriveBreadcrumb | null;
  onUploaded: (item: DriveTaskAttachment) => void;
}) {
  const [queue, setQueue] = useState<DeviceQueueItem[]>([]);
  const [share, setShare] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [destination, setDestination] = useState<UploadDestination | null>(
    () => buildUploadDestination(defaultFolder, defaultBreadcrumb),
  );
  const [locationOpen, setLocationOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  function reset() {
    setQueue([]);
    setShare(false);
    setBusy(false);
    setError(null);
    setDestination(buildUploadDestination(defaultFolder, defaultBreadcrumb));
    setLocationOpen(false);
  }

  function handleOpenChange(next: boolean) {
    if (!next && busy) return;
    if (!next) reset();
    onOpenChange(next);
  }

  function addFiles(list: FileList) {
    const incoming = Array.from(list);

    if (incoming.length === 0) return;

    setQueue((current) => [
      ...current,
      ...incoming.map((file) => {
        const checked = validateDriveFile({
          name: file.name,
          size: file.size,
          type: file.type,
        });

        return {
          key: `${file.name}:${file.size}:${file.lastModified}:${Math.random()
            .toString(36)
            .slice(2)}`,
          file,
          mimeType: checked.ok ? checked.mimeType : null,
          status: checked.ok ? ("queued" as const) : ("error" as const),
          error: checked.ok ? null : checked.error,
        };
      }),
    ]);
    setError(null);
  }

  function patchItem(key: string, patch: Partial<DeviceQueueItem>) {
    setQueue((current) =>
      current.map((item) =>
        item.key === key ? { ...item, ...patch } : item,
      ),
    );
  }

  async function submit() {
    if (busy) return;

    if (!destination) {
      setError("Pilih folder tujuan terlebih dahulu.");
      return;
    }

    const pending = queue.filter((item) => item.status === "queued");

    if (pending.length === 0) {
      setError("Pilih berkas terlebih dahulu.");
      return;
    }

    setBusy(true);
    setError(null);
    const shareWithViewers = canShare && share;
    const folderId = destination.folder.id;
    let uploaded = 0;

    for (const item of pending) {
      if (!item.mimeType) continue;

      patchItem(item.key, { status: "uploading", error: null });

      const prepared = await prepareTaskDeviceUpload({
        task_id: taskId,
        folder_id: folderId,
        file_name: item.file.name,
        size: item.file.size,
        mime_type: item.mimeType,
        share_with_task_viewers: shareWithViewers,
      });

      if (!prepared.ok) {
        patchItem(item.key, { status: "error", error: prepared.error });
        continue;
      }

      const upload = prepared.upload;

      try {
        await putFileToSignedUrl(
          upload.signed_url,
          item.file,
          item.mimeType,
        );
      } catch (uploadError) {
        await discardDriveUpload({
          file_id: upload.file_id,
          version_id: upload.version_id,
        });
        patchItem(item.key, {
          status: "error",
          error:
            uploadError instanceof Error
              ? uploadError.message
              : "Berkas gagal diunggah. Coba lagi.",
        });
        continue;
      }

      const finalized = await finalizeDriveUpload({
        file_id: upload.file_id,
        version_id: upload.version_id,
        path: upload.path,
      });

      if (!finalized.ok) {
        await discardDriveUpload({
          file_id: upload.file_id,
          version_id: upload.version_id,
        });
        patchItem(item.key, { status: "error", error: finalized.error });
        continue;
      }

      const linked = await linkTaskDriveFile({
        task_id: taskId,
        file_id: upload.file_id,
        version_id: null,
        share_with_task_viewers: shareWithViewers,
      });

      if (!linked.ok) {
        patchItem(item.key, {
          status: "error",
          error: `${linked.error} Berkas tetap tersimpan di Drive.`,
        });
        continue;
      }

      patchItem(item.key, { status: "done", error: null });
      uploaded += 1;
      onUploaded(
        newAttachmentFromFile({
          linkId: linked.link_id,
          fileId: upload.file_id,
          name: upload.file_name,
          versionNumber: finalized.version_number,
          mimeType: item.mimeType,
          size: item.file.size,
          share: shareWithViewers,
          canShare,
        }),
      );
    }

    setBusy(false);

    if (uploaded > 0) {
      toast.success(
        uploaded === 1
          ? "Berkas diunggah dan dilampirkan"
          : `${uploaded} berkas diunggah dan dilampirkan`,
      );
    }
  }

  const doneCount = queue.filter((item) => item.status === "done").length;
  const pendingCount = queue.filter((item) => item.status === "queued").length;

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Upload className="size-4" aria-hidden="true" />
            Unggah dari perangkat
          </DialogTitle>
          <DialogDescription>
            Berkas disimpan ke folder tujuan yang dipilih, lalu dilampirkan ke
            tugas ini. Maksimum 20 MB per berkas.
          </DialogDescription>
        </DialogHeader>

        <div className="rounded-lg border border-border px-3 py-2.5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[11px] font-medium text-muted-foreground">
                Folder tujuan
              </p>
              {destination ? (
                <nav
                  aria-label="Folder tujuan unggahan"
                  className="mt-1 flex flex-wrap items-center gap-x-1 gap-y-0.5 text-xs"
                >
                  <FolderOpen
                    className="size-3.5 shrink-0 text-muted-foreground"
                    aria-hidden="true"
                  />
                  <span className="font-medium text-foreground">
                    {destination.workspaceName}
                  </span>
                  {destination.items.map((item) => (
                    <span key={item.id} className="flex items-center gap-1">
                      <ChevronRight
                        className="size-3 shrink-0 text-muted-foreground"
                        aria-hidden="true"
                      />
                      <span className="text-foreground">{item.name}</span>
                    </span>
                  ))}
                </nav>
              ) : (
                <p className="mt-1 text-xs text-muted-foreground">
                  Belum dipilih. Pilih folder tujuan untuk mengunggah.
                </p>
              )}
            </div>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 shrink-0 px-2 text-xs"
              disabled={busy}
              aria-expanded={locationOpen}
              onClick={() => setLocationOpen((value) => !value)}
            >
              <FolderOpen aria-hidden="true" />
              {locationOpen ? "Tutup lokasi" : "Ubah lokasi"}
            </Button>
          </div>

          {locationOpen ? (
            <div className="mt-3">
              <DriveFolderPicker
                value={destination?.folder ?? null}
                initialTrail={
                  destination ? destination.items.slice(0, -1) : []
                }
                disabled={busy}
                onSelect={(option, trail) => {
                  setDestination({
                    folder: option,
                    workspaceName: option.workspace_name,
                    items: trail,
                  });
                  setLocationOpen(false);
                  setError(null);
                }}
              />
            </div>
          ) : null}
        </div>

        <div className="rounded-lg border border-dashed border-border px-4 py-4 text-center">
          <Paperclip
            className="mx-auto mb-2 size-6 text-muted-foreground"
            aria-hidden="true"
          />
          <p className="text-sm text-foreground">
            Pilih satu atau beberapa berkas dari perangkat.
          </p>
          <p className="mt-1 text-[11px] text-muted-foreground">
            PDF, Word, Excel, PowerPoint, CSV, TXT, PNG, atau JPG.
          </p>
          <input
            ref={inputRef}
            type="file"
            multiple
            accept={DRIVE_ACCEPT}
            className="sr-only"
            onChange={(event) => {
              if (event.target.files) addFiles(event.target.files);
              event.target.value = "";
            }}
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="mt-3"
            disabled={busy}
            onClick={() => inputRef.current?.click()}
          >
            Pilih berkas
          </Button>
        </div>

        {queue.length > 0 ? (
          <ul
            className="max-h-52 space-y-1.5 overflow-y-auto"
            aria-live="polite"
          >
            {queue.map((item) => (
              <li
                key={item.key}
                className="flex items-start gap-2 rounded-md border border-border px-2.5 py-1.5"
              >
                {item.status === "done" ? (
                  <CheckCircle2
                    className="mt-0.5 size-3.5 shrink-0 text-[#2f6b4a]"
                    aria-hidden="true"
                  />
                ) : item.status === "error" ? (
                  <AlertTriangle
                    className="mt-0.5 size-3.5 shrink-0 text-destructive"
                    aria-hidden="true"
                  />
                ) : item.status === "uploading" ? (
                  <Loader2
                    className="mt-0.5 size-3.5 shrink-0 animate-spin text-muted-foreground"
                    aria-hidden="true"
                  />
                ) : (
                  <Paperclip
                    className="mt-0.5 size-3.5 shrink-0 text-muted-foreground"
                    aria-hidden="true"
                  />
                )}
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-medium text-foreground">
                    {item.file.name}
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    {formatDriveSize(item.file.size)}
                    {item.status === "done" ? " · Selesai" : ""}
                    {item.status === "uploading" ? " · Mengunggah…" : ""}
                  </p>
                  {item.error ? (
                    <p className="text-[11px] text-destructive" role="alert">
                      {item.error}
                    </p>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        ) : null}

        <label
          className={cn(
            "flex items-start gap-2 text-xs",
            canShare ? "text-foreground" : "text-muted-foreground",
          )}
        >
          <Checkbox
            checked={canShare && share}
            disabled={!canShare || busy}
            onCheckedChange={(value) => setShare(value === true)}
            className="mt-0.5"
          />
          <span>
            Bagikan ke pengikut tugas
            {!canShare ? (
              <span className="mt-0.5 block text-[11px] text-muted-foreground">
                Hanya pemilik atau editor ruang kerja tujuan yang dapat
                membagikan ke pengikut tugas. Anda tetap dapat mengunggah dan
                melampirkan berkas.
              </span>
            ) : null}
          </span>
        </label>

        {error ? (
          <p className="text-xs text-destructive" role="alert">
            {error}
          </p>
        ) : null}

        <DialogFooter className="gap-2 sm:justify-between">
          <p className="text-[11px] text-muted-foreground" role="status">
            {doneCount > 0 ? `${doneCount} selesai. ` : ""}
            {pendingCount > 0 ? `${pendingCount} menunggu.` : ""}
          </p>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => handleOpenChange(false)}
            >
              {doneCount > 0 ? "Tutup" : "Batal"}
            </Button>
            <Button
              type="button"
              disabled={busy || pendingCount === 0 || !destination}
              onClick={() => void submit()}
            >
              {busy ? "Mengunggah…" : "Unggah"}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function DriveAttachmentPickerDialog({
  open,
  onOpenChange,
  taskId,
  taskTitle,
  canEditTask,
  initialMode = "file",
  intent = "link",
  initialFolderLocation = null,
  linkedFileIds,
  linkedFolderIds,
  onLinked,
  onFolderLinked,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  taskId: string;
  taskTitle: string;
  canEditTask: boolean;
  initialMode?: "file" | "folder";
  intent?: "link" | "create";
  initialFolderLocation?: TaskFolderCreateLocation | null;
  linkedFileIds: Set<string>;
  linkedFolderIds: Set<string>;
  onLinked: (item: DriveTaskAttachment) => void;
  onFolderLinked: () => void;
}) {
  const [mode, setMode] = useState<"file" | "folder">(initialMode);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<DriveFileRow[]>([]);
  const [searching, setSearching] = useState(true);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [linkingId, setLinkingId] = useState<string | null>(null);
  const [folderQuery, setFolderQuery] = useState("");
  const [folderResults, setFolderResults] = useState<DriveFolderOption[]>([]);
  const [folderSearching, setFolderSearching] = useState(false);
  const [folderSearchError, setFolderSearchError] = useState<string | null>(
    null,
  );
  const [selectedFolder, setSelectedFolder] = useState<{
    folder: DriveFolderOption;
    trail: DriveFolderTrailItem[];
  } | null>(null);
  const [linkingFolder, setLinkingFolder] = useState(false);

  useEffect(() => {
    if (!open || mode !== "file") return;

    let cancelled = false;

    const timer = setTimeout(() => {
      setSearching(true);
      setSearchError(null);

      searchTaskDriveFiles(query)
        .then((items) => {
          if (!cancelled) setResults(items);
        })
        .catch(() => {
          if (!cancelled) {
            setSearchError("Berkas belum dapat dimuat. Coba lagi.");
            setResults([]);
          }
        })
        .finally(() => {
          if (!cancelled) setSearching(false);
        });
    }, 250);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [open, mode, query]);

  useEffect(() => {
    if (!open || mode !== "folder") return;

    const needle = folderQuery.trim();

    if (!needle) return;

    let cancelled = false;

    const timer = setTimeout(() => {
      setFolderSearching(true);
      setFolderSearchError(null);

      searchTaskDriveFolders(needle)
        .then((items) => {
          if (!cancelled) setFolderResults(items);
        })
        .catch(() => {
          if (!cancelled) {
            setFolderSearchError("Folder belum dapat dimuat. Coba lagi.");
            setFolderResults([]);
          }
        })
        .finally(() => {
          if (!cancelled) setFolderSearching(false);
        });
    }, 250);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [open, mode, folderQuery]);

  function handleOpenChange(next: boolean) {
    onOpenChange(next);

    if (!next) {
      setQuery("");
      setFolderQuery("");
      setFolderResults([]);
      setSelectedFolder(null);
      setLinkingFolder(false);
    }
  }

  async function link(file: DriveFileRow) {
    if (linkingId) return;

    setLinkingId(file.id);
    const result = await linkTaskDriveFile({
      task_id: taskId,
      file_id: file.id,
      version_id: null,
      share_with_task_viewers: false,
    });
    setLinkingId(null);

    if (!result.ok) {
      toast.error(result.error);
      return;
    }

    onLinked(newAttachmentFromRow(result.link_id, file));
    handleOpenChange(false);
    toast.success("Berkas dilampirkan ke tugas");
  }

  async function linkFolder() {
    if (!selectedFolder || linkingFolder) return;

    setLinkingFolder(true);
    const result = await linkTaskDriveFolder({
      task_id: taskId,
      folder_id: selectedFolder.folder.id,
    });
    setLinkingFolder(false);

    if (!result.ok) {
      toast.error(result.error);
      return;
    }

    onFolderLinked();
    handleOpenChange(false);
    toast.success("Folder ditautkan ke tugas");
  }

  const subfolderOfLinked = Boolean(
    selectedFolder?.folder.ancestor_ids?.some((id) => linkedFolderIds.has(id)),
  );

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {intent === "create"
              ? "Buat folder baru"
              : initialMode === "folder"
                ? "Tautkan folder"
                : "Tautkan dokumen"}
          </DialogTitle>
          <DialogDescription>
            {intent === "create"
              ? "Buat folder di lokasi yang dipilih; folder langsung ditautkan ke tugas ini."
              : initialMode === "folder"
                ? "Pilih folder yang dapat Anda akses untuk ditautkan ke tugas ini."
                : "Pilih berkas atau folder yang dapat Anda akses untuk ditautkan ke tugas ini."}
          </DialogDescription>
        </DialogHeader>

        <div
          role="tablist"
          aria-label="Jenis yang ditautkan"
          className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1"
        >
          {(
            [
              ["file", "File"],
              ["folder", "Folder"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              role="tab"
              aria-selected={mode === value}
              className={cn(
                "rounded-md px-3 py-1.5 text-xs font-medium transition-colors",
                mode === value
                  ? "bg-background text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground",
              )}
              onClick={() => {
                setMode(value);
                setSelectedFolder(null);
              }}
            >
              {label}
            </button>
          ))}
        </div>

        {mode === "file" ? (
          <>
            <div className="relative">
              <Search
                className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setSearching(true);
                }}
                placeholder="Cari berkas di Drive"
                aria-label="Cari berkas di Drive"
                className="h-9 pl-8"
                autoFocus
              />
              {query ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  className="absolute top-1/2 right-1 size-7 -translate-y-1/2 text-muted-foreground"
                  aria-label="Hapus kata kunci"
                  onClick={() => {
                    setQuery("");
                    setSearching(true);
                  }}
                >
                  <X className="size-4" aria-hidden="true" />
                </Button>
              ) : null}
            </div>

            <ScrollArea className="max-h-[45vh]">
              {searching ? (
                <div className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground">
                  <Loader2
                    className="size-4 animate-spin"
                    aria-hidden="true"
                  />
                  Mencari berkas…
                </div>
              ) : searchError ? (
                <p className="py-8 text-center text-sm text-muted-foreground">
                  {searchError}
                </p>
              ) : results.length === 0 ? (
                <p className="py-8 text-center text-sm text-muted-foreground">
                  {query.trim()
                    ? `Tidak ada berkas yang cocok dengan '${query.trim()}'`
                    : "Belum ada berkas yang dapat dilampirkan."}
                </p>
              ) : (
                <ul className="divide-y divide-border/70">
                  {results.map((file) => {
                    const alreadyLinked = linkedFileIds.has(file.id);
                    const canLink = canContributeDrive(file.role);

                    return (
                      <li key={file.id}>
                        <button
                          type="button"
                          disabled={
                            alreadyLinked || !canLink || linkingId !== null
                          }
                          onClick={() => void link(file)}
                          className={cn(
                            "flex w-full items-start gap-2.5 px-1 py-2.5 text-left transition-colors",
                            alreadyLinked || !canLink
                              ? "cursor-default opacity-60"
                              : "hover:bg-muted/60",
                          )}
                        >
                          <DriveFileIcon
                            mimeType={file.mime_type}
                            className="mt-0.5"
                          />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-medium text-foreground">
                              {file.name}
                            </span>
                            <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                              {file.workspace_name} · {file.folder_name}
                              {file.version_number
                                ? ` · v${file.version_number}`
                                : ""}
                            </span>
                          </span>
                          {alreadyLinked ? (
                            <span className="shrink-0 text-xs text-muted-foreground">
                              Tertaut
                            </span>
                          ) : !canLink ? (
                            <span className="shrink-0 text-xs text-muted-foreground">
                              Hanya lihat
                            </span>
                          ) : linkingId === file.id ? (
                            <Loader2
                              className="mt-0.5 size-4 shrink-0 animate-spin text-muted-foreground"
                              aria-hidden="true"
                            />
                          ) : null}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </ScrollArea>
          </>
        ) : (
          <>
            <div className="relative">
              <Search
                className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                value={folderQuery}
                onChange={(event) => {
                  const value = event.target.value;
                  setFolderQuery(value);
                  setFolderSearchError(null);
                  setFolderSearching(value.trim().length > 0);

                  if (!value.trim()) setFolderResults([]);
                }}
                placeholder="Cari folder di Drive"
                aria-label="Cari folder di Drive"
                className="h-9 pl-8"
              />
              {folderQuery ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  className="absolute top-1/2 right-1 size-7 -translate-y-1/2 text-muted-foreground"
                  aria-label="Hapus kata kunci folder"
                  onClick={() => {
                    setFolderQuery("");
                    setFolderResults([]);
                    setFolderSearchError(null);
                    setFolderSearching(false);
                  }}
                >
                  <X className="size-4" aria-hidden="true" />
                </Button>
              ) : null}
            </div>

            <ScrollArea className="max-h-[45vh]">
              {folderQuery.trim() ? (
                folderSearching ? (
                  <div className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground">
                    <Loader2
                      className="size-4 animate-spin"
                      aria-hidden="true"
                    />
                    Mencari folder…
                  </div>
                ) : folderSearchError ? (
                  <p className="py-8 text-center text-sm text-muted-foreground">
                    {folderSearchError}
                  </p>
                ) : folderResults.length === 0 ? (
                  <p className="py-8 text-center text-sm text-muted-foreground">
                    Tidak ada folder yang cocok dengan &ldquo;{folderQuery.trim()}&rdquo;
                  </p>
                ) : (
                  <ul className="divide-y divide-border/70">
                    {folderResults.map((folder) => {
                      const alreadyLinked = linkedFolderIds.has(folder.id);

                      return (
                        <li key={folder.id}>
                          <button
                            type="button"
                            disabled={alreadyLinked}
                            onClick={() =>
                              setSelectedFolder({
                                folder,
                                trail: [{ id: folder.id, name: folder.name }],
                              })
                            }
                            className={cn(
                              "flex w-full items-start gap-2.5 px-1 py-2.5 text-left transition-colors",
                              alreadyLinked
                                ? "cursor-default opacity-60"
                                : "hover:bg-muted/60",
                            )}
                          >
                            <FolderOpen
                              className="mt-0.5 size-5 shrink-0 text-muted-foreground"
                              aria-hidden="true"
                            />
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-sm font-medium text-foreground">
                                {folder.name}
                              </span>
                              <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                                {folder.workspace_name}
                              </span>
                            </span>
                            {alreadyLinked ? (
                              <span className="shrink-0 text-xs text-muted-foreground">
                                Tertaut
                              </span>
                            ) : null}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )
              ) : (
                <DriveFolderPicker
                  value={selectedFolder?.folder ?? null}
                  excludeIds={[...linkedFolderIds]}
                  selectionMode="access"
                  emptyHint="Tidak ada subfolder di sini."
                  initialTrail={initialFolderLocation?.trail ?? []}
                  initialFolder={initialFolderLocation?.folder ?? null}
                  taskId={mode === "folder" ? taskId : null}
                  taskTitle={taskTitle}
                  canEditTask={canEditTask}
                  onFolderCreated={() => {
                    onFolderLinked();
                    handleOpenChange(false);
                  }}
                  onSelect={(option, trail) =>
                    setSelectedFolder({ folder: option, trail })
                  }
                />
              )}
            </ScrollArea>

            {selectedFolder ? (
              <div className="rounded-lg border border-border px-3 py-2.5">
                <p className="flex items-center gap-1.5 text-sm font-medium text-foreground">
                  <FolderOpen
                    className="size-4 shrink-0 text-muted-foreground"
                    aria-hidden="true"
                  />
                  <span className="truncate">{selectedFolder.folder.name}</span>
                </p>
                <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
                  {[
                    selectedFolder.folder.workspace_name,
                    ...selectedFolder.trail
                      .slice(0, -1)
                      .map((item) => item.name),
                  ].join(" › ")}
                </p>
                {subfolderOfLinked ? (
                  <p className="mt-1.5 text-[11px] text-muted-foreground">
                    Folder ini berada di dalam folder yang sudah ditautkan.
                  </p>
                ) : null}
                <div className="mt-2 flex justify-end">
                  <Button
                    type="button"
                    size="sm"
                    disabled={linkingFolder}
                    onClick={() => void linkFolder()}
                  >
                    {linkingFolder ? (
                      <Loader2
                        className="animate-spin"
                        aria-hidden="true"
                      />
                    ) : (
                      <FolderPlus aria-hidden="true" />
                    )}
                    Tautkan folder ini
                  </Button>
                </div>
              </div>
            ) : null}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
