import { z } from "zod";
import { daysUntil } from "./format.ts";
import {
  PRIORITIES,
  type AppRole,
  type TaskPriority,
  type TaskStatus,
} from "./roles.ts";

export const PROJECT_STATUSES = [
  "planning",
  "active",
  "on_hold",
  "completed",
  "cancelled",
] as const;

export type ProjectStatus = (typeof PROJECT_STATUSES)[number];

export const PROJECT_STATUS_LABELS: Record<ProjectStatus, string> = {
  planning: "Perencanaan",
  active: "Aktif",
  on_hold: "Ditunda",
  completed: "Selesai",
  cancelled: "Dibatalkan",
};

export const PROJECT_STATUS_DESCRIPTIONS: Record<ProjectStatus, string> = {
  planning: "Proyek masih disiapkan dan belum berjalan.",
  active: "Proyek sedang berjalan.",
  on_hold: "Proyek tertahan sementara.",
  completed: "Proyek sudah selesai.",
  cancelled: "Proyek dibatalkan.",
};

export const PROJECT_ROLES = ["lead", "member", "viewer"] as const;

export type ProjectRole = (typeof PROJECT_ROLES)[number];

export const PROJECT_ROLE_LABELS: Record<ProjectRole, string> = {
  lead: "Ketua",
  member: "Anggota",
  viewer: "Pengamat",
};

export const PROJECT_ROLE_DESCRIPTIONS: Record<ProjectRole, string> = {
  lead: "Dapat mengelola proyek dan seluruh tugasnya.",
  member: "Dapat mengubah tugas dan ikut berdiskusi.",
  viewer: "Hanya dapat membaca proyek dan tugasnya.",
};

export const MILESTONE_STATUSES = ["open", "done"] as const;

export type MilestoneStatus = (typeof MILESTONE_STATUSES)[number];

export const MILESTONE_STATUS_LABELS: Record<MilestoneStatus, string> = {
  open: "Berjalan",
  done: "Selesai",
};

export const PROJECT_TABS = [
  "summary",
  "kanban",
  "gantt",
  "milestones",
  "members",
  "history",
] as const;

export type ProjectTab = (typeof PROJECT_TABS)[number];

export const PROJECT_TAB_LABELS: Record<ProjectTab, string> = {
  summary: "Ringkasan",
  kanban: "Kanban",
  gantt: "Gantt",
  milestones: "Milestone",
  members: "Anggota",
  history: "Riwayat",
};

export function parseProjectTab(
  value: string | string[] | undefined,
): ProjectTab {
  const raw = Array.isArray(value) ? value[0] : value;
  return PROJECT_TABS.find((tab) => tab === raw) ?? "summary";
}

export function projectTabHref(projectId: string, tab: ProjectTab) {
  return tab === "summary"
    ? `/projects/${projectId}`
    : `/projects/${projectId}?tab=${tab}`;
}

export type ProjectKanbanFilters = {
  assignee: string;
  priority: "all" | TaskPriority;
  milestone: string;
  mine: boolean;
};

export const EMPTY_KANBAN_FILTERS: ProjectKanbanFilters = {
  assignee: "all",
  priority: "all",
  milestone: "all",
  mine: false,
};

/**
 * Builds the project URL a task detail page should return to. Kanban filters
 * live in the query string so opening a card keeps the same board view.
 */
export function projectBoardHref(
  projectId: string,
  tab: ProjectTab,
  filters?: ProjectKanbanFilters,
) {
  const params = new URLSearchParams();

  if (tab !== "summary") params.set("tab", tab);

  if (filters) {
    if (filters.assignee !== "all") params.set("assignee", filters.assignee);
    if (filters.priority !== "all") params.set("priority", filters.priority);
    if (filters.milestone !== "all") {
      params.set("milestone", filters.milestone);
    }
    if (filters.mine) params.set("mine", "1");
  }

  const query = params.toString();
  return `/projects/${projectId}${query ? `?${query}` : ""}`;
}

/** Adds a validated project return path to a task detail link. */
export function projectTaskHref(taskId: string, from?: string) {
  if (!from) return `/tugas/${taskId}`;

  return `/tugas/${taskId}?${new URLSearchParams({ from }).toString()}`;
}

/**
 * Only accepts a path for the same project. This keeps the back link from
 * becoming an open redirect and avoids leaving the project context.
 */
export function safeProjectReturnPath(
  from: string | string[] | null | undefined,
  projectId: string | null,
) {
  const raw = Array.isArray(from) ? from[0] : from;
  if (!raw || !projectId) return null;

  const base = `/projects/${projectId}`;
  if (raw !== base && !raw.startsWith(`${base}?`)) return null;
  if (/[\r\n\\]/.test(raw)) return null;

  return raw;
}

