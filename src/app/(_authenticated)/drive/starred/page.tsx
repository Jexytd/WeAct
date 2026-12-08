import type { Metadata } from "next";
import { Star } from "lucide-react";
import { requireProfile } from "@/lib/auth";
import { getDriveStarredData } from "@/lib/drive.server";
import { EmptyState } from "@/components/weact/empty-state";
import { DriveCollectionBrowser } from "@/components/weact/drive/drive-browser";

export const metadata: Metadata = {
  title: "Berbintang",
};

export default async function DriveStarredPage() {
  const [profile, entries] = await Promise.all([
    requireProfile(),
    getDriveStarredData(),
  ]);

  return (
    <DriveCollectionBrowser
      title="Berbintang"
      subtitle={
        entries.length > 0
          ? `${entries.length} item berbintang`
          : undefined
      }
      entries={entries}
      profileId={profile.id}
      empty={
        <EmptyState
          icon={<Star className="size-5" aria-hidden="true" />}
          title="Belum ada item berbintang"
          description="Beri bintang pada berkas atau folder yang sering Anda buka agar mudah ditemukan kembali."
        />
      }
    />
  );
}
