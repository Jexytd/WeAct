"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  FileLock2,
  FileText,
  FileX,
  FolderLock,
  FolderOpen,
  FolderX,
  RotateCcw,
  Search,
  Trash2,
} from "lucide-react";
import { format } from "date-fns";
import { id as localeId } from "date-fns/locale";
import { cn } from "@/lib/utils";
import {
  CALENDAR_VIEWS,
  unitSubtreeIds,
  type CalendarController,
  type CalendarPerson,
  type CalendarTask,
  type CalendarUnit,
  type CalendarView,
} from "@/lib/calendar";
import {
  STATUSES,
  STATUS_LABELS,
  type TaskStatus,
} from "@/lib/roles";
import { formatLongDate, isOverdue } from "@/lib/format";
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
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Progress } from "@/components/ui/progress";
import { StatusBadge } from "@/components/weact/status-badge";
import { PriorityLabel } from "@/components/weact/priority-label";
import { loadTaskAttachmentSummary } from "@/app/(_authenticated)/drive/actions";
import {
  driveFolderHref,
  type DriveTaskFolderLink,
} from "@/lib/drive";
import type {
  TaskAttachmentSummary,
  TaskAttachmentSummaryFile,
} from "@/lib/drive.server";

const CalendarCanvas = dynamic(
  () => import("@/components/weact/calendar/calendar-canvas"),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-[26rem] items-center justify-center rounded-md border border-dashed border-border bg-muted/30 text-sm text-muted-foreground">
        Memuat kalender…
      </div>
    ),
  },
);

const STATUS_CHIP_ACTIVE: Record<TaskStatus, string> = {
  todo: "border-status-todo bg-status-todo text-status-todo-foreground",
  in_progress:
    "border-status-progress bg-status-progress text-status-progress-foreground",
  cancelled: "border-status-hold bg-status-hold text-status-hold-foreground",
  done: "border-status-done bg-status-done text-status-done-foreground",
};

const STATUS_DOT: Record<TaskStatus, string> = {
  todo: "bg-status-todo-foreground",
  in_progress: "bg-status-progress-foreground",
  cancelled: "bg-status-hold-foreground",
  done: "bg-status-done-foreground",
};

function currentMonthTitle() {
  return format(new Date(), "MMMM yyyy", { locale: localeId });
}

type RelatedItem =
  | { kind: "folder"; folder: DriveTaskFolderLink }
  | { kind: "file"; file: TaskAttachmentSummaryFile };

function relatedItemName(item: RelatedItem) {
  return item.kind === "folder" ? item.folder.name : item.file.name;
}

function relatedItemStatus(item: RelatedItem) {
  return item.kind === "folder" ? item.folder.status : item.file.status;
}

function relatedItemSubtitle(item: RelatedItem) {
  const status = relatedItemStatus(item);

  if (status === "tersedia") {
    return item.kind === "folder"
      ? `Folder · ${item.folder.document_count ?? 0} dokumen`
      : "File";
  }

  if (status === "akses_diperlukan") return "Akses diperlukan";
  if (status === "di_sampah") return "Di Tempat sampah";

  return "Dihapus permanen";
}

function RelatedItemIcon({ item }: { item: RelatedItem }) {
  const status = relatedItemStatus(item);
  const className = "size-4 shrink-0 text-muted-foreground";

  if (status === "tersedia") {
    return item.kind === "folder" ? (
      <FolderOpen className={className} aria-hidden="true" />
    ) : (
      <FileText className={className} aria-hidden="true" />
    );
  }

  if (status === "akses_diperlukan") {
    return item.kind === "folder" ? (
      <FolderLock className={className} aria-hidden="true" />
    ) : (
      <FileLock2 className={className} aria-hidden="true" />
    );
  }

  if (status === "di_sampah") {
    return <Trash2 className={className} aria-hidden="true" />;
  }

  return item.kind === "folder" ? (
    <FolderX className={className} aria-hidden="true" />
  ) : (
    <FileX className={className} aria-hidden="true" />
  );
}

const RELATED_ITEMS_LIMIT = 3;

