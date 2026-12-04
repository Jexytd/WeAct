"use client";

import {
  Fragment,
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
} from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ChevronRight,
  FolderOpen,
  LayoutGrid,
  List,
  Search,
  Upload,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/weact/empty-state";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  DocumentCards,
  DocumentMobileCards,
  DocumentTable,
  type DocumentActions,
} from "@/components/weact/documents/document-list";
import { DeleteDocumentDialog } from "@/components/weact/documents/delete-document-dialog";
import { DocumentDetailSheet } from "@/components/weact/documents/document-detail-sheet";
import { MoveDocumentDialog } from "@/components/weact/documents/move-document-dialog";
import { UploadDocumentDialog } from "@/components/weact/documents/upload-document-dialog";
import { getDownloadUrl } from "@/app/(_authenticated)/documents/actions";
import {
  DOCUMENT_KIND_LABELS,
  DOCUMENT_SORT_OPTIONS,
  filterAndSortDocuments,
  type DocumentCapabilities,
  type DocumentFolder,
  type DocumentKind,
  type DocumentListItem,
  type DocumentSort,
} from "@/lib/documents";
import type { AppRole } from "@/lib/roles";
import { cn } from "@/lib/utils";

type ViewMode = "list" | "grid";

export function FolderView({
  folder,
  unitName,
  breadcrumb,
  documents,
  siblingFolders,
  capabilities,
  profileId,
  profileRole,
}: {
  folder: DocumentFolder;
  unitName: string;
  breadcrumb: DocumentFolder[];
  documents: DocumentListItem[];
  siblingFolders: DocumentFolder[];
  capabilities: DocumentCapabilities;
  profileId: string;
  profileRole: AppRole;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const docParam = searchParams.get("doc");

  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [kind, setKind] = useState<DocumentKind | "all">("all");
  const [uploaderId, setUploaderId] = useState<string>("all");
  const [sort, setSort] = useState<DocumentSort>("recent");
  const [view, setView] = useState<ViewMode>("list");

  const [detailId, setDetailId] = useState<string | null>(docParam);
  const [moveTarget, setMoveTarget] = useState<DocumentListItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DocumentListItem | null>(
    null,
  );

  const [uploadOpen, setUploadOpen] = useState(false);
  const [dropFiles, setDropFiles] = useState<File[]>([]);
  const [dragging, setDragging] = useState(false);
  const dragDepth = useRef(0);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search), 300);
    return () => clearTimeout(timer);
  }, [search]);

  const uploaders = useMemo(() => {
    const map = new Map<string, string>();

    for (const item of documents) {
      if (item.uploaded_by && item.uploader_name) {
        map.set(item.uploaded_by, item.uploader_name);
      }
    }

    return [...map.entries()]
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name, "id"));
  }, [documents]);

  const filtered = useMemo(
    () =>
      filterAndSortDocuments(documents, {
        search: debouncedSearch,
        kind: kind === "all" ? null : kind,
        uploaderId: uploaderId === "all" ? null : uploaderId,
        sort,
      }),
    [documents, debouncedSearch, kind, uploaderId, sort],
  );

  const hasFilters =
    search.trim().length > 0 || kind !== "all" || uploaderId !== "all";

  function resetFilters() {
    setSearch("");
    setDebouncedSearch("");
    setKind("all");
    setUploaderId("all");
  }

  function openDetail(id: string) {
    setDetailId(id);
  }

  function closeDetail(open: boolean) {
    if (open) return;

    setDetailId(null);

    if (docParam) {
      router.replace(`/documents/${folder.id}`, { scroll: false });
    }
  }

  async function downloadItem(item: DocumentListItem) {
    const result = await getDownloadUrl(item.id, null);

    if (!result.ok) {
      toast.error(result.error);
      return;
    }

    const anchor = document.createElement("a");
    anchor.href = result.url;
    anchor.rel = "noopener";
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  }

  const actions: DocumentActions = {
    role: profileRole,
    profileId,
    onOpen: openDetail,
    onDownload: (item) => void downloadItem(item),
    onMove: setMoveTarget,
    onDelete: setDeleteTarget,
  };

  function handleDragEnter(event: DragEvent<HTMLDivElement>) {
    if (!capabilities.canUpload) return;
    if (!event.dataTransfer.types.includes("Files")) return;

    event.preventDefault();
    dragDepth.current += 1;
    setDragging(true);
  }

  function handleDragOver(event: DragEvent<HTMLDivElement>) {
    if (!capabilities.canUpload) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
  }

  function handleDragLeave(event: DragEvent<HTMLDivElement>) {
    if (!capabilities.canUpload) return;
    event.preventDefault();
    dragDepth.current = Math.max(0, dragDepth.current - 1);
    if (dragDepth.current === 0) setDragging(false);
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    if (!capabilities.canUpload) return;

    event.preventDefault();
    dragDepth.current = 0;
    setDragging(false);

    const files = Array.from(event.dataTransfer.files);
    if (files.length === 0) return;

    setDropFiles(files);
    setUploadOpen(true);
  }

  const viewToggle = (
    <div className="flex shrink-0 items-center rounded-md border border-border">
      <button
        type="button"
        aria-label="Tampilan daftar"
        aria-pressed={view === "list"}
        onClick={() => setView("list")}
        className={cn(
          "flex size-9 items-center justify-center rounded-l-md transition-colors",
          view === "list"
            ? "bg-secondary text-foreground"
            : "text-muted-foreground hover:bg-muted hover:text-foreground",
        )}
      >
        <List className="size-4" aria-hidden="true" />
      </button>
      <button
        type="button"
        aria-label="Tampilan kisi"
        aria-pressed={view === "grid"}
        onClick={() => setView("grid")}
        className={cn(
          "flex size-9 items-center justify-center rounded-r-md border-l border-border transition-colors",
          view === "grid"
            ? "bg-secondary text-foreground"
            : "text-muted-foreground hover:bg-muted hover:text-foreground",
        )}
      >
        <LayoutGrid className="size-4" aria-hidden="true" />
      </button>
    </div>
  );

  return (
    <div
      className="relative"
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      <nav
        aria-label="Breadcrumb"
        className="flex flex-wrap items-center gap-x-1 gap-y-0.5 text-xs text-muted-foreground"
      >
        <span className="truncate">{unitName}</span>
        {breadcrumb.map((item, index) => {
          const last = index === breadcrumb.length - 1;

          return (
            <Fragment key={item.id}>
              <ChevronRight className="size-3.5 shrink-0" aria-hidden="true" />
              {last ? (
                <span className="truncate text-foreground" aria-current="page">
                  {item.name}
                </span>
              ) : (
                <Link
                  href={`/documents/${item.id}`}
                  className="truncate hover:text-foreground"
                >
                  {item.name}
                </Link>
              )}
            </Fragment>
          );
        })}
      </nav>

      <div className="mt-2 flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-[1.5rem] leading-tight font-semibold text-foreground">
            {folder.name}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {documents.length} dokumen
          </p>
        </div>
        {capabilities.canUpload ? (
          <Button
            type="button"
            onClick={() => {
              setDropFiles([]);
              setUploadOpen(true);
            }}
          >
            <Upload className="size-4" aria-hidden="true" />
            Unggah dokumen
          </Button>
        ) : null}
      </div>

      <div className="mt-5 flex flex-col gap-2 lg:flex-row lg:flex-wrap lg:items-center">
        <div className="relative min-w-0 lg:min-w-48 lg:max-w-xs lg:flex-1">
          <Search
            className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Cari nama dokumen"
            aria-label="Cari dokumen"
            className="h-9 pl-8"
          />
        </div>

        <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
          <Select
            value={kind}
            onValueChange={(value) => setKind(value as DocumentKind | "all")}
          >
            <SelectTrigger className="h-9 w-full sm:w-[9.5rem]" aria-label="Jenis berkas">
              <SelectValue>
                {kind === "all" ? "Semua jenis" : DOCUMENT_KIND_LABELS[kind]}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Semua jenis</SelectItem>
              {(
                Object.entries(DOCUMENT_KIND_LABELS) as [
                  DocumentKind,
                  string,
                ][]
              ).map(([value, label]) => (
                <SelectItem key={value} value={value}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select value={uploaderId} onValueChange={setUploaderId}>
            <SelectTrigger className="h-9 w-full sm:w-[11rem]" aria-label="Pengunggah">
              <SelectValue>
                {uploaderId === "all"
                  ? "Semua pengunggah"
                  : (uploaders.find((item) => item.id === uploaderId)?.name ??
                    "Semua pengunggah")}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Semua pengunggah</SelectItem>
              {uploaders.map((uploader) => (
                <SelectItem key={uploader.id} value={uploader.id}>
                  {uploader.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select
            value={sort}
            onValueChange={(value) => setSort(value as DocumentSort)}
          >
            <SelectTrigger className="h-9 w-full sm:w-[9rem]" aria-label="Urutkan">
              <SelectValue>
                {DOCUMENT_SORT_OPTIONS.find((option) => option.value === sort)
                  ?.label ?? "Terbaru"}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              {DOCUMENT_SORT_OPTIONS.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <div className="flex justify-end sm:ml-auto">{viewToggle}</div>
        </div>
      </div>

      <div className="mt-4">
        {documents.length === 0 ? (
          <EmptyState
            icon={<FolderOpen className="size-8" aria-hidden="true" />}
            title="Folder ini masih kosong"
            description="Unggah dokumen pertama untuk folder ini."
            action={
              capabilities.canUpload ? (
                <Button
                  type="button"
                  onClick={() => {
                    setDropFiles([]);
                    setUploadOpen(true);
                  }}
                >
                  <Upload className="size-4" aria-hidden="true" />
                  Unggah dokumen
                </Button>
              ) : null
            }
          />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={<Search className="size-8" aria-hidden="true" />}
            title={
              debouncedSearch.trim()
                ? `Tidak ada dokumen yang cocok dengan '${debouncedSearch.trim()}'`
                : "Tidak ada dokumen yang cocok dengan filter"
            }
            description="Ubah kata kunci atau hapus filter yang aktif."
            action={
              <Button type="button" variant="outline" onClick={resetFilters}>
                Hapus filter
              </Button>
            }
          />
        ) : view === "grid" ? (
          <DocumentCards documents={filtered} actions={actions} />
        ) : (
          <>
            <div className="hidden md:block">
              <DocumentTable documents={filtered} actions={actions} />
            </div>
            <div className="md:hidden">
              <DocumentMobileCards documents={filtered} actions={actions} />
            </div>
          </>
        )}
      </div>

      {hasFilters && filtered.length > 0 ? (
        <p className="mt-2 text-xs text-muted-foreground">
          Menampilkan {filtered.length} dari {documents.length} dokumen.
        </p>
      ) : null}

      {dragging && capabilities.canUpload ? (
        <div className="pointer-events-none fixed inset-4 z-40 flex items-center justify-center rounded-xl border-2 border-dashed border-primary bg-background/85 p-6 backdrop-blur-sm">
          <div className="text-center">
            <Upload
              className="mx-auto size-5 text-primary"
              aria-hidden="true"
            />
            <p className="mt-2 text-base font-semibold text-foreground">
              Lepaskan untuk mengunggah ke {folder.name}
            </p>
          </div>
        </div>
      ) : null}

      {uploadOpen ? (
        <UploadDocumentDialog
          open
          onOpenChange={(open) => {
            setUploadOpen(open);
            if (!open) setDropFiles([]);
          }}
          folderId={folder.id}
          folderName={folder.name}
          documents={documents}
          initialFiles={dropFiles}
          onUploaded={() => router.refresh()}
        />
      ) : null}

      {moveTarget ? (
        <MoveDocumentDialog
          open
          onOpenChange={(open) => {
            if (!open) setMoveTarget(null);
          }}
          document={moveTarget}
          folders={siblingFolders}
          onMoved={() => router.refresh()}
        />
      ) : null}

      {deleteTarget ? (
        <DeleteDocumentDialog
          open
          onOpenChange={(open) => {
            if (!open) setDeleteTarget(null);
          }}
          document={deleteTarget}
          onDeleted={() => {
            setDeleteTarget(null);
            router.refresh();
          }}
        />
      ) : null}

      <DocumentDetailSheet
        open={detailId !== null}
        onOpenChange={closeDetail}
        documentId={detailId}
        folderId={folder.id}
        profileId={profileId}
        role={profileRole}
        onChanged={() => router.refresh()}
      />
    </div>
  );
}
