"use client";

import { Fragment, useState, type FormEvent, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ChevronDown,
  ChevronRight,
  FolderPlus,
  Plus,
  Search,
  Upload,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  driveFolderHref,
  driveWorkspaceHref,
  type DriveBreadcrumbItem,
  type DriveWorkspaceKind,
} from "@/lib/drive";

export function DriveBreadcrumb({
  workspace,
  items,
  trailing,
}: {
  workspace: { id: string; name: string; kind: DriveWorkspaceKind } | null;
  items: DriveBreadcrumbItem[];
  trailing?: string;
}) {
  return (
    <nav
      aria-label="Breadcrumb"
      className="flex flex-wrap items-center gap-x-1 gap-y-0.5 text-xs text-muted-foreground"
    >
      {workspace ? (
        <Link
          href={driveWorkspaceHref(workspace.id)}
          className="truncate hover:text-foreground"
        >
          {workspace.name}
        </Link>
      ) : (
        <Link href="/drive" className="truncate hover:text-foreground">
          WeAct Drive
        </Link>
      )}

      {items.map((item, index) => {
        const last = index === items.length - 1 && !trailing;

        return (
          <Fragment key={item.id}>
            <ChevronRight className="size-3.5 shrink-0" aria-hidden="true" />
            {last ? (
              <span
                className="truncate text-foreground"
                aria-current="page"
                title={item.name}
              >
                {item.name}
              </span>
            ) : (
              <Link
                href={driveFolderHref(item.id)}
                className="max-w-[14rem] truncate hover:text-foreground"
                title={item.name}
              >
                {item.name}
              </Link>
            )}
          </Fragment>
        );
      })}

      {trailing ? (
        <>
          <ChevronRight className="size-3.5 shrink-0" aria-hidden="true" />
          <span className="truncate text-foreground" aria-current="page">
            {trailing}
          </span>
        </>
      ) : null}
    </nav>
  );
}

export type DriveSearchScope = "folder" | "all";

export function DriveSearchBar({
  folderId,
  workspaceId,
  defaultQuery = "",
  label = "Cari di WeAct Drive",
}: {
  folderId?: string | null;
  workspaceId?: string | null;
  defaultQuery?: string;
  label?: string;
}) {
  const router = useRouter();
  const [query, setQuery] = useState(defaultQuery);
  const [scope, setScope] = useState<DriveSearchScope>(
    folderId ? "folder" : "all",
  );

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const needle = query.trim();

    if (!needle) {
      router.push("/drive/search");
      return;
    }

    const params = new URLSearchParams({ q: needle });

    if (folderId && scope === "folder") {
      params.set("folder", folderId);
    } else if (workspaceId && !folderId) {
      params.set("workspace", workspaceId);
    }

    router.push(`/drive/search?${params.toString()}`);
  }

  return (
    <form
      onSubmit={submit}
      role="search"
      className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center"
    >
      <div className="relative min-w-0 flex-1 sm:max-w-md">
        <Search
          className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
          aria-hidden="true"
        />
        <Input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Cari berkas dan folder"
          aria-label={label}
          className="h-9 pl-8"
        />
      </div>

      {folderId ? (
        <Select
          value={scope}
          onValueChange={(value) => setScope(value as DriveSearchScope)}
        >
          <SelectTrigger
            className="h-9 w-full sm:w-[10.5rem]"
            aria-label="Cakupan pencarian"
          >
            <SelectValue>
              {scope === "folder" ? "Folder ini" : "Semua Drive"}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="folder">Folder ini</SelectItem>
            <SelectItem value="all">Semua Drive</SelectItem>
          </SelectContent>
        </Select>
      ) : null}
    </form>
  );
}

export function DriveNewMenu({
  onNewFolder,
  onUpload,
  newFolderLabel = "Folder baru",
  uploadLabel = "Unggah dari perangkat",
}: {
  onNewFolder?: () => void;
  onUpload?: () => void;
  newFolderLabel?: string;
  uploadLabel?: string;
}) {
  if (!onNewFolder && !onUpload) return null;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button">
          <Plus className="size-4" aria-hidden="true" />
          Baru
          <ChevronDown className="size-3.5" aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52">
        {onNewFolder ? (
          <DropdownMenuItem onSelect={onNewFolder}>
            <FolderPlus aria-hidden="true" />
            {newFolderLabel}
          </DropdownMenuItem>
        ) : null}
        {onUpload ? (
          <DropdownMenuItem onSelect={onUpload}>
            <Upload aria-hidden="true" />
            {uploadLabel}
          </DropdownMenuItem>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function DrivePageHeader({
  title,
  subtitle,
  workspace = null,
  breadcrumbItems = [],
  actions,
  newMenu,
  search,
}: {
  title: string;
  subtitle?: ReactNode;
  workspace?: { id: string; name: string; kind: DriveWorkspaceKind } | null;
  breadcrumbItems?: DriveBreadcrumbItem[];
  actions?: ReactNode;
  newMenu?: ReactNode;
  search?: ReactNode;
}) {
  return (
    <header className="space-y-4">
      <DriveBreadcrumb workspace={workspace} items={breadcrumbItems} />

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="truncate text-[1.5rem] leading-tight font-semibold text-foreground">
            {title}
          </h1>
          {subtitle ? (
            <div className="mt-1 text-sm text-muted-foreground">{subtitle}</div>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {actions}
          {newMenu}
        </div>
      </div>

      {search}
    </header>
  );
}
