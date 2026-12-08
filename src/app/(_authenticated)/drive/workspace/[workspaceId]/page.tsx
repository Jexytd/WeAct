import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getDriveWorkspacePageData } from "@/lib/drive.server";
import { DriveFolderBrowser } from "@/components/weact/drive/drive-browser";

type PageProps = {
  params: Promise<{ workspaceId: string }>;
};

export async function generateMetadata({
  params,
}: PageProps): Promise<Metadata> {
  const { workspaceId } = await params;
  const data = await getDriveWorkspacePageData(workspaceId);

  return { title: data ? data.workspace.name : "Ruang kerja" };
}

export default async function DriveWorkspacePage({ params }: PageProps) {
  const { workspaceId } = await params;
  const data = await getDriveWorkspacePageData(workspaceId);

  if (!data) notFound();

  return <DriveFolderBrowser page={data.page} title={data.workspace.name} />;
}
