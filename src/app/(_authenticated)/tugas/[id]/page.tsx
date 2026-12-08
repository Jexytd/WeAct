import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft, FolderKanban, TriangleAlert } from "lucide-react";
import { z } from "zod";
import { requireProfile } from "@/lib/auth";
import { daysUntil, formatShortDate, isOverdue } from "@/lib/format";
import {
  canCreateTasks,
  seesAllTasks,
  type AppRole,
  type TaskPriority,
  type TaskStatus,
} from "@/lib/roles";
import {
  fetchMentionCandidates,
  fetchTaskComments,
} from "@/lib/task-comments.server";
import type {
  MentionPerson,
  TaskCommentItem,
} from "@/lib/task-comments";
import { createClient } from "@/lib/supabase/server";
import { loadDispositionTaskOrigin } from "@/lib/dispositions.server";
import { getTaskDriveAttachments } from "@/lib/drive.server";
import type { TaskDriveAttachmentData } from "@/lib/drive";
import { safeProjectReturnPath } from "@/lib/projects";
import { loadTaskProjectOptions } from "@/lib/projects.server";
import { getTaskAccess, type TaskEditSource, type TaskPersonOption, type TaskTeamOption } from "@/lib/task";
import { subtreeIds } from "@/lib/tree";
import { cn } from "@/lib/utils";
import { EmptyState } from "@/components/weact/empty-state";
import { InitialAvatar } from "@/components/weact/initial-avatar";
import { PageHeader } from "@/components/weact/page-header";
import { PriorityLabel } from "@/components/weact/priority-label";
import { TaskCollaborators } from "@/components/weact/tasks/task-collaborators";
import { TaskDetailActions } from "@/components/weact/tasks/task-detail-actions";
import { TaskDiscussion } from "@/components/weact/tasks/task-discussion";
import { TaskDriveAttachments } from "@/components/weact/tasks/task-drive-attachments";
import { TaskStatusPanel } from "@/components/weact/tasks/task-status-panel";
import { TaskSubtasks } from "@/components/weact/tasks/task-subtasks";
import { ChangeHistory } from "@/components/weact/audit/change-history";

export const metadata: Metadata = {
  title: "Detail tugas",
};

type PageProps = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ from?: string | string[] }>;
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
  team_id: string | null;
  parent_task_id: string | null;
  project_id: string | null;
  milestone_id: string | null;
  assignee: { id: string; full_name: string } | null;
  creator: { id: string; full_name: string } | null;
  unit: { id: string; name: string } | null;
  team: { id: string; name: string } | null;
  project: { id: string; name: string } | null;
  milestone: { id: string; title: string } | null;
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

type MembershipRow = {
  user_id: string;
  team_id: string | null;
  start_date: string;
  end_date: string | null;
};

function dueNote(dueDate: string, status: TaskStatus) {
  if (status === "done") return null;

  const days = daysUntil(dueDate);
  if (days === null) return null;
  if (days < 0) return `lewat ${Math.abs(days)} hari`;
  if (days === 0) return "hari ini";
  if (days === 1) return "besok";
  return null;
}

