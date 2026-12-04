"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import {
  ChevronRight,
  Folder,
  FolderPlus,
  MoreHorizontal,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { FolderCreateDialog } from "@/components/weact/documents/folder-create-dialog";
import { deleteFolder } from "@/app/(_authenticated)/documents/actions";
import type {
  DocumentFolder,
  DocumentsNav,
  DocumentsNavGroup,
} from "@/lib/documents";
import { cn } from "@/lib/utils";

type FolderRow = DocumentFolder;

function buildChildren(folders: FolderRow[]) {
  const map = new Map<string | "root", FolderRow[]>();

  for (const folder of folders) {
    const key = folder.parent_id ?? "root";
    const list = map.get(key) ?? [];
    list.push(folder);
    map.set(key, list);
  }

  for (const list of map.values()) {
    list.sort((a, b) => a.name.localeCompare(b.name, "id"));
  }

  return map;
}

export function DocumentsShell({
  nav,
  folders,
  canManage,
  children,
}: {
  nav: DocumentsNav;
  folders: DocumentFolder[];
  canManage: boolean;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const router = useRouter();

  const activeFolderId = pathname.startsWith("/documents/")
    ? pathname.slice("/documents/".length).split("/")[0]
    : null;
  const trashActive =
    pathname === "/documents" && searchParams.get("lihat") === "sampah";

  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [createOpen, setCreateOpen] = useState(false);
  const [createDefaults, setCreateDefaults] = useState<{
    unitId: string | null;
    parentId: string | null;
  }>({ unitId: null, parentId: null });
  const [deleteTarget, setDeleteTarget] = useState<FolderRow | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const folderChildren = useMemo(
    () => buildChildren(folders),
    [folders],
  );

  const activeFolder = folders.find((folder) => folder.id === activeFolderId);
  const defaultUnitId = activeFolder
    ? activeFolder.unit_id
    : (nav.createUnits[0]?.id ?? null);
  const canCreateFolder =
    nav.canCreateFolder && nav.createUnits.length > 0;

  function toggle(folderId: string) {
    setCollapsed((current) => {
      const next = new Set(current);
      if (next.has(folderId)) next.delete(folderId);
      else next.add(folderId);
      return next;
    });
  }

  function openCreate(unitId: string, parentId: string | null) {
    setCreateDefaults({ unitId, parentId });
    setCreateOpen(true);
  }

  async function removeFolder() {
    if (!deleteTarget || deleting) return;

    setDeleting(true);
    setDeleteError(null);

    const result = await deleteFolder(deleteTarget.id);

    if (!result.ok) {
      setDeleteError(result.error);
      setDeleting(false);
      return;
    }

    toast.success("Folder berhasil dihapus");
    setDeleting(false);
    setDeleteTarget(null);
    if (activeFolderId === deleteTarget.id) {
      router.push("/documents");
    }
    router.refresh();
  }

  function renderFolder(folder: FolderRow, depth: number): React.ReactNode {
    const subfolders = folderChildren.get(folder.id) ?? [];
    const hasChildren = subfolders.length > 0;
    const isCollapsed = collapsed.has(folder.id);
    const active = folder.id === activeFolderId;

    return (
      <li key={folder.id}>
        <div
          className={cn(
            "group/folder flex h-8 items-center rounded-md pr-1",
            active ? "bg-secondary" : "hover:bg-muted",
          )}
          style={{ paddingLeft: `${depth * 14}px` }}
        >
          {hasChildren ? (
            <button
              type="button"
              onClick={() => toggle(folder.id)}
              aria-label={
                isCollapsed
                  ? `Buka isi folder ${folder.name}`
                  : `Tutup isi folder ${folder.name}`
              }
              aria-expanded={!isCollapsed}
              className="flex size-6 shrink-0 items-center justify-center rounded text-muted-foreground hover:text-foreground"
            >
              <ChevronRight
                className={cn(
                  "size-4 transition-transform",
                  !isCollapsed && "rotate-90",
                )}
                aria-hidden="true"
              />
            </button>
          ) : (
            <span className="size-6 shrink-0" aria-hidden="true" />
          )}

          <Link
            href={`/documents/${folder.id}`}
            aria-current={active ? "page" : undefined}
            className="flex min-w-0 flex-1 items-center gap-2 text-[13px]"
          >
            <Folder
              className={cn(
                "size-4 shrink-0",
                active ? "text-foreground" : "text-muted-foreground",
              )}
              aria-hidden="true"
            />
            <span
              className={cn(
                "truncate",
                active ? "font-medium text-foreground" : "text-foreground/85",
              )}
            >
              {folder.name}
            </span>
          </Link>

          {canCreateFolder || canManage ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  className="size-6 shrink-0 text-muted-foreground opacity-100 [@media(hover:hover)]:opacity-0 group-hover/folder:opacity-100 group-focus-within/folder:opacity-100"
                  aria-label={`Aksi folder ${folder.name}`}
                >
                  <MoreHorizontal className="size-4" aria-hidden="true" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-48">
                {canCreateFolder ? (
                  <DropdownMenuItem
                    onSelect={() =>
                      openCreate(folder.unit_id, folder.id)
                    }
                  >
                    <FolderPlus aria-hidden="true" />
                    Tambah subfolder
                  </DropdownMenuItem>
                ) : null}
                {canCreateFolder && canManage ? (
                  <DropdownMenuSeparator />
                ) : null}
                {canManage ? (
                  <DropdownMenuItem
                    variant="destructive"
                    onSelect={() => {
                      setDeleteError(null);
                      setDeleteTarget(folder);
                    }}
                  >
                    <Trash2 aria-hidden="true" />
                    Hapus folder
                  </DropdownMenuItem>
                ) : null}
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null}
        </div>

        {hasChildren && !isCollapsed ? (
          <ul className="space-y-0.5">
            {subfolders.map((subfolder) =>
              renderFolder(subfolder, depth + 1),
            )}
          </ul>
        ) : null}
      </li>
    );
  }

  function renderGroup(group: DocumentsNavGroup) {
    const rootFolders = folderChildren.get("root")?.filter(
      (folder) => folder.unit_id === group.unit.id,
    ) ?? [];

    if (rootFolders.length === 0) return null;

    return (
      <div key={group.unit.id} className="space-y-0.5">
        <p className="px-2 pt-2 pb-1 text-[11px] font-medium text-muted-foreground">
          {group.unit.name}
        </p>
        <ul className="space-y-0.5">
          {rootFolders.map((folder) => renderFolder(folder, 0))}
        </ul>
      </div>
    );
  }

  const mobileUnits = nav.groups.map((group) => ({
    id: group.unit.id,
    name: group.unit.name,
    folders: folders
      .filter((folder) => folder.unit_id === group.unit.id)
      .sort((a, b) => a.name.localeCompare(b.name, "id")),
  }));

  return (
    <div className="lg:flex lg:items-start lg:gap-8">
      <aside className="hidden shrink-0 lg:block lg:w-[260px]">
        <div className="sticky top-8">
          <div className="flex h-8 items-center justify-between gap-2 px-2">
            <span className="text-xs font-semibold text-muted-foreground">
              Folder
            </span>
            {canCreateFolder ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 gap-1 px-2 text-xs"
                onClick={() => openCreate(defaultUnitId ?? "", null)}
              >
                <FolderPlus className="size-4" aria-hidden="true" />
                + Folder
              </Button>
            ) : null}
          </div>

          <nav aria-label="Folder dokumen" className="mt-1 space-y-1">
            {nav.groups.map(renderGroup)}
            {nav.groups.length === 0 ? (
              <p className="px-2 py-1 text-xs text-muted-foreground">
                Belum ada folder.
              </p>
            ) : null}
          </nav>

          <div className="mt-4 border-t border-border pt-3">
            <Link
              href="/documents?lihat=sampah"
              aria-current={trashActive ? "page" : undefined}
              className={cn(
                "flex h-8 items-center gap-2 rounded-md px-2 text-[13px]",
                trashActive
                  ? "bg-secondary font-medium text-foreground"
                  : "text-foreground/85 hover:bg-muted",
              )}
            >
              <Trash2
                className="size-4 text-muted-foreground"
                aria-hidden="true"
              />
              Tempat sampah
            </Link>
          </div>
        </div>
      </aside>

      <div className="min-w-0 flex-1">
        <div className="mb-4 lg:hidden">
          <p className="mb-1.5 text-xs font-medium text-muted-foreground">
            Pilih folder
          </p>
          <Select
            value={trashActive ? "trash" : (activeFolderId ?? "")}
            onValueChange={(value) => {
              if (value === "trash") {
                router.push("/documents?lihat=sampah");
                return;
              }
              router.push(`/documents/${value}`);
            }}
          >
            <SelectTrigger
              className="w-full"
              aria-label="Pilih folder"
            >
              <SelectValue placeholder="Pilih folder">
                {trashActive ? "Tempat sampah" : activeFolder?.name}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              {mobileUnits.map((unit) => (
                <SelectGroup key={unit.id}>
                  <SelectLabel>{unit.name}</SelectLabel>
                  {unit.folders.map((folder) => (
                    <SelectItem key={folder.id} value={folder.id}>
                      {folder.name}
                    </SelectItem>
                  ))}
                </SelectGroup>
              ))}
              <SelectGroup>
                <SelectLabel>Lainnya</SelectLabel>
                <SelectItem value="trash">Tempat sampah</SelectItem>
              </SelectGroup>
            </SelectContent>
          </Select>
        </div>

        {children}

        <FolderCreateDialog
          open={createOpen}
          onOpenChange={setCreateOpen}
          units={nav.createUnits}
          folders={folders}
          defaultUnitId={createDefaults.unitId}
          defaultParentId={createDefaults.parentId}
        />

        <AlertDialog
          open={deleteTarget !== null}
          onOpenChange={(open) => {
            if (!open && !deleting) {
              setDeleteTarget(null);
              setDeleteError(null);
            }
          }}
        >
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Hapus folder</AlertDialogTitle>
              <AlertDialogDescription>
                Hapus folder &ldquo;{deleteTarget?.name}&rdquo;? Folder hanya
                dapat dihapus jika tidak berisi dokumen atau subfolder.
              </AlertDialogDescription>
            </AlertDialogHeader>
            {deleteError ? (
              <p className="text-xs text-destructive" role="alert">
                {deleteError}
              </p>
            ) : null}
            <AlertDialogFooter>
              <AlertDialogCancel disabled={deleting}>Batal</AlertDialogCancel>
              <AlertDialogAction
                variant="destructive"
                disabled={deleting}
                onClick={(event) => {
                  event.preventDefault();
                  void removeFolder();
                }}
              >
                {deleting ? "Menghapus…" : "Hapus folder"}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </div>
  );
}
