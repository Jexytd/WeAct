"use client";

import {
  Download,
  FolderInput,
  MoreHorizontal,
  Trash2,
} from "lucide-react";
import { InitialAvatar } from "@/components/weact/initial-avatar";
import { DocumentIcon } from "@/components/weact/documents/document-icon";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { formatRelative } from "@/lib/format";
import {
  canManageDocument,
  documentKind,
  type DocumentListItem,
} from "@/lib/documents";
import type { AppRole } from "@/lib/roles";
import { formatFileSize } from "@/lib/task-comment-text";
import { cn } from "@/lib/utils";

export type DocumentActions = {
  role: AppRole;
  profileId: string;
  onOpen: (id: string) => void;
  onDownload: (item: DocumentListItem) => void;
  onMove: (item: DocumentListItem) => void;
  onDelete: (item: DocumentListItem) => void;
};

function versionLabel(item: DocumentListItem) {
  return item.version_number ? `v${item.version_number}` : "—";
}

function sizeLabel(item: DocumentListItem) {
  return item.size === null ? "—" : formatFileSize(item.size);
}

function ItemMenu({
  item,
  actions,
  className,
}: {
  item: DocumentListItem;
  actions: DocumentActions;
  className?: string;
}) {
  const canManage = canManageDocument(
    actions.role,
    actions.profileId,
    item.created_by,
  );

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          className={cn("size-8 text-muted-foreground", className)}
          aria-label={`Aksi untuk dokumen ${item.title}`}
          onClick={(event) => event.stopPropagation()}
        >
          <MoreHorizontal className="size-4" aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className="w-48"
        onClick={(event) => event.stopPropagation()}
      >
        <DropdownMenuItem onSelect={() => actions.onDownload(item)}>
          <Download aria-hidden="true" />
          Unduh
        </DropdownMenuItem>
        {canManage ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => actions.onMove(item)}>
              <FolderInput aria-hidden="true" />
              Pindahkan
            </DropdownMenuItem>
            <DropdownMenuItem
              variant="destructive"
              onSelect={() => actions.onDelete(item)}
            >
              <Trash2 aria-hidden="true" />
              Hapus
            </DropdownMenuItem>
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function Uploader({ item }: { item: DocumentListItem }) {
  if (!item.uploader_name) {
    return <span className="text-xs text-muted-foreground">—</span>;
  }

  return (
    <span className="flex min-w-0 items-center gap-2">
      <InitialAvatar
        name={item.uploader_name}
        className="size-6 rounded-md text-[10px]"
      />
      <span className="truncate text-xs text-muted-foreground">
        {item.uploader_name}
      </span>
    </span>
  );
}

export function DocumentTable({
  documents,
  actions,
}: {
  documents: DocumentListItem[];
  actions: DocumentActions;
}) {
  return (
    <div className="overflow-hidden rounded-lg border border-border bg-card">
      <table className="w-full table-fixed border-collapse">
        <caption className="sr-only">Daftar dokumen pada folder ini</caption>
        <thead className="border-b border-border">
          <tr className="text-left text-[11px] text-muted-foreground">
            <th className="py-2 pl-4 pr-3 font-medium">Nama</th>
            <th className="w-16 py-2 pr-3 font-medium">Versi</th>
            <th className="w-40 py-2 pr-3 font-medium">Pengunggah</th>
            <th className="w-32 py-2 pr-3 font-medium">Diperbarui</th>
            <th className="w-20 py-2 pr-3 text-right font-medium">Ukuran</th>
            <th className="w-12 py-2 pr-2">
              <span className="sr-only">Aksi</span>
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border/70">
          {documents.map((item) => (
            <tr
              key={item.id}
              className="group h-[52px] cursor-pointer hover:bg-muted"
              onClick={() => actions.onOpen(item.id)}
            >
              <td className="min-w-0 py-0 pl-4 pr-3">
                <div className="flex min-w-0 items-center gap-3">
                  <DocumentIcon
                    mimeType={item.mime_type}
                    className="size-5"
                  />
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium text-foreground">
                      {item.title}
                    </span>
                    <span className="block truncate text-[11px] text-muted-foreground md:hidden">
                      {item.file_name}
                    </span>
                  </span>
                </div>
              </td>
              <td className="py-0 pr-3 text-xs text-muted-foreground tnum">
                {versionLabel(item)}
              </td>
              <td className="hidden min-w-0 py-0 pr-3 md:table-cell">
                <Uploader item={item} />
              </td>
              <td
                className="hidden py-0 pr-3 text-xs text-muted-foreground md:table-cell"
                title={item.updated_at}
                suppressHydrationWarning
              >
                {formatRelative(item.updated_at)}
              </td>
              <td className="hidden py-0 pr-3 text-right text-xs text-muted-foreground tnum md:table-cell">
                {sizeLabel(item)}
              </td>
              <td className="py-0 pr-2 text-right">
                <ItemMenu item={item} actions={actions} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function DocumentCards({
  documents,
  actions,
}: {
  documents: DocumentListItem[];
  actions: DocumentActions;
}) {
  return (
    <div className="grid gap-3 [grid-template-columns:repeat(auto-fill,minmax(min(100%,200px),1fr))]">
      {documents.map((item) => {
        const kind = documentKind(item.mime_type);

        return (
          <article
            key={item.id}
            className="group relative cursor-pointer overflow-hidden rounded-lg border border-border bg-card transition-colors hover:border-foreground/20"
            onClick={() => actions.onOpen(item.id)}
          >
            <div className="relative aspect-[4/3] w-full overflow-hidden bg-muted">
              {item.preview_url && kind === "image" ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={item.preview_url}
                  alt={`Pratinjau ${item.title}`}
                  className="h-full w-full object-cover"
                />
              ) : item.preview_url && kind === "pdf" ? (
                <object
                  data={`${item.preview_url}#page=1&view=FitH&toolbar=0&navpanes=0`}
                  type="application/pdf"
                  aria-label={`Pratinjau ${item.title}`}
                  className="pointer-events-none h-full w-full"
                >
                  <DocumentIcon
                    mimeType={item.mime_type}
                    className="size-8"
                  />
                </object>
              ) : (
                <div className="flex h-full items-center justify-center">
                  <DocumentIcon
                    mimeType={item.mime_type}
                    className="size-8"
                  />
                </div>
              )}

              <ItemMenu
                item={item}
                actions={actions}
                className="absolute top-2 right-2 bg-background/90 shadow-sm backdrop-blur-sm"
              />
            </div>

            <div className="p-3">
              <p className="line-clamp-2 text-sm leading-snug font-medium text-foreground">
                {item.title}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                {versionLabel(item)} ·{" "}
                <span suppressHydrationWarning>
                  {formatRelative(item.updated_at)}
                </span>
              </p>
            </div>
          </article>
        );
      })}
    </div>
  );
}

export function DocumentMobileCards({
  documents,
  actions,
}: {
  documents: DocumentListItem[];
  actions: DocumentActions;
}) {
  return (
    <ul className="divide-y divide-border/70 overflow-hidden rounded-lg border border-border bg-card">
      {documents.map((item) => (
        <li key={item.id} className="hover:bg-muted">
          <div className="flex items-start gap-3 px-3 py-3">
            <button
              type="button"
              className="flex min-w-0 flex-1 items-start gap-3 text-left"
              onClick={() => actions.onOpen(item.id)}
            >
              <DocumentIcon
                mimeType={item.mime_type}
                className="mt-0.5 size-5"
              />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium text-foreground">
                  {item.title}
                </span>
                <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                  {versionLabel(item)} · {sizeLabel(item)} ·{" "}
                  <span suppressHydrationWarning>
                    {formatRelative(item.updated_at)}
                  </span>
                </span>
                {item.uploader_name ? (
                  <span className="mt-1 block truncate text-xs text-muted-foreground">
                    {item.uploader_name}
                  </span>
                ) : null}
              </span>
            </button>
            <ItemMenu item={item} actions={actions} className="-mt-1 -mr-1" />
          </div>
        </li>
      ))}
    </ul>
  );
}
