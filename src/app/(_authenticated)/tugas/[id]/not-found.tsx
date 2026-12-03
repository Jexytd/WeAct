import Link from "next/link";
import { FileQuestion } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/weact/empty-state";
import { PageHeader } from "@/components/weact/page-header";

export default function TaskNotFound() {
  return (
    <>
      <PageHeader
        title="Tugas tidak ditemukan"
        description="Tautan mungkin sudah tidak berlaku, atau tugas ini berada di luar jangkauan Anda."
      />
      <EmptyState
        className="mt-6"
        icon={<FileQuestion className="size-5" aria-hidden="true" />}
        title="Tidak ada tugas di alamat ini"
        description="Kembali ke daftar untuk melihat tugas yang dapat Anda akses."
        action={
          <Button asChild className="h-11 md:h-9">
            <Link href="/tugas">Kembali ke daftar tugas</Link>
          </Button>
        }
      />
    </>
  );
}