function TaskRelatedItems({
  taskId,
  summary,
  onOpenFolder,
  onClose,
}: {
  taskId: string;
  summary: TaskAttachmentSummary | null;
  onOpenFolder: (folderId: string) => void;
  onClose: () => void;
}) {
  if (summary === null) {
    return (
      <div className="mt-1.5 space-y-1.5" aria-hidden="true">
        {[0, 1, 2].map((index) => (
          <div key={index} className="h-10 animate-pulse rounded-md bg-muted" />
        ))}
      </div>
    );
  }

  const items: RelatedItem[] = [
    ...summary.folders.map(
      (folder): RelatedItem => ({ kind: "folder", folder }),
    ),
    ...summary.files.map((file): RelatedItem => ({ kind: "file", file })),
  ];

  if (items.length === 0) {
    return (
      <p className="mt-1.5 rounded-md border border-dashed border-border px-3 py-3 text-center text-xs text-muted-foreground">
        Belum ada dokumen terkait
      </p>
    );
  }

  return (
    <>
      <ul className="mt-1.5 space-y-1.5">
        {items.slice(0, RELATED_ITEMS_LIMIT).map((item) => {
          const status = relatedItemStatus(item);
          const available = status === "tersedia";
          const folderId =
            item.kind === "folder" && available ? item.folder.folder_id : null;

          return (
            <li
              key={
                item.kind === "folder"
                  ? `folder-${item.folder.link_id}`
                  : `file-${item.file.link_id}`
              }
              className="flex items-center gap-2 rounded-md border border-border/70 px-2.5 py-2"
            >
              <RelatedItemIcon item={item} />
              <span className="min-w-0 flex-1">
                <span
                  className={cn(
                    "block truncate text-sm font-medium",
                    available ? "text-foreground" : "text-muted-foreground",
                  )}
                >
                  {relatedItemName(item)}
                </span>
                <span className="block truncate text-[11px] text-muted-foreground">
                  {relatedItemSubtitle(item)}
                </span>
              </span>
              {folderId ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 shrink-0 px-2 text-xs"
                  onClick={() => onOpenFolder(folderId)}
                >
                  Buka folder
                </Button>
              ) : null}
            </li>
          );
        })}
      </ul>

      {items.length > RELATED_ITEMS_LIMIT ? (
        <Link
          href={`/tugas/${taskId}`}
          className="mt-1.5 inline-block text-xs font-medium text-primary hover:underline"
          onClick={onClose}
        >
          Lihat semua di detail tugas
        </Link>
      ) : null}
    </>
  );
}

type CalendarBoardProps = {
  tasks: CalendarTask[];
  units: CalendarUnit[];
  people: CalendarPerson[];
  currentUserId: string;
};

