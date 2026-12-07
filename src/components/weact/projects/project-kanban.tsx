"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  closestCorners,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  GripVertical,
  MessageSquare,
  Paperclip,
  Plus,
  Search,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import {
  PRIORITIES,
  PRIORITY_LABELS,
  type TaskPriority,
} from "@/lib/roles";
import {
  MOVE_TASK_ERROR_TITLE,
  PRIORITY_BADGE_STYLES,
  commitBoardMove,
  getTaskTiming,
  kanbanColumns,
  kanbanFiltersFromParams,
  projectBoardHref,
  projectTaskHref,
  sortBoardTasks,
  type ProjectBoardTask,
  type ProjectDetailData,
} from "@/lib/projects";
import { formatShortDate } from "@/lib/format";
import { createClient } from "@/lib/supabase/client";
import { moveProjectTask } from "@/app/(_authenticated)/projects/actions";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { InitialAvatar } from "@/components/weact/initial-avatar";
import { TaskFormDialog } from "@/components/weact/tasks/task-form-dialog";

type PendingMove = {
  taskId: string;
  status: "cancelled";
  index: number;
  title: string;
};

const PRIORITY_FILTERS = ["all", ...PRIORITIES] as const;

function columnTasks(tasks: ProjectBoardTask[], status: string) {
  return sortBoardTasks(tasks.filter((task) => task.status === status));
}

