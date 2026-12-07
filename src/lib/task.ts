import { z } from "zod";
import {
  PRIORITIES,
  STATUSES,
  isLeader,
  seesAllTasks,
  type AppRole,
  type TaskPriority,
  type TaskStatus,
} from "@/lib/roles";

export const taskStatusSchema = z.enum(
  STATUSES as [TaskStatus, ...TaskStatus[]],
);

export const taskPrioritySchema = z.enum(
  PRIORITIES as [TaskPriority, ...TaskPriority[]],
);

const taskTitleSchema = z
  .string()
  .trim()
  .min(3, "Judul tugas minimal 3 karakter.")
  .max(160, "Judul tugas maksimal 160 karakter.");

const taskDescriptionSchema = z
  .string()
  .trim()
  .max(5000, "Uraian maksimal 5000 karakter.");

export const taskDraftSchema = z
  .object({
    title: taskTitleSchema,
    description: taskDescriptionSchema,
    unit_id: z.uuid("Unit tidak valid."),
    team_id: z.uuid("Tim tidak valid.").nullable(),
    assignee_id: z.uuid("Pelaksana tidak valid.").nullable(),
    priority: taskPrioritySchema,
    start_date: z.iso.date("Tanggal mulai tidak valid."),
    due_date: z.iso.date("Tenggat tidak valid."),
    project_id: z.uuid("Proyek tidak valid.").nullable(),
    milestone_id: z.uuid("Milestone tidak valid.").nullable(),
  })
  .refine((data) => data.due_date >= data.start_date, {
    path: ["due_date"],
    message: "Tenggat tidak boleh sebelum tanggal mulai.",
  })
  .refine(
    (data) => data.project_id !== null || data.milestone_id === null,
    {
      path: ["milestone_id"],
      message: "Pilih proyek terlebih dahulu sebelum memilih milestone.",
    },
  );

export type TaskDraft = z.infer<typeof taskDraftSchema>;

export const subtaskDraftSchema = z
  .object({
    title: taskTitleSchema,
    assignee_id: z.uuid("Pelaksana tidak valid.").nullable(),
    priority: taskPrioritySchema,
    start_date: z.iso.date("Tanggal mulai tidak valid."),
    due_date: z.iso.date("Tenggat tidak valid."),
  })
  .refine((data) => data.due_date >= data.start_date, {
    path: ["due_date"],
    message: "Tenggat tidak boleh sebelum tanggal mulai.",
  });

export type SubtaskDraft = z.infer<typeof subtaskDraftSchema>;

export const taskProgressSchema = z
  .number({ error: "Progres harus berupa angka." })
  .int("Progres harus bilangan bulat.")
  .min(0, "Progres minimal 0.")
  .max(100, "Progres maksimal 100.")
  .nullable();

export const PRIORITY_ORDER: Record<TaskPriority, number> = {
  urgent: 0,
  high: 1,
  normal: 2,
  low: 3,
};

export type TaskPersonOption = {
  id: string;
  full_name: string;
  role: AppRole;
  unit_id: string | null;
};

export type TaskUnitOption = {
  id: string;
  name: string;
  parent_id: string | null;
};

export type TaskTeamOption = {
  id: string;
  unit_id: string;
  name: string;
  member_ids: string[];
};

export type TaskMilestoneOption = {
  id: string;
  title: string;
};

export type TaskProjectOption = {
  id: string;
  name: string;
  code: string;
  unit_id: string;
  unit_name: string | null;
  members: TaskPersonOption[];
  milestones: TaskMilestoneOption[];
};

export type TaskListRow = {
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
  assignee_name: string | null;
  unit_id: string;
  unit_name: string | null;
  team_id: string | null;
  team_name: string | null;
  creator_id: string;
  creator_name: string | null;
  parent_task_id: string | null;
  parent_title: string | null;
  project_id: string | null;
  project_name: string | null;
  milestone_id: string | null;
  collaborator_ids: string[];
  comment_count: number;
  can_edit_fields: boolean;
  can_delete: boolean;
};

export type TaskEditSource = {
  id: string;
  title: string;
  description: string | null;
  unit_id: string;
  team_id: string | null;
  assignee_id: string | null;
  priority: TaskPriority;
  start_date: string;
  due_date: string;
  parent_task_id: string | null;
  project_id: string | null;
  milestone_id: string | null;
};

