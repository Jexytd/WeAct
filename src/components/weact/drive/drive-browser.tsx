"use client";

import { useState, type DragEvent } from "react";
import { useRouter } from "next/navigation";
import { FolderPlus, Info, Upload } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { DriveList } from "@/components/weact/drive/drive-list";
import type { DriveListEntryActions } from "@/components/weact/drive/drive-list";
import {
  DriveNewMenu,
  DrivePageHeader,
  DriveSearchBar,
} from "@/components/weact/drive/drive-header";
import { DriveShareDialog } from "@/components/weact/drive/drive-share-dialog";
import { DriveFolderInfoSheet } from "@/components/weact/drive/drive-info-sheet";
import {
  CopyDriveFileDialog,
  CreateFolderDialog,
  DeleteDriveItemsDialog,
  MoveDriveItemsDialog,
  RenameDriveItemDialog,
  type DriveItemRef,
} from "@/components/weact/drive/drive-dialogs";
import { DriveUploadDialog } from "@/components/weact/drive/drive-upload-dialogs";
import {
  loadDriveDownloadUrl,
  moveDriveItems,
  toggleDriveStar,
} from "@/app/(_authenticated)/drive/actions";
import type { DriveFolderPageData } from "@/lib/drive.server";
import {
  DRIVE_WORKSPACE_KIND_LABELS,
  type DriveFileRow,
  type DriveListEntry,
} from "@/lib/drive";
import { cn } from "@/lib/utils";

type ShareTarget = {
  type: "folder" | "file";
  id: string;
  name: string;
};

function entryRef(entry: DriveListEntry): DriveItemRef {
  return entry.type === "folder"
    ? { type: "folder", id: entry.folder.id, name: entry.folder.name }
    : { type: "file", id: entry.file.id, name: entry.file.name };
}

export function DriveExplorer({
  entries,
  profileId,
  emptyAction,
  showViewToggle = true,
  ariaLabel,
}: {
  entries: DriveListEntry[];
  profileId: string;
  emptyAction?: React.ReactNode;
  showViewToggle?: boolean;
  ariaLabel?: string;
}) {
  const router = useRouter();
  const [renameTarget, setRenameTarget] = useState<DriveItemRef | null>(null);
  const [moveItems, setMoveItems] = useState<DriveItemRef[] | null>(null);
  const [deleteItems, setDeleteItems] = useState<DriveItemRef[] | null>(null);
  const [shareTarget, setShareTarget] = useState<ShareTarget | null>(null);
  const [copyFile, setCopyFile] = useState<DriveFileRow | null>(null);

  function refsForIds(ids: string[]) {
    const wanted = new Set(ids);
    return entries
      .filter((entry) => wanted.has(entryRef(entry).id))
      .map(entryRef);
  }

  async function download(file: DriveFileRow) {
    const result = await loadDriveDownloadUrl(file.id, null);

    if (!result.ok) {
      toast.error(result.error);
      return;
    }

    const anchor = document.createElement("a");
    anchor.href = result.url;
    anchor.rel = "noopener";
    anchor.download = file.name;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  }

  async function star(entry: DriveListEntry, starred: boolean) {
    const result = await toggleDriveStar({
      target_type: entry.type,
      target_id: entryRef(entry).id,
      starred,
    });

    if (!result.ok) {
      toast.error(result.error);
      return;
    }

    toast.success(
      starred ? "Ditambahkan ke Berbintang" : "Bintang dihapus",
    );
    router.refresh();
  }

  async function moveToFolder(targetFolderId: string, ids: string[]) {
    const result = await moveDriveItems({
      ids,
      target_folder_id: targetFolderId,
    });

    if (!result.ok) {
      toast.error(result.error);
      return;
    }

    toast.success("Item berhasil dipindahkan");
    router.refresh();
  }

  const actions: DriveListEntryActions = {
    profileId,
    onDownload: (file) => void download(file),
    onRename: (entry) => setRenameTarget(entryRef(entry)),
    onMove: (entry) => setMoveItems([entryRef(entry)]),
    onShare: (entry) =>
      setShareTarget({
        type: entry.type,
        id: entryRef(entry).id,
        name: entryRef(entry).name,
      }),
    onStar: (entry, starred) => void star(entry, starred),
    onDelete: (entry) => setDeleteItems([entryRef(entry)]),
    onCopy: (file) => setCopyFile(file),
    onMoveSelection: (ids) => setMoveItems(refsForIds(ids)),
    onDeleteSelection: (ids) => setDeleteItems(refsForIds(ids)),
    onMoveToFolder: (targetId, ids) => void moveToFolder(targetId, ids),
  };

  return (
    <>
      <DriveList
        entries={entries}
        actions={actions}
        emptyAction={emptyAction}
        showViewToggle={showViewToggle}
        ariaLabel={ariaLabel}
      />

      {renameTarget ? (
        <RenameDriveItemDialog
          open
          onOpenChange={(open) => {
            if (!open) setRenameTarget(null);
          }}
          target={renameTarget}
        />
      ) : null}

      {moveItems ? (
        <MoveDriveItemsDialog
          open
          onOpenChange={(open) => {
            if (!open) setMoveItems(null);
          }}
          items={moveItems}
        />
      ) : null}

      {deleteItems ? (
        <DeleteDriveItemsDialog
          open
          onOpenChange={(open) => {
            if (!open) setDeleteItems(null);
          }}
          items={deleteItems}
        />
      ) : null}

      {shareTarget ? (
        <DriveShareDialog
          open
          onOpenChange={(open) => {
            if (!open) setShareTarget(null);
          }}
          targetType={shareTarget.type}
          targetId={shareTarget.id}
        />
      ) : null}

      {copyFile ? (
        <CopyDriveFileDialog
          open
          onOpenChange={(open) => {
            if (!open) setCopyFile(null);
          }}
          file={copyFile}
        />
      ) : null}
    </>
  );
}

