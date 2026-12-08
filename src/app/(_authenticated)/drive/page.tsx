import Link from "next/link";
import type { Metadata } from "next";
import { FileClock } from "lucide-react";
import { requireProfile } from "@/lib/auth";
import { getDriveHomeData } from "@/lib/drive.server";
import { EmptyState } from "@/components/weact/empty-state";
import { DriveExplorer } from "@/components/weact/drive/drive-browser";
import {
  DrivePageHeader,
  DriveSearchBar,
} from "@/components/weact/drive/drive-header";
import { DriveWorkspaceGrid } from "@/components/weact/drive/drive-workspace-list";
import type { DriveListEntry } from "@/lib/drive";

export const metadata: Metadata = {
  title: "Drive saya",
};

export default async function DriveHomePage() {
  const profile = await requireProfile();
  const data = await getDriveHomeData();
  const recentEntries: DriveListEntry[] = data.recent.map((file) => ({
    type: "file",
    file,
  }));

  return (
    <div className="space-y-6">
      <DrivePageHeader
        title="Drive saya"
        subtitle="Ruang kerja yang Anda miliki atau kelola."
        search={<DriveSearchBar />}
      />

      <section className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-foreground">
            Ruang kerja saya
          </h2>
          <Link
            href="/drive/workspaces"
            className="text-xs text-muted-foreground hover:text-foreground"
          >
            Lihat semua ruang kerja
          </Link>
        </div>
        <DriveWorkspaceGrid
          workspaces={data.workspaces}
          emptyNote="Belum ada ruang kerja yang Anda miliki atau kelola. Ruang kerja muncul saat Anda menjadi pemimpin tim/unit atau menerima izin editor."
        />
      </section>

      <section className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-foreground">
            Terbaru di ruang kerja saya
          </h2>
          {recentEntries.length > 0 ? (
            <Link
              href="/drive/recent"
              className="text-xs text-muted-foreground hover:text-foreground"
            >
              Lihat semua
            </Link>
          ) : null}
        </div>

        {recentEntries.length === 0 ? (
          <EmptyState
            icon={<FileClock className="size-5" aria-hidden="true" />}
            title="Belum ada berkas terbaru"
            description="Berkas yang Anda unggah atau ubah di ruang kerja yang Anda kelola akan muncul di sini."
          />
        ) : (
          <DriveExplorer
            entries={recentEntries}
            profileId={profile.id}
            showViewToggle={false}
            ariaLabel="Berkas terbaru"
          />
        )}
      </section>
    </div>
  );
}
