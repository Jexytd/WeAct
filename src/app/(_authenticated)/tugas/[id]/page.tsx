import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft, TriangleAlert } from "lucide-react";
import { z } from "zod";
import { requireProfile } from "@/lib/auth";
import {
  daysUntil,
  formatRelative,
  formatShortDate,
  isOverdue,
} from "@/lib/format";
import {
  STATUS_LABELS,
  canCreateTasks,
  seesAllTasks,
  type AppRole,
  type TaskPriority,
  type TaskStatus,
} from "@/lib/roles";
import { createClient } from "@/lib/supabase/server";
import { getTaskAccess, type TaskEditSource, type TaskPersonOption } from "@/lib/task";
import { subtreeIds } from "@/lib/tree";
import { cn } from "@/lib/utils";
import { EmptyState } from "@/components/weact/empty-state";
import { InitialAvatar } from "@/components/weact/initial-avatar";
import { PageHeader } from "@/components/weact/page-header";
import { PriorityLabel } from "@/components/weact/priority-label";
import { TaskCollaborators } from "@/components/weact/tasks/task-collaborators";
import { TaskDetailActions } from "@/components/weact/tasks/task-detail-actions";
import { TaskStatusPanel } from "@/components/weact/tasks/task-status-panel";
import { TaskSubtasks } from "@/components/weact/tasks/task-subtasks";

export const metadata: Metadata = {
  title: "Detail tugas",
};

type PageProps = {
  params: Promise<{ id: string }>;
};

type DetailTaskRow = {
  id: string;
  title: string;
  description: string | null;
  status: TaskStatus;
  priority: TaskPriority;
  progress: number | null;
  start_date: string;
  due_date: string;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
  creator_id: string;
  assignee_id: string | null;
  unit_id: string;
  parent_task_id: string | null;
  assignee: { id: string; full_name: string } | null;
  creator: { id: string; full_name: string } | null;
  unit: { id: string; name: string } | null;
};

type HistoryRow = {
  id: number;
  from_status: TaskStatus | null;
  to_status: TaskStatus;
  note: string | null;
  created_at: string;
  changer: { id: string; full_name: string } | null;
};

type SubtaskQueryRow = {
  id: string;
  title: string;
  status: TaskStatus;
  priority: TaskPriority;
  progress: number | null;
  due_date: string;
  assignee: { id: string; full_name: string } | null;
};

type CollaboratorQueryRow = {
  profile_id: string;
  profile: { id: string; full_name: string; role: AppRole } | null;
};

const HISTORY_DOT: Record<TaskStatus, string> = {
  todo: "bg-status-todo-foreground/45",
  in_progress: "bg-status-progress-foreground",
  on_hold: "bg-status-hold-foreground",
  completed: "bg-status-done-foreground",
};

function dueNote(dueDate: string, status: TaskStatus) {
  if (status === "completed") return null;

  const days = daysUntil(dueDate);
  if (days === null) return null;
  if (days < 0) return `lewat ${Math.abs(days)} hari`;
  if (days === 0) return "hari ini";
  if (days === 1) return "besok";
  return null;
}

