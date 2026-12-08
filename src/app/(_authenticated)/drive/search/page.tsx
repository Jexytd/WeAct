import type { Metadata } from "next";
import { Search } from "lucide-react";
import { requireProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import {
  getDriveContext,
  getDriveFolderPageData,
  searchDrive,
} from "@/lib/drive.server";
import { EmptyState } from "@/components/weact/empty-state";
import { DriveExplorer } from "@/components/weact/drive/drive-browser";
import {
  DrivePageHeader,
  DriveSearchBar,
} from "@/components/weact/drive/drive-header";
import type { DriveListEntry } from "@/lib/drive";

export const metadata: Metadata = {
  title: "Pencarian",
};

type SearchParams = Promise<{
  q?: string;
  folder?: string;
  workspace?: string;
}>;

export default async function DriveSearchPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const params = await searchParams;
  const query = (params.q ?? "").trim();
  const folderId = params.folder ?? null;
  const workspaceId = params.workspace ?? null;

  const supabase = await createClient();
  const [profile, context] = await Promise.all([
    requireProfile(),
    getDriveContext(),
  ]);

  const folderPage = folderId
    ? await getDriveFolderPageData(supabase, folderId)
    : null;

  const workspaceFromParam = workspaceId
    ? context.workspaces.find((item) => item.id === workspaceId) ?? null
    : null;
  const workspace = folderPage?.workspace ?? workspaceFromParam;

  const results =
    query.length > 0
      ? await searchDrive(supabase, {
          query,
          folderId,
          workspaceId,
        })
      : { files: [], folders: [] };

  const entries: DriveListEntry[] = [
    ...results.folders.map((folder) => ({ type: "folder" as const, folder })),
    ...results.files.map((file) => ({ type: "file" as const, file })),
  ];
  const total = entries.length;
  const scopeLabel = folderPage
    ? `di folder “${folderPage.folder.name}”`
    : workspace
      ? `di ${workspace.name}`
      : "di semua Drive";

  return (
    <div className="space-y-5">
      <DrivePageHeader
        title="Pencarian"
        subtitle={
          query
            ? `“${query}” · ${total} hasil ${scopeLabel}`
            : "Cari berkas dan folder di seluruh WeAct Drive."
        }
        workspace={workspace}
        breadcrumbItems={folderPage?.breadcrumb.items ?? []}
        search={
          <DriveSearchBar
            folderId={folderId}
            workspaceId={workspaceId}
            defaultQuery={query}
          />
        }
      />

      {!query ? (
        <EmptyState
          icon={<Search className="size-5" aria-hidden="true" />}
          title="Mulai pencarian"
          description="Ketik nama berkas atau folder pada kolom pencarian. Pilih cakupan folder ini atau seluruh Drive."
        />
      ) : total === 0 ? (
        <EmptyState
          icon={<Search className="size-5" aria-hidden="true" />}
          title="Tidak ada hasil"
          description={`Tidak ditemukan berkas atau folder yang cocok dengan “${query}” ${scopeLabel}.`}
        />
      ) : (
        <DriveExplorer
          entries={entries}
          profileId={profile.id}
          ariaLabel={`Hasil pencarian ${query}`}
        />
      )}
    </div>
  );
}
