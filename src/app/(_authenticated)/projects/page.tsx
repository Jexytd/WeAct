import type { Metadata } from "next";
import Link from "next/link";
import { TriangleAlert } from "lucide-react";
import { loadProjectsPage } from "@/lib/projects.server";
import { PageHeader } from "@/components/weact/page-header";
import { EmptyState } from "@/components/weact/empty-state";
import { Button } from "@/components/ui/button";
import { ProjectList } from "@/components/weact/projects/project-list";

export const metadata: Metadata = {
  title: "Proyek",
};

export default async function ProjectsPage() {
  const data = await loadProjectsPage();

  if (!data) {
    return (
      <>
        <PageHeader
          title="Proyek"
          description="Proyek, milestone, dan papan kerja tim."
        />
        <EmptyState
          className="mt-6"
          icon={<TriangleAlert className="size-5" aria-hidden="true" />}
          title="Daftar proyek belum dapat dimuat"
          description="Terjadi kendala saat mengambil data. Coba lagi beberapa saat."
          action={
            <Button asChild variant="outline" className="h-11 md:h-9">
              <Link href="/projects">Coba lagi</Link>
            </Button>
          }
        />
      </>
    );
  }

  const archivedCount = data.projects.filter(
    (project) => project.archived_at !== null,
  ).length;

  return (
    <>
      <PageHeader
        title="Proyek"
        description="Proyek, milestone, dan papan kerja tim."
        meta={
          <span>
            {data.projects.length} proyek
            {archivedCount > 0 ? ` · ${archivedCount} diarsipkan` : ""}
          </span>
        }
      />

      <ProjectList
        projects={data.projects}
        units={data.units}
        people={data.people}
        canCreate={data.canCreate}
        currentUserId={data.currentUserId}
        defaultUnitId={data.defaultUnitId}
      />
    </>
  );
}
