import type { Metadata } from "next";
import Link from "next/link";
import { FileWarning } from "lucide-react";
import { requireProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getDriveFileDetail } from "@/lib/drive.server";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/weact/empty-state";
import { DriveFileView } from "@/components/weact/drive/drive-file-view";

type PageProps = {
  params: Promise<{ fileId: string }>;
};

export const metadata: Metadata = {
  title: "Berkas",
};

export default async function DriveFilePage({ params }: PageProps) {
  const { fileId } = await params;
  await requireProfile();
  const supabase = await createClient();
  const result = await getDriveFileDetail(supabase, fileId);

  if (!result.ok) {
    return (
      <EmptyState
        icon={<FileWarning className="size-5" aria-hidden="true" />}
        title="Berkas tidak dapat dibuka"
        description={result.error}
        action={
          <Button asChild variant="outline">
            <Link href="/drive">Kembali ke Drive saya</Link>
          </Button>
        }
      />
    );
  }

  return <DriveFileView detail={result.detail} />;
}