export function CalendarBoard({
  tasks,
  units,
  people,
  currentUserId,
}: CalendarBoardProps) {
  const controllerRef = useRef<CalendarController | null>(null);
  const [title, setTitle] = useState(currentMonthTitle);
  const [view, setView] = useState<CalendarView>("dayGridMonth");
  const [selectedStatuses, setSelectedStatuses] = useState<Set<TaskStatus>>(
    () => new Set(STATUSES),
  );
  const [unitId, setUnitId] = useState("all");
  const [assigneeId, setAssigneeId] = useState("all");
  const [overdueOnly, setOverdueOnly] = useState(false);
  const [query, setQuery] = useState("");
  const [selectedTask, setSelectedTask] = useState<CalendarTask | null>(null);
  const [summaryState, setSummaryState] = useState<{
    taskId: string;
    data: TaskAttachmentSummary;
  } | null>(null);
  const selectedTaskId = selectedTask?.id ?? null;
  const summary =
    summaryState && summaryState.taskId === selectedTaskId
      ? summaryState.data
      : null;
  const router = useRouter();

  useEffect(() => {
    if (!selectedTaskId) return;

    let cancelled = false;

    loadTaskAttachmentSummary(selectedTaskId)
      .then((data) => {
        if (!cancelled) setSummaryState({ taskId: selectedTaskId, data });
      })
      .catch(() => {
        if (!cancelled) {
          setSummaryState({
            taskId: selectedTaskId,
            data: { folders: [], files: [] },
          });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [selectedTaskId]);

  function openFolder(folderId: string) {
    setSelectedTask(null);
    router.push(driveFolderHref(folderId));
  }

  const unitFilter = useMemo(
    () => (unitId === "all" ? null : unitSubtreeIds(units, unitId)),
    [units, unitId],
  );

  const filteredTasks = useMemo(() => {
    const needle = query.trim().toLowerCase();

    return tasks.filter((task) => {
      if (!selectedStatuses.has(task.status)) return false;
      if (unitFilter && !unitFilter.has(task.unit_id)) return false;

      if (assigneeId === "mine" && task.assignee_id !== currentUserId) {
        return false;
      }
      if (assigneeId === "unassigned" && task.assignee_id !== null) {
        return false;
      }
      if (
        assigneeId !== "all" &&
        assigneeId !== "mine" &&
        assigneeId !== "unassigned" &&
        task.assignee_id !== assigneeId
      ) {
        return false;
      }

      if (overdueOnly && !isOverdue(task.due_date, task.status)) return false;
      if (needle && !task.title.toLowerCase().includes(needle)) return false;

      return true;
    });
  }, [
    tasks,
    selectedStatuses,
    unitFilter,
    assigneeId,
    currentUserId,
    overdueOnly,
    query,
  ]);

  const filtersActive =
    selectedStatuses.size !== STATUSES.length ||
    unitId !== "all" ||
    assigneeId !== "all" ||
    overdueOnly ||
    query.trim() !== "";

  const hasEditableTasks = tasks.some((task) => task.can_edit_dates);

  function toggleStatus(status: TaskStatus) {
    setSelectedStatuses((current) => {
      const next = new Set(current);
      if (next.has(status)) {
        next.delete(status);
      } else {
        next.add(status);
      }
      return next;
    });
  }

  function resetFilters() {
    setSelectedStatuses(new Set(STATUSES));
    setUnitId("all");
    setAssigneeId("all");
    setOverdueOnly(false);
    setQuery("");
  }

  const dialogTask = selectedTask;
  const dialogOverdue = dialogTask
    ? isOverdue(dialogTask.due_date, dialogTask.status)
    : false;

  return (
    <div className="mt-6">
      <div className="overflow-hidden rounded-lg border border-border bg-card">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-border px-3 py-2.5 sm:px-4">
          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="size-11 md:size-8"
              aria-label="Periode sebelumnya"
              onClick={() => controllerRef.current?.prev()}
            >
              <ChevronLeft aria-hidden="true" />
            </Button>
            <Button
              type="button"
              variant="outline"
              className="h-11 px-3 md:h-8"
              onClick={() => controllerRef.current?.today()}
            >
              Hari ini
            </Button>
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="size-11 md:size-8"
              aria-label="Periode berikutnya"
              onClick={() => controllerRef.current?.next()}
            >
              <ChevronRight aria-hidden="true" />
            </Button>
          </div>

          <h2
            className="font-heading text-xl leading-tight font-semibold"
            aria-live="polite"
          >
            {title}
          </h2>

          <div
            className="ml-auto inline-flex rounded-md border border-border bg-background p-0.5"
            role="group"
            aria-label="Tampilan kalender"
          >
            {CALENDAR_VIEWS.map((item) => {
              const active = view === item.value;
              return (
                <button
                  key={item.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => controllerRef.current?.changeView(item.value)}
                  className={cn(
                    "inline-flex h-11 items-center rounded-[5px] px-2.5 text-xs font-medium transition-colors md:h-7",
                    active
                      ? "bg-primary text-primary-foreground"
                      : "text-muted-foreground hover:bg-muted hover:text-foreground",
                  )}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="border-b border-border px-3 py-2.5 sm:px-4">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-full sm:w-52">
              <Search
                className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Cari tugas"
                aria-label="Cari tugas"
                className="h-11 pl-8 md:h-8"
              />
            </div>

            <div
              className="flex flex-wrap items-center gap-1.5"
              role="group"
              aria-label="Saring status"
            >
              {STATUSES.map((status) => {
                const active = selectedStatuses.has(status);
                return (
                  <button
                    key={status}
                    type="button"
                    aria-pressed={active}
                    onClick={() => toggleStatus(status)}
                    className={cn(
                      "inline-flex h-11 items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium transition-colors md:h-8",
                      active
                        ? STATUS_CHIP_ACTIVE[status]
                        : "border-border bg-card text-muted-foreground hover:bg-muted hover:text-foreground",
                    )}
                  >
                    <span
                      className={cn(
                        "size-1.5 rounded-full",
                        STATUS_DOT[status],
                        !active && "opacity-60",
                      )}
                      aria-hidden="true"
                    />
                    {STATUS_LABELS[status]}
                  </button>
                );
              })}

              <button
                type="button"
                aria-pressed={overdueOnly}
                onClick={() => setOverdueOnly((current) => !current)}
                className={cn(
                  "inline-flex h-11 items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium transition-colors md:h-8",
                  overdueOnly
                    ? "border-status-overdue bg-status-overdue text-status-overdue-foreground"
                    : "border-border bg-card text-muted-foreground hover:bg-muted hover:text-foreground",
                )}
              >
                <span
                  className="size-1.5 rounded-full bg-status-overdue-foreground"
                  aria-hidden="true"
                />
                Terlambat
              </button>
            </div>

            {units.length > 0 ? (
              <Select value={unitId} onValueChange={setUnitId}>
                <SelectTrigger
                  aria-label="Saring unit"
                  className="h-11 min-w-36 md:h-8"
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
            ) : null}

            <Select value={assigneeId} onValueChange={setAssigneeId}>
              <SelectTrigger
                aria-label="Saring pelaksana"
                className="h-11 min-w-40 md:h-8"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Semua pelaksana</SelectItem>
                <SelectItem value="mine">Ditugaskan ke saya</SelectItem>
                <SelectItem value="unassigned">Belum ditugaskan</SelectItem>
                {people.map((person) => (
                  <SelectItem key={person.id} value={person.id}>
                    {person.full_name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            {filtersActive ? (
              <Button
                type="button"
                variant="ghost"
                onClick={resetFilters}
                className="h-11 px-2.5 text-muted-foreground md:h-8"
              >
                <RotateCcw aria-hidden="true" />
                Atur ulang
              </Button>
            ) : null}
          </div>
        </div>

        <div className="p-2 sm:p-3">
          <CalendarCanvas
            tasks={filteredTasks}
            controllerRef={controllerRef}
            onSelectTask={setSelectedTask}
            onDatesChange={(nextTitle, nextView) => {
              setTitle(nextTitle);
              setView(nextView);
            }}
          />
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 px-1 text-xs text-muted-foreground">
        <ul className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
          {STATUSES.map((status) => (
            <li key={status} className="inline-flex items-center gap-1.5">
              <span
                className={cn("size-2 rounded-full", STATUS_DOT[status])}
                aria-hidden="true"
              />
              {STATUS_LABELS[status]}
            </li>
          ))}
          <li className="inline-flex items-center gap-1.5">
            <span
              className="size-2 rounded-full bg-status-overdue-foreground"
              aria-hidden="true"
            />
            Terlambat
          </li>
        </ul>

        <p className="tnum">
          Menampilkan {filteredTasks.length} dari {tasks.length} tugas
        </p>
      </div>

      {hasEditableTasks ? (
        <p className="mt-1.5 px-1 text-xs text-muted-foreground">
          Tarik tugas untuk menggeser tanggal. Tarik ujungnya untuk mengubah
          tenggat.
        </p>
      ) : null}

      <Dialog
        open={selectedTask !== null}
        onOpenChange={(open) => {
          if (!open) setSelectedTask(null);
        }}
      >
        <DialogContent className="sm:max-w-lg">
          {dialogTask ? (
            <>
              <DialogHeader>
                <DialogTitle className="pr-6 font-heading text-xl leading-snug">
                  {dialogTask.title}
                </DialogTitle>
                <DialogDescription className="flex flex-wrap items-center gap-2">
                  <StatusBadge
                    status={dialogTask.status}
                    overdue={dialogOverdue}
                  />
                  <PriorityLabel priority={dialogTask.priority} />
                  <span aria-hidden="true">·</span>
                  <span>{dialogTask.unit_name ?? "Tanpa unit"}</span>
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-4">
                {dialogTask.description ? (
                  <p className="text-sm whitespace-pre-line text-foreground/90">
                    {dialogTask.description}
                  </p>
                ) : (
                  <p className="text-sm text-muted-foreground">
                    Tidak ada deskripsi.
                  </p>
                )}

                <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
                  <div>
                    <dt className="text-xs text-muted-foreground">Pelaksana</dt>
                    <dd className="mt-0.5 font-medium">
                      {dialogTask.assignee_name ?? "Belum ditugaskan"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted-foreground">Unit</dt>
                    <dd className="mt-0.5">{dialogTask.unit_name ?? "-"}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted-foreground">Mulai</dt>
                    <dd className="mt-0.5">
                      {formatLongDate(dialogTask.start_date)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted-foreground">Tenggat</dt>
                    <dd
                      className={cn(
                        "mt-0.5",
                        dialogOverdue && "font-medium text-destructive",
                      )}
                    >
                      {formatLongDate(dialogTask.due_date)}
                      {dialogOverdue ? " · Terlambat" : ""}
                    </dd>
                  </div>
                  <div className="col-span-2">
                    <dt className="text-xs text-muted-foreground">
                      Dibuat oleh
                    </dt>
                    <dd className="mt-0.5">
                      {dialogTask.creator_name ?? "-"}
                    </dd>
                  </div>
                </dl>

                <div>
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-xs text-muted-foreground">
                      Progres
                    </span>
                    <span className="text-sm font-medium tnum">
                      {dialogTask.progress === null
                        ? "Belum diisi"
                        : `${dialogTask.progress}%`}
                    </span>
                  </div>
                  <Progress
                    className="mt-1.5 h-1.5"
                    value={dialogTask.progress ?? 0}
                  />
                </div>

                <div>
                  <span className="text-xs text-muted-foreground">
                    Dokumen dan Folder Terkait
                  </span>
                  <TaskRelatedItems
                    taskId={dialogTask.id}
                    summary={summary}
                    onOpenFolder={openFolder}
                    onClose={() => setSelectedTask(null)}
                  />
                </div>
              </div>

              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  className="h-11 md:h-8"
                  onClick={() => setSelectedTask(null)}
                >
                  Tutup
                </Button>
              </DialogFooter>
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
