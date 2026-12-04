import Link from "next/link";
import {
  CalendarClock,
  CircleCheck,
  ListChecks,
  TriangleAlert,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  formatLongDate,
  formatShortDate,
} from "@/lib/format";
import {
  getTaskTiming,
  projectBoardHref,
  projectRemainingDays,
  projectTaskHref,
  type ProjectDetailData,
} from "@/lib/projects";
import { ProjectStatusBadge } from "@/components/weact/projects/project-status-badge";
import { StatusBadge } from "@/components/weact/status-badge";
import { PriorityLabel } from "@/components/weact/priority-label";
import { InitialAvatar } from "@/components/weact/initial-avatar";

function remainingLabel(project: ProjectDetailData) {
  if (project.status === "completed") return "Proyek sudah selesai.";
  if (project.status === "cancelled") return "Proyek dibatalkan.";
  if (project.archived_at) return "Proyek diarsipkan.";

  const days = projectRemainingDays(project.due_date);

  if (days === null) return "Tenggat belum ditentukan.";
  if (days === 0) return "Tenggat hari ini.";
  if (days > 0) return `Sisa ${days} hari`;
  return `Lewat ${Math.abs(days)} hari`;
}

export function ProjectSummary({ project }: { project: ProjectDetailData }) {
  const returnTo = projectBoardHref(project.id, "summary");
  const total = project.tasks.length;
  const done = project.tasks.filter((task) => task.status === "done").length;
  const overdue = project.tasks.filter(
    (task) => getTaskTiming(task.due_date, task.status).overdue,
  ).length;
  const nextMilestone =
    project.milestones
      .filter((milestone) => milestone.status === "open")
      .sort((a, b) => a.due_date.localeCompare(b.due_date))[0] ?? null;
  const attention = project.tasks
    .filter((task) => {
      const timing = getTaskTiming(task.due_date, task.status);
      return (
        !timing.finished &&
        (timing.overdue || (timing.days !== null && timing.days <= 3))
      );
    })
    .sort((a, b) => a.due_date.localeCompare(b.due_date))
    .slice(0, 5);
  const remaining = remainingLabel(project);

  const metrics = [
    {
      label: "Total tugas",
      value: total,
      icon: ListChecks,
      tone: "text-foreground",
    },
    {
      label: "Selesai",
      value: done,
      icon: CircleCheck,
      tone: "text-status-done-foreground",
    },
    {
      label: "Terlambat",
      value: overdue,
      icon: TriangleAlert,
      tone: overdue > 0 ? "text-destructive" : "text-muted-foreground",
    },
  ];

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
      <div className="space-y-4">
        <section className="grid grid-cols-3 gap-2 md:gap-3">
          {metrics.map((metric) => {
            const Icon = metric.icon;

            return (
              <div
                key={metric.label}
                className="rounded-lg border border-border bg-card px-3 py-3 md:px-4"
              >
                <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <Icon className="size-4" aria-hidden="true" />
                  {metric.label}
                </p>
                <p
                  className={cn(
                    "mt-1 font-heading text-2xl leading-none font-semibold tnum",
                    metric.tone,
                  )}
                >
                  {metric.value}
                </p>
              </div>
            );
          })}
        </section>

        <section className="rounded-lg border border-border bg-card">
          <header className="border-b border-border px-4 py-3">
            <h2 className="font-heading text-base font-semibold">
              Perlu perhatian
            </h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Tugas terlambat atau jatuh tempo dalam tiga hari.
            </p>
          </header>

          {attention.length > 0 ? (
            <ul className="divide-y divide-border/70">
              {attention.map((task) => {
                const timing = getTaskTiming(task.due_date, task.status);

                return (
                  <li key={task.id} className="px-4 py-2.5">
                    <Link
                      href={projectTaskHref(task.id, returnTo)}
                      className="text-sm font-medium break-words underline-offset-4 hover:underline"
                    >
                      {task.title}
                    </Link>
                    <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-muted-foreground">
                      <StatusBadge status={task.status} />
                      <PriorityLabel priority={task.priority} />
                      <span
                        className={cn(
                          "tnum",
                          timing.overdue
                            ? "font-medium text-destructive"
                            : "text-muted-foreground",
                        )}
                      >
                        {timing.overdue
                          ? `Lewat ${Math.abs(timing.days ?? 0)} hari`
                          : timing.dueToday
                            ? "Jatuh tempo hari ini"
                            : `Jatuh tempo ${formatShortDate(task.due_date)}`}
                      </span>
                      {task.milestone_title ? (
                        <span className="truncate">{task.milestone_title}</span>
                      ) : null}
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="px-4 py-8 text-center text-sm text-muted-foreground">
              Tidak ada tugas yang perlu perhatian.
            </p>
          )}
        </section>
      </div>

      <div className="space-y-4">
        <section className="rounded-lg border border-border bg-card p-4">
          <h2 className="font-heading text-base font-semibold">Informasi</h2>
          <dl className="mt-3 space-y-3 text-sm">
            <div>
              <dt className="text-xs text-muted-foreground">Status</dt>
              <dd className="mt-1">
                <ProjectStatusBadge status={project.status} />
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Unit</dt>
              <dd className="mt-0.5">{project.unit_name ?? "Tanpa unit"}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Ketua proyek</dt>
              <dd className="mt-0.5 flex items-center gap-2">
                <InitialAvatar
                  name={project.lead_name ?? "?"}
                  className="size-5 text-[9px]"
                />
                <span>{project.lead_name ?? "Belum ditentukan"}</span>
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Periode</dt>
              <dd className="mt-0.5 tnum">
                {formatLongDate(project.start_date)} –{" "}
                {formatLongDate(project.due_date)}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Sisa waktu</dt>
              <dd
                className={cn(
                  "mt-0.5",
                  remaining.startsWith("Lewat") && "text-destructive",
                )}
              >
                {remaining}
              </dd>
            </div>
          </dl>
        </section>

        <section className="rounded-lg border border-border bg-card p-4">
          <h2 className="flex items-center gap-2 font-heading text-base font-semibold">
            <CalendarClock className="size-4" aria-hidden="true" />
            Milestone berikutnya
          </h2>
          {nextMilestone ? (
            <div className="mt-2">
              <Link
                href={`/projects/${project.id}?tab=milestones#milestone-${nextMilestone.id}`}
                className="text-sm font-medium underline-offset-4 hover:underline"
              >
                {nextMilestone.title}
              </Link>
              <p className="mt-1 text-xs text-muted-foreground tnum">
                {formatLongDate(nextMilestone.due_date)} ·{" "}
                {nextMilestone.task_done}/{nextMilestone.task_total} tugas
              </p>
            </div>
          ) : (
            <p className="mt-2 text-sm text-muted-foreground">
              Tidak ada milestone berjalan.
            </p>
          )}
        </section>

        <section className="rounded-lg border border-border bg-card p-4">
          <h2 className="font-heading text-base font-semibold">Deskripsi</h2>
          {project.description ? (
            <p className="mt-2 text-sm leading-relaxed whitespace-pre-line text-muted-foreground">
              {project.description}
            </p>
          ) : (
            <p className="mt-2 text-sm text-muted-foreground">
              Belum ada deskripsi proyek.
            </p>
          )}
        </section>

        {project.tasks.length === 0 ? (
          <section className="rounded-lg border border-dashed border-border bg-card p-4 text-center">
            <p className="text-sm font-medium">Belum ada tugas di proyek ini</p>
            <p className="mt-1 text-xs text-muted-foreground">
              Tambahkan tugas dari papan Kanban agar progres proyek terhitung.
            </p>
            <Link
              href={`/projects/${project.id}?tab=kanban`}
              className="mt-3 inline-flex h-11 items-center text-sm font-medium text-primary underline-offset-4 hover:underline md:h-8"
            >
              Buka Kanban
            </Link>
          </section>
        ) : null}
      </div>
    </div>
  );
}
