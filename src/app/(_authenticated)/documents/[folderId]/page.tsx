import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getFolderPageData } from "@/lib/documents.server";
import { FolderView } from "@/components/weact/documents/folder-view";

type PageProps = {
  params: Promise<{ folderId: string }>;
};

export async function generateMetadata({
  params,
}: PageProps): Promise<Metadata> {
  const { folderId } = await params;
  const supabase = await createClient();
  const data = await getFolderPageData(supabase, folderId);

  return {
    title: data ? data.folder.name : "Dokumen",
  };
}

export default async function FolderPage({ params }: PageProps) {
  const { folderId } = await params;
  const profile = await requireProfile();
  const supabase = await createClient();
  const data = await getFolderPageData(supabase, folderId);

  if (!data) notFound();

  return (
    <FolderView
      folder={data.folder}
      unitName={data.unit_name}
      breadcrumb={data.breadcrumb}
      documents={data.documents}
      siblingFolders={data.siblingFolders}
      capabilities={data.capabilities}
      profileId={profile.id}
      profileRole={profile.role}
    />
  );
}