export default async function TaskDetailPage({ params, searchParams }: PageProps) {
  const { id } = await params;
  const { from } = await searchParams;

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
       creator_id, assignee_id, unit_id, team_id, parent_task_id,
       project_id, milestone_id,
       assignee:profiles!tasks_assignee_id_fkey(id, full_name),
       creator:profiles!tasks_creator_id_fkey(id, full_name),
       unit:units!tasks_unit_id_fkey(id, name),
       team:teams!tasks_team_id_fkey(id, name),
       project:projects!tasks_project_id_fkey(id, name),
       milestone:milestones!tasks_milestone_id_fkey(id, title)`,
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
  const returnPath = safeProjectReturnPath(from, task.project_id);

  const [
    unitsResult,
    peopleResult,
    collaboratorsResult,
    subtasksResult,
    parentResult,
    teamsResult,
    membershipsResult,
    ledTeamsResult,
    dispositionOrigin,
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
    loadDispositionTaskOrigin(task.id).catch((error) => {
      console.error("TaskDetailPage: failed to load disposition origin", error);
      return null;
    }),
  ]);

  const loadError =
    unitsResult.error ||
    peopleResult.error ||
    collaboratorsResult.error ||
    subtasksResult.error ||
    parentResult.error ||
    teamsResult.error ||
    membershipsResult.error ||
    ledTeamsResult.error;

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
  const subtaskRows = (subtasksResult.data ?? []) as unknown as SubtaskQueryRow[];
  const parent = (parentResult.data as { id: string; title: string } | null) ?? null;

  const today = new Date().toISOString().slice(0, 10);
  const membershipRows = (membershipsResult.data ?? []) as MembershipRow[];
  const teamMembers = new Map<string, string[]>();

  for (const row of membershipRows) {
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

  for (const row of membershipRows) {
    if (!row.team_id || !ledTeamIds.has(row.team_id)) continue;
    if (row.start_date > today) continue;
    if (row.end_date !== null && row.end_date < today) continue;
    ledTeamMemberIds.add(row.user_id);
  }

  const [commentsOutcome, mentionsOutcome, attachmentsOutcome] =
    await Promise.allSettled([
      fetchTaskComments(supabase, task.id),
      fetchMentionCandidates(supabase, task.id),
      getTaskDriveAttachments(supabase, task.id),
    ]);

  let initialComments: TaskCommentItem[] | null = null;
  let initialCommentsError: string | null = null;

  if (commentsOutcome.status === "fulfilled") {
    initialComments = commentsOutcome.value;
  } else {
    console.error(
      "TaskDetailPage: failed to load comments",
      commentsOutcome.reason instanceof Error
        ? commentsOutcome.reason.message
        : commentsOutcome.reason,
    );
    initialCommentsError = "Komentar belum dapat dimuat. Coba lagi.";
  }

  let mentionCandidates: MentionPerson[] = [];

  if (mentionsOutcome.status === "fulfilled") {
    mentionCandidates = mentionsOutcome.value;
  } else {
    console.error(
      "TaskDetailPage: failed to load mention candidates",
      mentionsOutcome.reason instanceof Error
        ? mentionsOutcome.reason.message
        : mentionsOutcome.reason,
    );
  }

  let driveAttachments: TaskDriveAttachmentData | null = null;

  if (attachmentsOutcome.status === "fulfilled") {
    driveAttachments = attachmentsOutcome.value;
  } else {
    console.error(
      "TaskDetailPage: failed to load drive attachments",
      attachmentsOutcome.reason instanceof Error
        ? attachmentsOutcome.reason.message
        : attachmentsOutcome.reason,
    );
  }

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

  const { projects: projectOptions, permissions: projectPermissions } =
    await loadTaskProjectOptions(supabase, profile, units, people);
  const projectPermission = task.project_id
    ? projectPermissions.get(task.project_id)
    : undefined;

  const access = getTaskAccess({
    role: profile.role,
    profileId: profile.id,
    creatorId: task.creator_id,
    assigneeId: task.assignee_id,
    collaboratorIds,
    unitAccess,
    leadsTeam: task.team_id !== null && ledTeamIds.has(task.team_id),
    projectCanEdit: projectPermission?.canEdit ?? false,
    projectCanManage: projectPermission?.canManage ?? false,
    projectIsViewer: projectPermission?.isViewer ?? false,
  });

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
    team_id: task.team_id,
    assignee_id: task.assignee_id,
    priority: task.priority,
    start_date: task.start_date,
    due_date: task.due_date,
    parent_task_id: task.parent_task_id,
    project_id: task.project_id,
    milestone_id: task.milestone_id,
  };

  const overdue = isOverdue(task.due_date, task.status);
  const overdueNote = dueNote(task.due_date, task.status);
  const isSubtask = task.parent_task_id !== null;
  const canAddSubtask =
    !isSubtask &&
    canCreateTasks(profile.role) &&
    (seesAll || unitAccess);

  const creatorName = task.creator?.full_name ?? "Pengguna tidak dikenal";
  const unitName = task.unit?.name ?? "Tanpa unit";
  const teamName = task.team?.name ?? null;

  return (
    <>
      <Link
        href={returnPath ?? "/tugas"}
        className="inline-flex min-h-11 items-center gap-1 text-xs text-muted-foreground transition-colors hover:text-foreground md:min-h-0"
      >
        <ChevronLeft className="size-3.5" aria-hidden="true" />
        {returnPath ? "Kembali ke proyek" : "Daftar tugas"}
      </Link>

      <PageHeader
        className="mt-2"
        title={task.title}
        description={`Dibuat oleh ${creatorName} · ${unitName}${teamName ? ` · Tim ${teamName}` : ""}`}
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
            teams={formTeams}
            people={assignablePeople}
            projects={projectOptions}
            defaultUnitId={formUnits[0]?.id ?? null}
            canEdit={access.canEditFields}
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

          {dispositionOrigin ? (
            <section className="rounded-lg border border-border bg-card">
              <header className="border-b border-border px-4 py-3">
                <h2 className="font-heading text-base font-semibold">
                  Disposisi
                </h2>
              </header>
              <div className="space-y-2 px-4 py-4">
                <p className="text-sm text-foreground">
                  Berasal dari disposisi{" "}
                  <Link
                    href={`/dispositions/letters/${dispositionOrigin.letter_id}`}
                    className="font-medium underline-offset-4 hover:underline"
                  >
                    {dispositionOrigin.agenda_number}
                  </Link>
                </p>
                {dispositionOrigin.subject ? (
                  <p className="text-sm text-muted-foreground">
                    {dispositionOrigin.subject}
                  </p>
                ) : null}
                {task.status === "done" &&
                dispositionOrigin.recipient_status !== "done" &&
                dispositionOrigin.letter_status !== "archived" ? (
                  <p className="rounded-md border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
                    Tugas sudah selesai. Tandai disposisi ini selesai di{" "}
                    <Link
                      href={`/dispositions/letters/${dispositionOrigin.letter_id}`}
                      className="font-medium text-foreground underline-offset-4 hover:underline"
                    >
                      halaman surat
                    </Link>{" "}
                    agar tindak lanjutnya tercatat.
                  </p>
                ) : null}
              </div>
            </section>
          ) : null}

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

          <TaskDiscussion
            taskId={task.id}
            currentUser={{ id: profile.id, full_name: profile.full_name }}
            canModerate={profile.role === "kepala_kantor"}
            initialComments={initialComments}
            initialError={initialCommentsError}
            mentionCandidates={mentionCandidates}
          />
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
              {task.project ? (
                <Fact label="Proyek">
                  <Link
                    href={`/projects/${task.project.id}`}
                    className="inline-flex min-w-0 items-center gap-1.5 font-medium text-foreground underline-offset-4 hover:underline"
                  >
                    <FolderKanban
                      className="size-3.5 shrink-0"
                      aria-hidden="true"
                    />
                    <span className="truncate">{task.project.name}</span>
                  </Link>
                </Fact>
              ) : null}
              {task.milestone ? (
                <Fact label="Milestone">{task.milestone.title}</Fact>
              ) : null}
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

          {driveAttachments ? (
            <TaskDriveAttachments
              taskId={task.id}
              taskTitle={task.title}
              initial={driveAttachments}
              canManage={access.canEditFields}
              canEditTask={access.canUpdateStatus}
            />
          ) : (
            <section className="rounded-lg border border-border bg-card px-4 py-5 text-center text-sm text-muted-foreground">
              Lampiran belum dapat dimuat. Muat ulang halaman untuk mencoba
              lagi.
            </section>
          )}

          <TaskCollaborators
            taskId={task.id}
            collaborators={collaborators}
            candidates={collaboratorCandidates}
            canManage={access.canManageCollaborators}
          />

          <ChangeHistory entityType="task" entityId={task.id} />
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
