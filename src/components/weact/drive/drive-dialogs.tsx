"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Check,
  ChevronRight,
  CornerLeftUp,
  Copy,
  FolderPlus,
  FolderInput,
  FolderOpen,
  Loader2,
  RotateCcw,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  createDriveFolder,
  createTaskDriveFolder,
  copyDriveFile,
  deleteDriveItems,
  loadDriveFolderLinkCount,
  loadDriveFolderOptions,
  moveDriveItems,
  permanentlyDeleteDriveItems,
  renameDriveItem,
  restoreDriveItems,
} from "@/app/(_authenticated)/drive/actions";
import {
  MAX_DRIVE_DESCRIPTION,
  MAX_DRIVE_FOLDER_NAME,
  canContributeDrive,
  defaultTaskFolderName,
  suggestTaskFolderName,
  type DriveFolderOption,
  type DriveFolderTrailItem,
  type DriveTrashEntry,
} from "@/lib/drive";
import { cn } from "@/lib/utils";

export type DriveItemRef = {
  type: "folder" | "file";
  id: string;
  name: string;
};

type Crumb = { id: string | null; name: string };

export function DriveFolderPicker({
  value,
  onSelect,
  excludeIds = [],
  disabled = false,
  emptyHint = "Tidak ada subfolder di sini.",
  initialTrail = [],
  selectionMode = "contribute",
  initialFolder = null,
  taskId = null,
  taskTitle = "",
  canEditTask = false,
  onFolderCreated,
}: {
  value: DriveFolderOption | null;
  onSelect: (
    option: DriveFolderOption,
    trail: DriveFolderTrailItem[],
  ) => void;
  excludeIds?: string[];
  disabled?: boolean;
  emptyHint?: string;
  initialTrail?: DriveFolderTrailItem[];
  selectionMode?: "contribute" | "access";
  /** Folder yang sedang dibuka saat picker pertama tampil. */
  initialFolder?: DriveFolderOption | null;
  /** Isi agar tombol "Buat folder di sini" tersedia untuk tugas ini. */
  taskId?: string | null;
  taskTitle?: string;
  canEditTask?: boolean;
  onFolderCreated?: (folderId: string) => void;
}) {
  const creationEnabled = Boolean(taskId && onFolderCreated);
  const [crumbs, setCrumbs] = useState<Crumb[]>(() => [
    { id: null, name: "Semua ruang kerja" },
    ...initialTrail.map((item) => ({ id: item.id, name: item.name })),
  ]);
  const [options, setOptions] = useState<DriveFolderOption[]>([]);
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [error, setError] = useState<{ key: string; message: string } | null>(
    null,
  );
  const [reloadKey, setReloadKey] = useState(0);
  const [folderStack, setFolderStack] = useState<DriveFolderOption[]>(() =>
    initialFolder && initialTrail.length > 0 ? [initialFolder] : [],
  );
  const [createOpen, setCreateOpen] = useState(false);
  const [createName, setCreateName] = useState("");
  const [createDescription, setCreateDescription] = useState("");
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const current = crumbs[crumbs.length - 1];
  const currentFolder = folderStack[folderStack.length - 1] ?? null;
  const excludeKey = excludeIds.join(",");
  const requestKey = `${current.id ?? "root"}|${excludeKey}|${reloadKey}`;
  const loading = loadedKey !== requestKey;
  const activeError = error?.key === requestKey ? error.message : null;

  useEffect(() => {
    let cancelled = false;

    loadDriveFolderOptions(current.id)
      .then((items) => {
        if (cancelled) return;
        const excluded = new Set(
          excludeKey ? excludeKey.split(",") : [],
        );
        setOptions(items.filter((item) => !excluded.has(item.id)));
        setError(null);
        setLoadedKey(requestKey);
      })
      .catch(() => {
        if (cancelled) return;
        setError({
          key: requestKey,
          message: "Folder tidak dapat dimuat. Coba lagi.",
        });
        setLoadedKey(requestKey);
      });

    return () => {
      cancelled = true;
    };
  }, [current.id, excludeKey, requestKey]);

  function goToCrumb(index: number) {
    setCrumbs((items) => items.slice(0, index + 1));
    setFolderStack((items) => items.slice(0, index));
    setCreateOpen(false);
    setCreateError(null);
  }

  function enter(option: DriveFolderOption) {
    setFolderStack((items) => [...items, option]);
    setCreateOpen(false);
    setCreateError(null);
    setCrumbs((items) => [
      ...items,
      { id: option.id, name: option.name },
    ]);
  }

  function trailTo(option: DriveFolderOption): DriveFolderTrailItem[] {
    return [
      ...crumbs.slice(1).flatMap((crumb) =>
        crumb.id ? [{ id: crumb.id, name: crumb.name }] : [],
      ),
      { id: option.id, name: option.name },
    ];
  }

  const canCreateHere = Boolean(
    creationEnabled &&
      !disabled &&
      current.id &&
      currentFolder &&
      canEditTask &&
      canContributeDrive(currentFolder.role),
  );
  const createHint = !current.id
    ? "Buka folder terlebih dahulu untuk membuat subfolder di dalamnya."
    : !canEditTask
      ? "Anda tidak memiliki akses untuk mengubah lampiran tugas ini."
      : !currentFolder
        ? "Izin folder tidak dapat dimuat. Coba lagi."
        : !canContributeDrive(currentFolder.role)
          ? "Anda tidak memiliki akses untuk membuat folder di sini."
          : null;
  const suggestion =
    createName.trim() && createError?.includes("sudah dipakai")
      ? suggestTaskFolderName(createName)
      : null;

  async function submitCreateFolder() {
    if (!taskId || !currentFolder || creating) return;

    const name = createName.trim();

    if (!name) {
      setCreateError("Nama folder wajib diisi.");
      return;
    }

    setCreating(true);
    setCreateError(null);

    let result;
    try {
      result = await createTaskDriveFolder({
        task_id: taskId,
        parent_id: currentFolder.id,
        name,
        description: createDescription.trim() || null,
      });
    } catch {
      setCreating(false);
      setCreateError("Folder gagal dibuat dan ditautkan. Coba lagi.");
      return;
    }
    setCreating(false);

    if (!result.ok) {
      setCreateError(result.error);
      return;
    }

    toast.success(`Folder “${name}” dibuat dan ditautkan`);
    setCreateOpen(false);
    onFolderCreated?.(result.folder_id);
  }

  function openCreateForm() {
    if (!canCreateHere) return;

    setCreateName(defaultTaskFolderName(taskTitle));
    setCreateDescription("");
    setCreateError(null);
    setCreateOpen(true);
  }

  return (
    <div className="space-y-2">
      <nav
        aria-label="Lokasi folder"
        className="flex flex-wrap items-center gap-x-1 gap-y-0.5 text-xs text-muted-foreground"
      >
        {crumbs.map((crumb, index) => (
          <span key={`${crumb.id ?? "root"}-${index}`} className="flex items-center gap-1">
            {index > 0 ? (
              <ChevronRight className="size-3" aria-hidden="true" />
            ) : null}
            {index === crumbs.length - 1 ? (
              <span className="text-foreground" aria-current="location">
                {crumb.name}
              </span>
            ) : (
              <button
                type="button"
                className="hover:text-foreground"
                onClick={() => goToCrumb(index)}
              >
                {crumb.name}
              </button>
            )}
          </span>
        ))}
      </nav>

      {creationEnabled ? (
        <div className="rounded-lg border border-dashed border-border px-3 py-2.5">
          {createOpen && currentFolder ? (
            <form
              className="space-y-2"
              onSubmit={(event) => {
                event.preventDefault();
                void submitCreateFolder();
              }}
            >
              <p className="text-xs font-medium text-foreground">
                Folder baru di dalam “{currentFolder.name}”
              </p>
              <div className="space-y-1">
                <Label htmlFor="task-folder-name" className="text-xs">
                  Nama folder
                </Label>
                <Input
                  id="task-folder-name"
                  value={createName}
                  onChange={(event) => setCreateName(event.target.value)}
                  maxLength={MAX_DRIVE_FOLDER_NAME}
                  disabled={creating}
                  autoFocus
                  placeholder="Nama folder"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="task-folder-description" className="text-xs">
                  Deskripsi (opsional)
                </Label>
                <Textarea
                  id="task-folder-description"
                  value={createDescription}
                  onChange={(event) =>
                    setCreateDescription(event.target.value)
                  }
                  maxLength={MAX_DRIVE_DESCRIPTION}
                  rows={2}
                  disabled={creating}
                  placeholder="Keterangan singkat isi folder"
                />
              </div>
              {createError ? (
                <div className="space-y-1">
                  <p className="text-xs text-destructive" role="alert">
                    {createError}
                  </p>
                  {suggestion ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-6 px-1.5 text-xs"
                      disabled={creating}
                      onClick={() => {
                        setCreateName(suggestion);
                        setCreateError(null);
                      }}
                    >
                      Gunakan nama “{suggestion}”
                    </Button>
                  ) : null}
                </div>
              ) : null}
              <div className="flex items-center justify-end gap-1.5">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={creating}
                  onClick={() => {
                    setCreateOpen(false);
                    setCreateError(null);
                  }}
                >
                  Batal
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  disabled={creating || !createName.trim()}
                >
                  {creating ? (
                    <Loader2 className="animate-spin" aria-hidden="true" />
                  ) : (
                    <FolderPlus aria-hidden="true" />
                  )}
                  {creating ? "Membuat…" : "Buat dan tautkan"}
                </Button>
              </div>
            </form>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-muted-foreground">
                {current.id
                  ? `Folder baru dibuat di dalam “${current.name}”.`
                  : "Buka folder untuk membuat subfolder di dalamnya."}
              </p>
              <Tooltip>
                <TooltipTrigger asChild>
                  <span
                    className={cn(
                      "inline-flex",
                      !canCreateHere && "cursor-not-allowed",
                    )}
                  >
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-7 px-2 text-xs"
                      disabled={!canCreateHere}
                      onClick={openCreateForm}
                    >
                      <FolderPlus className="size-4" aria-hidden="true" />
                      Buat folder di sini
                    </Button>
                  </span>
                </TooltipTrigger>
                {createHint ? (
                  <TooltipContent>{createHint}</TooltipContent>
                ) : null}
              </Tooltip>
            </div>
          )}
        </div>
      ) : null}

      <div className="max-h-60 overflow-y-auto rounded-lg border border-border">
        {loading ? (
          <p
            className="flex items-center gap-2 px-3 py-6 text-xs text-muted-foreground"
            role="status"
          >
            <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
            Memuat folder…
          </p>
        ) : activeError ? (
          <div className="space-y-2 px-3 py-5 text-center">
            <p className="text-xs text-destructive" role="alert">
              {activeError}
            </p>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setReloadKey((value) => value + 1)}
            >
              Coba lagi
            </Button>
          </div>
        ) : options.length === 0 ? (
          <div className="px-3 py-5 text-center">
            <p className="text-xs text-muted-foreground">{emptyHint}</p>
            {crumbs.length > 1 ? (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="mt-2"
                onClick={() => goToCrumb(crumbs.length - 2)}
              >
                <CornerLeftUp aria-hidden="true" />
                Kembali
              </Button>
            ) : null}
          </div>
        ) : (
          <ul className="divide-y divide-border">
            {options.map((option) => {
              const selected = value?.id === option.id;
              const selectable =
                selectionMode === "access"
                  ? option.role !== null
                  : canContributeDrive(option.role);

              return (
                <li
                  key={option.id}
                  className={cn(
                    "flex items-center gap-1 px-1.5 py-1",
                    selected && "bg-secondary/60",
                  )}
                >
                  <button
                    type="button"
                    disabled={disabled || !selectable}
                    onClick={() => onSelect(option, trailTo(option))}
                    className={cn(
                      "flex min-w-0 flex-1 items-center gap-2 rounded-md px-2 py-1.5 text-left transition-colors outline-none",
                      selectable
                        ? "hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
                        : "cursor-not-allowed opacity-60",
                    )}
                    aria-pressed={selected}
                  >
                    <FolderOpen
                      className="size-4 shrink-0 text-muted-foreground"
                      aria-hidden="true"
                    />
                    <span className="min-w-0">
                      <span className="block truncate text-sm text-foreground">
                        {option.name}
                      </span>
                      <span className="block truncate text-[11px] text-muted-foreground">
                        {option.workspace_name}
                        {selectable ? "" : " · hanya lihat"}
                      </span>
                    </span>
                    {selected ? (
                      <Check
                        className="ml-auto size-4 shrink-0 text-primary"
                        aria-hidden="true"
                      />
                    ) : null}
                  </button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Buka ${option.name}`}
                    disabled={disabled}
                    onClick={() => enter(option)}
                  >
                    <ChevronRight className="size-4" aria-hidden="true" />
                  </Button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}

export function CreateFolderDialog({
  open,
  onOpenChange,
  workspaceId,
  parentId,
  parentName,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  workspaceId: string;
  parentId: string;
  parentName?: string;
}) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    if (pending) return;

    if (!name.trim()) {
      setError("Nama folder wajib diisi.");
      return;
    }

    setPending(true);
    setError(null);

    const result = await createDriveFolder({
      workspace_id: workspaceId,
      parent_id: parentId,
      name,
    });

    if (!result.ok) {
      setError(result.error);
      setPending(false);
      return;
    }

    toast.success("Folder berhasil dibuat");
    setPending(false);
    onOpenChange(false);
    router.refresh();
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Folder baru</DialogTitle>
          <DialogDescription>
            {parentName
              ? `Dibuat di dalam “${parentName}”.`
              : "Kelompokkan berkas dan folder lain di sini."}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-1.5">
          <Label htmlFor="drive-folder-name">Nama folder</Label>
          <Input
            id="drive-folder-name"
            autoFocus
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Misalnya: Arsip kegiatan"
            maxLength={120}
            disabled={pending}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                void submit();
              }
            }}
          />
        </div>

        {error ? (
          <p className="text-xs text-destructive" role="alert">
            {error}
          </p>
        ) : null}

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            disabled={pending}
            onClick={() => onOpenChange(false)}
          >
            Batal
          </Button>
          <Button type="button" disabled={pending} onClick={() => void submit()}>
            {pending ? "Membuat…" : "Buat folder"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function RenameDriveItemDialog({
  open,
  onOpenChange,
  target,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  target: DriveItemRef | null;
}) {
  const router = useRouter();
  const [name, setName] = useState(target?.name ?? "");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    if (!target || pending) return;

    if (!name.trim()) {
      setError("Nama wajib diisi.");
      return;
    }

    setPending(true);
    setError(null);

    const result = await renameDriveItem({
      target_type: target.type,
      id: target.id,
      name,
    });

    if (!result.ok) {
      setError(result.error);
      setPending(false);
      return;
    }

    toast.success("Nama berhasil diubah");
    setPending(false);
    onOpenChange(false);
    router.refresh();
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Ganti nama</DialogTitle>
          <DialogDescription>
            {target?.type === "folder" ? "Nama folder" : "Nama berkas"} dapat
            diubah tanpa mengubah isinya.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-1.5">
          <Label htmlFor="drive-rename">Nama</Label>
          <Input
            id="drive-rename"
            autoFocus
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={255}
            disabled={pending}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                void submit();
              }
            }}
          />
        </div>

        {error ? (
          <p className="text-xs text-destructive" role="alert">
            {error}
          </p>
        ) : null}

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            disabled={pending}
            onClick={() => onOpenChange(false)}
          >
            Batal
          </Button>
          <Button type="button" disabled={pending} onClick={() => void submit()}>
            {pending ? "Menyimpan…" : "Simpan"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function MoveDriveItemsDialog({
  open,
  onOpenChange,
  items,
  sourceFolderId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  items: DriveItemRef[];
  sourceFolderId?: string | null;
}) {
  const router = useRouter();
  const [target, setTarget] = useState<DriveFolderOption | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const excludeIds = useMemo(
    () => [
      ...items
        .filter((item) => item.type === "folder")
        .map((item) => item.id),
      ...(sourceFolderId ? [sourceFolderId] : []),
    ],
    [items, sourceFolderId],
  );

  async function submit() {
    if (pending) return;

    if (!target) {
      setError("Pilih folder tujuan terlebih dahulu.");
      return;
    }

    setPending(true);
    setError(null);

    const result = await moveDriveItems({
      ids: items.map((item) => item.id),
      target_folder_id: target.id,
    });

    if (!result.ok) {
      setError(result.error);
      setPending(false);
      return;
    }

    toast.success(
      items.length === 1
        ? "Item berhasil dipindahkan"
        : `${items.length} item berhasil dipindahkan`,
    );
    setPending(false);
    onOpenChange(false);
    router.refresh();
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FolderInput className="size-4" aria-hidden="true" />
            Pindahkan ke…
          </DialogTitle>
          <DialogDescription>
            {items.length === 1
              ? `Pilih folder tujuan untuk “${items[0].name}”.`
              : `Pilih folder tujuan untuk ${items.length} item.`}
          </DialogDescription>
        </DialogHeader>

        <DriveFolderPicker
          value={target}
          onSelect={setTarget}
          excludeIds={excludeIds}
          disabled={pending}
        />

        <p className="text-[11px] text-muted-foreground">
          Pemindahan lintas ruang kerja memerlukan akses editor di sumber dan
          tujuan. Folder tidak dapat dipindahkan ke dalam subfoldernya sendiri.
        </p>

        {error ? (
          <p className="text-xs text-destructive" role="alert">
            {error}
          </p>
        ) : null}

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            disabled={pending}
            onClick={() => onOpenChange(false)}
          >
            Batal
          </Button>
          <Button type="button" disabled={pending} onClick={() => void submit()}>
            {pending ? "Memindahkan…" : "Pindahkan"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function CopyDriveFileDialog({
  open,
  onOpenChange,
  file,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  file: { id: string; name: string } | null;
}) {
  const router = useRouter();
  const [target, setTarget] = useState<DriveFolderOption | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    if (!file || pending) return;

    if (!target) {
      setError("Pilih folder tujuan terlebih dahulu.");
      return;
    }

    setPending(true);
    setError(null);

    const result = await copyDriveFile({
      file_id: file.id,
      target_folder_id: target.id,
    });

    if (!result.ok) {
      setError(result.error);
      setPending(false);
      return;
    }

    toast.success("Berkas berhasil disalin");
    setPending(false);
    onOpenChange(false);
    router.refresh();
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Copy className="size-4" aria-hidden="true" />
            Salin berkas
          </DialogTitle>
          <DialogDescription>
            {file ? `Salin “${file.name}” ke folder lain.` : "Pilih folder tujuan."}
          </DialogDescription>
        </DialogHeader>

        <DriveFolderPicker
          value={target}
          onSelect={setTarget}
          disabled={pending}
        />

        {error ? (
          <p className="text-xs text-destructive" role="alert">
            {error}
          </p>
        ) : null}

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            disabled={pending}
            onClick={() => onOpenChange(false)}
          >
            Batal
          </Button>
          <Button type="button" disabled={pending} onClick={() => void submit()}>
            {pending ? "Menyalin…" : "Salin"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function DeleteDriveItemsDialog({
  open,
  onOpenChange,
  items,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  items: DriveItemRef[];
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [countState, setCountState] = useState<{
    key: string;
    count: number;
  } | null>(null);
  const folderIds = useMemo(
    () => items.filter((item) => item.type === "folder").map((item) => item.id),
    [items],
  );
  const folderIdKey = folderIds.join(",");
  const taskLinkCount =
    countState && countState.key === folderIdKey && open
      ? countState.count
      : 0;

  useEffect(() => {
    if (!open || !folderIdKey) return;

    let cancelled = false;

    loadDriveFolderLinkCount(folderIdKey.split(","))
      .then((count) => {
        if (!cancelled) setCountState({ key: folderIdKey, count });
      })
      .catch(() => {
        if (!cancelled) setCountState({ key: folderIdKey, count: 0 });
      });

    return () => {
      cancelled = true;
    };
  }, [open, folderIdKey]);

  async function submit() {
    if (pending) return;
    setPending(true);
    setError(null);

    const result = await deleteDriveItems({
      ids: items.map((item) => item.id),
    });

    if (!result.ok) {
      setError(result.error);
      setPending(false);
      return;
    }

    toast.success(
      items.length === 1
        ? "Item dipindahkan ke Tempat sampah"
        : `${items.length} item dipindahkan ke Tempat sampah`,
    );
    setPending(false);
    onOpenChange(false);
    router.refresh();
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Trash2 className="size-4" aria-hidden="true" />
            Pindahkan ke Tempat sampah?
          </DialogTitle>
          <DialogDescription>
            {items.length === 1
              ? `“${items[0].name}” akan dipindahkan ke Tempat sampah.`
              : `${items.length} item akan dipindahkan ke Tempat sampah.`}{" "}
            Item dapat dipulihkan selama 30 hari, setelah itu dihapus permanen.
          </DialogDescription>
        </DialogHeader>

        {items.length > 1 ? (
          <ul className="max-h-32 overflow-y-auto rounded-md border border-border px-3 py-2 text-xs text-muted-foreground">
            {items.map((item) => (
              <li key={item.id} className="truncate py-0.5">
                {item.name}
              </li>
            ))}
          </ul>
        ) : null}

        {taskLinkCount > 0 ? (
          <p className="rounded-md bg-muted px-3 py-2 text-xs text-muted-foreground">
            {taskLinkCount === 1
              ? "Folder ini dipakai di 1 tugas."
              : `Folder ini dipakai di ${taskLinkCount} tugas.`}{" "}
            Tautan tugas tetap tersimpan, tetapi folder tidak lagi dapat dibuka
            dari tugas.
          </p>
        ) : null}

        {error ? (
          <p className="text-xs text-destructive" role="alert">
            {error}
          </p>
        ) : null}

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            disabled={pending}
            onClick={() => onOpenChange(false)}
          >
            Batal
          </Button>
          <Button
            type="button"
            variant="destructive"
            disabled={pending}
            onClick={() => void submit()}
          >
            {pending ? "Memindahkan…" : "Pindahkan ke Tempat sampah"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function PermanentDeleteDialog({
  open,
  onOpenChange,
  items,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  items: DriveItemRef[];
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [taskLinkCount, setTaskLinkCount] = useState(0);
  const [acknowledged, setAcknowledged] = useState(false);

  async function submit() {
    if (pending) return;
    setPending(true);
    setError(null);

    const result = await permanentlyDeleteDriveItems({
      items: items.map((item) => ({
        target_type: item.type,
        id: item.id,
      })),
      acknowledge_task_links: acknowledged,
    });

    if (!result.ok) {
      setError(result.error);
      if (result.task_link_count) setTaskLinkCount(result.task_link_count);
      setPending(false);
      return;
    }

    toast.success(
      result.deleted === 1
        ? "Item dihapus permanen"
        : `${result.deleted} item dihapus permanen`,
    );
    setPending(false);
    onOpenChange(false);
    router.refresh();
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-destructive">
            <AlertTriangle className="size-4" aria-hidden="true" />
            Hapus permanen?
          </DialogTitle>
          <DialogDescription>
            {items.length === 1
              ? `“${items[0].name}” akan dihapus permanen beserta seluruh isinya.`
              : `${items.length} item akan dihapus permanen beserta seluruh isinya.`}{" "}
            Tindakan ini tidak dapat dibatalkan.
          </DialogDescription>
        </DialogHeader>

        {taskLinkCount > 0 ? (
          <div className="space-y-2 rounded-lg border border-destructive/40 bg-destructive/5 p-3">
            <p className="text-xs text-destructive" role="alert">
              Berkas ini dipakai di {taskLinkCount} tugas. Lampiran pada tugas
              tersebut akan ikut terhapus.
            </p>
            <label className="flex items-start gap-2 text-xs text-foreground">
              <Checkbox
                checked={acknowledged}
                onCheckedChange={(value) => setAcknowledged(value === true)}
                className="mt-0.5"
              />
              Saya memahami dan tetap ingin menghapus permanen.
            </label>
          </div>
        ) : null}

        {error && taskLinkCount === 0 ? (
          <p className="text-xs text-destructive" role="alert">
            {error}
          </p>
        ) : null}

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            disabled={pending}
            onClick={() => onOpenChange(false)}
          >
            Batal
          </Button>
          <Button
            type="button"
            variant="destructive"
            disabled={
              pending ||
              (taskLinkCount > 0 && !acknowledged)
            }
            onClick={() => void submit()}
          >
            {pending ? "Menghapus…" : "Hapus permanen"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function RestoreDriveItemsDialog({
  open,
  onOpenChange,
  entries,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  entries: DriveTrashEntry[];
}) {
  const router = useRouter();
  const [mode, setMode] = useState<"original" | "custom">("original");
  const [target, setTarget] = useState<DriveFolderOption | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    if (pending) return;

    if (mode === "custom" && !target) {
      setError("Pilih folder tujuan pemulihan.");
      return;
    }

    setPending(true);
    setError(null);

    const result = await restoreDriveItems({
      items: entries.map((entry) => ({
        target_type: entry.type,
        id: entry.id,
      })),
      target_folder_id: mode === "custom" ? target?.id ?? null : null,
    });

    if (!result.ok) {
      setError(result.error);
      setPending(false);
      return;
    }

    toast.success(
      result.restored === 1
        ? "Item berhasil dipulihkan"
        : `${result.restored} item berhasil dipulihkan`,
    );
    setPending(false);
    onOpenChange(false);
    router.refresh();
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <RotateCcw className="size-4" aria-hidden="true" />
            Pulihkan item
          </DialogTitle>
          <DialogDescription>
            {entries.length === 1
              ? `Pulihkan “${entries[0].name}” ke lokasi semula atau folder lain.`
              : `Pulihkan ${entries.length} item ke lokasi semula atau folder lain.`}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-2">
          <button
            type="button"
            onClick={() => setMode("original")}
            className={cn(
              "flex w-full items-start gap-2 rounded-lg border px-3 py-2 text-left",
              mode === "original"
                ? "border-primary/60 bg-secondary/40"
                : "border-border hover:bg-muted",
            )}
            aria-pressed={mode === "original"}
          >
            <span
              className={cn(
                "mt-0.5 flex size-4 items-center justify-center rounded-full border",
                mode === "original"
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border",
              )}
              aria-hidden="true"
            >
              {mode === "original" ? <Check className="size-3" /> : null}
            </span>
            <span>
              <span className="block text-sm text-foreground">
                Kembali ke lokasi asal
              </span>
              <span className="block text-[11px] text-muted-foreground">
                Folder asal digunakan bila masih tersedia.
              </span>
            </span>
          </button>

          <button
            type="button"
            onClick={() => setMode("custom")}
            className={cn(
              "flex w-full items-start gap-2 rounded-lg border px-3 py-2 text-left",
              mode === "custom"
                ? "border-primary/60 bg-secondary/40"
                : "border-border hover:bg-muted",
            )}
            aria-pressed={mode === "custom"}
          >
            <span
              className={cn(
                "mt-0.5 flex size-4 items-center justify-center rounded-full border",
                mode === "custom"
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border",
              )}
              aria-hidden="true"
            >
              {mode === "custom" ? <Check className="size-3" /> : null}
            </span>
            <span>
              <span className="block text-sm text-foreground">
                Pilih folder lain
              </span>
              <span className="block text-[11px] text-muted-foreground">
                Tentukan folder tujuan pemulihan.
              </span>
            </span>
          </button>
        </div>

        {mode === "custom" ? (
          <DriveFolderPicker
            value={target}
            onSelect={setTarget}
            excludeIds={entries
              .filter((entry) => entry.type === "folder")
              .map((entry) => entry.id)}
            disabled={pending}
          />
        ) : null}

        {error ? (
          <p className="text-xs text-destructive" role="alert">
            {error}
          </p>
        ) : null}

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            disabled={pending}
            onClick={() => onOpenChange(false)}
          >
            Batal
          </Button>
          <Button type="button" disabled={pending} onClick={() => void submit()}>
            {pending ? "Memulihkan…" : "Pulihkan"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
