"use client";

import { useState } from "react";
import {
  FolderOpen,
  MoreHorizontal,
  RotateCcw,
  Trash2,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { EmptyState } from "@/components/weact/empty-state";
import { DriveFileIcon } from "@/components/weact/drive/drive-icons";
import {
  PermanentDeleteDialog,
  RestoreDriveItemsDialog,
  type DriveItemRef,
} from "@/components/weact/drive/drive-dialogs";
import {
  canContributeDrive,
  canOwnDrive,
  formatDriveSize,
  type DriveTrashEntry,
} from "@/lib/drive";
import { formatRelative } from "@/lib/format";

function entryRef(entry: DriveTrashEntry): DriveItemRef {
  return { type: entry.type, id: entry.id, name: entry.name };
}

export function DriveTrashView({ entries }: { entries: DriveTrashEntry[] }) {
  const [restoreEntries, setRestoreEntries] = useState<DriveTrashEntry[] | null>(
    null,
  );
  const [deleteEntries, setDeleteEntries] = useState<DriveTrashEntry[] | null>(
    null,
  );

  if (entries.length === 0) {
    return (
      <EmptyState
        icon={<Trash2 className="size-5" aria-hidden="true" />}
        title="Tempat sampah kosong"
        description="Item yang Anda hapus akan muncul di sini selama 30 hari sebelum dihapus permanen."
      />
    );
  }

  return (
    <>
      <div className="mb-3 rounded-lg border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
        Item di Tempat sampah dihapus permanen otomatis setelah 30 hari.
        Pemulihan mengembalikan item ke lokasi asal atau folder lain.
      </div>

      <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-card">
        {entries.map((entry) => {
          const canRestore = canContributeDrive(entry.role);
          const canPurge = canOwnDrive(entry.role);
          const key = `${entry.type}:${entry.id}`;

          return (
            <li
              key={key}
              className="flex items-start gap-3 px-3 py-3 sm:items-center"
            >
              {entry.type === "folder" ? (
                <FolderOpen
                  className="mt-0.5 size-5 shrink-0 text-muted-foreground sm:mt-0"
                  aria-hidden="true"
                />
              ) : (
                <DriveFileIcon
                  mimeType={entry.mime_type}
                  className="mt-0.5 sm:mt-0"
                />
              )}

              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-foreground">
                  {entry.name}
                </p>
                <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[11px] text-muted-foreground">
                  <span>{entry.workspace_name}</span>
                  {entry.parent_name ? (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="truncate">{entry.parent_name}</span>
                    </>
                  ) : null}
                  <span aria-hidden="true">·</span>
                  <span suppressHydrationWarning>
                    dihapus {formatRelative(entry.deleted_at)}
                  </span>
                  {entry.type === "file" && entry.size ? (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>{formatDriveSize(entry.size)}</span>
                    </>
                  ) : null}
                </p>
                {entry.task_count > 0 ? (
                  <Badge variant="outline" className="mt-1.5">
                    Dipakai di {entry.task_count} tugas
                  </Badge>
                ) : null}
              </div>

              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Aksi untuk ${entry.name}`}
                  >
                    <MoreHorizontal className="size-4" aria-hidden="true" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem
                    disabled={!canRestore}
                    onSelect={() => setRestoreEntries([entry])}
                  >
                    <RotateCcw aria-hidden="true" />
                    Pulihkan
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    variant="destructive"
                    disabled={!canPurge}
                    onSelect={() => setDeleteEntries([entry])}
                  >
                    <Trash2 aria-hidden="true" />
                    Hapus permanen
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </li>
          );
        })}
      </ul>

      {restoreEntries ? (
        <RestoreDriveItemsDialog
          open
          onOpenChange={(open) => {
            if (!open) setRestoreEntries(null);
          }}
          entries={restoreEntries}
        />
      ) : null}

      {deleteEntries ? (
        <PermanentDeleteDialog
          open
          onOpenChange={(open) => {
            if (!open) setDeleteEntries(null);
          }}
          items={deleteEntries.map(entryRef)}
        />
      ) : null}
    </>
  );
}
