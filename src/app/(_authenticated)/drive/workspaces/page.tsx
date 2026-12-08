import type { Metadata } from "next";
import { getDriveContext } from "@/lib/drive.server";
import {
  DrivePageHeader,
  DriveSearchBar,
} from "@/components/weact/drive/drive-header";
import { DriveWorkspaceGrid } from "@/components/weact/drive/drive-workspace-list";

export const metadata: Metadata = {
  title: "Ruang kerja",
};

export default async function DriveWorkspacesPage() {
  const context = await getDriveContext();
  const total = context.workspaces.length;

  return (
    <div className="space-y-5">
      <DrivePageHeader
        title="Ruang kerja"
        subtitle={
          total > 0
            ? `${total} ruang kerja yang dapat Anda akses.`
            : "Belum ada ruang kerja yang dapat Anda akses."
        }
        search={<DriveSearchBar />}
      />

      <DriveWorkspaceGrid
        workspaces={context.workspaces}
        emptyNote="Ruang kerja dibuat otomatis untuk setiap tim dan unit yang aktif, serta untuk Pimpinan. Hubungi admin organisasi bila ruang kerja Anda belum tersedia."
      />
    </div>
  );
}