export function ProjectKanban({ project }: { project: ProjectDetailData }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const canEdit = project.can_edit_tasks;
  const currentUserId = project.current_user_id;
  const [tasks, setTasks] = useState(project.tasks);
  const [showCancelled, setShowCancelled] = useState(false);
  const initialFilters = useMemo(
    () =>
      kanbanFiltersFromParams(
        searchParams,
        project.members.map((member) => member.user_id),
        project.milestones.map((milestone) => milestone.id),
      ),
    [searchParams, project.members, project.milestones],
  );
  const [assigneeFilter, setAssigneeFilter] = useState(initialFilters.assignee);
  const [priorityFilter, setPriorityFilter] = useState<
    "all" | TaskPriority
  >(initialFilters.priority);
  const [milestoneFilter, setMilestoneFilter] = useState(
    initialFilters.milestone,
  );
  const [mineOnly, setMineOnly] = useState(initialFilters.mine);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [pendingMove, setPendingMove] = useState<PendingMove | null>(null);
  const [addOpen, setAddOpen] = useState(false);

  const draggingRef = useRef(false);
  const pendingRefreshRef = useRef(false);

  useEffect(() => {
    if (draggingRef.current) {
      pendingRefreshRef.current = true;
      return;
    }
    setTasks(project.tasks);
  }, [project.tasks]);

  useEffect(() => {
    const supabase = createClient();
    let channel: ReturnType<typeof supabase.channel> | null = null;
    let disposed = false;

    void (async () => {
      const { data } = await supabase.auth.getSession();
      if (data.session) {
        await supabase.realtime.setAuth(data.session.access_token);
      }
      if (disposed) return;

      channel = supabase
        .channel(`project-board-${project.id}`)
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "tasks",
            filter: `project_id=eq.${project.id}`,
          },
          () => {
            if (draggingRef.current) {
              pendingRefreshRef.current = true;
              return;
            }
            router.refresh();
          },
        )
        .subscribe();
    })();

    return () => {
      disposed = true;
      if (channel) void supabase.removeChannel(channel);
    };
  }, [project.id, router]);

  const filtersActive =
    assigneeFilter !== "all" ||
    priorityFilter !== "all" ||
    milestoneFilter !== "all" ||
    mineOnly;

  const filtered = useMemo(() => {
    return tasks.filter((task) => {
      if (mineOnly && task.assignee_id !== currentUserId) return false;
      if (
        assigneeFilter === "none" &&
        task.assignee_id !== null
      ) {
        return false;
      }
      if (
        assigneeFilter !== "all" &&
        assigneeFilter !== "none" &&
        task.assignee_id !== assigneeFilter
      ) {
        return false;
      }
      if (priorityFilter !== "all" && task.priority !== priorityFilter) {
        return false;
      }
      if (
        milestoneFilter === "none" &&
        task.milestone_id !== null
      ) {
        return false;
      }
      if (
        milestoneFilter !== "all" &&
        milestoneFilter !== "none" &&
        task.milestone_id !== milestoneFilter
      ) {
        return false;
      }

      return true;
    });
  }, [
    tasks,
    mineOnly,
    currentUserId,
    assigneeFilter,
    priorityFilter,
    milestoneFilter,
  ]);

  const columns = useMemo(() => {
    const base = kanbanColumns(showCancelled);

    return base.map((column) => ({
      ...column,
      tasks: columnTasks(filtered, column.status),
    }));
  }, [filtered, showCancelled]);

  const members = project.members;
  const activeTask = activeId
    ? (tasks.find((task) => task.id === activeId) ?? null)
    : null;

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );

  function resetFilters() {
    setAssigneeFilter("all");
    setPriorityFilter("all");
    setMilestoneFilter("all");
    setMineOnly(false);
  }

  function handleDragStart(event: DragStartEvent) {
    draggingRef.current = true;
    setActiveId(String(event.active.id));
  }

  function finishDrag() {
    draggingRef.current = false;
    setActiveId(null);

    if (pendingRefreshRef.current) {
      pendingRefreshRef.current = false;
      router.refresh();
    }
  }

  async function applyMove(taskId: string, status: ProjectBoardTask["status"], index: number) {
    const outcome = await commitBoardMove(
      tasks,
      taskId,
      status,
      index,
      moveProjectTask,
      setTasks,
    );

    if (!outcome.ok) {
      setTasks(outcome.tasks);
      toast.error(MOVE_TASK_ERROR_TITLE, {
        description: outcome.error,
      });
      return;
    }

    router.refresh();
  }

  function handleDragEnd(event: DragEndEvent) {
    const overId = event.over?.id;
    finishDrag();

    if (overId === undefined || overId === null) return;
    if (String(overId) === String(event.active.id)) return;

    const taskId = String(event.active.id);
    const activeTask = tasks.find((task) => task.id === taskId);
    if (!activeTask) return;

    const overKey = String(overId);
    let targetStatus: ProjectBoardTask["status"];
    let targetIndex: number;

    if (overKey.startsWith("column-")) {
      targetStatus = overKey.replace("column-", "") as ProjectBoardTask["status"];
      targetIndex = columnTasks(
        tasks.filter((task) => task.id !== taskId),
        targetStatus,
      ).length;
    } else {
      const overTask = tasks.find((task) => task.id === overKey);
      if (!overTask) return;

      targetStatus = overTask.status;
      const column = columnTasks(
        tasks.filter(
          (task) => task.status === targetStatus && task.id !== taskId,
        ),
        targetStatus,
      );
      targetIndex = column.findIndex((task) => task.id === overKey);
      if (targetIndex < 0) targetIndex = column.length;
    }

    if (targetStatus === activeTask.status) {
      const currentColumn = columnTasks(tasks, targetStatus);
      const currentIndex = currentColumn.findIndex(
        (task) => task.id === taskId,
      );

      if (currentIndex === targetIndex) return;
    }

    if (targetStatus === "cancelled" && activeTask.status !== "cancelled") {
      setPendingMove({
        taskId,
        status: "cancelled",
        index: targetIndex,
        title: activeTask.title,
      });
      return;
    }

    void applyMove(taskId, targetStatus, targetIndex);
  }

  function handleDragCancel() {
    finishDrag();
  }

  const projectOption = {
    id: project.id,
    name: project.name,
    code: project.code,
    unit_id: project.unit_id,
    unit_name: project.unit_name,
    members: project.people.filter((person) =>
      project.members.some((member) => member.user_id === person.id),
    ),
    milestones: project.milestones.map((milestone) => ({
      id: milestone.id,
      title: milestone.title,
    })),
  };

  const returnTo = projectBoardHref(project.id, "kanban", {
    assignee: assigneeFilter,
    priority: priorityFilter,
    milestone: milestoneFilter,
    mine: mineOnly,
  });

  return (
    <section aria-label="Papan Kanban proyek">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="grid w-full grid-cols-2 gap-2 lg:w-auto lg:grid-cols-[11rem_9rem_11rem_auto]">
          <Select value={assigneeFilter} onValueChange={setAssigneeFilter}>
            <SelectTrigger
              aria-label="Saring pelaksana"
              className="h-11 w-full md:h-9"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Semua pelaksana</SelectItem>
              <SelectItem value="none">Belum ditentukan</SelectItem>
              {members.map((member) => (
                <SelectItem key={member.user_id} value={member.user_id}>
                  {member.full_name}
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
              {PRIORITY_FILTERS.map((priority) => (
                <SelectItem key={priority} value={priority}>
                  {priority === "all"
                    ? "Semua prioritas"
                    : PRIORITY_LABELS[priority]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select value={milestoneFilter} onValueChange={setMilestoneFilter}>
            <SelectTrigger
              aria-label="Saring milestone"
              className="h-11 w-full md:h-9"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Semua milestone</SelectItem>
              <SelectItem value="none">Tanpa milestone</SelectItem>
              {project.milestones.map((milestone) => (
                <SelectItem key={milestone.id} value={milestone.id}>
                  {milestone.title}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Button
            type="button"
            variant={mineOnly ? "secondary" : "outline"}
            aria-pressed={mineOnly}
            className="h-11 justify-start md:h-9"
            onClick={() => setMineOnly((value) => !value)}
          >
            Tugas saya
          </Button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {filtersActive ? (
            <Button
              type="button"
              variant="ghost"
              className="h-11 md:h-9"
              onClick={resetFilters}
            >
              <Search aria-hidden="true" />
              Hapus filter
            </Button>
          ) : null}

          <Button
            type="button"
            variant={showCancelled ? "secondary" : "outline"}
            aria-pressed={showCancelled}
            className="h-11 md:h-9"
            onClick={() => setShowCancelled((value) => !value)}
          >
            {showCancelled
              ? "Sembunyikan dibatalkan"
              : "Tampilkan dibatalkan"}
          </Button>
        </div>
      </div>

      <DndContext
        sensors={sensors}
        collisionDetection={closestCorners}
        onDragStart={handleDragStart}
        onDragEnd={handleDragEnd}
        onDragCancel={handleDragCancel}
        accessibility={{
          announcements: {
            onDragStart({ active }) {
              return `Mengambil tugas ${active.data.current?.title ?? ""}.`;
            },
            onDragOver({ active, over }) {
              if (!over) return "Tugas berada di luar kolom.";
              return `Tugas ${active.data.current?.title ?? ""} berada di atas ${over.data.current?.title ?? "kolom"}.`;
            },
            onDragEnd({ active, over }) {
              if (!over) return "Perpindahan dibatalkan.";
              const status = String(over.id).startsWith("column-")
                ? String(over.id).replace("column-", "")
                : over.data.current?.status;

              return `Tugas ${active.data.current?.title ?? ""} dipindahkan ke kolom ${status ?? ""}.`;
            },
            onDragCancel({ active }) {
              return `Perpindahan tugas ${active.data.current?.title ?? ""} dibatalkan.`;
            },
          },
        }}
      >
        <div
          className="mt-4 flex snap-x snap-mandatory gap-3 overflow-x-auto pb-3 lg:grid lg:snap-none lg:overflow-visible"
          style={{
            gridTemplateColumns: `repeat(${columns.length}, minmax(0, 1fr))`,
          }}
        >
          {columns.map((column) => (
            <KanbanColumn
              key={column.status}
              status={column.status}
              label={column.label}
              tasks={column.tasks}
              canEdit={canEdit}
              onAddTask={
                column.status === "todo" ? () => setAddOpen(true) : undefined
              }
              filtersActive={filtersActive}
              returnTo={returnTo}
            />
          ))}
        </div>

        <DragOverlay>
          {activeTask ? (
            <KanbanCardBody task={activeTask} overlay returnTo={returnTo} />
          ) : null}
        </DragOverlay>
      </DndContext>

      <TaskFormDialog
        open={addOpen}
        onOpenChange={setAddOpen}
        task={null}
        units={project.units}
        teams={project.teams}
        people={projectOption.members}
        defaultUnitId={project.unit_id}
        projects={[projectOption]}
        initialProjectId={project.id}
        projectLocked
      />

      <AlertDialog
        open={pendingMove !== null}
        onOpenChange={(next) => {
          if (!next) setPendingMove(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="font-heading text-lg">
              Pindahkan “{pendingMove?.title ?? ""}” ke Dibatalkan?
            </AlertDialogTitle>
            <AlertDialogDescription>
              Tugas yang dibatalkan tidak dihitung dalam progres proyek dan
              tidak dianggap terlambat. Status dapat diubah kembali kapan saja.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="h-11 md:h-9">Batal</AlertDialogCancel>
            <AlertDialogAction
              className="h-11 md:h-9"
              onClick={(event) => {
                event.preventDefault();
                if (!pendingMove) return;
                const move = pendingMove;
                setPendingMove(null);
                void applyMove(move.taskId, move.status, move.index);
              }}
            >
              Pindahkan
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}

function KanbanColumn({
  status,
  label,
  tasks,
  canEdit,
  onAddTask,
  filtersActive,
  returnTo,
}: {
  status: ProjectBoardTask["status"];
  label: string;
  tasks: ProjectBoardTask[];
  canEdit: boolean;
  onAddTask?: () => void;
  filtersActive: boolean;
  returnTo: string;
}) {
  const { setNodeRef, isOver } = useDroppable({
    id: `column-${status}`,
    data: { status, title: label },
  });

  return (
    <div
      ref={setNodeRef}
      className={cn(
        "flex min-w-[85%] snap-start flex-col rounded-lg border border-border bg-muted/25 lg:min-w-0",
        isOver && "border-primary/50 bg-muted/50",
      )}
    >
      <div className="flex items-center justify-between gap-2 border-b border-border px-3 py-2.5">
        <h2 className="text-sm font-semibold">{label}</h2>
        <span className="rounded bg-muted px-1.5 py-0.5 text-xs text-muted-foreground tnum">
          {tasks.length}
        </span>
      </div>

      <SortableContext
        items={tasks.map((task) => task.id)}
        strategy={verticalListSortingStrategy}
      >
        <div className="flex min-h-24 flex-1 flex-col gap-2 p-2">
          {tasks.map((task) => (
            <SortableTask
              key={task.id}
              task={task}
              canEdit={canEdit}
              returnTo={returnTo}
            />
          ))}

          {tasks.length === 0 ? (
            <p className="px-2 py-6 text-center text-xs text-muted-foreground">
              {filtersActive
                ? "Tidak ada tugas yang cocok."
                : "Belum ada tugas di kolom ini."}
            </p>
          ) : null}

          {onAddTask && canEdit ? (
            <button
              type="button"
              onClick={onAddTask}
              className="flex min-h-11 items-center justify-center gap-1.5 rounded-md border border-dashed border-border px-2 text-xs font-medium text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
            >
              <Plus className="size-4" aria-hidden="true" />
              Tambah tugas
            </button>
          ) : null}
        </div>
      </SortableContext>
    </div>
  );
}

function SortableTask({
  task,
  canEdit,
  returnTo,
}: {
  task: ProjectBoardTask;
  canEdit: boolean;
  returnTo: string;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: task.id,
    disabled: !canEdit,
    data: { status: task.status, title: task.title },
  });

  return (
    <div
      ref={setNodeRef}
      style={{
        transform: CSS.Transform.toString(transform),
        transition,
      }}
      className={cn(
        "rounded-md border border-border bg-card",
        isDragging && "opacity-60",
      )}
    >
      <KanbanCardBody
        task={task}
        returnTo={returnTo}
        handle={
          canEdit ? (
            <button
              type="button"
              ref={setActivatorNodeRef}
              className="flex size-11 shrink-0 cursor-grab items-center justify-center rounded-md text-muted-foreground hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none active:cursor-grabbing md:size-8"
              aria-label={`Pindahkan ${task.title}`}
              {...attributes}
              {...listeners}
            >
              <GripVertical className="size-4" aria-hidden="true" />
            </button>
          ) : null
        }
      />
    </div>
  );
}

function KanbanCardBody({
  task,
  returnTo,
  handle,
  overlay = false,
}: {
  task: ProjectBoardTask;
  returnTo: string;
  handle?: React.ReactNode;
  overlay?: boolean;
}) {
  const timing = getTaskTiming(task.due_date, task.status);
  const showPriority =
    task.priority === "high" || task.priority === "urgent";

  return (
    <div className={cn("p-2.5", overlay && "w-72 rounded-md border border-border bg-card shadow-lg")}>
      <div className="flex items-start gap-1">
        <div className="min-w-0 flex-1">
          <Link
            href={projectTaskHref(task.id, returnTo)}
            className="line-clamp-2 text-sm leading-snug font-medium break-words text-foreground underline-offset-4 hover:underline"
          >
            {task.title}
          </Link>

          <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1">
            {showPriority ? (
              <span
                className={cn(
                  "inline-flex items-center rounded px-1.5 py-0.5 text-[11px] font-medium",
                  PRIORITY_BADGE_STYLES[task.priority],
                )}
              >
                {PRIORITY_LABELS[task.priority]}
              </span>
            ) : null}

            <span
              className={cn(
                "text-xs tnum",
                timing.overdue
                  ? "font-medium text-destructive"
                  : timing.dueToday
                    ? "font-medium text-status-hold-foreground"
                    : "text-muted-foreground",
              )}
            >
              {timing.overdue
                ? `Lewat ${Math.abs(timing.days ?? 0)} hari`
                : timing.dueToday
                  ? "Hari ini"
                  : formatShortDate(task.due_date)}
            </span>
          </div>

          {task.milestone_title ? (
            <p className="mt-1 truncate text-xs text-muted-foreground">
              {task.milestone_title}
            </p>
          ) : null}

          <div className="mt-2 flex items-center justify-between gap-2">
            {task.assignee_name ? (
              <span className="flex min-w-0 items-center gap-1.5">
                <InitialAvatar
                  name={task.assignee_name}
                  className="size-5 text-[9px]"
                />
                <span className="truncate text-xs text-muted-foreground">
                  {task.assignee_name}
                </span>
              </span>
            ) : (
              <span className="text-xs text-muted-foreground">
                Belum ada pelaksana
              </span>
            )}

            <span className="flex shrink-0 items-center gap-2 text-xs text-muted-foreground">
              {task.comment_count > 0 ? (
                <span
                  className="inline-flex items-center gap-0.5 tnum"
                  aria-label={`${task.comment_count} komentar`}
                >
                  <MessageSquare className="size-4" aria-hidden="true" />
                  {task.comment_count}
                </span>
              ) : null}
              {task.attachment_count > 0 ? (
                <span
                  className="inline-flex items-center gap-0.5 tnum"
                  aria-label={`${task.attachment_count} lampiran`}
                >
                  <Paperclip className="size-4" aria-hidden="true" />
                  {task.attachment_count}
                </span>
              ) : null}
            </span>
          </div>
        </div>

        {handle}
      </div>
    </div>
  );
}
