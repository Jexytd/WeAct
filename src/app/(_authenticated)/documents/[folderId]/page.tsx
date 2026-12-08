import { redirect } from "next/navigation";

type PageProps = {
  params: Promise<{ folderId: string }>;
  searchParams: Promise<{ doc?: string }>;
};

export default async function DocumentsFolderPage({
  params,
  searchParams,
}: PageProps) {
  const [{ folderId }, query] = await Promise.all([params, searchParams]);

  if (query.doc) {
    redirect(`/drive/file/${query.doc}`);
  }

  redirect(`/drive/folder/${folderId}`);
}