export function DriveFolderBrowser({
  page,
  title,
}: {
  page: DriveFolderPageData;
  title?: string;
}) {  const [createOpen, setCreateOpen] = useState(false);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [infoOpen, setInfoOpen] = useState(false);
  const [droppedFiles, setDroppedFiles] = useState<File[] | undefined>(
    undefined,
  );
  const [dragging, setDragging] = useState(false);

  const isRoot = page.folder.parent_id === null;
  const heading = title ?? (isRoot ? page.workspace.name : page.folder.name);
  const canCreate = page.capabilities.canCreateFolder;
  const canUpload = page.capabilities.canUpload;
  const fileCount = page.entries.filter((entry) => entry.type === "file").length;
  const folderCount = page.entries.length - fileCount;

  function handleDragOver(event: DragEvent<HTMLDivElement>) {
    if (!canUpload) return;
    if (!event.dataTransfer.types.includes("Files")) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
    setDragging(true);
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    if (!canUpload) return;
    if (!event.dataTransfer.types.includes("Files")) return;
    event.preventDefault();
    setDragging(false);
    const files = Array.from(event.dataTransfer.files);
    if (files.length === 0) return;
    setDroppedFiles(files);
    setUploadOpen(true);
  }

  const emptyAction =
    canCreate || canUpload ? (
      <div className="flex flex-wrap items-center justify-center gap-2">
        {canCreate ? (
          <Button type="button" onClick={() => setCreateOpen(true)}>
            <FolderPlus className="size-4" aria-hidden="true" />
            Folder baru
          </Button>
        ) : null}
        {canUpload ? (
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setDroppedFiles(undefined);
              setUploadOpen(true);
            }}
          >
            <Upload className="size-4" aria-hidden="true" />
            Unggah berkas
          </Button>
        ) : null}
      </div>
    ) : undefined;

  return (
    <div className="space-y-5">
      <DrivePageHeader
        title={heading}
        subtitle={
          page.entries.length === 0
            ? isRoot
              ? DRIVE_WORKSPACE_KIND_LABELS[page.workspace.kind]
              : undefined
            : `${page.entries.length} item${folderCount > 0 ? ` · ${folderCount} folder` : ""}${fileCount > 0 ? ` · ${fileCount} berkas` : ""}`
        }
        workspace={page.breadcrumb.workspace}
        breadcrumbItems={page.breadcrumb.items}
        actions={
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setInfoOpen(true)}
          >
            <Info aria-hidden="true" />
            Informasi
          </Button>
        }
        newMenu={
          canCreate || canUpload ? (
            <DriveNewMenu
              onNewFolder={canCreate ? () => setCreateOpen(true) : undefined}
              onUpload={
                canUpload
                  ? () => {
                      setDroppedFiles(undefined);
                      setUploadOpen(true);
                    }
                  : undefined
              }
            />
          ) : null
        }
        search={
          <DriveSearchBar
            folderId={page.folder.id}
            workspaceId={page.workspace.id}
          />
        }
      />

      <div
        onDragOver={handleDragOver}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
        className={cn(
          "relative rounded-lg transition-shadow",
          dragging && "ring-2 ring-primary/60 ring-offset-4 ring-offset-background",
        )}
      >
        {dragging ? (
          <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center rounded-lg bg-background/85">
            <p className="flex items-center gap-2 text-sm font-medium text-primary">
              <Upload className="size-4" aria-hidden="true" />
              Lepaskan berkas untuk mengunggah ke folder ini
            </p>
          </div>
        ) : null}

        <DriveExplorer
          entries={page.entries}
          profileId={page.profile_id}
          emptyAction={emptyAction}
          ariaLabel={`Isi folder ${heading}`}
        />
      </div>

      {createOpen ? (
        <CreateFolderDialog
          open
          onOpenChange={setCreateOpen}
          workspaceId={page.workspace.id}
          parentId={page.folder.id}
          parentName={page.folder.name}
        />
      ) : null}

      {uploadOpen ? (
        <DriveUploadDialog
          open
          onOpenChange={(open) => {
            setUploadOpen(open);
            if (!open) setDroppedFiles(undefined);
          }}
          folderId={page.folder.id}
          folderName={page.folder.name}
          initialFiles={droppedFiles}
        />
      ) : null}

      <DriveFolderInfoSheet
        open={infoOpen}
        onOpenChange={setInfoOpen}
        folder={page.folder}
      />
    </div>
  );
}

export function DriveCollectionBrowser({
  title,
  subtitle,
  entries,
  profileId,
  empty,
  workspace = null,
  breadcrumbItems = [],
}: {
  title: string;
  subtitle?: React.ReactNode;
  entries: DriveListEntry[];
  profileId: string;
  empty: React.ReactNode;
  workspace?: { id: string; name: string; kind: DriveFolderPageData["workspace"]["kind"] } | null;
  breadcrumbItems?: { id: string; name: string }[];
}) {
  return (
    <div className="space-y-5">
      <DrivePageHeader
        title={title}
        subtitle={subtitle}
        workspace={workspace}
        breadcrumbItems={breadcrumbItems}
        search={<DriveSearchBar />}
      />
      <DriveExplorer
        entries={entries}
        profileId={profileId}
        emptyAction={empty}
        ariaLabel={title}
      />
    </div>
  );
}
