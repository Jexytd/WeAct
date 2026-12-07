"use client";

import { useCallback, useMemo, useState } from "react";
import Link from "next/link";
import {
  Eye,
  FolderKanban,
  ListChecks,
  MessageSquare,
  MoreHorizontal,
  Pencil,
  Plus,
  Search,
  Trash2,
  UserRound,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { subtreeIds } from "@/lib/tree";
import {
  PRIORITIES,
  PRIORITY_LABELS,
  STATUSES,
  STATUS_LABELS,
  type TaskPriority,
  type TaskStatus,
} from "@/lib/roles";
import {
  PRIORITY_ORDER,
  type TaskDrilldown,
  type TaskEditSource,
  type TaskListRow,
  type TaskPersonOption,
  type TaskProjectOption,
  type TaskTeamOption,
  type TaskUnitOption,
} from "@/lib/task";
import {
  daysUntil,
  formatShortDate,
  isOverdue,
  jakartaDate,
} from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { EmptyState } from "@/components/weact/empty-state";
import { InitialAvatar } from "@/components/weact/initial-avatar";
import { PriorityLabel } from "@/components/weact/priority-label";
import { StatusBadge } from "@/components/weact/status-badge";
import { TaskDeleteDialog } from "@/components/weact/tasks/task-delete-dialog";
import { TaskFormDialog } from "@/components/weact/tasks/task-form-dialog";

type StatusFilter =
  | "all"
  | TaskStatus
  | "active"
  | "overdue"
  | "completed-period"
  | "on-time";
type ScopeFilter = "all" | "mine" | "main";

type TaskListProps = {
  tasks: TaskListRow[];
  units: TaskUnitOption[];
  people: TaskPersonOption[];
  projects: TaskProjectOption[];
  formUnits: TaskUnitOption[];
  formTeams: TaskTeamOption[];
  assignablePeople: TaskPersonOption[];
  currentUserId: string;
  defaultUnitId: string | null;
  initialFilters: TaskDrilldown;
  canCreate: boolean;
};

function initialStatusFilter(value: TaskDrilldown["status"]): StatusFilter {
  if (value === "all") return "all";
  return value;
}

const STATUS_CHIPS: { value: StatusFilter; label: string }[] = [
  { value: "all", label: "Semua status" },
  ...STATUSES.map((status) => ({
    value: status as StatusFilter,
    label: STATUS_LABELS[status],
  })),
  { value: "overdue", label: "Terlambat" },
];

function dueLabel(task: TaskListRow) {
  const days = daysUntil(task.due_date);
  const completed = task.status === "done";

  if (days === null) return "-";
  if (completed) return formatShortDate(task.due_date);
  if (days < 0) {
    return `${formatShortDate(task.due_date)} · lewat ${Math.abs(days)} hari`;
  }
  if (days === 0) return "Hari ini";
  if (days === 1) return "Besok";
  return formatShortDate(task.due_date);
}

function toEditSource(task: TaskListRow): TaskEditSource {
  return {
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
}

export function TaskList({
  tasks,
  units,
  people,
  projects,
  formUnits,
  formTeams,
  assignablePeople,
  currentUserId,
  defaultUnitId,
  initialFilters,
  canCreate,
}: TaskListProps) {
  const [query, setQuery] = useState("");
  const [scope, setScope] = useState<ScopeFilter>("all");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>(
    initialStatusFilter(initialFilters.status),
  );
  const [priorityFilter, setPriorityFilter] = useState<"all" | TaskPriority>(
    "all",
  );
  const [unitFilterId, setUnitFilterId] = useState(
    initialFilters.unitId &&
      units.some((unit) => unit.id === initialFilters.unitId)
      ? initialFilters.unitId
      : "all",
  );
  const [assigneeFilterId, setAssigneeFilterId] = useState(
    initialFilters.assigneeId &&
      people.some((person) => person.id === initialFilters.assigneeId)
      ? initialFilters.assigneeId
      : "all",
  );
  const [teamFilterId, setTeamFilterId] = useState(
    initialFilters.teamId &&
      tasks.some((task) => task.team_id === initialFilters.teamId)
      ? initialFilters.teamId
      : "all",
  );
  const [projectFilterId, setProjectFilterId] = useState("all");

  const [createOpen, setCreateOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<TaskListRow | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<TaskListRow | null>(null);

  const unitSubtree = useMemo(() => {
    if (unitFilterId === "all") return null;
    if (!initialFilters.includeChildren) return new Set([unitFilterId]);
    return subtreeIds(units, unitFilterId);
  }, [units, unitFilterId, initialFilters.includeChildren]);

  const periodFrom = initialFilters.from;
  const periodTo = initialFilters.to;

  const completedInPeriod = useCallback(
    (task: TaskListRow) => {
      if (task.status !== "done" || !task.completed_at) return false;
      const day = jakartaDate(task.completed_at);
      if (periodFrom && day < periodFrom) return false;
      if (periodTo && day > periodTo) return false;
      return true;
    },
    [periodFrom, periodTo],
  );

  const projectFilterOptions = useMemo(() => {
    const map = new Map<string, string>();

    for (const task of tasks) {
      if (task.project_id && task.project_name) {
        map.set(task.project_id, task.project_name);
      }
    }

    return [...map.entries()].sort((a, b) => a[1].localeCompare(b[1]));
  }, [tasks]);

  const scoped = useMemo(() => {
    const needle = query.trim().toLowerCase();

    return tasks.filter((task) => {
      if (
        scope === "mine" &&
        task.assignee_id !== currentUserId &&
        task.creator_id !== currentUserId &&
        !task.collaborator_ids.includes(currentUserId)
      ) {
        return false;
      }

      if (scope === "main" && task.parent_task_id !== null) return false;

      if (unitSubtree && !unitSubtree.has(task.unit_id)) return false;

      if (teamFilterId !== "all" && task.team_id !== teamFilterId) return false;

      if (projectFilterId === "none") {
        if (task.project_id !== null) return false;
      } else if (
        projectFilterId !== "all" &&
        task.project_id !== projectFilterId
      ) {
        return false;
      }

      if (assigneeFilterId === "none") {
        if (task.assignee_id !== null) return false;
      } else if (
        assigneeFilterId !== "all" &&
        task.assignee_id !== assigneeFilterId
      ) {
        return false;
      }

      if (priorityFilter !== "all" && task.priority !== priorityFilter) {
        return false;
      }

      if (needle) {
        const haystack = [
          task.title,
          task.assignee_name ?? "",
          task.creator_name ?? "",
          task.unit_name ?? "",
          task.team_name ?? "",
          task.project_name ?? "",
        ]
          .join(" ")
          .toLowerCase();

        if (!haystack.includes(needle)) return false;
      }

      return true;
    });
  }, [
    tasks,
    scope,
    currentUserId,
    unitSubtree,
    teamFilterId,
    assigneeFilterId,
    priorityFilter,
    projectFilterId,
    query,
  ]);

  const counts = useMemo(() => {
    const byStatus: Record<TaskStatus, number> = {
      todo: 0,
      in_progress: 0,
      done: 0,
      cancelled: 0,
    };
    let overdue = 0;
    let active = 0;
    let completedPeriod = 0;
    let onTime = 0;

    for (const task of scoped) {
      byStatus[task.status] += 1;
      if (isOverdue(task.due_date, task.status)) overdue += 1;
      if (task.status === "todo" || task.status === "in_progress") active += 1;
      if (completedInPeriod(task)) {
        completedPeriod += 1;
        if (
          task.completed_at &&
          jakartaDate(task.completed_at) <= task.due_date
        ) {
          onTime += 1;
        }
      }
    }

    return {
      byStatus,
      overdue,
      active,
      completedPeriod,
      onTime,
      all: scoped.length,
    };
  }, [scoped, completedInPeriod]);

  const filtered = useMemo(() => {
    const rows = scoped.filter((task) => {
      if (statusFilter === "all") return true;
      if (statusFilter === "overdue") {
        return isOverdue(task.due_date, task.status);
      }
      if (statusFilter === "active") {
        return task.status === "todo" || task.status === "in_progress";
      }
      if (statusFilter === "completed-period") {
        return completedInPeriod(task);
      }
      if (statusFilter === "on-time") {
        return (
          completedInPeriod(task) &&
          task.completed_at !== null &&
          jakartaDate(task.completed_at) <= task.due_date
        );
      }
      return task.status === statusFilter;
    });

    return [...rows].sort((a, b) => {
      const aDone = a.status === "done";
      const bDone = b.status === "done";
      if (aDone !== bDone) return aDone ? 1 : -1;

      const byDue = a.due_date.localeCompare(b.due_date);
      if (byDue !== 0) return byDue;

      return PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority];
    });
  }, [scoped, statusFilter, completedInPeriod]);

  function statusCount(value: StatusFilter) {
    if (value === "all") return counts.all;
    if (value === "overdue") return counts.overdue;
    if (value === "active") return counts.active;
    if (value === "completed-period") return counts.completedPeriod;
    if (value === "on-time") return counts.onTime;
    return counts.byStatus[value];
  }

  const statusChips = useMemo(() => {
    const chips = [...STATUS_CHIPS];

    if (statusFilter === "active") {
      chips.unshift({ value: "active", label: "Tugas aktif" });
    }
    if (statusFilter === "completed-period") {
      chips.push({ value: "completed-period", label: "Selesai di periode" });
    }
    if (statusFilter === "on-time") {
      chips.push({ value: "on-time", label: "Tepat waktu" });
    }

    return chips;
  }, [statusFilter]);

  function resetFilters() {
    setQuery("");
    setScope("all");
    setStatusFilter("all");
    setPriorityFilter("all");
    setUnitFilterId("all");
    setAssigneeFilterId("all");
    setTeamFilterId("all");
    setProjectFilterId("all");
  }

  return (
    <section className="mt-6 overflow-hidden rounded-lg border border-border bg-card">
      <header className="border-b border-border px-4 py-3.5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-heading text-lg leading-snug font-semibold">
              Daftar tugas
            </h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Pekerjaan yang berjalan dan yang sudah diselesaikan.
            </p>
          </div>
          {canCreate ? (
            <Button
              type="button"
              className="h-11 md:h-8"
              onClick={() => setCreateOpen(true)}
            >
              <Plus aria-hidden="true" />
              Tambah tugas
            </Button>
          ) : null}
        </div>

        {initialFilters.status !== "all" ||
        initialFilters.unitId ||
        initialFilters.teamId ||
        initialFilters.assigneeId ? (
          <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
            <span>Disaring dari Dashboard Pimpinan.</span>
            <Link
              href="/tugas"
              className="font-medium text-foreground underline underline-offset-4"
            >
              Hapus saringan
            </Link>
          </p>
        ) : null}

        <div className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-[minmax(0,1.4fr)_repeat(5,minmax(0,0.9fr))]">
          <div className="relative">
            <Search
              className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Cari judul, pelaksana, atau unit"
              aria-label="Cari tugas"
              className="h-11 w-full pl-8 md:h-9"
            />
          </div>

          <Select
            value={scope}
            onValueChange={(value) => setScope(value as ScopeFilter)}
          >
            <SelectTrigger
              aria-label="Saring lingkup tugas"
              className="h-11 w-full md:h-9"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Semua tugas</SelectItem>
              <SelectItem value="mine">Terkait saya</SelectItem>
              <SelectItem value="main">Hanya tugas utama</SelectItem>
            </SelectContent>
          </Select>

          <Select value={unitFilterId} onValueChange={setUnitFilterId}>
            <SelectTrigger
              aria-label="Saring unit"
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

          <Select value={projectFilterId} onValueChange={setProjectFilterId}>
            <SelectTrigger
              aria-label="Saring proyek"
              className="h-11 w-full md:h-9"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Semua proyek</SelectItem>
              <SelectItem value="none">Tanpa proyek</SelectItem>
              {projectFilterOptions.map(([id, name]) => (
                <SelectItem key={id} value={id}>
                  {name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select
            value={assigneeFilterId}
            onValueChange={setAssigneeFilterId}
          >
            <SelectTrigger
              aria-label="Saring pelaksana"
              className="h-11 w-full md:h-9"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Semua pelaksana</SelectItem>
              <SelectItem value="none">Belum ditentukan</SelectItem>
              {people.map((person) => (
                <SelectItem key={person.id} value={person.id}>
                  {person.full_name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select
            value={priorityFilter}
            onValueChange={(value) =>
              setPriorityFilter(value as "all" | TaskPriority)
            }
          >
            <SelectTrigger
              aria-label="Saring prioritas"
              className="h-11 w-full md:h-9"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Semua prioritas</SelectItem>
              {PRIORITIES.map((priority) => (
                <SelectItem key={priority} value={priority}>
                  {PRIORITY_LABELS[priority]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          {statusChips.map((chip) => {
            const active = statusFilter === chip.value;
            const count = statusCount(chip.value);

            return (
              <button
                key={chip.value}
                type="button"
                aria-pressed={active}
                onClick={() => setStatusFilter(chip.value)}
                className={cn(
                  "inline-flex h-11 items-center gap-1.5 rounded-md border px-3 text-xs font-medium transition-colors md:h-8",
                  active
                    ? chip.value === "overdue"
                      ? "border-transparent bg-status-overdue text-status-overdue-foreground"
                      : "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-card text-muted-foreground hover:bg-muted hover:text-foreground",
                )}
              >
                {chip.label}
                <span
                  className={cn(
                    "tnum text-[11px]",
                    active ? "opacity-75" : "text-muted-foreground/70",
                  )}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        <p className="mt-2 text-xs text-muted-foreground tnum">
          Menampilkan {filtered.length} dari {tasks.length} tugas
        </p>
      </header>

      {filtered.length > 0 ? (
        <>
          <div className="hidden grid-cols-[minmax(0,2.1fr)_minmax(0,1.05fr)_minmax(0,0.9fr)_minmax(0,0.85fr)_minmax(0,0.7fr)_2.75rem] gap-4 border-b border-border bg-muted/40 px-4 py-2 text-xs font-medium text-muted-foreground md:grid">
            <span>Tugas</span>
            <span>Pelaksana</span>
            <span>Tenggat</span>
            <span>Status</span>
            <span>Prioritas</span>
            <span className="sr-only">Aksi</span>
          </div>

          <ul className="divide-y divide-border/70">
            {filtered.map((task) => (
              <TaskRow
                key={task.id}
                task={task}
                onEdit={() => setEditTarget(task)}
                onDelete={() => setDeleteTarget(task)}
              />
            ))}
          </ul>
        </>
      ) : tasks.length === 0 ? (
        <EmptyState
          className="rounded-none border-0 bg-transparent py-10"
          icon={<ListChecks className="size-5" aria-hidden="true" />}
          title="Belum ada tugas"
          description={
            canCreate
              ? "Buat tugas pertama, tetapkan pelaksana, lalu pantau progresnya."
              : "Tugas yang diberikan kepadamu akan muncul di sini."
          }
          action={
            canCreate ? (
              <Button
                type="button"
                className="h-11 md:h-9"
                onClick={() => setCreateOpen(true)}
              >
                <Plus aria-hidden="true" />
                Tambah tugas
              </Button>
            ) : undefined
          }
        />
      ) : (
        <EmptyState
          className="rounded-none border-0 bg-transparent py-10"
          icon={<Search className="size-5" aria-hidden="true" />}
          title="Tidak ada tugas yang cocok"
          description="Ubah kata kunci atau saringan untuk melihat tugas lain."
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

      <TaskFormDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        task={null}
        units={formUnits}
        teams={formTeams}
        people={assignablePeople}
        defaultUnitId={defaultUnitId}
        projects={projects}
      />

      <TaskFormDialog
        open={editTarget !== null}
        onOpenChange={(next) => {
          if (!next) setEditTarget(null);
        }}
        task={editTarget ? toEditSource(editTarget) : null}
        units={formUnits}
        teams={formTeams}
        people={assignablePeople}
        defaultUnitId={defaultUnitId}
        projects={projects}
      />

      <TaskDeleteDialog
        open={deleteTarget !== null}
        onOpenChange={(next) => {
          if (!next) setDeleteTarget(null);
        }}
        taskId={deleteTarget?.id ?? ""}
        taskTitle={deleteTarget?.title ?? ""}
      />
    </section>
  );
}

function TaskRow({
  task,
  onEdit,
  onDelete,
}: {
  task: TaskListRow;
  onEdit: () => void;
  onDelete: () => void;
}) {
  return (
    <li className="px-4 py-3 hover:bg-muted/30">
      <div className="flex items-start justify-between gap-3 md:hidden">
        <TaskIdentity task={task} />
        <TaskRowMenu task={task} onEdit={onEdit} onDelete={onDelete} />
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 md:hidden">
        <StatusBadge status={task.status} />
        <PriorityLabel priority={task.priority} />
        <span
          className={cn(
            "text-xs tnum",
            isOverdue(task.due_date, task.status)
              ? "font-medium text-destructive"
              : "text-muted-foreground",
          )}
        >
          {dueLabel(task)}
        </span>
      </div>

      <div className="hidden grid-cols-[minmax(0,2.1fr)_minmax(0,1.05fr)_minmax(0,0.9fr)_minmax(0,0.85fr)_minmax(0,0.7fr)_2.75rem] items-center gap-4 md:grid">
        <TaskIdentity task={task} />

        <TaskAssignee task={task} />

        <span
          className={cn(
            "text-sm tnum",
            isOverdue(task.due_date, task.status)
              ? "font-medium text-destructive"
              : "text-muted-foreground",
          )}
        >
          {dueLabel(task)}
        </span>

        <div>
          <StatusBadge status={task.status} />
        </div>

        <PriorityLabel priority={task.priority} />

        <div className="flex justify-end">
          <TaskRowMenu task={task} onEdit={onEdit} onDelete={onDelete} />
        </div>
      </div>
    </li>
  );
}

function TaskIdentity({ task }: { task: TaskListRow }) {
  return (
    <div className="min-w-0">
      <Link
        href={`/tugas/${task.id}`}
        className="inline-flex min-h-11 items-center text-sm font-medium break-words text-foreground underline-offset-4 hover:underline md:inline md:min-h-0"
      >
        {task.title}
      </Link>
      <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
        {task.parent_task_id ? (
          <span className="min-w-0 break-words">
            Subtask dari{" "}
            <Link
              href={`/tugas/${task.parent_task_id}`}
              className="underline-offset-4 hover:text-foreground hover:underline"
            >
              {task.parent_title ?? "tugas induk"}
            </Link>
          </span>
        ) : null}
        {task.project_id && task.project_name ? (
          <Link
            href={`/projects/${task.project_id}`}
            className="inline-flex min-w-0 items-center gap-1 font-medium text-foreground underline-offset-4 hover:underline"
          >
            <FolderKanban className="size-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">{task.project_name}</span>
          </Link>
        ) : null}
        <span>{task.unit_name ?? "Tanpa unit"}</span>
        {task.progress !== null && task.status !== "done" ? (
          <span className="tnum">{task.progress}%</span>
        ) : null}
        {task.comment_count > 0 ? (
          <span
            className="inline-flex items-center gap-1"
            aria-label={`${task.comment_count} komentar`}
          >
            <MessageSquare className="size-4" aria-hidden="true" />
            <span className="tnum">{task.comment_count}</span>
          </span>
        ) : null}
        <span className="md:hidden">
          <TaskAssignee task={task} compact />
        </span>
      </p>
    </div>
  );
}

function TaskAssignee({
  task,
  compact = false,
}: {
  task: TaskListRow;
  compact?: boolean;
}) {
  if (!task.assignee_name) {
    return (
      <span className="inline-flex items-center gap-1.5 text-sm text-muted-foreground">
        <UserRound
          className={compact ? "size-3.5" : "size-4"}
          aria-hidden="true"
        />
        Belum ditentukan
      </span>
    );
  }

  return (
    <span className="flex min-w-0 items-center gap-2 text-sm text-foreground">
      <InitialAvatar
        name={task.assignee_name}
        className={compact ? "size-4 text-[9px]" : undefined}
      />
      <span className={compact ? "truncate text-xs" : "truncate"}>
        {task.assignee_name}
      </span>
    </span>
  );
}

function TaskRowMenu({
  task,
  onEdit,
  onDelete,
}: {
  task: TaskListRow;
  onEdit: () => void;
  onDelete: () => void;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-11 shrink-0 text-muted-foreground md:size-8"
          aria-label={`Aksi untuk ${task.title}`}
        >
          <MoreHorizontal aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-48">
        <DropdownMenuItem asChild>
          <Link href={`/tugas/${task.id}`}>
            <Eye aria-hidden="true" />
            Buka tugas
          </Link>
        </DropdownMenuItem>
        {task.can_edit_fields ? (
          <DropdownMenuItem onSelect={onEdit}>
            <Pencil aria-hidden="true" />
            Ubah
          </DropdownMenuItem>
        ) : null}
        {task.can_delete ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onSelect={onDelete}>
              <Trash2 aria-hidden="true" />
              Hapus
            </DropdownMenuItem>
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
