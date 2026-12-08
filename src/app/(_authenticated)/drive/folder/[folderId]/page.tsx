import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getDriveFolderPageData } from "@/lib/drive.server";
import { DriveFolderBrowser } from "@/components/weact/drive/drive-browser";

type PageProps = {
  params: Promise<{ folderId: string }>;
};

export async function generateMetadata({
  params,
}: PageProps): Promise<Metadata> {
  const { folderId } = await params;
  const supabase = await createClient();
  const data = await getDriveFolderPageData(supabase, folderId);

  return { title: data ? data.folder.name : "Folder" };
}

export default async function DriveFolderPage({ params }: PageProps) {
  const { folderId } = await params;
  const supabase = await createClient();
  const data = await getDriveFolderPageData(supabase, folderId);

  if (!data) notFound();

  return <DriveFolderBrowser page={data} />;
}
