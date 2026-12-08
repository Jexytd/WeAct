import type { Metadata } from "next";
import { Clock3 } from "lucide-react";
import { requireProfile } from "@/lib/auth";
import { getDriveRecentData } from "@/lib/drive.server";
import { EmptyState } from "@/components/weact/empty-state";
import { DriveCollectionBrowser } from "@/components/weact/drive/drive-browser";
import type { DriveListEntry } from "@/lib/drive";

export const metadata: Metadata = {
  title: "Terbaru",
};

export default async function DriveRecentPage() {
  const [profile, files] = await Promise.all([
    requireProfile(),
    getDriveRecentData(),
  ]);
  const entries: DriveListEntry[] = files.map((file) => ({
    type: "file",
    file,
  }));

  return (
    <DriveCollectionBrowser
      title="Terbaru"
      subtitle={
        entries.length > 0
          ? `${entries.length} berkas terbaru yang dapat Anda akses`
          : undefined
      }
      entries={entries}
      profileId={profile.id}
      empty={
        <EmptyState
          icon={<Clock3 className="size-5" aria-hidden="true" />}
          title="Belum ada berkas terbaru"
          description="Berkas yang baru diunggah atau diubah akan muncul di sini."
        />
      }
    />
  );
}
