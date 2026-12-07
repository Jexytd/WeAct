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
import { loadTaskProjectOptions } from "@/lib/projects.server";
import { subtreeIds } from "@/lib/tree";
import type {
  TaskListRow,
  TaskPersonOption,
  TaskTeamOption,
  TaskUnitOption,
} from "@/lib/task";
import { getTaskAccess, parseTaskDrilldown } from "@/lib/task";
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
  completed_at: string | null;
  assignee_id: string | null;
  creator_id: string;
  unit_id: string;
  team_id: string | null;
  parent_task_id: string | null;
  project_id: string | null;
  milestone_id: string | null;
  assignee: { id: string; full_name: string } | null;
  creator: { id: string; full_name: string } | null;
  unit: { id: string; name: string } | null;
  team: { id: string; name: string } | null;
  project: { id: string; name: string } | null;
};

type CommentCountRow = {
  task_id: string;
};

type MembershipRow = {
  user_id: string;
  team_id: string | null;
  start_date: string;
  end_date: string | null;
};

type PageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function TugasPage({ searchParams }: PageProps) {
  const params = await searchParams;
  const drilldown = parseTaskDrilldown(params);
  const profile = await requireProfile();
  const supabase = await createClient();

  const [
    tasksResult,
    unitsResult,
    peopleResult,
    collaboratorsResult,
    commentsResult,
    teamsResult,
    membershipsResult,
    ledTeamsResult,
  ] = await Promise.all([
    supabase
      .from("tasks")
      .select(
        `id, title, description, status, priority, progress,
         start_date, due_date, completed_at, assignee_id, creator_id, unit_id,
         team_id, parent_task_id, project_id, milestone_id,
         assignee:profiles!tasks_assignee_id_fkey(id, full_name),
         creator:profiles!tasks_creator_id_fkey(id, full_name),
         unit:units!tasks_unit_id_fkey(id, name),
         team:teams!tasks_team_id_fkey(id, name),
         project:projects!tasks_project_id_fkey(id, name)`,
      )
      .order("due_date", { ascending: true }),
    supabase.from("units").select("id, name, parent_id").order("name"),
    supabase
      .from("profiles")
      .select("id, full_name, role, unit_id")
      .eq("is_active", true)
      .order("full_name"),
    supabase.from("task_collaborators").select("task_id, profile_id"),
    supabase.from("task_comments").select("task_id"),
    supabase
      .from("teams")
      .select("id, unit_id, name")
      .eq("is_active", true)
      .order("name"),
    supabase
      .from("org_memberships")
      .select("user_id, team_id, start_date, end_date")
      .not("team_id", "is", null),
    supabase.rpc("led_team_ids", { p_user: profile.id }),
  ]);

  if (
    tasksResult.error ||
    unitsResult.error ||
    peopleResult.error ||
    collaboratorsResult.error ||
    commentsResult.error ||
    teamsResult.error ||
    membershipsResult.error ||
    ledTeamsResult.error
  ) {
    console.error(
      "TugasPage: failed to load task data",
      tasksResult.error?.message ??
        unitsResult.error?.message ??
        peopleResult.error?.message ??
        collaboratorsResult.error?.message ??
        commentsResult.error?.message ??
        teamsResult.error?.message ??
        membershipsResult.error?.message ??
        ledTeamsResult.error?.message,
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

  const today = new Date().toISOString().slice(0, 10);
  const teamMembers = new Map<string, string[]>();

  for (const row of (membershipsResult.data ?? []) as MembershipRow[]) {
    if (!row.team_id) continue;
    if (row.start_date > today) continue;
    if (row.end_date !== null && row.end_date < today) continue;

    const list = teamMembers.get(row.team_id) ?? [];
    list.push(row.user_id);
    teamMembers.set(row.team_id, list);
  }

  const teams: TaskTeamOption[] = (teamsResult.data ?? []).map((team) => ({
    id: team.id,
    unit_id: team.unit_id,
    name: team.name,
    member_ids: teamMembers.get(team.id) ?? [],
  }));

  const ledTeamIds = new Set(ledTeamsResult.data ?? []);
  const ledTeamMemberIds = new Set<string>();

  for (const row of (membershipsResult.data ?? []) as MembershipRow[]) {
    if (!row.team_id || !ledTeamIds.has(row.team_id)) continue;
    if (row.start_date > today) continue;
    if (row.end_date !== null && row.end_date < today) continue;
    ledTeamMemberIds.add(row.user_id);
  }

  const collaboratorMap = new Map<string, string[]>();

  for (const row of collaboratorsResult.data ?? []) {
    const list = collaboratorMap.get(row.task_id);

    if (list) {
      list.push(row.profile_id);
    } else {
      collaboratorMap.set(row.task_id, [row.profile_id]);
    }
  }

  const commentCounts = new Map<string, number>();

  for (const row of (commentsResult.data ?? []) as CommentCountRow[]) {
    commentCounts.set(row.task_id, (commentCounts.get(row.task_id) ?? 0) + 1);
  }

  const seesAll = seesAllTasks(profile.role);
  const accessibleUnits = subtreeIds(units, profile.unit_id);
  const ledTeamUnitIds = new Set(
    teams
      .filter((team) => ledTeamIds.has(team.id))
      .map((team) => team.unit_id),
  );

  const formUnits = seesAll
    ? units
    : units.filter(
        (unit) =>
          accessibleUnits.has(unit.id) || ledTeamUnitIds.has(unit.id),
      );

  const formUnitIds = new Set(formUnits.map((unit) => unit.id));
  const formTeams = teams.filter((team) => formUnitIds.has(team.unit_id));

  const assignablePeople = seesAll
    ? people
    : people.filter(
        (person) =>
          (person.unit_id && accessibleUnits.has(person.unit_id)) ||
          ledTeamMemberIds.has(person.id),
      );

  const { projects, permissions: projectPermissions } =
    await loadTaskProjectOptions(supabase, profile, units, people);

  const defaultUnitId =
    profile.unit_id && formUnits.some((unit) => unit.id === profile.unit_id)
      ? profile.unit_id
      : (formUnits[0]?.id ?? null);

  const tasks: TaskListRow[] = rows.map((row) => {
    const collaboratorIds = collaboratorMap.get(row.id) ?? [];
    const projectPermission = row.project_id
      ? projectPermissions.get(row.project_id)
      : undefined;
    const access = getTaskAccess({
      role: profile.role,
      profileId: profile.id,
      creatorId: row.creator_id,
      assigneeId: row.assignee_id,
      collaboratorIds,
      unitAccess: accessibleUnits.has(row.unit_id),
      leadsTeam: row.team_id !== null && ledTeamIds.has(row.team_id),
      projectCanEdit: projectPermission?.canEdit ?? false,
      projectCanManage: projectPermission?.canManage ?? false,
      projectIsViewer: projectPermission?.isViewer ?? false,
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
      completed_at: row.completed_at,
      assignee_id: row.assignee_id,
      assignee_name: row.assignee?.full_name ?? null,
      unit_id: row.unit_id,
      unit_name: row.unit?.name ?? null,
      team_id: row.team_id,
      team_name: row.team?.name ?? null,
      creator_id: row.creator_id,
      creator_name: row.creator?.full_name ?? null,
      parent_task_id: row.parent_task_id,
      parent_title: row.parent_task_id
        ? (titleById.get(row.parent_task_id) ?? null)
        : null,
      project_id: row.project_id,
      project_name: row.project?.name ?? null,
      milestone_id: row.milestone_id,
      collaborator_ids: collaboratorIds,
      comment_count: commentCounts.get(row.id) ?? 0,
      can_edit_fields: access.canEditFields &&
        (formUnitIds.has(row.unit_id) || Boolean(projectPermission?.canEdit)),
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
        projects={projects}
        formUnits={formUnits}
        formTeams={formTeams}
        assignablePeople={assignablePeople}
        currentUserId={profile.id}
        defaultUnitId={defaultUnitId}
        initialFilters={drilldown}
        canCreate={
          (canCreateTasks(profile.role) && formUnits.length > 0) ||
          projects.length > 0
        }
      />
    </>
  );
}
