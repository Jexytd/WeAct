import type { Metadata } from "next";
import { getDriveTrashData } from "@/lib/drive.server";
import {
  DrivePageHeader,
  DriveSearchBar,
} from "@/components/weact/drive/drive-header";
import { DriveTrashView } from "@/components/weact/drive/drive-trash";

export const metadata: Metadata = {
  title: "Tempat sampah",
};

export default async function DriveTrashPage() {
  const entries = await getDriveTrashData();

  return (
    <div className="space-y-5">
      <DrivePageHeader
        title="Tempat sampah"
        subtitle={
          entries.length > 0
            ? `${entries.length} item menunggu pemulihan atau penghapusan permanen.`
            : "Tidak ada item di Tempat sampah."
        }
        search={<DriveSearchBar />}
      />
      <DriveTrashView entries={entries} />
    </div>
  );
}
