import type { Metadata } from "next";
import { TriangleAlert } from "lucide-react";
import { requireProfile } from "@/lib/auth";
import { isOverdue } from "@/lib/format";
import {
  canCreateTasks,
  seesAllTasks,
  type TaskPriority,
  type TaskStatus,
} from "@/lib/roles";
import { createClient } from "@/lib/supabase/server";
import { subtreeIds } from "@/lib/tree";
import type {
  TaskListRow,
  TaskPersonOption,
  TaskUnitOption,
} from "@/lib/task";
import { getTaskAccess } from "@/lib/task";
import { PageHeader } from "@/components/weact/page-header";
import { EmptyState } from "@/components/weact/empty-state";
import { TaskList } from "@/components/weact/tasks/task-list";

export const metadata: Metadata = {
  title: "Tugas",
};

type TaskRow = {
  id: string;
  title: string;
  description: string | null;
  status: TaskStatus;
  priority: TaskPriority;
  progress: number | null;
  start_date: string;
  due_date: string;
  assignee_id: string | null;
  creator_id: string;
  unit_id: string;
  parent_task_id: string | null;
  assignee: { id: string; full_name: string } | null;
  creator: { id: string; full_name: string } | null;
  unit: { id: string; name: string } | null;
};

export default async function TugasPage() {
  const profile = await requireProfile();
  const supabase = await createClient();

  const [tasksResult, unitsResult, peopleResult, collaboratorsResult] =
    await Promise.all([
      supabase
        .from("tasks")
        .select(
          `id, title, description, status, priority, progress,
           start_date, due_date, assignee_id, creator_id, unit_id,
           parent_task_id,
           assignee:profiles!tasks_assignee_id_fkey(id, full_name),
           creator:profiles!tasks_creator_id_fkey(id, full_name),
           unit:units!tasks_unit_id_fkey(id, name)`,
        )
        .order("due_date", { ascending: true }),
      supabase
        .from("units")
        .select("id, name, parent_id")
        .order("name"),
      supabase
        .from("profiles")
        .select("id, full_name, role, unit_id")
        .eq("is_active", true)
        .order("full_name"),
      supabase.from("task_collaborators").select("task_id, profile_id"),
    ]);

  if (
    tasksResult.error ||
    unitsResult.error ||
    peopleResult.error ||
    collaboratorsResult.error
  ) {
    console.error(
      "TugasPage: failed to load task data",
      tasksResult.error?.message ??
        unitsResult.error?.message ??
        peopleResult.error?.message ??
        collaboratorsResult.error?.message,
    );

    return (
      <>
        <PageHeader
          title="Tugas"
          description="Pekerjaan kantor, pelaksana, dan tenggatnya."
        />
        <EmptyState
          className="mt-6"
          icon={<TriangleAlert className="size-5" aria-hidden="true" />}
          title="Daftar tugas belum dapat dimuat"
          description="Terjadi kendala saat mengambil data. Muat ulang halaman untuk mencoba lagi."
        />
      </>
    );
  }

  const units: TaskUnitOption[] = unitsResult.data ?? [];
  const people: TaskPersonOption[] = peopleResult.data ?? [];
  const rows = (tasksResult.data ?? []) as unknown as TaskRow[];
  const titleById = new Map(rows.map((row) => [row.id, row.title]));

  const collaboratorMap = new Map<string, string[]>();

  for (const row of collaboratorsResult.data ?? []) {
    const list = collaboratorMap.get(row.task_id);

    if (list) {
      list.push(row.profile_id);
    } else {
      collaboratorMap.set(row.task_id, [row.profile_id]);
    }
  }

  const seesAll = seesAllTasks(profile.role);
  const accessibleUnits = subtreeIds(units, profile.unit_id);

  const formUnits = seesAll
    ? units
    : units.filter((unit) => accessibleUnits.has(unit.id));

  const formUnitIds = new Set(formUnits.map((unit) => unit.id));

  const assignablePeople = seesAll
    ? people
    : people.filter(
        (person) => person.unit_id && accessibleUnits.has(person.unit_id),
      );

  const defaultUnitId =
    profile.unit_id && formUnits.some((unit) => unit.id === profile.unit_id)
      ? profile.unit_id
      : (formUnits[0]?.id ?? null);

  const tasks: TaskListRow[] = rows.map((row) => {
    const collaboratorIds = collaboratorMap.get(row.id) ?? [];
    const access = getTaskAccess({
      role: profile.role,
      profileId: profile.id,
      creatorId: row.creator_id,
      assigneeId: row.assignee_id,
      collaboratorIds,
      unitAccess: accessibleUnits.has(row.unit_id),
    });

    return {
      id: row.id,
      title: row.title,
      description: row.description,
      status: row.status,
      priority: row.priority,
      progress: row.progress,
      start_date: row.start_date,
      due_date: row.due_date,
      assignee_id: row.assignee_id,
      assignee_name: row.assignee?.full_name ?? null,
      unit_id: row.unit_id,
      unit_name: row.unit?.name ?? null,
      creator_id: row.creator_id,
      creator_name: row.creator?.full_name ?? null,
      parent_task_id: row.parent_task_id,
      parent_title: row.parent_task_id
        ? (titleById.get(row.parent_task_id) ?? null)
        : null,
      collaborator_ids: collaboratorIds,
      can_edit_fields: access.canEditFields && formUnitIds.has(row.unit_id),
      can_delete: access.canDelete,
    };
  });

  const overdueCount = tasks.filter((task) =>
    isOverdue(task.due_date, task.status),
  ).length;

  return (
    <>
      <PageHeader
        title="Tugas"
        description="Pekerjaan kantor, pelaksana, dan tenggatnya."
        meta={
          <span>
            {tasks.length} tugas
            {overdueCount > 0 ? (
              <>
                {" · "}
                <span className="font-medium text-destructive">
                  {overdueCount} terlambat
                </span>
              </>
            ) : null}
          </span>
        }
      />

      <TaskList
        tasks={tasks}
        units={units}
        people={people}
        formUnits={formUnits}
        assignablePeople={assignablePeople}
        currentUserId={profile.id}
        defaultUnitId={defaultUnitId}
        canCreate={canCreateTasks(profile.role) && formUnits.length > 0}
      />
    </>
  );
}
