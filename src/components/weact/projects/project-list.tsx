"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  Archive,
  ArchiveRestore,
  FolderKanban,
  Plus,
  Search,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { subtreeIds } from "@/lib/tree";
import { projectRiskState } from "@/lib/leadership";
import {
  PROJECT_STATUSES,
  PROJECT_STATUS_LABELS,
  isProjectOverdue,
  type ProjectDrilldown,
  type ProjectListItem,
  type ProjectPersonOption,
  type ProjectStatus,
  type ProjectUnitOption,
} from "@/lib/projects";
import { formatShortDate } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { EmptyState } from "@/components/weact/empty-state";
import { InitialAvatar } from "@/components/weact/initial-avatar";
import { ProjectFormDialog } from "@/components/weact/projects/project-form-dialog";
import { ProjectStatusBadge } from "@/components/weact/projects/project-status-badge";

type ScopeFilter = "all" | "mine";

type ProjectListProps = {
  projects: ProjectListItem[];
  units: ProjectUnitOption[];
  people: ProjectPersonOption[];
  canCreate: boolean;
  currentUserId: string;
  defaultUnitId: string | null;
  initialFilters: ProjectDrilldown;
};

function periodLabel(project: ProjectListItem) {
  return `${formatShortDate(project.start_date)} – ${formatShortDate(project.due_date)}`;
}

