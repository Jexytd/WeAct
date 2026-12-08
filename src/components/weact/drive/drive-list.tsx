"use client";

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type DragEvent,
  type ReactNode,
  type RefObject,
} from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Check,
  Copy,
  Download,
  FolderInput,
  FolderOpen,
  LayoutGrid,
  Link2,
  List,
  MoreHorizontal,
  Pencil,
  Share2,
  Star,
  StarOff,
  Trash2,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { EmptyState } from "@/components/weact/empty-state";
import { InitialAvatar } from "@/components/weact/initial-avatar";
import { DriveFileIcon, driveKindIcon } from "@/components/weact/drive/drive-icons";
import {
  DRIVE_EMPTY_DESCRIPTION,
  DRIVE_EMPTY_TITLE,
  canEditDrive,
  driveCapabilities,
  driveFileHref,
  driveFileKind,
  driveFolderHref,
  formatDriveSize,
  type DriveFileRow,
  type DriveFolderRow,
  type DriveListEntry,
} from "@/lib/drive";
import { formatRelative } from "@/lib/format";
import { cn } from "@/lib/utils";

export type DriveListEntryActions = {
  profileId: string;
  onDownload: (file: DriveFileRow) => void;
  onRename: (entry: DriveListEntry) => void;
  onMove: (entry: DriveListEntry) => void;
  onShare: (entry: DriveListEntry) => void;
  onStar: (entry: DriveListEntry, starred: boolean) => void;
  onDelete: (entry: DriveListEntry) => void;
  onCopy?: (file: DriveFileRow) => void;
  onMoveSelection?: (ids: string[]) => void;
  onDeleteSelection?: (ids: string[]) => void;
  onMoveToFolder?: (targetId: string, ids: string[]) => void;
};

const VIEW_KEY = "weact-drive-view";
const VIEW_EVENT = "weact-drive-view-change";
const INTERNAL_DRAG = "application/x-weact-drive-items";
const MAX_LIST_ROWS = 200;

function subscribeView(onChange: () => void) {
  if (typeof window === "undefined") return () => {};

  window.addEventListener("storage", onChange);
  window.addEventListener(VIEW_EVENT, onChange);

  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(VIEW_EVENT, onChange);
  };
}

function readStoredView(): "list" | "grid" {
  try {
    const stored = window.localStorage.getItem(VIEW_KEY);
    if (stored === "list" || stored === "grid") return stored;
  } catch {
    // localStorage may be unavailable; the default is fine.
  }

  return "list";
}

function entryId(entry: DriveListEntry) {
  return entry.type === "folder" ? entry.folder.id : entry.file.id;
}

function entryName(entry: DriveListEntry) {
  return entry.type === "folder" ? entry.folder.name : entry.file.name;
}

function entryRole(entry: DriveListEntry) {
  return entry.type === "folder" ? entry.folder.role : entry.file.role;
}

function entryUpdated(entry: DriveListEntry) {
  return entry.type === "folder" ? entry.folder.updated_at : entry.file.updated_at;
}

function canRenameEntry(entry: DriveListEntry, profileId: string) {
  if (entry.type === "folder") {
    if (entry.folder.parent_id === null) return false;
    return (
      canEditDrive(entry.folder.role) ||
      (entry.folder.role === "contributor" &&
        entry.folder.created_by === profileId)
    );
  }

  return (
    canEditDrive(entry.file.role) ||
    (entry.file.role === "contributor" && entry.file.owner_id === profileId)
  );
}

function canMoveEntry(entry: DriveListEntry, profileId: string) {
  if (entry.type === "folder") {
    return entry.folder.parent_id !== null && canEditDrive(entry.folder.role);
  }

  return (
    canEditDrive(entry.file.role) ||
    (entry.file.role === "contributor" && entry.file.owner_id === profileId)
  );
}