export function kanbanFiltersFromParams(
  params: { get(name: string): string | null },
  memberIds: string[],
  milestoneIds: string[],
): ProjectKanbanFilters {
  const assignee = params.get("assignee");
  const priority = params.get("priority");
  const milestone = params.get("milestone");

  return {
    assignee:
      assignee === "none" || (assignee && memberIds.includes(assignee))
        ? assignee
        : "all",
    priority: PRIORITIES.find((item) => item === priority) ?? "all",
    milestone:
      milestone === "none" || (milestone && milestoneIds.includes(milestone))
        ? milestone
        : "all",
    mine: params.get("mine") === "1",
  };
}

export type ProjectTaskRef = {
  status: TaskStatus;
};

export type ProjectTaskTiming = {
  days: number | null;
  overdue: boolean;
  dueToday: boolean;
  dueSoon: boolean;
  finished: boolean;
};

/**
 * One timing rule for every project surface: done and cancelled tasks never
 * count as late, and "besok" starts at one remaining day.
 */
export function getTaskTiming(
  dueDate: string,
  status: TaskStatus,
): ProjectTaskTiming {
  const finished = status === "done" || status === "cancelled";
  const days = daysUntil(dueDate);

  return {
    days,
    finished,
    overdue: !finished && days !== null && days < 0,
    dueToday: !finished && days === 0,
    dueSoon: !finished && days !== null && days > 0 && days <= 1,
  };
}

export type ProjectProgress = {
  total: number;
  done: number;
  cancelled: number;
  active: number;
  percent: number;
  label: string;
};

/**
 * Progress ignores cancelled tasks. A project with no countable tasks says so
 * instead of showing a misleading 0%.
 */
export function projectProgress(tasks: ProjectTaskRef[]): ProjectProgress {
  const total = tasks.length;
  const cancelled = tasks.filter((task) => task.status === "cancelled").length;
  const done = tasks.filter((task) => task.status === "done").length;
  const active = total - cancelled;
  const percent = active === 0 ? 0 : Math.round((done / active) * 100);

  return {
    total,
    done,
    cancelled,
    active,
    percent,
    label: active === 0 ? "Belum ada tugas" : `${done}/${active} tugas`,
  };
}

export function isProjectOverdue(
  dueDate: string,
  status: ProjectStatus,
): boolean {
  return (
    status !== "completed" &&
    status !== "cancelled" &&
    (daysUntil(dueDate) ?? 0) < 0
  );
}

export function projectRemainingDays(dueDate: string): number | null {
  return daysUntil(dueDate);
}

/** Midpoint insertion for a double-precision board position. */
export function midpointPosition(
  previous: number | null,
  next: number | null,
): number {
  if (previous === null && next === null) return 0;
  if (previous === null) return (next as number) - 1;
  if (next === null) return previous + 1;

  if (next - previous < 1e-9) {
    return previous + 1;
  }

  return previous + (next - previous) / 2;
}

export function sortBoardTasks<
  T extends { board_position: number; created_at?: string; id: string },
>(tasks: T[]): T[] {
  return [...tasks].sort((a, b) => {
    if (a.board_position !== b.board_position) {
      return a.board_position - b.board_position;
    }

    const byCreated = (a.created_at ?? "").localeCompare(b.created_at ?? "");
    if (byCreated !== 0) return byCreated;

    return a.id.localeCompare(b.id);
  });
}

export type ProjectBoardTask = {
  id: string;
  title: string;
  description: string | null;
  status: TaskStatus;
  priority: TaskPriority;
  progress: number | null;
  start_date: string;
  due_date: string;
  assignee_id: string | null;
  assignee_name: string | null;
  milestone_id: string | null;
  milestone_title: string | null;
  board_position: number;
  created_at: string;
  comment_count: number;
  attachment_count: number;
};

export const KANBAN_COLUMNS: { status: TaskStatus; label: string }[] = [
  { status: "todo", label: "Belum dikerjakan" },
  { status: "in_progress", label: "Sedang dikerjakan" },
  { status: "done", label: "Selesai" },
];

export const CANCELLED_COLUMN: { status: TaskStatus; label: string } = {
  status: "cancelled",
  label: "Dibatalkan",
};

export const PRIORITY_BADGE_STYLES: Record<TaskPriority, string> = {
  low: "bg-muted text-muted-foreground",
  normal: "bg-secondary text-secondary-foreground",
  high: "bg-status-hold text-status-hold-foreground",
  urgent: "bg-status-overdue text-status-overdue-foreground",
};

export type ProjectUnitOption = {
  id: string;
  name: string;
  parent_id: string | null;
};

export type ProjectPersonOption = {
  id: string;
  full_name: string;
  role: AppRole;
  unit_id: string | null;
  unit_name: string | null;
  position_id: string | null;
  position_title: string | null;
};

