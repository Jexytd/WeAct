import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { requireProfile } from "@/lib/auth";
import type { Database } from "@/lib/database.types";
import {
  isLeader,
  seesAllTasks,
  type AppRole,
  type TaskPriority,
  type TaskStatus,
} from "@/lib/roles";
import { createClient } from "@/lib/supabase/server";
import { subtreeIds } from "@/lib/tree";
import { jakartaDate } from "@/lib/format";
import type {
  TaskPersonOption,
  TaskProjectOption,
} from "@/lib/task";
import {
  projectProgress,
  type MilestoneStatus,
  type ProjectBoardTask,
  type ProjectDetailData,
  type ProjectListItem,
  type ProjectMemberItem,
  type ProjectMilestoneItem,
  type ProjectPersonOption,
  type ProjectRole,
  type ProjectStatus,
  type ProjectTeamOption,
  type ProjectUnitOption,
} from "@/lib/projects";

type Client = SupabaseClient<Database>;

type PersonJoin =
  | { id: string; full_name: string }
  | { id: string; full_name: string }[]
  | null;

type UnitJoin =
  | { id: string; name: string }
  | { id: string; name: string }[]
  | null;

function first<T>(value: T | T[] | null | undefined): T | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

type ProjectRow = {
  id: string;
  name: string;
  code: string;
  description: string | null;
  status: ProjectStatus;
  start_date: string;
  due_date: string;
  archived_at: string | null;
  unit_id: string;
  lead_id: string;
  unit: UnitJoin;
  lead: PersonJoin;
  project_members: { user_id: string }[];
};

type TaskProgressRow = {
  project_id: string | null;
  status: TaskStatus;
};

export type ProjectsPageData = {
  projects: ProjectListItem[];
  units: ProjectUnitOption[];
  people: ProjectPersonOption[];
  canCreate: boolean;
  currentUserId: string;
  defaultUnitId: string | null;
};

/**
 * Projects the signed-in user can see, with progress computed from visible
 * tasks. Archived projects are returned too so the list can toggle them.
 */
export async function loadProjectsPage(): Promise<ProjectsPageData | null> {
  const profile = await requireProfile();
  const supabase = await createClient();

  const [projectsResult, tasksResult, unitsResult, peopleResult] =
    await Promise.all([
      supabase
        .from("projects")
        .select(
          `id, name, code, description, status, start_date, due_date,
           archived_at, unit_id, lead_id,
           unit:units!projects_unit_id_fkey(id, name),
           lead:profiles!projects_lead_id_fkey(id, full_name),
           project_members(user_id)`,
        )
        .order("created_at", { ascending: false }),
      supabase
        .from("tasks")
        .select("project_id, status")
        .not("project_id", "is", null),
      supabase.from("units").select("id, name, parent_id").order("name"),
      supabase
        .from("profiles")
        .select("id, full_name, role, unit_id")
        .eq("is_active", true)
        .order("full_name"),
    ]);

  if (
    projectsResult.error ||
    tasksResult.error ||
    unitsResult.error ||
    peopleResult.error
  ) {
    console.error(
      "loadProjectsPage: failed",
      projectsResult.error?.message ??
        tasksResult.error?.message ??
        unitsResult.error?.message ??
        peopleResult.error?.message,
    );
    return null;
  }

  const tasksByProject = new Map<
    string,
    { status: TaskStatus }[]
  >();

  for (const task of (tasksResult.data ?? []) as TaskProgressRow[]) {
    if (!task.project_id) continue;
    const bucket = tasksByProject.get(task.project_id);

    if (bucket) {
      bucket.push({ status: task.status });
    } else {
      tasksByProject.set(task.project_id, [{ status: task.status }]);
    }
  }

  const projects = ((projectsResult.data ?? []) as unknown as ProjectRow[]).map(
    (row): ProjectListItem => {
      const unit = first(row.unit);
      const lead = first(row.lead);
      const memberIds = (row.project_members ?? []).map(
        (member) => member.user_id,
      );

      return {
        id: row.id,
        name: row.name,
        code: row.code,
        description: row.description,
        status: row.status,
        start_date: row.start_date,
        due_date: row.due_date,
        archived_at: row.archived_at,
        unit_id: row.unit_id,
        unit_name: unit?.name ?? null,
        lead_id: row.lead_id,
        lead_name: lead?.full_name ?? null,
        is_member: memberIds.includes(profile.id),
        member_ids: memberIds,
        progress: projectProgress(tasksByProject.get(row.id) ?? []),
      };
    },
  );

  const units = (unitsResult.data ?? []) as ProjectUnitOption[];
  const accessibleUnits = seesAllTasks(profile.role)
    ? units
    : formUnits(units, profile.unit_id ?? undefined);

  return {
    projects,
    units: accessibleUnits,
    people: (peopleResult.data ?? []) as unknown as ProjectPersonOption[],
    canCreate: accessibleUnits.length > 0 && isLeader(profile.role),
    currentUserId: profile.id,
    defaultUnitId:
      profile.unit_id &&
      accessibleUnits.some((unit) => unit.id === profile.unit_id)
        ? profile.unit_id
        : (accessibleUnits[0]?.id ?? null),
  };
}

