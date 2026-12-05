import type { Metadata } from "next";
import Link from "next/link";
import { FolderKanban, LockKeyhole } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  PROJECT_TABS,
  PROJECT_TAB_LABELS,
  parseProjectTab,
  projectTabHref,
} from "@/lib/projects";
import { loadProjectDetail } from "@/lib/projects.server";
import { PageHeader } from "@/components/weact/page-header";
import { EmptyState } from "@/components/weact/empty-state";
import { Button } from "@/components/ui/button";
import { ProjectStatusBadge } from "@/components/weact/projects/project-status-badge";
import { ProjectHeaderActions } from "@/components/weact/projects/project-header-actions";
import { ProjectSummary } from "@/components/weact/projects/project-summary";
import { ProjectKanban } from "@/components/weact/projects/project-kanban";
import {
  GanttLegendHints,
  ProjectGantt,
} from "@/components/weact/projects/project-gantt";
import { ProjectMilestones } from "@/components/weact/projects/project-milestones";
import { ProjectMembers } from "@/components/weact/projects/project-members";
import { ChangeHistory } from "@/components/weact/audit/change-history";

export const metadata: Metadata = {
  title: "Proyek",
};

type ProjectPageProps = {
  params: Promise<{ projectId: string }>;
  searchParams: Promise<{ tab?: string | string[] }>;
};

export default async function ProjectDetailPage({
  params,
  searchParams,
}: ProjectPageProps) {
  const { projectId } = await params;
  const { tab } = await searchParams;
  const activeTab = parseProjectTab(tab);
  const project = await loadProjectDetail(projectId);

  if (!project) {
    return (
      <>
        <PageHeader
          title="Proyek"
          description="Proyek, milestone, dan papan kerja tim."
        />
        <EmptyState
          className="mt-6"
          icon={<LockKeyhole className="size-5" aria-hidden="true" />}
          title="Proyek tidak ditemukan atau Anda tidak memiliki akses"
          description="Proyek mungkin sudah dihapus, atau akun Anda bukan anggota proyek ini."
          action={
            <Button asChild variant="outline" className="h-11 md:h-9">
              <Link href="/projects">
                <FolderKanban aria-hidden="true" />
                Kembali ke daftar proyek
              </Link>
            </Button>
          }
        />
      </>
    );
  }

  return (
    <>
      <PageHeader
        title={project.name}
        description={`${project.code} · ${project.unit_name ?? "Tanpa unit"} · ${project.lead_name ?? "Tanpa ketua"}`}
        meta={
          <span className="inline-flex flex-wrap items-center justify-end gap-2">
            <ProjectStatusBadge status={project.status} />
            {project.archived_at ? (
              <span className="rounded bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">
                Diarsipkan
              </span>
            ) : null}
          </span>
        }
        actions={<ProjectHeaderActions project={project} />}
      />

      <nav
        aria-label="Bagian proyek"
        className="mt-4 -mb-px flex gap-1 overflow-x-auto border-b border-border"
      >
        {PROJECT_TABS.map((item) => {
          const active = item === activeTab;

          return (
            <Link
              key={item}
              href={projectTabHref(project.id, item)}
              aria-current={active ? "page" : undefined}
              className={cn(
                "inline-flex h-11 shrink-0 items-center border-b-2 px-3 text-sm font-medium transition-colors",
                active
                  ? "border-primary text-foreground"
                  : "border-transparent text-muted-foreground hover:border-border hover:text-foreground",
              )}
            >
              {PROJECT_TAB_LABELS[item]}
            </Link>
          );
        })}
      </nav>

      <div className="mt-5">
        {activeTab === "summary" ? (
          <ProjectSummary project={project} />
        ) : null}
        {activeTab === "kanban" ? <ProjectKanban project={project} /> : null}
        {activeTab === "gantt" ? (
          <>
            <ProjectGantt project={project} />
            <GanttLegendHints />
          </>
        ) : null}
        {activeTab === "milestones" ? (
          <ProjectMilestones project={project} />
        ) : null}
        {activeTab === "members" ? (
          <ProjectMembers project={project} />
        ) : null}
        {activeTab === "history" ? (
          <ChangeHistory
            entityType="project"
            entityId={project.id}
            title="Riwayat proyek"
          />
        ) : null}
      </div>
    </>
  );
}