export type ProjectMemberItem = {
  user_id: string;
  full_name: string;
  role: ProjectRole;
  unit_name: string | null;
  position_title: string | null;
  is_primary_lead: boolean;
  assigned_task_count: number;
};

export type ProjectMilestoneItem = {
  id: string;
  title: string;
  due_date: string;
  status: MilestoneStatus;
  completed_at: string | null;
  sort_order: number;
  task_total: number;
  task_done: number;
};

export type ProjectListItem = {
  id: string;
  name: string;
  code: string;
  description: string | null;
  status: ProjectStatus;
  start_date: string;
  due_date: string;
  archived_at: string | null;
  unit_id: string;
  unit_name: string | null;
  lead_id: string;
  lead_name: string | null;
  is_member: boolean;
  member_ids: string[];
  progress: ProjectProgress;
};

export type ProjectDetailData = {
  id: string;
  name: string;
  code: string;
  current_user_id: string;
  description: string | null;
  status: ProjectStatus;
  start_date: string;
  due_date: string;
  archived_at: string | null;
  unit_id: string;
  unit_name: string | null;
  lead_id: string;
  lead_name: string | null;
  can_manage: boolean;
  can_edit_tasks: boolean;
  is_member: boolean;
  my_role: ProjectRole | null;
  tasks: ProjectBoardTask[];
  members: ProjectMemberItem[];
  milestones: ProjectMilestoneItem[];
  people: ProjectPersonOption[];
  units: ProjectUnitOption[];
  teams: ProjectTeamOption[];
};

export type ProjectTeamOption = {
  id: string;
  unit_id: string;
  name: string;
  member_ids: string[];
};


export const projectStatusSchema = z.enum(PROJECT_STATUSES);

export const projectRoleSchema = z.enum(PROJECT_ROLES);

export const milestoneStatusSchema = z.enum(MILESTONE_STATUSES);

const projectNameSchema = z
  .string()
  .trim()
  .min(3, "Nama proyek minimal 3 karakter.")
  .max(160, "Nama proyek maksimal 160 karakter.");

const projectCodeSchema = z
  .string()
  .trim()
  .min(2, "Kode proyek minimal 2 karakter.")
  .max(24, "Kode proyek maksimal 24 karakter.")
  .regex(
    /^[A-Za-z0-9][A-Za-z0-9._-]*$/,
    "Kode hanya boleh berisi huruf, angka, titik, garis bawah, atau tanda hubung.",
  );

const projectDescriptionSchema = z
  .string()
  .trim()
  .max(5000, "Deskripsi maksimal 5000 karakter.");

export const projectDraftSchema = z
  .object({
    name: projectNameSchema,
    code: projectCodeSchema,
    description: projectDescriptionSchema,
    unit_id: z.uuid("Unit tidak valid."),
    lead_id: z.uuid("Ketua proyek tidak valid."),
    status: projectStatusSchema,
    start_date: z.iso.date("Tanggal mulai tidak valid."),
    due_date: z.iso.date("Tenggat tidak valid."),
    member_ids: z
      .array(z.uuid("Anggota tidak valid."))
      .max(100, "Maksimal 100 anggota awal."),
  })
  .refine((data) => data.due_date >= data.start_date, {
    path: ["due_date"],
    message: "Tenggat tidak boleh sebelum tanggal mulai.",
  });

export type ProjectDraft = z.infer<typeof projectDraftSchema>;

export const milestoneDraftSchema = z.object({
  title: z
    .string()
    .trim()
    .min(3, "Judul milestone minimal 3 karakter.")
    .max(160, "Judul milestone maksimal 160 karakter."),
  due_date: z.iso.date("Tenggat milestone tidak valid."),
  sort_order: z
    .number({ error: "Urutan harus berupa angka." })
    .int("Urutan harus bilangan bulat.")
    .min(0, "Urutan minimal 0.")
    .max(9999, "Urutan maksimal 9999."),
});

export type MilestoneDraft = z.infer<typeof milestoneDraftSchema>;

export type ProjectResult =
  | { ok: true; warning?: string }
  | { ok: false; error: string };

export type ProjectCreateResult =
  | { ok: true; id: string; warning?: string }
  | { ok: false; error: string };

/** Board columns are fixed; cancelled tasks live behind a toggle. */
export function kanbanColumns(showCancelled: boolean) {
  return showCancelled
    ? [...KANBAN_COLUMNS, CANCELLED_COLUMN]
    : [...KANBAN_COLUMNS];
}

type BoardTask = {
  id: string;
  status: TaskStatus;
  board_position: number;
  created_at?: string;
};

/**
 * Doubles drift after many midpoint inserts. When two neighbours get closer
 * than a millionth, renumber the whole column in stable steps. The moved card
 * keeps its relative place, so the caller can persist its new value.
 */