function formUnits(units: ProjectUnitOption[], viewerUnitId: string | undefined) {
  if (!viewerUnitId) return [];
  const allowed = subtreeIds(units, viewerUnitId);
  return units.filter((unit) => allowed.has(unit.id));
}

export type TaskProjectPermission = {
  canEdit: boolean;
  canManage: boolean;
  isViewer: boolean;
};

type TaskProjectRow = {
  id: string;
  name: string;
  code: string;
  unit_id: string;
  lead_id: string;
  project_members: { user_id: string; role: ProjectRole }[];
  milestones: { id: string; title: string }[];
};

type TaskProjectProfile = {
  id: string;
  role: AppRole;
  unit_id: string | null;
};

/**
 * Projects a user may put tasks into, plus the permission snapshot every task
 * row needs. Kept in one place so the task list and the task detail page agree
 * with can_edit_project_tasks/can_manage_project without an RPC per project.
 */
export async function loadTaskProjectOptions(
  supabase: Client,
  profile: TaskProjectProfile,
  units: ProjectUnitOption[],
  people: TaskPersonOption[],
): Promise<{
  projects: TaskProjectOption[];
  permissions: Map<string, TaskProjectPermission>;
}> {
  const permissions = new Map<string, TaskProjectPermission>();
  const projects: TaskProjectOption[] = [];

  const { data, error } = await supabase
    .from("projects")
    .select(
      `id, name, code, unit_id, lead_id,
       project_members(user_id, role),
       milestones(id, title)`,
    )
    .is("archived_at", null)
    .order("name");

  if (error) {
    console.error("loadTaskProjectOptions: failed", error.message);
    return { projects, permissions };
  }

  const seesAll = seesAllTasks(profile.role);
  const accessibleUnits = subtreeIds(units, profile.unit_id);
  const peopleById = new Map(people.map((person) => [person.id, person]));
  const unitNames = new Map(units.map((unit) => [unit.id, unit.name]));

  for (const project of (data ?? []) as unknown as TaskProjectRow[]) {
    const membership = (project.project_members ?? []).find(
      (member) => member.user_id === profile.id,
    );
    const isViewer = membership?.role === "viewer";
    const unitAllowed = seesAll || accessibleUnits.has(project.unit_id);
    const canManage =
      seesAll ||
      project.lead_id === profile.id ||
      membership?.role === "lead" ||
      (isLeader(profile.role) && unitAllowed);
    const canEdit = !isViewer && (canManage || membership?.role === "member");

    permissions.set(project.id, { canEdit, canManage, isViewer });

    if (!canEdit) continue;

    const memberOptions = (project.project_members ?? [])
      .filter((member) => member.role !== "viewer")
      .map((member) => peopleById.get(member.user_id) ?? null)
      .filter((person): person is TaskPersonOption => person !== null);

    projects.push({
      id: project.id,
      name: project.name,
      code: project.code,
      unit_id: project.unit_id,
      unit_name: unitNames.get(project.unit_id) ?? null,
      members: memberOptions,
      milestones: project.milestones ?? [],
    });
  }

  return { projects, permissions };
}

type MemberRow = {
  user_id: string;
  role: ProjectRole;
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
  project_id: string | null;
  milestone_id: string | null;
  board_position: number;
  created_at: string;
  assignee: PersonJoin;
  milestone: { id: string; title: string } | null;
};

type MilestoneRow = {
  id: string;
  title: string;
  due_date: string;
  status: MilestoneStatus;
  completed_at: string | null;
  sort_order: number;
};

type CommentRow = { id: string; task_id: string };
type AttachmentRow = { comment_id: string };

/**
 * Every tab of a project page shares this snapshot so counts and progress
 * always agree with each other. Returns null for missing or inaccessible
 * projects instead of leaking whether the row exists.
 */
