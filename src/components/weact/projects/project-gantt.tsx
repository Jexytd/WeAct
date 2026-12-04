"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  addDays,
  differenceInCalendarDays,
  endOfMonth,
  format,
  max as maxDate,
  min as minDate,
  startOfMonth,
  startOfWeek,
} from "date-fns";
import { id as localeId } from "date-fns/locale";
import { CalendarClock, ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { toDate } from "@/lib/format";
import {
  projectBoardHref,
  projectTabHref,
  projectTaskHref,
  type ProjectBoardTask,
  type ProjectDetailData,
} from "@/lib/projects";
import { Button } from "@/components/ui/button";

type GanttMode = "day" | "week" | "month";

const MODES: { value: GanttMode; label: string }[] = [
  { value: "day", label: "Hari" },
  { value: "week", label: "Minggu" },
  { value: "month", label: "Bulan" },
];

const MODE_PX_PER_DAY: Record<GanttMode, number> = {
  day: 44,
  week: 16,
  month: 4,
};

const LIST_WIDTH = 280;
const ROW_HEIGHT = 44;

const STATUS_BAR_STYLES: Record<ProjectBoardTask["status"], string> = {
  todo: "bg-status-todo text-status-todo-foreground",
  in_progress: "bg-status-progress text-status-progress-foreground",
  done: "bg-status-done text-status-done-foreground",
  cancelled: "bg-muted text-muted-foreground line-through",
};

type Tick = { key: string; label: string; width: number };

function dateOrNull(value: string | null | undefined) {
  return toDate(value);
}

function buildTicks(mode: GanttMode, rangeStart: Date, rangeEnd: Date): Tick[] {
  const ticks: Tick[] = [];
  const px = MODE_PX_PER_DAY[mode];

  if (mode === "day") {
    let cursor = rangeStart;

    while (cursor <= rangeEnd) {
      ticks.push({
        key: format(cursor, "yyyy-MM-dd"),
        label: format(cursor, "d"),
        width: px,
      });
      cursor = addDays(cursor, 1);
    }

    return ticks;
  }

  if (mode === "week") {
    let cursor = startOfWeek(rangeStart, { weekStartsOn: 1 });

    while (cursor <= rangeEnd) {
      const weekEnd = addDays(cursor, 6);
      const visibleStart = cursor < rangeStart ? rangeStart : cursor;
      const visibleEnd = weekEnd > rangeEnd ? rangeEnd : weekEnd;
      ticks.push({
        key: format(cursor, "yyyy-MM-dd"),
        label: format(visibleStart, "d MMM", { locale: localeId }),
        width: (differenceInCalendarDays(visibleEnd, visibleStart) + 1) * px,
      });
      cursor = addDays(weekEnd, 1);
    }

    return ticks;
  }

  let cursor = startOfMonth(rangeStart);

  while (cursor <= rangeEnd) {
    const monthEnd = endOfMonth(cursor);
    const visibleStart = cursor < rangeStart ? rangeStart : cursor;
    const visibleEnd = monthEnd > rangeEnd ? rangeEnd : monthEnd;
    const days = differenceInCalendarDays(visibleEnd, visibleStart) + 1;
    const width = days * px;

    ticks.push({
      key: format(cursor, "yyyy-MM"),
      label: format(
        cursor,
        width >= 64 ? "MMM yyyy" : "MMM",
        { locale: localeId },
      ),
      width,
    });
    cursor = addDays(monthEnd, 1);
  }

  return ticks;
}

export function ProjectGantt({ project }: { project: ProjectDetailData }) {
  const [mode, setMode] = useState<GanttMode>("week");
  const scrollerRef = useRef<HTMLDivElement>(null);
  const [viewport, setViewport] = useState({ left: 0, width: 1200 });
  const [todayKey] = useState(() => format(new Date(), "yyyy-MM-dd"));
  const returnTo = projectBoardHref(project.id, "gantt");

  const range = useMemo(() => {
    const dates: Date[] = [];
    const projectStart = dateOrNull(project.start_date);
    const projectDue = dateOrNull(project.due_date);

    if (projectStart) dates.push(projectStart);
    if (projectDue) dates.push(projectDue);

    for (const task of project.tasks) {
      const start = dateOrNull(task.start_date);
      const due = dateOrNull(task.due_date);
      if (start) dates.push(start);
      if (due) dates.push(due);
    }

    for (const milestone of project.milestones) {
      const due = dateOrNull(milestone.due_date);
      if (due) dates.push(due);
    }

    if (dates.length === 0) {
      const today = new Date();
      return { start: addDays(today, -14), end: addDays(today, 14) };
    }

    const earliest = minDate(dates);
    const latest = maxDate(dates);

    return {
      start: addDays(earliest, -3),
      end: addDays(latest, 3),
    };
  }, [project]);

  const pxPerDay = MODE_PX_PER_DAY[mode];
  const totalDays =
    differenceInCalendarDays(range.end, range.start) + 1;
  const timelineWidth = Math.max(totalDays * pxPerDay, 480);
  const ticks = useMemo(
    () => buildTicks(mode, range.start, range.end),
    [mode, range.start, range.end],
  );
  const gridSize =
    mode === "month"
      ? pxPerDay * 30
      : mode === "week"
        ? pxPerDay * 7
        : pxPerDay;
  const gridOffset =
    mode === "week" ? (ticks[0]?.width ?? 0) % gridSize : 0;

  const groups = useMemo(() => {
    const sortedMilestones = [...project.milestones].sort((a, b) => {
      const byDue = a.due_date.localeCompare(b.due_date);
      if (byDue !== 0) return byDue;
      return a.sort_order - b.sort_order;
    });

    const assigned = new Set<string>();
    const result = sortedMilestones.map((milestone) => {
      const tasks = project.tasks.filter(
        (task) => task.milestone_id === milestone.id,
      );
      tasks.forEach((task) => assigned.add(task.id));

      return {
        key: milestone.id,
        title: milestone.title,
        dueDate: milestone.due_date,
        tasks: [...tasks].sort((a, b) =>
          a.start_date.localeCompare(b.start_date),
        ),
      };
    });

    const loose = project.tasks
      .filter((task) => !assigned.has(task.id))
      .sort((a, b) => a.start_date.localeCompare(b.start_date));

    result.push({
      key: "none",
      title: "Tanpa milestone",
      dueDate: project.due_date,
      tasks: loose,
    });

    return result.filter((group) => group.tasks.length > 0);
  }, [project]);

  const flatten = useMemo(
    () => groups.flatMap((group) => group.tasks),
    [groups],
  );

  useEffect(() => {
    const element = scrollerRef.current;
    if (!element) return;

    function update() {
      if (!element) return;
      setViewport({
        left: element.scrollLeft,
        width: element.clientWidth,
      });
    }

    update();
    element.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);

    return () => {
      element.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, [mode]);

  const visibleIds = useMemo(() => {
    if (flatten.length <= 200) return null;

    const startDay = Math.max(
      0,
      Math.floor((viewport.left - LIST_WIDTH) / pxPerDay) - 10,
    );
    const endDay = Math.ceil(
      (viewport.left - LIST_WIDTH + viewport.width) / pxPerDay,
    );

    const ids = new Set<string>();

    for (const task of flatten) {
      const start = dateOrNull(task.start_date);
      const due = dateOrNull(task.due_date);
      if (!start || !due) continue;

      const startIndex = differenceInCalendarDays(start, range.start);
      const endIndex = differenceInCalendarDays(due, range.start);

      if (endIndex >= startDay && startIndex <= endDay) {
        ids.add(task.id);
      }
    }

    return ids;
  }, [flatten, viewport, pxPerDay, range.start]);

  function scrollToToday() {
    const element = scrollerRef.current;
    if (!element) return;

    const offset = differenceInCalendarDays(new Date(), range.start);
    const target = LIST_WIDTH + offset * pxPerDay;

    element.scrollTo({
      left: Math.max(0, target - element.clientWidth / 2),
      behavior: "smooth",
    });
  }

  const todayOffset =
    differenceInCalendarDays(new Date(), range.start) * pxPerDay;
  const projectStartOffset =
    (differenceInCalendarDays(
      dateOrNull(project.start_date) ?? range.start,
      range.start,
    ) ?? 0) * pxPerDay;
  const projectEndOffset =
    (differenceInCalendarDays(
      dateOrNull(project.due_date) ?? range.end,
      range.start,
    ) ?? 0) * pxPerDay;

  return (
    <section aria-label="Gantt proyek">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          className="inline-flex rounded-md border border-border bg-card p-0.5"
          role="group"
          aria-label="Skala waktu Gantt"
        >
          {MODES.map((option) => (
            <button
              key={option.value}
              type="button"
              aria-pressed={mode === option.value}
              onClick={() => setMode(option.value)}
              className={cn(
                "h-10 rounded px-3 text-xs font-medium transition-colors md:h-8",
                mode === option.value
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {option.label}
            </button>
          ))}
        </div>

        <Button
          type="button"
          variant="outline"
          className="h-11 md:h-9"
          onClick={scrollToToday}
        >
          <CalendarClock aria-hidden="true" />
          Ke hari ini
        </Button>
      </div>

      <div className="mt-3 hidden overflow-hidden rounded-lg border border-border bg-card lg:block">
        <div
          ref={scrollerRef}
          className="relative max-h-[68vh] overflow-auto"
          tabIndex={0}
          aria-label="Linimasa Gantt, dapat digulir"
        >
          <div style={{ width: LIST_WIDTH + timelineWidth, minWidth: "100%" }}>
            <div className="sticky top-0 z-30 flex border-b border-border bg-card">
              <div
                className="sticky left-0 z-40 flex shrink-0 items-end border-r border-border bg-card px-3 py-2 text-xs font-medium text-muted-foreground"
                style={{ width: LIST_WIDTH }}
              >
                Tugas
              </div>
              <div className="flex" style={{ width: timelineWidth }}>
                {ticks.map((tick) => (
                  <div
                    key={tick.key}
                    className="shrink-0 border-r border-border/60 px-1 py-2 text-center text-[11px] whitespace-nowrap text-muted-foreground tnum"
                    style={{ width: tick.width }}
                  >
                    {tick.label}
                  </div>
                ))}
              </div>
            </div>

            <div className="relative">
              <div
                className="pointer-events-none absolute top-0 z-0 border-x border-primary/20 bg-primary/5"
                style={{
                  left: LIST_WIDTH + projectStartOffset,
                  width: Math.max(projectEndOffset - projectStartOffset, 0),
                  height: "100%",
                }}
                aria-hidden="true"
              />

              <div
                className="pointer-events-none absolute top-0 z-10 h-full"
                style={{ left: LIST_WIDTH + todayOffset }}
                aria-hidden="true"
              >
                <div className="h-full w-px bg-destructive/70" />
              </div>

              {groups.map((group) => {
                const groupTasks = visibleIds
                  ? group.tasks.filter((task) => visibleIds.has(task.id))
                  : group.tasks;

                if (group.tasks.length > 0 && groupTasks.length === 0) {
                  return null;
                }

                return (
                  <div key={group.key}>
                    <div
                      className="flex border-b border-border/60 bg-muted/40"
                      style={{ height: 36 }}
                    >
                      <div
                        className="sticky left-0 z-20 flex shrink-0 items-center gap-2 border-r border-border bg-muted/40 px-3"
                        style={{ width: LIST_WIDTH }}
                      >
                        <span className="truncate text-xs font-semibold">
                          {group.title}
                        </span>
                        <span className="ml-auto shrink-0 text-[11px] text-muted-foreground tnum">
                          {group.tasks.length}
                        </span>
                      </div>
                      <div
                        className="relative flex-1"
                        style={{
                          width: timelineWidth,
                          backgroundImage:
                            "linear-gradient(to right, var(--border) 1px, transparent 1px)",
                          backgroundSize: `${gridSize}px 100%`,
                          backgroundPosition: `${gridOffset}px 0`,
                          opacity: 0.55,
                        }}
                      >
                        {group.key !== "none" && group.dueDate ? (
                          <MilestoneMarker
                            label={group.title}
                            dueDate={group.dueDate}
                            rangeStart={range.start}
                            pxPerDay={pxPerDay}
                          />
                        ) : null}
                      </div>
                    </div>

                    {groupTasks.map((task) => (
                      <GanttTaskRow
                        key={task.id}
                        task={task}
                        returnTo={returnTo}
                        rangeStart={range.start}
                        pxPerDay={pxPerDay}
                        todayKey={todayKey}
                      />
                    ))}
                  </div>
                );
              })}

              {groups.length === 0 ? (
                <div className="flex flex-col items-center justify-center gap-2 px-6 py-12 text-center">
                  <CalendarClock
                    className="size-5 text-muted-foreground"
                    aria-hidden="true"
                  />
                  <p className="text-sm text-muted-foreground">
                    Belum ada tugas berjadwal untuk ditampilkan di Gantt.
                  </p>
                  <Button asChild variant="outline" className="h-9">
                    <Link href={projectTabHref(project.id, "kanban")}>
                      Buka Kanban
                    </Link>
                  </Button>
                </div>
              ) : null}
            </div>
          </div>
        </div>
      </div>

      <div className="mt-3 space-y-4 lg:hidden">
        {groups.length === 0 ? (
          <div className="rounded-lg border border-dashed border-border bg-card px-4 py-8 text-center">
            <CalendarClock
              className="mx-auto size-5 text-muted-foreground"
              aria-hidden="true"
            />
            <p className="mt-2 text-sm text-muted-foreground">
              Belum ada tugas berjadwal untuk ditampilkan.
            </p>
            <Button asChild variant="outline" className="mt-3 h-11 md:h-9">
              <Link href={projectTabHref(project.id, "kanban")}>
                Buka Kanban
              </Link>
            </Button>
          </div>
        ) : (
          groups.map((group) => (
            <section
              key={group.key}
              className="rounded-lg border border-border bg-card"
            >
              <header className="flex items-center justify-between gap-2 border-b border-border px-3 py-2">
                <h2 className="text-xs font-semibold">{group.title}</h2>
                {group.key !== "none" ? (
                  <span className="text-[11px] text-muted-foreground tnum">
                    {format(new Date(group.dueDate), "d MMM yyyy", {
                      locale: localeId,
                    })}
                  </span>
                ) : null}
              </header>

              <ul className="divide-y divide-border/70">
                {group.tasks.map((task) => (
                  <li key={task.id} className="px-3 py-2.5">
                    <Link
                      href={projectTaskHref(task.id, returnTo)}
                      className="text-sm font-medium break-words underline-offset-4 hover:underline"
                    >
                      {task.title}
                    </Link>
                    <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground tnum">
                      <span>
                        {format(new Date(task.start_date), "d MMM", {
                          locale: localeId,
                        })}{" "}
                        –{" "}
                        {format(new Date(task.due_date), "d MMM yyyy", {
                          locale: localeId,
                        })}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <span
                          className={cn(
                            "size-2 rounded-full",
                            task.status === "done"
                              ? "bg-status-done"
                              : task.status === "in_progress"
                                ? "bg-status-progress"
                                : task.status === "cancelled"
                                  ? "bg-muted-foreground"
                                  : "bg-status-todo",
                          )}
                          aria-hidden="true"
                        />
                        {task.status === "done"
                          ? "Selesai"
                          : task.status === "in_progress"
                            ? "Sedang dikerjakan"
                            : task.status === "cancelled"
                              ? "Dibatalkan"
                              : "Belum dikerjakan"}
                      </span>
                    </p>
                  </li>
                ))}
              </ul>
            </section>
          ))
        )}
      </div>
    </section>
  );
}

function MilestoneMarker({
  label,
  dueDate,
  rangeStart,
  pxPerDay,
}: {
  label: string;
  dueDate: string;
  rangeStart: Date;
  pxPerDay: number;
}) {
  const offset =
    differenceInCalendarDays(new Date(dueDate), rangeStart) * pxPerDay;

  return (
    <div
      className="group absolute top-1/2 -translate-y-1/2"
      style={{ left: Math.max(offset - 5, 0) }}
      title={`Milestone ${label} · ${format(new Date(dueDate), "d MMMM yyyy", { locale: localeId })}`}
    >
      <span
        className="block size-2.5 rotate-45 border border-primary bg-primary/30"
        aria-hidden="true"
      />
      <span className="absolute top-full left-0 z-20 mt-1 hidden w-max max-w-48 rounded border border-border bg-popover px-1.5 py-0.5 text-[11px] shadow-sm group-hover:block">
        {label}
      </span>
    </div>
  );
}

function GanttTaskRow({
  task,
  returnTo,
  rangeStart,
  pxPerDay,
  todayKey,
}: {
  task: ProjectBoardTask;
  returnTo: string;
  rangeStart: Date;
  pxPerDay: number;
  todayKey: string;
}) {
  const start = dateOrNull(task.start_date);
  const due = dateOrNull(task.due_date);

  if (!start || !due) return null;

  const startOffset = differenceInCalendarDays(start, rangeStart) * pxPerDay;
  const duration = Math.max(differenceInCalendarDays(due, start) + 1, 1);
  const width = Math.max(duration * pxPerDay, 10);
  const pointOnly = duration === 1;
  const isToday = task.due_date === todayKey;

  return (
    <div
      className="group flex border-b border-border/50"
      style={{ height: ROW_HEIGHT }}
    >
      <div
        className="sticky left-0 z-20 flex shrink-0 items-center border-r border-border bg-card px-3"
        style={{ width: LIST_WIDTH }}
      >
        <Link
          href={projectTaskHref(task.id, returnTo)}
          className="truncate text-xs text-foreground underline-offset-4 hover:underline"
        >
          {task.title}
        </Link>
      </div>

      <div className="relative flex-1" style={{ width: "100%" }}>
        {pointOnly ? (
          <Link
            href={projectTaskHref(task.id, returnTo)}
            aria-label={`${task.title}, tenggat ${task.due_date}`}
            className="absolute top-1/2 z-20 flex size-11 -translate-y-1/2 items-center justify-center focus-visible:outline-none"
            style={{ left: startOffset - 22 }}
          >
            <span
              className={cn(
                "size-2.5 rotate-45 rounded-[1px]",
                task.status === "done"
                  ? "bg-status-done"
                  : isToday
                    ? "bg-destructive"
                    : "bg-status-progress",
              )}
            />
          </Link>
        ) : (
          <Link
            href={projectTaskHref(task.id, returnTo)}
            className={cn(
              "absolute top-1/2 z-20 flex h-6 -translate-y-1/2 items-center overflow-hidden rounded px-1.5 text-[11px] font-medium whitespace-nowrap focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none",
              STATUS_BAR_STYLES[task.status],
            )}
            style={{ left: startOffset, width }}
            title={`${task.title} · ${task.start_date} – ${task.due_date}`}
            aria-label={`${task.title}, ${task.start_date} sampai ${task.due_date}`}
          >
            <span className="truncate">{task.title}</span>
          </Link>
        )}

        <div className="pointer-events-none absolute top-full left-0 z-30 hidden w-60 -translate-y-1 rounded-md border border-border bg-popover p-2 text-xs shadow-md group-hover:block group-focus-within:block">
          <p className="font-medium">{task.title}</p>
          <p className="mt-0.5 text-muted-foreground tnum">
            {format(start, "d MMM yyyy", { locale: localeId })} –{" "}
            {format(due, "d MMM yyyy", { locale: localeId })}
          </p>
          {task.assignee_name ? (
            <p className="mt-0.5 text-muted-foreground">
              Pelaksana: {task.assignee_name}
            </p>
          ) : null}
        </div>
      </div>
    </div>
  );
}

export function GanttLegendHints() {
  return (
    <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
      <span className="inline-flex items-center gap-1.5">
        <ChevronLeft className="size-4" aria-hidden="true" />
        Geser untuk melihat rentang lain
        <ChevronRight className="size-4" aria-hidden="true" />
      </span>
      <span>Klik batang atau titik untuk membuka tugas.</span>
    </div>
  );
}