export function normalizeBoardPositions<T extends BoardTask>(tasks: T[]): T[] {
  const statuses: TaskStatus[] = ["todo", "in_progress", "done", "cancelled"];
  const nextPosition = new Map<string, number>();
  let needsNormalize = false;

  for (const status of statuses) {
    const column = sortBoardTasks(
      tasks.filter((task) => task.status === status),
    );

    for (let index = 0; index < column.length; index += 1) {
      const task = column[index];
      if (!Number.isFinite(task.board_position)) {
        needsNormalize = true;
        break;
      }

      if (
        index > 0 &&
        Math.abs(task.board_position - column[index - 1].board_position) < 1e-6
      ) {
        needsNormalize = true;
        break;
      }
    }

    if (needsNormalize) break;
  }

  if (!needsNormalize) return tasks;

  for (const status of statuses) {
    const column = sortBoardTasks(
      tasks.filter((task) => task.status === status),
    );

    column.forEach((task, index) => {
      nextPosition.set(task.id, (index + 1) * 1024);
    });
  }

  return tasks.map((task) => ({
    ...task,
    board_position: nextPosition.get(task.id) ?? task.board_position,
  }));
}

export type BoardPlacement<T extends BoardTask> = {
  tasks: T[];
  taskId: string;
  position: number;
};

/**
 * Places a card at an index inside a status column, computes the midpoint
 * position, and normalizes the board. Used by drop handling and by tests.
 */
export function placeTaskOnBoard<T extends BoardTask>(
  tasks: T[],
  taskId: string,
  status: TaskStatus,
  targetIndex: number,
): BoardPlacement<T> | null {
  const active = tasks.find((task) => task.id === taskId);
  if (!active) return null;

  const without = tasks.filter((task) => task.id !== taskId);
  const column = sortBoardTasks(
    without.filter((task) => task.status === status),
  );
  const index = Math.max(0, Math.min(targetIndex, column.length));
  const previous = index > 0 ? column[index - 1].board_position : null;
  const next = index < column.length ? column[index].board_position : null;
  const moved = {
    ...active,
    status,
    board_position: midpointPosition(previous, next),
  };
  const normalized = normalizeBoardPositions([...without, moved]);
  const placed = normalized.find((task) => task.id === taskId);

  return {
    tasks: normalized,
    taskId,
    position: placed?.board_position ?? moved.board_position,
  };
}

export const MOVE_TASK_ERROR_TITLE = "Gagal memindahkan tugas";

export const BOARD_MOVE_NETWORK_ERROR =
  "Koneksi terputus. Periksa jaringan lalu coba lagi.";

export type BoardPersistResult = { ok: true } | { ok: false; error: string };

export type BoardMoveOutcome<T> =
  | { ok: true; tasks: T[]; position: number }
  | { ok: false; tasks: T[]; error: string };

/**
 * Applies the optimistic placement, persists it, and restores the exact
 * snapshot when the server or network rejects the move.
 */
export async function commitBoardMove<T extends BoardTask>(
  tasks: T[],
  taskId: string,
  status: TaskStatus,
  targetIndex: number,
  persist: (
    taskId: string,
    status: TaskStatus,
    position: number,
  ) => Promise<BoardPersistResult>,
  onOptimistic?: (tasks: T[]) => void,
): Promise<BoardMoveOutcome<T>> {
  const placement = placeTaskOnBoard(tasks, taskId, status, targetIndex);

  if (!placement) {
    return { ok: false, tasks, error: "Tugas tidak ditemukan di papan." };
  }

  onOptimistic?.(placement.tasks);

  let result: BoardPersistResult;

  try {
    result = await persist(taskId, status, placement.position);
  } catch {
    result = { ok: false, error: BOARD_MOVE_NETWORK_ERROR };
  }

  if (!result.ok) {
    return { ok: false, tasks, error: result.error };
  }

  return { ok: true, tasks: placement.tasks, position: placement.position };
}

// ---------------------------------------------------------------------------
// Drill-down dari Dashboard Pimpinan
// ---------------------------------------------------------------------------

export type ProjectDrilldown = {
  unitId: string | null;
  includeChildren: boolean;
  atRisk: boolean;
};

const DRILLDOWN_UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function drilldownValue(value: string | string[] | undefined) {
  const raw = Array.isArray(value) ? value[0] : value;
  return raw?.trim() ?? "";
}

/** Membaca saringan daftar proyek yang dipakai tautan drill-down dashboard. */
export function parseProjectDrilldown(
  params: Record<string, string | string[] | undefined>,
): ProjectDrilldown {
  const rawUnit = drilldownValue(params.unit);

  return {
    unitId: DRILLDOWN_UUID_PATTERN.test(rawUnit) ? rawUnit : null,
    includeChildren: drilldownValue(params.sub) !== "0",
    atRisk: drilldownValue(params.risiko) === "1",
  };
}
