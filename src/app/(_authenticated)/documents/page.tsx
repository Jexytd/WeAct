import { redirect } from "next/navigation";

type PageProps = {
  searchParams: Promise<{ lihat?: string }>;
};

export default async function DocumentsPage({ searchParams }: PageProps) {
  const params = await searchParams;

  redirect(params.lihat === "sampah" ? "/drive/trash" : "/drive");
}