function canDeleteEntry(entry: DriveListEntry, profileId: string) {
  if (entry.type === "folder") {
    return (
      entry.folder.parent_id !== null &&
      (canEditDrive(entry.folder.role) ||
        (entry.folder.role === "contributor" &&
          entry.folder.created_by === profileId))
    );
  }

  return (
    canEditDrive(entry.file.role) ||
    (entry.file.role === "contributor" && entry.file.owner_id === profileId)
  );
}

function OwnerCell({ name }: { name: string }) {
  return (
    <span className="flex min-w-0 items-center gap-2">
      <InitialAvatar name={name} className="size-6 rounded-md text-[10px]" />
      <span className="truncate text-xs text-muted-foreground">{name}</span>
    </span>
  );
}

function EntryBadges({
  shared,
  taskCount,
  className,
}: {
  shared: boolean;
  taskCount: number;
  className?: string;
}) {
  if (!shared && taskCount === 0) return null;

  return (
    <span className={cn("flex flex-wrap items-center gap-2", className)}>
      {shared ? (
        <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
          <Users className="size-3.5" aria-hidden="true" />
          Dibagikan
        </span>
      ) : null}
      {taskCount > 0 ? (
        <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
          <Link2 className="size-3.5" aria-hidden="true" />
          Dipakai di {taskCount} tugas
        </span>
      ) : null}
    </span>
  );
}

function SelectionCheckbox({
  checked,
  onToggle,
  onRange,
  label,
}: {
  checked: boolean;
  onToggle: () => void;
  onRange: () => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={label}
      onClick={(event) => {
        event.stopPropagation();
        if (event.shiftKey) onRange();
        else onToggle();
      }}
      className={cn(
        "flex size-4 shrink-0 items-center justify-center rounded border transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
        checked
          ? "border-primary bg-primary text-primary-foreground"
          : "border-border bg-background hover:border-foreground/40",
      )}
    >
      {checked ? <Check className="size-3" aria-hidden="true" /> : null}
    </button>
  );
}