export async function loadProjectDetail(
  projectId: string,
): Promise<ProjectDetailData | null> {
  const profile = await requireProfile();
  const supabase = await createClient();

  const { data: projectData, error: projectError } = await supabase
    .from("projects")
    .select(
      `id, name, code, description, status, start_date, due_date,
       archived_at, unit_id, lead_id,
       unit:units!projects_unit_id_fkey(id, name),
       lead:profiles!projects_lead_id_fkey(id, full_name)`,
    )
    .eq("id", projectId)
    .maybeSingle();

  if (projectError) {
    console.error("loadProjectDetail: failed", projectError.message);
    throw new Error("Gagal memuat proyek.");
  }

  if (!projectData) return null;

  const project = projectData as unknown as ProjectRow;

  const [
    membersResult,
    milestonesResult,
    tasksResult,
    peopleResult,
    positionsResult,
    unitsResult,
    teamsResult,
    teamMembershipsResult,
    manageResult,
    editResult,
  ] = await Promise.all([
    supabase
      .from("project_members")
      .select("user_id, role")
      .eq("project_id", projectId),
    supabase
      .from("milestones")
      .select("id, title, due_date, status, completed_at, sort_order")
      .eq("project_id", projectId)
      .order("due_date", { ascending: true })
      .order("sort_order", { ascending: true }),
    supabase
      .from("tasks")
      .select(
        `id, title, description, status, priority, progress,
         start_date, due_date, assignee_id, project_id, milestone_id,
         board_position, created_at,
         assignee:profiles!tasks_assignee_id_fkey(id, full_name),
         milestone:milestones!tasks_milestone_id_fkey(id, title)`,
      )
      .eq("project_id", projectId)
      .order("board_position", { ascending: true })
      .order("created_at", { ascending: true }),
    supabase
      .from("profiles")
      .select("id, full_name, role, unit_id, position_id")
      .eq("is_active", true)
      .order("full_name"),
    supabase.from("positions").select("id, title"),
    supabase.from("units").select("id, name, parent_id").order("name"),
    supabase
      .from("teams")
      .select("id, unit_id, name")
      .eq("unit_id", project.unit_id)
      .eq("is_active", true)
      .order("name"),
    supabase
      .from("org_memberships")
      .select("user_id, team_id, start_date, end_date")
      .eq("unit_id", project.unit_id)
      .not("team_id", "is", null),
    supabase.rpc("can_manage_project", { target_project: projectId }),
    supabase.rpc("can_edit_project_tasks", { target_project: projectId }),
  ]);

  const failed =
    membersResult.error ??
    milestonesResult.error ??
    tasksResult.error ??
    peopleResult.error ??
    positionsResult.error ??
    unitsResult.error ??
    teamsResult.error ??
    teamMembershipsResult.error;

  if (failed) {
    console.error("loadProjectDetail: partial load failed", failed.message);
    throw new Error("Gagal memuat data proyek.");
  }

  const memberRows = (membersResult.data ?? []) as MemberRow[];
  const taskRows = (tasksResult.data ?? []) as unknown as TaskRow[];
  const milestoneRows = (milestonesResult.data ?? []) as MilestoneRow[];
  const positionNames = new Map(
    (positionsResult.data ?? []).map((position) => [
      position.id,
      position.title,
    ]),
  );
  const unitNames = new Map(
    (unitsResult.data ?? []).map((unit) => [unit.id, unit.name]),
  );
  const people = (peopleResult.data ?? []) as unknown as ProjectPersonOption[];

  const taskIds = taskRows.map((task) => task.id);
  const commentsByTask = new Map<string, string[]>();

  if (taskIds.length > 0) {
    const { data: commentRows } = await supabase
      .from("task_comments")
      .select("id, task_id")
      .in("task_id", taskIds);

    for (const comment of (commentRows ?? []) as CommentRow[]) {
      const bucket = commentsByTask.get(comment.task_id);
      if (bucket) bucket.push(comment.id);
      else commentsByTask.set(comment.task_id, [comment.id]);
    }
  }

  const attachmentsByTask = new Map<string, number>();
  const commentIds = [...commentsByTask.values()].flat();

  if (commentIds.length > 0) {
    const { data: attachmentRows } = await supabase
      .from("task_comment_attachments")
      .select("comment_id")
      .in("comment_id", commentIds);

    const commentToTask = new Map<string, string>();
    for (const [taskId, ids] of commentsByTask) {
      for (const id of ids) commentToTask.set(id, taskId);
    }

    for (const attachment of (attachmentRows ?? []) as AttachmentRow[]) {
      const taskId = commentToTask.get(attachment.comment_id);
      if (!taskId) continue;
      attachmentsByTask.set(
        taskId,
        (attachmentsByTask.get(taskId) ?? 0) + 1,
      );
    }
  }

  const tasks: ProjectBoardTask[] = taskRows.map((task) => ({
    id: task.id,
    title: task.title,
    description: task.description,
    status: task.status,
    priority: task.priority,
    progress: task.progress,
    start_date: task.start_date,
    due_date: task.due_date,
    assignee_id: task.assignee_id,
    assignee_name: first(task.assignee)?.full_name ?? null,
    milestone_id: task.milestone_id,
    milestone_title: task.milestone?.title ?? null,
    board_position: task.board_position,
    created_at: task.created_at,
    comment_count: commentsByTask.get(task.id)?.length ?? 0,
    attachment_count: attachmentsByTask.get(task.id) ?? 0,
  }));

  const tasksByMilestone = new Map<string, { total: number; done: number }>();

  for (const task of taskRows) {
    if (!task.milestone_id) continue;
    const bucket = tasksByMilestone.get(task.milestone_id) ?? {
      total: 0,
      done: 0,
    };
    bucket.total += 1;
    if (task.status === "done") bucket.done += 1;
    tasksByMilestone.set(task.milestone_id, bucket);
  }

  const milestones: ProjectMilestoneItem[] = milestoneRows.map(
    (milestone) => {
      const counts = tasksByMilestone.get(milestone.id) ?? {
        total: 0,
        done: 0,
      };

      return {
        id: milestone.id,
        title: milestone.title,
        due_date: milestone.due_date,
        status: milestone.status,
        completed_at: milestone.completed_at,
        sort_order: milestone.sort_order,
        task_total: counts.total,
        task_done: counts.done,
      };
    },
  );

  const myMembership = memberRows.find(
    (member) => member.user_id === profile.id,
  );

  const members: ProjectMemberItem[] = memberRows
    .map((member) => {
      const person = people.find((entry) => entry.id === member.user_id);
      const assignedTaskCount = taskRows.filter(
        (task) => task.assignee_id === member.user_id,
      ).length;

      return {
        user_id: member.user_id,
        full_name: person?.full_name ?? "Pengguna",
        role: member.role,
        unit_name: person?.unit_id
          ? (unitNames.get(person.unit_id) ?? null)
          : null,
        position_title: person?.position_id
          ? (positionNames.get(person.position_id) ?? null)
          : null,
        is_primary_lead: member.user_id === project.lead_id,
        assigned_task_count: assignedTaskCount,
      };
    })
    .sort((a, b) => {
      const order: Record<ProjectRole, number> = {
        lead: 0,
        member: 1,
        viewer: 2,
      };
      const byRole = order[a.role] - order[b.role];
      if (byRole !== 0) return byRole;
      return a.full_name.localeCompare(b.full_name);
    });

  const projectUnits = (unitsResult.data ?? []) as ProjectUnitOption[];

  const today = jakartaDate();
  const teamMemberIds = new Map<string, string[]>();

  for (const membership of teamMembershipsResult.data ?? []) {
    if (!membership.team_id) continue;
    if (membership.start_date > today) continue;
    if (membership.end_date !== null && membership.end_date < today) continue;

    const list = teamMemberIds.get(membership.team_id) ?? [];
    list.push(membership.user_id);
    teamMemberIds.set(membership.team_id, list);
  }

  const teams: ProjectTeamOption[] = (teamsResult.data ?? []).map((team) => ({
    id: team.id,
    unit_id: team.unit_id,
    name: team.name,
    member_ids: teamMemberIds.get(team.id) ?? [],
  }));

  return {
    id: project.id,
    name: project.name,
    code: project.code,
    current_user_id: profile.id,
    description: project.description,
    status: project.status,
    start_date: project.start_date,
    due_date: project.due_date,
    archived_at: project.archived_at,
    unit_id: project.unit_id,
    unit_name: first(project.unit)?.name ?? null,
    lead_id: project.lead_id,
    lead_name: first(project.lead)?.full_name ?? null,
    can_manage: manageResult.data === true,
    can_edit_tasks: editResult.data === true,
    is_member: Boolean(myMembership),
    my_role: myMembership?.role ?? null,
    tasks,
    members,
    milestones,
    people: people.map((person) => ({
      ...person,
      unit_name: person.unit_id
        ? (unitNames.get(person.unit_id) ?? null)
        : null,
      position_title: person.position_id
        ? (positionNames.get(person.position_id) ?? null)
        : null,
    })),
    units: seesAllTasks(profile.role)
      ? projectUnits
      : formUnits(projectUnits, profile.unit_id ?? undefined),
    teams,
  };
}

export type UpdateBoardTaskInput = {
  taskId: string;
  status: TaskStatus;
  boardPosition: number;
};

/**
 * Move a card with an optimistic client update. RLS and the project field
 * trigger remain the authority; the client rolls back when this fails.
 */
export async function persistBoardMove(
  supabase: Client,
  input: UpdateBoardTaskInput,
) {
  const { error } = await supabase
    .from("tasks")
    .update({
      status: input.status,
      board_position: input.boardPosition,
    })
    .eq("id", input.taskId);

  return error;
}
