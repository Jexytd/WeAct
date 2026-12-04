import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import {
  getDocumentsContext,
  getFirstFolderId,
  getTrashPageData,
} from "@/lib/documents.server";
import { DocumentsEmpty } from "@/components/weact/documents/documents-empty";
import { TrashView } from "@/components/weact/documents/trash-view";

export const metadata: Metadata = {
  title: "Dokumen",
};

type PageProps = {
  searchParams: Promise<{ lihat?: string }>;
};

export default async function DocumentsPage({ searchParams }: PageProps) {
  const params = await searchParams;

  if (params.lihat === "sampah") {
    const supabase = await createClient();
    const data = await getTrashPageData(supabase);

    return (
      <TrashView
        documents={data.documents}
        canPermanentDelete={data.canPermanentDelete}
      />
    );
  }

  const firstFolderId = await getFirstFolderId();

  if (firstFolderId) {
    redirect(`/documents/${firstFolderId}`);
  }

  const context = await getDocumentsContext();

  return (
    <DocumentsEmpty
      units={context.nav.createUnits}
      folders={context.folders}
      canCreate={context.nav.canCreateFolder}
    />
  );
}
