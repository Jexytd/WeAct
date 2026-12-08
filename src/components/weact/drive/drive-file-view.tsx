"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Download,
  ExternalLink,
  FileText,
  Info,
  Loader2,
  Plus,
  Share2,
  Star,
  StarOff,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DriveBreadcrumb } from "@/components/weact/drive/drive-header";
import { DriveFileIcon } from "@/components/weact/drive/drive-icons";
import { DriveInfoSheet } from "@/components/weact/drive/drive-info-sheet";
import { DriveShareDialog } from "@/components/weact/drive/drive-share-dialog";
import { NewDriveVersionDialog } from "@/components/weact/drive/drive-upload-dialogs";
import {
  loadDriveDownloadUrl,
  toggleDriveStar,
} from "@/app/(_authenticated)/drive/actions";
import {
  DRIVE_KIND_LABELS,
  canContributeDrive,
  canEditDrive,
  driveFileKind,
  formatDriveSize,
  type DriveFileDetail,
} from "@/lib/drive";
import { formatDateTime, formatRelative } from "@/lib/format";

export function DriveFileView({ detail }: { detail: DriveFileDetail }) {
  const router = useRouter();
  const [starred, setStarred] = useState(detail.file.starred);
  const [starPending, setStarPending] = useState(false);
  const [infoOpen, setInfoOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [versionOpen, setVersionOpen] = useState(false);
  const [downloading, setDownloading] = useState(false);

  const { file } = detail;
  const canContribute = canContributeDrive(file.role);
  const canShare = canEditDrive(file.role);

  async function download(versionId: string | null = null) {
    if (downloading) return;
    setDownloading(true);

    const result = await loadDriveDownloadUrl(file.id, versionId);
    setDownloading(false);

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

  async function star() {
    if (starPending) return;
    setStarPending(true);

    const next = !starred;
    const result = await toggleDriveStar({
      target_type: "file",
      target_id: file.id,
      starred: next,
    });

    setStarPending(false);

    if (!result.ok) {
      toast.error(result.error);
      return;
    }

    setStarred(next);
    toast.success(
      next ? "Ditambahkan ke Berbintang" : "Bintang dihapus",
    );
    router.refresh();
  }

  return (
    <div className="space-y-4">
      <DriveBreadcrumb
        workspace={{
          id: file.workspace_id,
          name: file.workspace_name,
          kind: file.workspace_kind,
        }}
        items={detail.folder_path}
        trailing={file.name}
      />

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <DriveFileIcon
            mimeType={file.mime_type}
            className="mt-1 size-6"
          />
          <div className="min-w-0">
            <h1 className="break-words text-[1.4rem] leading-tight font-semibold text-foreground">
              {file.name}
            </h1>
            <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
              <span>{DRIVE_KIND_LABELS[driveFileKind(file.mime_type)]}</span>
              <span aria-hidden="true">·</span>
              <span>{formatDriveSize(file.size)}</span>
              <span aria-hidden="true">·</span>
              <span>versi {file.version_number ?? 1}</span>
              <span aria-hidden="true">·</span>
              <span suppressHydrationWarning>
                diubah {formatRelative(file.updated_at)}
              </span>
              {file.shared ? <Badge variant="secondary">Dibagikan</Badge> : null}
              {file.task_count > 0 ? (
                <Badge variant="outline">
                  Dipakai di {file.task_count} tugas
                </Badge>
              ) : null}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            type="button"
            variant="outline"
            size="icon-sm"
            aria-label={starred ? "Batalkan bintang" : "Beri bintang"}
            disabled={starPending}
            onClick={() => void star()}
          >
            {starred ? (
              <Star
                className="size-4 fill-current text-[#b07d1f]"
                aria-hidden="true"
              />
            ) : (
              <StarOff className="size-4" aria-hidden="true" />
            )}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={downloading}
            onClick={() => void download()}
          >
            {downloading ? (
              <Loader2 className="animate-spin" aria-hidden="true" />
            ) : (
              <Download aria-hidden="true" />
            )}
            Unduh
          </Button>
          {canContribute ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setVersionOpen(true)}
            >
              <Plus aria-hidden="true" />
              Versi baru
            </Button>
          ) : null}
          {canShare ? (
            <Button
              type="button"
              size="sm"
              onClick={() => {
                setInfoOpen(false);
                setShareOpen(true);
              }}
            >
              <Share2 aria-hidden="true" />
              Bagikan
            </Button>
          ) : null}
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setInfoOpen(true)}
          >
            <Info aria-hidden="true" />
            Informasi
          </Button>
        </div>
      </div>

      <div className="overflow-hidden rounded-lg border border-border bg-card">
        <DrivePreview detail={detail} onDownload={() => void download()} />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
        <p>
          Pemilik {file.owner_name} · dibuat {formatDateTime(file.created_at)}
        </p>
        <Link
          href={`/drive/folder/${file.folder_id}`}
          className="inline-flex items-center gap-1 hover:text-foreground"
        >
          <ExternalLink className="size-3.5" aria-hidden="true" />
          Buka folder asal
        </Link>
      </div>

      <DriveInfoSheet
        open={infoOpen}
        onOpenChange={setInfoOpen}
        detail={detail}
        canContribute={canContribute}
        canShare={canShare}
        onDownloadVersion={(versionId) => void download(versionId)}
        onShare={() => {
          setInfoOpen(false);
          setShareOpen(true);
        }}
        onNewVersion={() => {
          setInfoOpen(false);
          setVersionOpen(true);
        }}
      />

      {shareOpen ? (
        <DriveShareDialog
          open
          onOpenChange={(open) => {
            setShareOpen(open);
            if (!open) router.refresh();
          }}
          targetType="file"
          targetId={file.id}
        />
      ) : null}

      {versionOpen ? (
        <NewDriveVersionDialog
          open
          onOpenChange={setVersionOpen}
          file={{ id: file.id, name: file.name }}
        />
      ) : null}
    </div>
  );
}

