import Link from "next/link";
import { FolderX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/weact/empty-state";
import { DRIVE_DENIED_MESSAGE } from "@/lib/drive";

export default function DriveNotFound() {
  return (
    <EmptyState
      icon={<FolderX className="size-5" aria-hidden="true" />}
      title={DRIVE_DENIED_MESSAGE}
      description="Folder atau ruang kerja mungkin telah dipindahkan, dihapus, atau aksesnya dibatasi oleh pemilik."
      action={
        <Button asChild variant="outline">
          <Link href="/drive">Kembali ke Drive saya</Link>
        </Button>
      }
    />
  );
}
