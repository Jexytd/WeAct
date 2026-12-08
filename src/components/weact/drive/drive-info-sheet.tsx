"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Clock3,
  Download,
  FileClock,
  FolderOpen,
  History,
  Link2,
  Plus,
  ShieldCheck,
  UserRound,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { loadDriveFolderLinkedTasks } from "@/app/(_authenticated)/drive/actions";
import {
  DRIVE_KIND_LABELS,
  DRIVE_PRINCIPAL_LABELS,
  DRIVE_ROLE_LABELS,
  driveFileKind,
  formatDriveSize,
  type DriveFileDetail,
  type DriveFolderRow,
} from "@/lib/drive";
import type { DriveFolderLinkedTask } from "@/lib/drive.server";
import { formatDateTime, formatRelative } from "@/lib/format";
import { STATUS_LABELS, type TaskStatus } from "@/lib/roles";
import { cn } from "@/lib/utils";

function auditLabel(action: string) {
  switch (action) {
    case "create":
      return "Berkas dibuat";
    case "update":
      return "Berkas diperbarui";
    case "delete":
      return "Berkas dihapus";
    case "file_access":
      return "Berkas diakses";
    case "restore":
      return "Berkas dipulihkan";
    default:
      return action
        .split("_")
        .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
        .join(" ");
  }
}

function MetaRow({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-start justify-between gap-4 py-1.5">
      <dt className="shrink-0 text-xs text-muted-foreground">{label}</dt>
      <dd className="min-w-0 text-right text-xs text-foreground">{children}</dd>
    </div>
  );
}