export type TaskAccessInput = {
  role: AppRole;
  profileId: string;
  creatorId: string;
  assigneeId: string | null;
  collaboratorIds: string[];
  /** Whether the task's unit is the viewer's unit or below it. */
  unitAccess: boolean;
  /** Whether the viewer leads the task's team, mirrors led_team_ids. */
  leadsTeam?: boolean;
  /** Member/lead of the task's project (not viewer), mirrors can_edit_project_tasks. */
  projectCanEdit?: boolean;
  /** Manager of the task's project, mirrors can_manage_project. */
  projectCanManage?: boolean;
  /** Explicit project viewer; the database blocks every mutation for them. */
  projectIsViewer?: boolean;
};

export type TaskAccess = {
  canEditFields: boolean;
  canUpdateStatus: boolean;
  canManageCollaborators: boolean;
  canDelete: boolean;
};

/**
 * Mirrors the database rules: leaders with unit access and creators edit all
 * fields; assignees and collaborators only status and progress. The triggers
 * and RLS policies remain the final guard.
 */
export function getTaskAccess({
  role,
  profileId,
  creatorId,
  assigneeId,
  collaboratorIds,
  unitAccess,
  leadsTeam = false,
  projectCanEdit = false,
  projectCanManage = false,
  projectIsViewer = false,
}: TaskAccessInput): TaskAccess {
  const seesAll = seesAllTasks(role);
  const creator = creatorId === profileId;
  const leaderAccess = isLeader(role) && unitAccess;
  const canEditFields =
    !projectIsViewer &&
    (seesAll || creator || leaderAccess || leadsTeam || projectCanEdit);
  const participant =
    !projectIsViewer &&
    (assigneeId === profileId || collaboratorIds.includes(profileId));

  return {
    canEditFields,
    canUpdateStatus: canEditFields || participant,
    canManageCollaborators: canEditFields || participant,
    canDelete:
      !projectIsViewer &&
      (seesAll || creator || leaderAccess || leadsTeam || projectCanManage),
  };
}

export type TaskResult = { ok: true } | { ok: false; error: string };

export type TaskCreateResult =
  | { ok: true; id: string }
  | { ok: false; error: string };

// ---------------------------------------------------------------------------
// Drill-down dari Dashboard Pimpinan
// ---------------------------------------------------------------------------

export const TASK_DRILLDOWN_STATUSES = [
  "all",
  "active",
  "overdue",
  "completed-period",
  "on-time",
] as const;

export type TaskDrilldownStatus = (typeof TASK_DRILLDOWN_STATUSES)[number];

export type TaskDrilldown = {
  status: TaskDrilldownStatus;
  unitId: string | null;
  teamId: string | null;
  includeChildren: boolean;
  assigneeId: string | null;
  from: string | null;
  to: string | null;
};

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function firstValue(value: string | string[] | undefined) {
  const raw = Array.isArray(value) ? value[0] : value;
  return raw?.trim() ?? "";
}

/**
 * Membaca saringan daftar tugas yang dipakai tautan drill-down dashboard.
 * Nilai yang tidak dikenal diabaikan agar halaman tetap berperilaku seperti
 * daftar biasa.
 */
export function parseTaskDrilldown(
  params: Record<string, string | string[] | undefined>,
): TaskDrilldown {
  const rawStatus = firstValue(params.status);
  const status: TaskDrilldownStatus =
    rawStatus === "aktif"
      ? "active"
      : rawStatus === "terlambat"
        ? "overdue"
        : rawStatus === "selesai-periode"
          ? "completed-period"
          : rawStatus === "tepat-waktu"
            ? "on-time"
            : "all";

  const rawUnit = firstValue(params.unit);
  const rawTeam = firstValue(params.tim);
  const rawAssignee = firstValue(params.assignee);
  const from = firstValue(params.dari);
  const to = firstValue(params.sampai);

  return {
    status,
    unitId: UUID_PATTERN.test(rawUnit) ? rawUnit : null,
    teamId: UUID_PATTERN.test(rawTeam) ? rawTeam : null,
    includeChildren: firstValue(params.sub) !== "0",
    assigneeId: UUID_PATTERN.test(rawAssignee) ? rawAssignee : null,
    from: DATE_PATTERN.test(from) ? from : null,
    to: DATE_PATTERN.test(to) ? to : null,
  };
}
