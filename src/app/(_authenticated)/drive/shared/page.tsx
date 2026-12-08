import type { Metadata } from "next";
import { Users } from "lucide-react";
import { requireProfile } from "@/lib/auth";
import { getDriveSharedData } from "@/lib/drive.server";
import { EmptyState } from "@/components/weact/empty-state";
import { DriveCollectionBrowser } from "@/components/weact/drive/drive-browser";

export const metadata: Metadata = {
  title: "Dibagikan dengan saya",
};

export default async function DriveSharedPage() {
  const [profile, entries] = await Promise.all([
    requireProfile(),
    getDriveSharedData(),
  ]);

  return (
    <DriveCollectionBrowser
      title="Dibagikan dengan saya"
      subtitle={
        entries.length > 0
          ? `${entries.length} item yang dibagikan kepada Anda`
          : undefined
      }
      entries={entries}
      profileId={profile.id}
      empty={
        <EmptyState
          icon={<Users className="size-5" aria-hidden="true" />}
          title="Belum ada item yang dibagikan"
          description="Folder atau berkas yang dibagikan langsung kepada Anda atau tim/unit Anda akan muncul di sini."
        />
      }
    />
  );
}