export function DriveInfoSheet({
  open,
  onOpenChange,
  detail,
  canContribute,
  canShare,
  onDownloadVersion,
  onShare,
  onNewVersion,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  detail: DriveFileDetail;
  canContribute: boolean;
  canShare: boolean;
  onDownloadVersion: (versionId: string) => void;
  onShare: () => void;
  onNewVersion: () => void;
}) {
  const { file } = detail;
  const directPermissions = detail.permissions.filter(
    (permission) => !permission.inherited,
  );
  const inheritedPermissions = detail.permissions.filter(
    (permission) => permission.inherited,
  );

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-md">
        <SheetHeader className="border-b border-border">
          <SheetTitle className="truncate pr-8">{file.name}</SheetTitle>
          <SheetDescription>
            {DRIVE_KIND_LABELS[driveFileKind(file.mime_type)]} ·{" "}
            {formatDriveSize(file.size)} · versi {file.version_number ?? 1}
          </SheetDescription>
        </SheetHeader>

        <Tabs defaultValue="detail" className="px-4 pb-6">
          <TabsList className="w-full">
            <TabsTrigger value="detail">Detail</TabsTrigger>
            <TabsTrigger value="versions">Versi</TabsTrigger>
            <TabsTrigger value="access">Akses</TabsTrigger>
            <TabsTrigger value="audit">Audit</TabsTrigger>
          </TabsList>

          <TabsContent value="detail" className="pt-3">
            <dl className="divide-y divide-border/70">
              <MetaRow label="Pemilik">
                <span className="inline-flex items-center gap-1.5">
                  <UserRound
                    className="size-3.5 text-muted-foreground"
                    aria-hidden="true"
                  />
                  {file.owner_name}
                </span>
              </MetaRow>
              <MetaRow label="Ruang kerja">{file.workspace_name}</MetaRow>
              <MetaRow label="Lokasi">
                <span className="inline-flex flex-wrap justify-end gap-x-1">
                  {detail.folder_path.map((item, index) => (
                    <span key={item.id} className="inline-flex items-center gap-1">
                      {index > 0 ? (
                        <span className="text-muted-foreground">/</span>
                      ) : null}
                      <Link
                        href={`/drive/folder/${item.id}`}
                        className="hover:underline"
                      >
                        {item.name}
                      </Link>
                    </span>
                  ))}
                </span>
              </MetaRow>
              <MetaRow label="Jenis berkas">
                {DRIVE_KIND_LABELS[driveFileKind(file.mime_type)]}
              </MetaRow>
              <MetaRow label="Ukuran">{formatDriveSize(file.size)}</MetaRow>
              <MetaRow label="Dibuat">
                {formatDateTime(file.created_at)}
              </MetaRow>
              <MetaRow label="Diubah">
                {formatDateTime(file.updated_at)}
              </MetaRow>
              {file.description ? (
                <MetaRow label="Deskripsi">
                  <span className="whitespace-pre-wrap">{file.description}</span>
                </MetaRow>
              ) : null}
            </dl>

            <div className="mt-4">
              <p className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                <Link2 className="size-3.5" aria-hidden="true" />
                Dipakai di {detail.task_links.length} tugas
              </p>
              {detail.task_links.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  Berkas ini belum dipakai sebagai lampiran tugas.
                </p>
              ) : (
                <ul className="divide-y divide-border rounded-lg border border-border">
                  {detail.task_links.map((link) => (
                    <li key={link.id}>
                      <Link
                        href={`/tugas/${link.task_id}`}
                        className="flex items-center gap-2 px-3 py-2 hover:bg-muted"
                      >
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-xs font-medium text-foreground">
                            {link.task_title}
                          </span>
                          <span className="block text-[11px] text-muted-foreground">
                            {STATUS_LABELS[link.task_status as TaskStatus] ??
                              link.task_status}
                            {link.version_id
                              ? ` · dikunci versi ${link.version_number ?? "-"}`
                              : " · versi terbaru"}
                          </span>
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </TabsContent>

          <TabsContent value="versions" className="space-y-3 pt-3">
            {canContribute ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={onNewVersion}
              >
                <Plus aria-hidden="true" />
                Unggah versi baru
              </Button>
            ) : null}

            <ul className="space-y-2">
              {detail.versions.map((version) => (
                <li
                  key={version.id}
                  className={cn(
                    "rounded-lg border px-3 py-2",
                    version.is_current
                      ? "border-primary/40 bg-secondary/30"
                      : "border-border",
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="flex items-center gap-1.5 text-xs font-medium text-foreground">
                        Versi {version.version_number}
                        {version.is_current ? (
                          <Badge variant="secondary">Terbaru</Badge>
                        ) : null}
                      </p>
                      <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
                        {version.file_name} · {formatDriveSize(version.size)}
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        {version.uploader_name} ·{" "}
                        {formatDateTime(version.created_at)}
                      </p>
                      {version.note ? (
                        <p className="mt-1 text-[11px] text-foreground">
                          {version.note}
                        </p>
                      ) : null}
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Unduh versi ${version.version_number}`}
                      onClick={() => onDownloadVersion(version.id)}
                    >
                      <Download className="size-3.5" aria-hidden="true" />
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          </TabsContent>

          <TabsContent value="access" className="space-y-4 pt-3">
            <div className="flex items-start gap-2 rounded-lg border border-border bg-muted/40 px-3 py-2">
              <ShieldCheck
                className="mt-0.5 size-4 shrink-0 text-muted-foreground"
                aria-hidden="true"
              />
              <p className="text-[11px] text-muted-foreground">
                Akses mengikuti izin berkas, folder induk, dan keanggotaan ruang
                kerja. Pemilik serta editor dapat mengubah izin.
              </p>
            </div>

            {canShare ? (
              <Button type="button" size="sm" onClick={onShare}>
                Kelola akses
              </Button>
            ) : null}

            <div>
              <p className="mb-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                Izin langsung
              </p>
              {directPermissions.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  Belum ada izin langsung.
                </p>
              ) : (
                <ul className="divide-y divide-border rounded-lg border border-border">
                  {directPermissions.map((permission) => (
                    <li
                      key={permission.id}
                      className="flex items-center justify-between gap-2 px-3 py-2"
                    >
                      <span className="min-w-0">
                        <span className="block truncate text-xs text-foreground">
                          {permission.principal_name}
                        </span>
                        <span className="block text-[11px] text-muted-foreground">
                          {DRIVE_PRINCIPAL_LABELS[permission.principal_type]}
                        </span>
                      </span>
                      <Badge variant="secondary">
                        {DRIVE_ROLE_LABELS[permission.role]}
                      </Badge>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {inheritedPermissions.length > 0 ? (
              <div>
                <p className="mb-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                  Diwarisi
                </p>
                <ul className="divide-y divide-border rounded-lg border border-dashed border-border">
                  {inheritedPermissions.map((permission) => (
                    <li
                      key={permission.id}
                      className="flex items-center justify-between gap-2 px-3 py-2"
                    >
                      <span className="min-w-0">
                        <span className="block truncate text-xs text-foreground">
                          {permission.principal_name}
                        </span>
                        <span className="block text-[11px] text-muted-foreground">
                          {DRIVE_PRINCIPAL_LABELS[permission.principal_type]}
                        </span>
                      </span>
                      <Badge variant="outline">
                        {DRIVE_ROLE_LABELS[permission.role]}
                      </Badge>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </TabsContent>

          <TabsContent value="audit" className="space-y-3 pt-3">
            {detail.audit.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                Belum ada catatan audit untuk berkas ini.
              </p>
            ) : (
              <ul className="space-y-2">
                {detail.audit.map((entry) => (
                  <li
                    key={entry.id}
                    className="rounded-lg border border-border px-3 py-2"
                  >
                    <p className="flex items-center gap-1.5 text-xs font-medium text-foreground">
                      <History
                        className="size-3.5 text-muted-foreground"
                        aria-hidden="true"
                      />
                      {auditLabel(entry.action)}
                    </p>
                    <p className="mt-0.5 flex items-center gap-1 text-[11px] text-muted-foreground">
                      <Clock3 className="size-3" aria-hidden="true" />
                      {entry.actor_name ?? "Sistem"} ·{" "}
                      <span
                        title={formatDateTime(entry.occurred_at)}
                        suppressHydrationWarning
                      >
                        {formatRelative(entry.occurred_at)}
                      </span>
                    </p>
                    {entry.changed_fields && entry.changed_fields.length > 0 ? (
                      <p className="mt-1 text-[11px] text-muted-foreground">
                        Perubahan: {entry.changed_fields.join(", ")}
                      </p>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </TabsContent>
        </Tabs>

        {detail.task_links.length > 0 ? (
          <div className="border-t border-border px-4 py-3">
            <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
              <FileClock className="size-3.5" aria-hidden="true" />
              Dipakai di {detail.task_links.length} tugas
            </p>
          </div>
        ) : null}
      </SheetContent>
    </Sheet>
  );
}

export function DriveFolderInfoSheet({
  open,
  onOpenChange,
  folder,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  folder: DriveFolderRow;
}) {
  const [taskState, setTaskState] = useState<{
    folderId: string;
    tasks: DriveFolderLinkedTask[];
  } | null>(null);
  const tasks =
    open && taskState?.folderId === folder.id ? taskState.tasks : null;

  useEffect(() => {
    if (!open) return;

    let cancelled = false;

    loadDriveFolderLinkedTasks(folder.id)
      .then((rows) => {
        if (!cancelled) setTaskState({ folderId: folder.id, tasks: rows });
      })
      .catch(() => {
        if (!cancelled) setTaskState({ folderId: folder.id, tasks: [] });
      });

    return () => {
      cancelled = true;
    };
  }, [open, folder.id]);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-md">
        <SheetHeader className="border-b border-border">
          <SheetTitle className="flex items-center gap-2 pr-8">
            <FolderOpen
              className="size-5 shrink-0 text-muted-foreground"
              aria-hidden="true"
            />
            <span className="truncate">{folder.name}</span>
          </SheetTitle>
          <SheetDescription>
            Folder · {folder.workspace_name}
          </SheetDescription>
        </SheetHeader>

        <div className="px-4 pt-3 pb-6">
          <dl className="divide-y divide-border/70">
            <MetaRow label="Pemilik">
              <span className="inline-flex items-center gap-1.5">
                <UserRound
                  className="size-3.5 text-muted-foreground"
                  aria-hidden="true"
                />
                {folder.owner_name}
              </span>
            </MetaRow>
            <MetaRow label="Ruang kerja">{folder.workspace_name}</MetaRow>
            <MetaRow label="Dibuat">
              {formatDateTime(folder.created_at)}
            </MetaRow>
            <MetaRow label="Diubah">
              {formatDateTime(folder.updated_at)}
            </MetaRow>
          </dl>

          <section className="mt-4">
            <h3 className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
              <Link2 className="size-3.5" aria-hidden="true" />
              Dipakai di pekerjaan
            </h3>

            {tasks === null ? (
              <div className="space-y-2" aria-hidden="true">
                {[0, 1, 2].map((index) => (
                  <div
                    key={index}
                    className="h-11 animate-pulse rounded-lg bg-muted"
                  />
                ))}
              </div>
            ) : tasks.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                Folder ini belum dipakai di pekerjaan mana pun.
              </p>
            ) : (
              <ul className="divide-y divide-border rounded-lg border border-border">
                {tasks.map((task) => (
                  <li key={task.task_id}>
                    <Link
                      href={`/tugas/${task.task_id}`}
                      className="flex items-center gap-2 px-3 py-2 hover:bg-muted"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-xs font-medium text-foreground">
                          {task.task_title}
                        </span>
                        <span className="block text-[11px] text-muted-foreground">
                          {STATUS_LABELS[task.task_status as TaskStatus] ??
                            task.task_status}{" "}
                          · ditautkan {formatRelative(task.linked_at)}
                        </span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </SheetContent>
    </Sheet>
  );
}