function DrivePreview({
  detail,
  onDownload,
}: {
  detail: DriveFileDetail;
  onDownload: () => void;
}) {
  const { file } = detail;
  const kind = driveFileKind(file.mime_type);

  if (detail.text_preview !== null) {
    return (
      <div>
        <pre className="max-h-[70vh] overflow-auto bg-card p-4 font-mono text-[12px] leading-relaxed break-words whitespace-pre-wrap text-foreground">
          {detail.text_preview}
        </pre>
        <p className="border-t border-border px-4 py-2 text-[11px] text-muted-foreground">
          Menampilkan maksimum 200 baris pertama. Unduh berkas untuk melihat
          seluruh isi.
        </p>
      </div>
    );
  }

  if (kind === "image" && detail.preview_url) {
    return (
      <div className="flex max-h-[75vh] items-center justify-center bg-muted/30 p-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={detail.preview_url}
          alt={`Pratinjau ${file.name}`}
          className="max-h-[70vh] w-auto max-w-full object-contain"
        />
      </div>
    );
  }

  if (kind === "pdf" && detail.preview_url) {
    return (
      <iframe
        src={detail.preview_url}
        title={`Pratinjau ${file.name}`}
        className="h-[75vh] w-full bg-muted/20"
      />
    );
  }

  return (
    <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
      <div className="mb-3 flex size-12 items-center justify-center rounded-md bg-muted text-muted-foreground">
        <FileText className="size-6" aria-hidden="true" />
      </div>
      <h2 className="text-sm font-semibold text-foreground">
        Pratinjau tidak tersedia
      </h2>
      <p className="mt-1 max-w-sm text-xs text-muted-foreground">
        Jenis berkas {DRIVE_KIND_LABELS[kind]} belum dapat ditampilkan di
        peramban. Unduh berkas untuk membukanya di aplikasi yang sesuai.
      </p>
      <Button type="button" variant="outline" size="sm" className="mt-3" onClick={onDownload}>
        <Download aria-hidden="true" />
        Unduh berkas
      </Button>
    </div>
  );
}