function EntryMenu({
  entry,
  actions,
  onOpen,
}: {
  entry: DriveListEntry;
  actions: DriveListEntryActions;
  onOpen: () => void;
}) {
  const profileId = actions.profileId;
  const role = entryRole(entry);
  const capabilities = driveCapabilities(role);
  const name = entryName(entry);
  const starred = entry.type === "folder" ? entry.folder.starred : entry.file.starred;
  const canRename = canRenameEntry(entry, profileId);
  const canMove = canMoveEntry(entry, profileId);
  const canDelete = canDeleteEntry(entry, profileId);
  const canShare = capabilities.canShare;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          className="size-8 text-muted-foreground"
          aria-label={`Aksi untuk ${name}`}
          onClick={(event) => event.stopPropagation()}
        >
          <MoreHorizontal className="size-4" aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className="w-52"
        onClick={(event) => event.stopPropagation()}
      >
        <DropdownMenuItem onSelect={onOpen}>
          <FolderOpen aria-hidden="true" />
          {entry.type === "folder" ? "Buka folder" : "Lihat berkas"}
        </DropdownMenuItem>
        {entry.type === "file" ? (
          <>
            <DropdownMenuItem onSelect={() => actions.onDownload(entry.file)}>
              <Download aria-hidden="true" />
              Unduh
            </DropdownMenuItem>
            {actions.onCopy ? (
              <DropdownMenuItem onSelect={() => actions.onCopy?.(entry.file)}>
                <Copy aria-hidden="true" />
                Salin ke…
              </DropdownMenuItem>
            ) : null}
          </>
        ) : null}
        <DropdownMenuItem onSelect={() => actions.onStar(entry, !starred)}>
          {starred ? (
            <StarOff aria-hidden="true" />
          ) : (
            <Star aria-hidden="true" />
          )}
          {starred ? "Batalkan bintang" : "Beri bintang"}
        </DropdownMenuItem>
        {canRename || canMove || canShare || canDelete ? (
          <DropdownMenuSeparator />
        ) : null}
        {canRename ? (
          <DropdownMenuItem onSelect={() => actions.onRename(entry)}>
            <Pencil aria-hidden="true" />
            Ganti nama
          </DropdownMenuItem>
        ) : null}
        {canMove ? (
          <DropdownMenuItem onSelect={() => actions.onMove(entry)}>
            <FolderInput aria-hidden="true" />
            Pindahkan
          </DropdownMenuItem>
        ) : null}
        {canShare ? (
          <DropdownMenuItem onSelect={() => actions.onShare(entry)}>
            <Share2 aria-hidden="true" />
            Bagikan
          </DropdownMenuItem>
        ) : null}
        {canDelete ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              variant="destructive"
              onSelect={() => actions.onDelete(entry)}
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

function useVirtualWindow(
  containerRef: RefObject<HTMLDivElement | null>,
  count: number,
  rowHeight: number,
  enabled: boolean,
) {
  const [scrollTop, setScrollTop] = useState(0);
  const [viewport, setViewport] = useState(640);

  useEffect(() => {
    const element = containerRef.current;
    if (!element) return;

    const update = () => setViewport(element.clientHeight || 640);
    update();

    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, [containerRef, enabled]);

  const start = enabled
    ? Math.max(0, Math.floor(scrollTop / rowHeight) - 6)
    : 0;
  const end = enabled
    ? Math.min(count, Math.ceil((scrollTop + viewport) / rowHeight) + 6)
    : count;

  return {
    start,
    end,
    onScroll: (event: React.UIEvent<HTMLDivElement>) => {
      setScrollTop(event.currentTarget.scrollTop);
    },
  };
}

export function DriveList({
  entries,
  actions,
  emptyAction,
  defaultView = "list",
  showViewToggle = true,
  ariaLabel = "Daftar berkas dan folder",
}: {
  entries: DriveListEntry[];
  actions: DriveListEntryActions;
  emptyAction?: ReactNode;
  defaultView?: "list" | "grid";
  showViewToggle?: boolean;
  ariaLabel?: string;
}) {
  const router = useRouter();
  const storedView = useSyncExternalStore(
    subscribeView,
    readStoredView,
    () => defaultView,
  );
  const [viewOverride, setViewOverride] = useState<"list" | "grid" | null>(
    null,
  );
  const view = viewOverride ?? storedView;
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [lastIndex, setLastIndex] = useState<number | null>(null);
  const [dropTargetId, setDropTargetId] = useState<string | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);

  function changeView(next: "list" | "grid") {
    setViewOverride(next);
    try {
      window.localStorage.setItem(VIEW_KEY, next);
      window.dispatchEvent(new Event(VIEW_EVENT));
    } catch {
      // Ignore storage failures.
    }
  }

  const ids = useMemo(() => entries.map(entryId), [entries]);
  const selectedIds = useMemo(
    () => ids.filter((id) => selected.has(id)),
    [ids, selected],
  );

  const selectedEntries = entries.filter((entry) =>
    selected.has(entryId(entry)),
  );
  const selectedFiles = selectedEntries
    .filter((entry): entry is Extract<DriveListEntry, { type: "file" }> =>
      entry.type === "file",
    )
    .map((entry) => entry.file);
  const canBulkMove =
    Boolean(actions.onMoveSelection) &&
    selectedEntries.length > 0 &&
    selectedEntries.every((entry) => canMoveEntry(entry, actions.profileId));
  const canBulkDelete =
    Boolean(actions.onDeleteSelection) &&
    selectedEntries.length > 0 &&
    selectedEntries.every((entry) => canDeleteEntry(entry, actions.profileId));

  function toggle(id: string, index: number) {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
    setLastIndex(index);
  }

  function selectRange(index: number) {
    const anchor = lastIndex ?? index;
    const from = Math.min(anchor, index);
    const to = Math.max(anchor, index);
    setSelected((current) => {
      const next = new Set(current);
      for (let cursor = from; cursor <= to; cursor += 1) {
        next.add(ids[cursor]);
      }
      return next;
    });
    setLastIndex(index);
  }

  function toggleAll() {
    setSelected(allSelected ? new Set() : new Set(ids));
  }

  function openEntry(entry: DriveListEntry) {
    router.push(
      entry.type === "folder"
        ? driveFolderHref(entry.folder.id)
        : driveFileHref(entry.file.id),
    );
  }

  function dragPayload(event: DragEvent, entry: DriveListEntry) {
    const isSelected = selected.has(entryId(entry));
    const dragIds =
      isSelected && selectedEntries.every((item) =>
        canMoveEntry(item, actions.profileId),
      )
        ? selectedEntries.map(entryId)
        : [entryId(entry)];

    if (!dragIds.every((id) => {
      const item = entries.find((entry) => entryId(entry) === id);
      return item ? canMoveEntry(item, actions.profileId) : false;
    })) {
      event.preventDefault();
      return;
    }

    event.dataTransfer.setData(INTERNAL_DRAG, JSON.stringify(dragIds));
    event.dataTransfer.setData("text/plain", entryName(entry));
    event.dataTransfer.effectAllowed = "move";
  }

  function handleFolderDragOver(
    event: DragEvent,
    folder: DriveFolderRow,
  ) {
    if (!actions.onMoveToFolder) return;
    if (!event.dataTransfer.types.includes(INTERNAL_DRAG)) return;

    event.preventDefault();
    event.stopPropagation();
    event.dataTransfer.dropEffect = "move";
    setDropTargetId(folder.id);
  }

  function handleFolderDrop(event: DragEvent, folder: DriveFolderRow) {
    if (!actions.onMoveToFolder) return;
    const raw = event.dataTransfer.getData(INTERNAL_DRAG);
    if (!raw) return;

    event.preventDefault();
    event.stopPropagation();
    setDropTargetId(null);

    let dragged: string[] = [];
    try {
      const parsed = JSON.parse(raw) as unknown;
      if (Array.isArray(parsed)) {
        dragged = parsed.filter((value): value is string => typeof value === "string");
      }
    } catch {
      return;
    }

    const filtered = dragged.filter((id) => id !== folder.id);
    if (filtered.length === 0) return;
    actions.onMoveToFolder(folder.id, filtered);
  }

  const allSelected =
    ids.length > 0 && selectedIds.length === ids.length;
  const someSelected = selectedIds.length > 0 && !allSelected;

  function renderSelectionBar() {
    if (selectedEntries.length === 0) return null;

    return (
      <div
        className="mb-3 flex flex-wrap items-center gap-2 rounded-lg border border-border bg-muted/60 px-3 py-2"
        role="status"
        aria-live="polite"
      >
        <p className="text-xs font-medium text-foreground">
          {selectedEntries.length} item dipilih
        </p>
        <div className="ml-auto flex flex-wrap items-center gap-1.5">
          {selectedFiles.length > 0 ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8"
              onClick={() => {
                for (const file of selectedFiles) actions.onDownload(file);
              }}
            >
              <Download className="size-4" aria-hidden="true" />
              Unduh
            </Button>
          ) : null}
          {canBulkMove ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8"
              disabled={bulkBusy}
              onClick={() => {
                actions.onMoveSelection?.(selectedEntries.map(entryId));
              }}
            >
              <FolderInput className="size-4" aria-hidden="true" />
              Pindahkan
            </Button>
          ) : null}
          {canBulkDelete ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 text-destructive"
              disabled={bulkBusy}
              onClick={() => {
                setBulkBusy(true);
                actions.onDeleteSelection?.(selectedEntries.map(entryId));
                setBulkBusy(false);
              }}
            >
              <Trash2 className="size-4" aria-hidden="true" />
              Hapus
            </Button>
          ) : null}
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-8"
            onClick={() => setSelected(new Set())}
          >
            Bersihkan
          </Button>
        </div>
      </div>
    );
  }

  const headerCheckbox = (
    <button
      type="button"
      role="checkbox"
      aria-checked={allSelected ? true : someSelected ? "mixed" : false}
      aria-label={allSelected ? "Batalkan pilih semua" : "Pilih semua item"}
      onClick={toggleAll}
      className={cn(
        "flex size-4 shrink-0 items-center justify-center rounded border transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
        allSelected || someSelected
          ? "border-primary bg-primary text-primary-foreground"
          : "border-border bg-background hover:border-foreground/40",
      )}
    >
      {allSelected ? (
        <Check className="size-3" aria-hidden="true" />
      ) : someSelected ? (
        <span className="h-0.5 w-2 rounded-full bg-current" aria-hidden="true" />
      ) : null}
    </button>
  );

  const viewToggle = showViewToggle ? (
    <div className="flex shrink-0 items-center rounded-md border border-border">
      <button
        type="button"
        aria-label="Tampilan daftar"
        aria-pressed={view === "list"}
        onClick={() => changeView("list")}
        className={cn(
          "flex size-8 items-center justify-center rounded-l-md transition-colors",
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
        onClick={() => changeView("grid")}
        className={cn(
          "flex size-8 items-center justify-center rounded-r-md border-l border-border transition-colors",
          view === "grid"
            ? "bg-secondary text-foreground"
            : "text-muted-foreground hover:bg-muted hover:text-foreground",
        )}
      >
        <LayoutGrid className="size-4" aria-hidden="true" />
      </button>
    </div>
  ) : null;

  if (entries.length === 0) {
    return (
      <EmptyState
        icon={<FolderOpen className="size-8" aria-hidden="true" />}
        title={DRIVE_EMPTY_TITLE}
        description={DRIVE_EMPTY_DESCRIPTION}
        action={emptyAction}
      />
    );
  }

  return (
    <div>
      <div className="mb-2 flex items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">
          {entries.length} item
        </p>
        {viewToggle}
      </div>

      {renderSelectionBar()}

      {view === "grid" ? (
        <DriveGrid
          entries={entries}
          actions={actions}
          selected={selected}
          onToggle={toggle}
          onRange={selectRange}
          onOpen={openEntry}
        />
      ) : (
        <>
          <div className="hidden md:block">
            <DriveTable
              entries={entries}
              actions={actions}
              selected={selected}
              onToggle={toggle}
              onRange={selectRange}
              onOpen={openEntry}
              headerCheckbox={headerCheckbox}
              dropTargetId={dropTargetId}
              onDragStart={dragPayload}
              onDragOverFolder={handleFolderDragOver}
              onDropFolder={handleFolderDrop}
              onDragEnd={() => setDropTargetId(null)}
              ariaLabel={ariaLabel}
            />
          </div>
          <ul className="space-y-1.5 md:hidden" aria-label={ariaLabel}>
            {entries.map((entry, index) => {
              const id = entryId(entry);
              const name = entryName(entry);
              const shared =
                entry.type === "folder"
                  ? entry.folder.shared
                  : entry.file.shared;
              const taskCount =
                entry.type === "file" ? entry.file.task_count : 0;
              const isFolder = entry.type === "folder";
              const folder = isFolder ? entry.folder : null;

              return (
                <li
                  key={id}
                  className={cn(
                    "rounded-lg border border-border bg-card px-3 py-2.5",
                    selected.has(id) && "border-primary/50 bg-secondary/40",
                    folder && dropTargetId === folder.id && "ring-2 ring-primary",
                  )}
                  onDragOver={
                    folder
                      ? (event) => handleFolderDragOver(event, folder)
                      : undefined
                  }
                  onDragLeave={() => setDropTargetId(null)}
                  onDrop={
                    folder
                      ? (event) => handleFolderDrop(event, folder)
                      : undefined
                  }
                >
                  <div className="flex items-start gap-2.5">
                    <SelectionCheckbox
                      checked={selected.has(id)}
                      label={`Pilih ${name}`}
                      onToggle={() => toggle(id, index)}
                      onRange={() => selectRange(index)}
                    />
                    <Link
                      href={
                        isFolder
                          ? driveFolderHref(entry.folder.id)
                          : driveFileHref(entry.file.id)
                      }
                      className="min-w-0 flex-1"
                    >
                      <span className="flex min-w-0 items-start gap-2.5">
                        {isFolder ? (
                          <FolderOpen
                            className="mt-0.5 size-5 shrink-0 text-muted-foreground"
                            aria-hidden="true"
                          />
                        ) : (
                          <DriveFileIcon
                            mimeType={entry.file.mime_type}
                            className="mt-0.5"
                          />
                        )}
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-medium text-foreground">
                            {name}
                          </span>
                          <span
                            className="mt-0.5 block truncate text-[11px] text-muted-foreground"
                            suppressHydrationWarning
                          >
                            {entry.type === "folder"
                              ? entry.folder.owner_name
                              : entry.file.owner_name}
                            {" · "}
                            {formatRelative(entryUpdated(entry))}
                          </span>
                          <EntryBadges
                            shared={shared}
                            taskCount={taskCount}
                            className="mt-1"
                          />
                        </span>
                      </span>
                    </Link>
                    <EntryMenu entry={entry} actions={actions} onOpen={() => openEntry(entry)} />
                  </div>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </div>
  );
}

function DriveTable({
  entries,
  actions,
  selected,
  onToggle,
  onRange,
  onOpen,
  headerCheckbox,
  dropTargetId,
  onDragStart,
  onDragOverFolder,
  onDropFolder,
  onDragEnd,
  ariaLabel,
}: {
  entries: DriveListEntry[];
  actions: DriveListEntryActions;
  selected: Set<string>;
  onToggle: (id: string, index: number) => void;
  onRange: (index: number) => void;
  onOpen: (entry: DriveListEntry) => void;
  headerCheckbox: ReactNode;
  dropTargetId: string | null;
  onDragStart: (event: DragEvent, entry: DriveListEntry) => void;
  onDragOverFolder: (event: DragEvent, folder: DriveFolderRow) => void;
  onDropFolder: (event: DragEvent, folder: DriveFolderRow) => void;
  onDragEnd: () => void;
  ariaLabel: string;
}) {
  const virtual = entries.length > MAX_LIST_ROWS;
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const windowed = useVirtualWindow(scrollRef, entries.length, 52, virtual);
  const visible = entries.slice(windowed.start, windowed.end);

  return (
    <div
      ref={scrollRef}
      onScroll={windowed.onScroll}
      className={cn(
        "overflow-hidden rounded-lg border border-border bg-card",
        virtual && "max-h-[calc(100svh-17rem)] overflow-y-auto",
      )}
    >
      <table className="w-full table-fixed border-collapse" aria-label={ariaLabel}>
        <colgroup>
          <col className="w-10" />
          <col />
          <col className="w-[9.5rem]" />
          <col className="w-[8rem]" />
          <col className="w-[6.5rem]" />
          <col className="w-12" />
        </colgroup>
        <thead className="sticky top-0 z-10 border-b border-border bg-card">
          <tr className="text-left text-[11px] text-muted-foreground">
            <th scope="col" className="py-2 pl-4">
              <span className="flex items-center">{headerCheckbox}</span>
            </th>
            <th scope="col" className="py-2 pr-3 font-medium">
              Nama
            </th>
            <th scope="col" className="py-2 pr-3 font-medium">
              Pemilik
            </th>
            <th scope="col" className="py-2 pr-3 font-medium">
              Diubah
            </th>
            <th scope="col" className="py-2 pr-3 text-right font-medium">
              Ukuran
            </th>
            <th scope="col" className="py-2 pr-2">
              <span className="sr-only">Aksi</span>
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border/70">
          {virtual && windowed.start > 0 ? (
            <tr aria-hidden="true">
              <td colSpan={6} style={{ height: windowed.start * 52 }} />
            </tr>
          ) : null}
          {visible.map((entry, offset) => {
            const index = windowed.start + offset;
            const id = entryId(entry);
            const name = entryName(entry);
            const folder = entry.type === "folder" ? entry.folder : null;
            const file = entry.type === "file" ? entry.file : null;
            const shared = folder ? folder.shared : file!.shared;
            const taskCount = file ? file.task_count : 0;
            const owner = folder ? folder.owner_name : file!.owner_name;
            const size = file ? formatDriveSize(file.size) : "-";
            const canDrag = canMoveEntry(entry, actions.profileId);

            return (
              <tr
                key={id}
                className={cn(
                  "group h-[52px] cursor-pointer hover:bg-muted/70",
                  selected.has(id) && "bg-secondary/40",
                  folder && dropTargetId === folder.id && "bg-secondary",
                )}
                onClick={() => onOpen(entry)}
                onDragOver={
                  folder
                    ? (event) => onDragOverFolder(event, folder)
                    : undefined
                }
                onDragLeave={() => {
                  if (folder) return;
                }}
                onDrop={
                  folder ? (event) => onDropFolder(event, folder) : undefined
                }
                draggable={canDrag}
                onDragStart={
                  canDrag
                    ? (event) => onDragStart(event, entry)
                    : undefined
                }
                onDragEnd={onDragEnd}
              >
                <td className="py-0 pl-4">
                  <span
                    className="flex items-center"
                    onClick={(event) => event.stopPropagation()}
                  >
                    <SelectionCheckbox
                      checked={selected.has(id)}
                      label={`Pilih ${name}`}
                      onToggle={() => onToggle(id, index)}
                      onRange={() => onRange(index)}
                    />
                  </span>
                </td>
                <td className="min-w-0 py-0 pr-3">
                  <div className="flex min-w-0 items-center gap-3">
                    {folder ? (
                      <FolderOpen
                        className="size-5 shrink-0 text-muted-foreground"
                        aria-hidden="true"
                      />
                    ) : (
                      <DriveFileIcon mimeType={file!.mime_type} />
                    )}
                    <span className="min-w-0">
                      <Link
                        href={
                          folder
                            ? driveFolderHref(folder.id)
                            : driveFileHref(file!.id)
                        }
                        onClick={(event) => event.stopPropagation()}
                        className="block truncate text-sm font-medium text-foreground hover:underline"
                        title={name}
                      >
                        {name}
                      </Link>
                      <EntryBadges
                        shared={shared}
                        taskCount={taskCount}
                        className="mt-0.5"
                      />
                    </span>
                  </div>
                </td>
                <td className="min-w-0 py-0 pr-3">
                  <OwnerCell name={owner} />
                </td>
                <td
                  className="hidden py-0 pr-3 text-xs text-muted-foreground md:table-cell"
                  title={entryUpdated(entry)}
                  suppressHydrationWarning
                >
                  {formatRelative(entryUpdated(entry))}
                </td>
                <td className="hidden py-0 pr-3 text-right text-xs text-muted-foreground tnum md:table-cell">
                  {size}
                </td>
                <td className="py-0 pr-2 text-right">
                  <EntryMenu
                    entry={entry}
                    actions={actions}
                    onOpen={() => onOpen(entry)}
                  />
                </td>
              </tr>
            );
          })}
          {virtual && windowed.end < entries.length ? (
            <tr aria-hidden="true">
              <td
                colSpan={6}
                style={{ height: (entries.length - windowed.end) * 52 }}
              />
            </tr>
          ) : null}
        </tbody>
      </table>
    </div>
  );
}

function DriveGrid({
  entries,
  actions,
  selected,
  onToggle,
  onRange,
  onOpen,
}: {
  entries: DriveListEntry[];
  actions: DriveListEntryActions;
  selected: Set<string>;
  onToggle: (id: string, index: number) => void;
  onRange: (index: number) => void;
  onOpen: (entry: DriveListEntry) => void;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [columns, setColumns] = useState(3);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewport, setViewport] = useState(640);
  const virtual = entries.length > MAX_LIST_ROWS;
  const rowHeight = 158;

  useEffect(() => {
    const element = containerRef.current;
    if (!element) return;

    const update = () => {
      const width = element.clientWidth;
      const next = Math.max(1, Math.min(5, Math.floor(width / 236)));
      setColumns(next);
      setViewport(element.clientHeight || 640);
    };

    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const rows = Math.ceil(entries.length / columns);
  const start = virtual
    ? Math.max(0, Math.floor(scrollTop / rowHeight) - 3)
    : 0;
  const end = virtual
    ? Math.min(rows, Math.ceil((scrollTop + viewport) / rowHeight) + 3)
    : rows;
  const visible = entries.slice(start * columns, end * columns);

  return (
    <div
      ref={containerRef}
      onScroll={(event) => setScrollTop(event.currentTarget.scrollTop)}
      className={cn(
        "relative",
        virtual && "max-h-[calc(100svh-17rem)] overflow-y-auto",
      )}
      style={virtual ? { height: rows * rowHeight, minHeight: 320 } : undefined}
    >
      {visible.map((entry, offset) => {
        const absoluteIndex = start * columns + offset;
        const row = Math.floor(absoluteIndex / columns);
        const column = absoluteIndex % columns;
        const id = entryId(entry);
        const name = entryName(entry);
        const folder = entry.type === "folder" ? entry.folder : null;
        const file = entry.type === "file" ? entry.file : null;
        const shared = folder ? folder.shared : file!.shared;
        const taskCount = file ? file.task_count : 0;

        return (
          <div
            key={id}
            className="absolute p-1"
            style={{
              top: row * rowHeight,
              left: `${(column * 100) / columns}%`,
              width: `${100 / columns}%`,
              height: rowHeight,
            }}
          >
            <div
              className={cn(
                "flex h-full flex-col rounded-lg border border-border bg-card p-3 transition-colors hover:bg-muted/40",
                selected.has(id) && "border-primary/60 bg-secondary/40",
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <SelectionCheckbox
                  checked={selected.has(id)}
                  label={`Pilih ${name}`}
                  onToggle={() => onToggle(id, absoluteIndex)}
                  onRange={() => onRange(absoluteIndex)}
                />
                <EntryMenu entry={entry} actions={actions} onOpen={() => onOpen(entry)} />
              </div>

              <Link
                href={
                  folder ? driveFolderHref(folder.id) : driveFileHref(file!.id)
                }
                className="mt-2 flex min-h-0 flex-1 flex-col"
              >
                <span className="flex items-center gap-2">
                  {folder ? (
                    <FolderOpen
                      className="size-5 shrink-0 text-muted-foreground"
                      aria-hidden="true"
                    />
                  ) : (
                    <DriveFileIcon mimeType={file!.mime_type} />
                  )}
                  <span
                    className="line-clamp-2 min-w-0 text-sm font-medium text-foreground"
                    title={name}
                  >
                    {name}
                  </span>
                </span>
                <span
                  className="mt-auto block truncate text-[11px] text-muted-foreground"
                  suppressHydrationWarning
                >
                  {folder ? folder.owner_name : file!.owner_name}
                  {" · "}
                  {formatRelative(entryUpdated(entry))}
                </span>
                <EntryBadges
                  shared={shared}
                  taskCount={taskCount}
                  className="mt-1"
                />
              </Link>
            </div>
          </div>
        );
      })}
    </div>
  );
}

export { driveFileKind, driveKindIcon };
