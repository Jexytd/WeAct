import Link from "next/link";
import { FolderX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/weact/empty-state";

export default function DocumentFolderNotFound() {
  return (
    <EmptyState
      className="mt-6"
      icon={<FolderX className="size-8" aria-hidden="true" />}
      title="Folder tidak ditemukan"
      description="Folder ini tidak tersedia atau Anda tidak memiliki akses."
      action={
        <Button asChild variant="outline">
          <Link href="/documents">Kembali ke dokumen</Link>
        </Button>
      }
    />
  );
}