export default async function TaskDetailPage({ params }: PageProps) {
  const { id } = await params;

  if (!z.uuid().safeParse(id).success) {
    notFound();
  }

  const profile = await requireProfile();
  const supabase = await createClient();

  const { data: taskData, error: taskError } = await supabase
    .from("tasks")
    .select(
      `id, title, description, status, priority, progress,
       start_date, due_date, completed_at, created_at, updated_at,
       creator_id, assignee_id, unit_id, parent_task_id,
       assignee:profiles!tasks_assignee_id_fkey(id, full_name),
       creator:profiles!tasks_creator_id_fkey(id, full_name),
       unit:units!tasks_unit_id_fkey(id, name)`,
    )
    .eq("id", id)
    .maybeSingle();

  if (taskError) {
    console.error("TaskDetailPage: failed to load task", taskError.message);
  }

  if (!taskError && !taskData) {
    notFound();
  }

  if (taskError || !taskData) {
    return (
      <>
        <Link
          href="/tugas"
          className="inline-flex min-h-11 items-center gap-1 text-xs text-muted-foreground hover:text-foreground md:min-h-0"
        >
          <ChevronLeft className="size-3.5" aria-hidden="true" />
          Daftar tugas
        </Link>
        <EmptyState
          className="mt-6"
          icon={<TriangleAlert className="size-5" aria-hidden="true" />}
          title="Tugas belum dapat dimuat"
          description="Terjadi kendala saat mengambil data. Muat ulang halaman untuk mencoba lagi."
        />
      </>
    );
  }

  const task = taskData as unknown as DetailTaskRow;

  const [
    unitsResult,
    peopleResult,
    collaboratorsResult,
    historyResult,
    subtasksResult,
    parentResult,
  ] = await Promise.all([
    supabase.from("units").select("id, name, parent_id").order("name"),
    supabase
      .from("profiles")
      .select("id, full_name, role, unit_id")
      .eq("is_active", true)
      .order("full_name"),
    supabase
      .from("task_collaborators")
      .select(
        "profile_id, profile:profiles!task_collaborators_profile_id_fkey(id, full_name, role)",
      )
      .eq("task_id", task.id),
    supabase
      .from("task_status_history")
      .select(
        "id, from_status, to_status, note, created_at, changer:profiles!task_status_history_changed_by_fkey(id, full_name)",
      )
      .eq("task_id", task.id)
      .order("created_at", { ascending: false }),
    supabase
      .from("tasks")
      .select(
        `id, title, status, priority, progress, due_date,
         assignee:profiles!tasks_assignee_id_fkey(id, full_name)`,
      )
      .eq("parent_task_id", task.id)
      .order("due_date", { ascending: true }),
    task.parent_task_id
      ? supabase
          .from("tasks")
          .select("id, title")
          .eq("id", task.parent_task_id)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
  ]);

  const loadError =
    unitsResult.error ||
    peopleResult.error ||
    collaboratorsResult.error ||
    historyResult.error ||
    subtasksResult.error ||
    parentResult.error;

  if (loadError) {
    console.error("TaskDetailPage: failed to load task detail", loadError.message);

    return (
      <>
        <Link
          href="/tugas"
          className="inline-flex min-h-11 items-center gap-1 text-xs text-muted-foreground hover:text-foreground md:min-h-0"
        >
          <ChevronLeft className="size-3.5" aria-hidden="true" />
          Daftar tugas
        </Link>
        <EmptyState
          className="mt-6"
          icon={<TriangleAlert className="size-5" aria-hidden="true" />}
          title="Rincian tugas belum dapat dimuat"
          description="Terjadi kendala saat mengambil data. Muat ulang halaman untuk mencoba lagi."
        />
      </>
    );
  }

  const units = unitsResult.data ?? [];
  const people: TaskPersonOption[] = peopleResult.data ?? [];
  const history = (historyResult.data ?? []) as unknown as HistoryRow[];
  const subtaskRows = (subtasksResult.data ?? []) as unknown as SubtaskQueryRow[];
  const parent = (parentResult.data as { id: string; title: string } | null) ?? null;

  const collaboratorRows = (collaboratorsResult.data ??
    []) as unknown as CollaboratorQueryRow[];
  const collaboratorIds = collaboratorRows.map((row) => row.profile_id);
  const collaborators = collaboratorRows
    .filter((row) => row.profile !== null)
    .map((row) => ({
      profile_id: row.profile_id,
      full_name: row.profile!.full_name,
      role: row.profile!.role,
    }));

  const seesAll = seesAllTasks(profile.role);
  const accessibleUnits = subtreeIds(units, profile.unit_id);
  const unitAccess = accessibleUnits.has(task.unit_id);

  const access = getTaskAccess({
    role: profile.role,
    profileId: profile.id,
    creatorId: task.creator_id,
    assigneeId: task.assignee_id,
    collaboratorIds,
    unitAccess,
  });

  const formUnits = seesAll
    ? units
    : units.filter((unit) => accessibleUnits.has(unit.id));

  const assignablePeople = seesAll
    ? people
    : people.filter(
        (person) => person.unit_id && accessibleUnits.has(person.unit_id),
      );

  const collaboratorCandidates = assignablePeople.filter(
    (person) =>
      person.id !== task.assignee_id &&
      person.id !== profile.id &&
      !collaboratorIds.includes(person.id),
  );

  const editSource: TaskEditSource = {
    id: task.id,
    title: task.title,
    description: task.description,
    unit_id: task.unit_id,
    assignee_id: task.assignee_id,
    priority: task.priority,
    start_date: task.start_date,
    due_date: task.due_date,
    parent_task_id: task.parent_task_id,
  };

  const overdue = isOverdue(task.due_date, task.status);
  const overdueNote = dueNote(task.due_date, task.status);
  const isSubtask = task.parent_task_id !== null;
  const taskUnitEditable = formUnits.some((unit) => unit.id === task.unit_id);
  const canAddSubtask =
    !isSubtask &&
    canCreateTasks(profile.role) &&
    (seesAll || unitAccess);

  const creatorName = task.creator?.full_name ?? "Pengguna tidak dikenal";
  const unitName = task.unit?.name ?? "Tanpa unit";

  return (
    <>
      <Link
        href="/tugas"
        className="inline-flex min-h-11 items-center gap-1 text-xs text-muted-foreground transition-colors hover:text-foreground md:min-h-0"
      >
        <ChevronLeft className="size-3.5" aria-hidden="true" />
        Daftar tugas
      </Link>

      <PageHeader
        className="mt-2"
        title={task.title}
        description={`Dibuat oleh ${creatorName} · ${unitName}`}
        meta={
          overdue ? (
            <span className="font-medium text-destructive">
              Terlambat{overdueNote ? `, ${overdueNote}` : ""}
            </span>
          ) : null
        }
        actions={
          <TaskDetailActions
            task={editSource}
            units={formUnits}
            people={assignablePeople}
            defaultUnitId={formUnits[0]?.id ?? null}
            canEdit={access.canEditFields && taskUnitEditable}
            canDelete={access.canDelete}
          />
        }
      />

      {parent ? (
        <p className="mt-3 text-xs text-muted-foreground">
          Bagian dari{" "}
          <Link
            href={`/tugas/${parent.id}`}
            className="font-medium text-foreground underline-offset-4 hover:underline"
          >
            {parent.title}
          </Link>
        </p>
      ) : null}

      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,20rem)]">
        <div className="min-w-0 space-y-6">
          <TaskStatusPanel
            taskId={task.id}
            status={task.status}
            progress={task.progress}
            canUpdate={access.canUpdateStatus}
          />

          <section className="rounded-lg border border-border bg-card">
            <header className="border-b border-border px-4 py-3">
              <h2 className="font-heading text-base font-semibold">Uraian</h2>
            </header>
            <div className="px-4 py-4">
              {task.description ? (
                <p className="text-sm leading-relaxed whitespace-pre-line text-foreground">
                  {task.description}
                </p>
              ) : (
                <p className="text-sm text-muted-foreground">
                  Belum ada uraian untuk tugas ini.
                </p>
              )}
            </div>
          </section>

          {!isSubtask ? (
            <TaskSubtasks
              parentId={task.id}
              defaultStart={task.start_date}
              defaultDue={task.due_date}
              subtasks={subtaskRows.map((row) => ({
                id: row.id,
                title: row.title,
                status: row.status,
                priority: row.priority,
                progress: row.progress,
                due_date: row.due_date,
                assignee_name: row.assignee?.full_name ?? null,
              }))}
              people={assignablePeople}
              canCreate={canAddSubtask}
            />
          ) : null}

          <section className="rounded-lg border border-border bg-card">
            <header className="border-b border-border px-4 py-3">
              <h2 className="font-heading text-base font-semibold">
                Riwayat status
              </h2>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Setiap perubahan status tercatat otomatis.
              </p>
            </header>

            {history.length > 0 ? (
              <ol className="divide-y divide-border/70">
                {history.map((entry) => (
                  <li key={entry.id} className="flex gap-3 px-4 py-3">
                    <span
                      aria-hidden="true"
                      className={cn(
                        "mt-1.5 size-2 shrink-0 rounded-full",
                        HISTORY_DOT[entry.to_status],
                      )}
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm">
                        {entry.from_status ? (
                          <>
                            <span className="text-muted-foreground">
                              {STATUS_LABELS[entry.from_status]}
                            </span>
                            <span className="mx-1.5 text-muted-foreground">
                              →
                            </span>
                            <span className="font-medium">
                              {STATUS_LABELS[entry.to_status]}
                            </span>
                          </>
                        ) : (
                          <>
                            <span className="font-medium">Tugas dibuat</span>
                            <span className="text-muted-foreground">
                              {" · "}
                              {STATUS_LABELS[entry.to_status]}
                            </span>
                          </>
                        )}
                      </p>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {entry.changer?.full_name ?? "Sistem"} ·{" "}
                        {formatRelative(entry.created_at)}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="px-4 py-4 text-sm text-muted-foreground">
                Belum ada riwayat status.
              </p>
            )}
          </section>
        </div>

        <aside className="min-w-0 space-y-6">
          <section className="rounded-lg border border-border bg-card">
            <header className="border-b border-border px-4 py-3">
              <h2 className="font-heading text-base font-semibold">Rincian</h2>
            </header>
            <dl className="divide-y divide-border/70">
              <Fact label="Pelaksana">
                {task.assignee ? (
                  <span className="inline-flex min-w-0 items-center gap-2">
                    <InitialAvatar
                      name={task.assignee.full_name}
                      className="size-5 text-[10px]"
                    />
                    <span className="truncate">{task.assignee.full_name}</span>
                  </span>
                ) : (
                  <span className="text-muted-foreground">Belum ditentukan</span>
                )}
              </Fact>
              <Fact label="Prioritas">
                <PriorityLabel priority={task.priority} />
              </Fact>
              <Fact label="Unit">{unitName}</Fact>
              <Fact label="Mulai">{formatShortDate(task.start_date)}</Fact>
              <Fact label="Tenggat">
                <span className={overdue ? "font-medium text-destructive" : undefined}>
                  {formatShortDate(task.due_date)}
                </span>
                {overdueNote ? (
                  <span
                    className={cn(
                      "ml-1 text-xs",
                      overdue ? "text-destructive" : "text-muted-foreground",
                    )}
                  >
                    ({overdueNote})
                  </span>
                ) : null}
              </Fact>
              {task.completed_at ? (
                <Fact label="Selesai">{formatShortDate(task.completed_at)}</Fact>
              ) : null}
              <Fact label="Dibuat">{formatShortDate(task.created_at)}</Fact>
            </dl>
          </section>

          <TaskCollaborators
            taskId={task.id}
            collaborators={collaborators}
            candidates={collaboratorCandidates}
            canManage={access.canManageCollaborators}
          />
        </aside>
      </div>
    </>
  );
}

function Fact({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-start justify-between gap-4 px-4 py-2.5">
      <dt className="shrink-0 text-xs text-muted-foreground">{label}</dt>
      <dd className="min-w-0 text-right text-sm">{children}</dd>
    </div>
  );
}