export function ProjectList({
  projects,
  units,
  people,
  canCreate,
  currentUserId,
  defaultUnitId,
  initialFilters,
}: ProjectListProps) {
  const [query, setQuery] = useState("");
  const [scope, setScope] = useState<ScopeFilter>("all");
  const [statusFilter, setStatusFilter] = useState<"all" | ProjectStatus>(
    "all",
  );
  const [unitFilterId, setUnitFilterId] = useState(
    initialFilters.unitId &&
      units.some((unit) => unit.id === initialFilters.unitId)
      ? initialFilters.unitId
      : "all",
  );
  const [atRiskOnly, setAtRiskOnly] = useState(initialFilters.atRisk);
  const [showArchived, setShowArchived] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);

  const unitScope = useMemo(() => {
    if (unitFilterId === "all") return null;
    if (!initialFilters.includeChildren) return new Set([unitFilterId]);
    return subtreeIds(units, unitFilterId);
  }, [units, unitFilterId, initialFilters.includeChildren]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();

    return projects.filter((project) => {
      if (!showArchived && project.archived_at !== null) return false;
      if (scope === "mine" && !project.is_member) return false;
      if (statusFilter !== "all" && project.status !== statusFilter) {
        return false;
      }
      if (unitScope && !unitScope.has(project.unit_id)) {
        return false;
      }
      if (atRiskOnly) {
        const risk = projectRiskState({
          status: project.status,
          start_date: project.start_date,
          due_date: project.due_date,
          progress_percent: project.progress.percent,
        });
        if (!risk.atRisk) return false;
      }

      if (needle) {
        const haystack = [
          project.name,
          project.code,
          project.lead_name ?? "",
          project.unit_name ?? "",
        ]
          .join(" ")
          .toLowerCase();

        if (!haystack.includes(needle)) return false;
      }

      return true;
    });
  }, [projects, showArchived, scope, statusFilter, unitScope, atRiskOnly, query]);

  const archivedCount = projects.filter(
    (project) => project.archived_at !== null,
  ).length;

  const availableCount = projects.filter(
    (project) => showArchived || project.archived_at === null,
  ).length;

  function resetFilters() {
    setQuery("");
    setScope("all");
    setStatusFilter("all");
    setUnitFilterId("all");
    setAtRiskOnly(false);
    setShowArchived(false);
  }

  return (
    <section className="mt-6 overflow-hidden rounded-lg border border-border bg-card">
      <header className="border-b border-border px-4 py-3.5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-heading text-lg leading-snug font-semibold">
              Daftar proyek
            </h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Proyek yang sedang disiapkan, berjalan, dan selesai.
            </p>
          </div>
          {canCreate ? (
            <Button
              type="button"
              className="h-11 md:h-8"
              onClick={() => setCreateOpen(true)}
            >
              <Plus aria-hidden="true" />
              Proyek baru
            </Button>
          ) : null}
        </div>

        {initialFilters.unitId || initialFilters.atRisk ? (
          <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
            <span>
              Disaring dari Dashboard Pimpinan
              {atRiskOnly ? " (proyek berisiko)" : ""}.
            </span>
            <Link
              href="/projects"
              className="font-medium text-foreground underline underline-offset-4"
            >
              Hapus saringan
            </Link>
          </p>
        ) : null}

        <div className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,0.9fr)_minmax(0,1fr)_minmax(0,0.9fr)_auto]">
          <div className="relative">
            <Search
              className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Cari nama, kode, atau ketua"
              aria-label="Cari proyek"
              className="h-11 w-full pl-8 md:h-9"
            />
          </div>

          <Select
            value={scope}
            onValueChange={(value) => setScope(value as ScopeFilter)}
          >
            <SelectTrigger
              aria-label="Saring lingkup proyek"
              className="h-11 w-full md:h-9"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Semua proyek</SelectItem>
              <SelectItem value="mine">Proyek saya</SelectItem>
            </SelectContent>
          </Select>

          <Select
            value={statusFilter}
            onValueChange={(value) =>
              setStatusFilter(value as "all" | ProjectStatus)
            }
          >
            <SelectTrigger
              aria-label="Saring status proyek"
              className="h-11 w-full md:h-9"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Semua status</SelectItem>
              {PROJECT_STATUSES.map((status) => (
                <SelectItem key={status} value={status}>
                  {PROJECT_STATUS_LABELS[status]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select value={unitFilterId} onValueChange={setUnitFilterId}>
            <SelectTrigger
              aria-label="Saring unit proyek"
              className="h-11 w-full md:h-9"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Semua unit</SelectItem>
              {units.map((unit) => (
                <SelectItem key={unit.id} value={unit.id}>
                  {unit.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Button
            type="button"
            variant={showArchived ? "secondary" : "outline"}
            aria-pressed={showArchived}
            className="h-11 justify-start md:h-9"
            onClick={() => setShowArchived((value) => !value)}
          >
            {showArchived ? (
              <ArchiveRestore aria-hidden="true" />
            ) : (
              <Archive aria-hidden="true" />
            )}
            Tampilkan arsip
            {archivedCount > 0 ? (
              <span className="tnum text-xs text-muted-foreground">
                {archivedCount}
              </span>
            ) : null}
          </Button>
        </div>

        <p className="mt-2 text-xs text-muted-foreground tnum">
          Menampilkan {filtered.length} dari {projects.length} proyek
        </p>
      </header>

      {filtered.length > 0 ? (
        <>
          <div className="hidden grid-cols-[5.5rem_minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.2fr)_minmax(0,1fr)_6.5rem] gap-4 border-b border-border bg-muted/40 px-4 py-2 text-xs font-medium text-muted-foreground lg:grid">
            <span>Kode</span>
            <span>Nama</span>
            <span>Unit</span>
            <span>Ketua</span>
            <span>Periode</span>
            <span>Progres</span>
            <span>Status</span>
          </div>

          <ul className="divide-y divide-border/70">
            {filtered.map((project) => (
              <ProjectRow key={project.id} project={project} />
            ))}
          </ul>
        </>
      ) : availableCount === 0 ? (
        <EmptyState
          className="rounded-none border-0 bg-transparent py-10"
          icon={<FolderKanban className="size-5" aria-hidden="true" />}
          title="Belum ada proyek"
          description={
            canCreate
              ? "Buat proyek pertama, tetapkan ketua, lalu pecah pekerjaannya menjadi tugas dan milestone."
              : "Proyek yang melibatkan Anda akan muncul di sini."
          }
          action={
            canCreate ? (
              <Button
                type="button"
                className="h-11 md:h-9"
                onClick={() => setCreateOpen(true)}
              >
                <Plus aria-hidden="true" />
                Proyek baru
              </Button>
            ) : undefined
          }
        />
      ) : (
        <EmptyState
          className="rounded-none border-0 bg-transparent py-10"
          icon={<Search className="size-5" aria-hidden="true" />}
          title="Tidak ada proyek yang cocok"
          description="Ubah kata kunci atau saringan untuk melihat proyek lain."
          action={
            <Button
              type="button"
              variant="outline"
              className="h-11 md:h-9"
              onClick={resetFilters}
            >
              Hapus filter
            </Button>
          }
        />
      )}

      <ProjectFormDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        project={null}
        units={units}
        people={people}
        defaultUnitId={defaultUnitId}
        currentUserId={currentUserId}
      />
    </section>
  );
}

function ProjectRow({ project }: { project: ProjectListItem }) {
  const overdue = isProjectOverdue(project.due_date, project.status);
  const archived = project.archived_at !== null;

  return (
    <li className={cn("px-4 py-3 hover:bg-muted/30", archived && "bg-muted/20")}>
      <div className="lg:hidden">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <Link
              href={`/projects/${project.id}`}
              className="inline-flex min-h-11 items-center text-sm font-medium break-words text-foreground underline-offset-4 hover:underline md:min-h-0"
            >
              {project.name}
            </Link>
            <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
              <span className="font-mono">{project.code}</span>
              <span aria-hidden="true">·</span>
              <span>{project.unit_name ?? "Tanpa unit"}</span>
              {archived ? (
                <span className="rounded bg-muted px-1.5 py-0.5">
                  Diarsipkan
                </span>
              ) : null}
            </p>
          </div>
          <ProjectStatusBadge status={project.status} />
        </div>

        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-muted-foreground">
          <span className="inline-flex min-w-0 items-center gap-1.5">
            {project.lead_name ? (
              <InitialAvatar
                name={project.lead_name}
                className="size-5 text-[9px]"
              />
            ) : null}
            <span className="truncate">
              {project.lead_name ?? "Tanpa ketua"}
            </span>
          </span>
          <span className={cn("tnum", overdue && "font-medium text-destructive")}>
            {periodLabel(project)}
          </span>
          {overdue ? (
            <span className="inline-flex items-center rounded bg-status-overdue px-1.5 py-0.5 text-[10px] font-medium text-status-overdue-foreground">
              Melewati jadwal
            </span>
          ) : null}
        </div>

        <div className="mt-2 max-w-64">
          <Progress
            value={project.progress.percent}
            aria-label={`Progres ${project.name}`}
          />
          <p className="mt-1 flex items-center justify-between gap-2 text-xs text-muted-foreground tnum">
            <span>{project.progress.label}</span>
            <span>{project.progress.percent}%</span>
          </p>
        </div>
      </div>

      <div className="hidden grid-cols-[5.5rem_minmax(0,1.9fr)_minmax(0,0.9fr)_minmax(0,1.3fr)_minmax(0,1.25fr)_minmax(0,1fr)_6.5rem] items-center gap-4 lg:grid">
        <span className="font-mono text-xs text-muted-foreground">
          {project.code}
        </span>

        <div className="min-w-0">
          <Link
            href={`/projects/${project.id}`}
            className="text-sm font-medium break-words text-foreground underline-offset-4 hover:underline"
          >
            {project.name}
          </Link>
          {archived ? (
            <span className="ml-2 rounded bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground">
              Diarsipkan
            </span>
          ) : null}
          {project.description ? (
            <p className="mt-0.5 line-clamp-1 text-xs text-muted-foreground">
              {project.description}
            </p>
          ) : null}
        </div>

        <span className="truncate text-sm text-muted-foreground">
          {project.unit_name ?? "Tanpa unit"}
        </span>

        <span className="inline-flex min-w-0 items-center gap-2 text-sm text-muted-foreground">
          {project.lead_name ? (
            <InitialAvatar
              name={project.lead_name}
              className="size-6 text-[10px]"
            />
          ) : null}
          <span className="truncate">{project.lead_name ?? "Tanpa ketua"}</span>
        </span>

        <span
          className={cn(
            "text-sm tnum",
            overdue
              ? "font-medium text-destructive"
              : "text-muted-foreground",
          )}
        >
          {periodLabel(project)}
          {overdue ? (
            <span className="mt-0.5 inline-flex items-center rounded bg-status-overdue px-1.5 py-0.5 text-[10px] font-medium text-status-overdue-foreground">
              Melewati jadwal
            </span>
          ) : null}
        </span>

        <div>
          <p className="text-xs text-muted-foreground tnum">
            {project.progress.label} · {project.progress.percent}%
          </p>
          <Progress
            value={project.progress.percent}
            className="mt-1.5"
            aria-label={`Progres ${project.name}`}
          />
        </div>

        <ProjectStatusBadge status={project.status} />
      </div>
    </li>
  );
}
