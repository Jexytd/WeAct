"use client";

import { useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import type { RefObject } from "react";
import FullCalendar from "@fullcalendar/react";
import type {
  CalendarRef,
  DatesSetInfo,
  EventApi,
  EventClickInfo,
  EventDropInfo,
  EventResizeDoneInfo,
} from "@fullcalendar/react";
import dayGridPlugin from "@fullcalendar/react/daygrid";
import listPlugin from "@fullcalendar/react/list";
import interactionPlugin from "@fullcalendar/react/interaction";
import classicTheme from "@fullcalendar/react/themes/classic";
import idLocale from "@fullcalendar/react/locales/id";
import "@fullcalendar/react/skeleton.css";
import "@fullcalendar/react/themes/classic/theme.css";
import "@fullcalendar/react/themes/classic/palette.css";
import { addDays, format, parseISO, subDays } from "date-fns";
import { toast } from "sonner";
import { isOverdue } from "@/lib/format";
import { STATUS_LABELS } from "@/lib/roles";
import {
  OVERDUE_EVENT_STYLE,
  STATUS_EVENT_STYLE,
  type CalendarController,
  type CalendarTask,
  type CalendarView,
} from "@/lib/calendar";
import { updateTaskDates } from "@/app/(_authenticated)/kalender/actions";
import { cn } from "@/lib/utils";

type CalendarCanvasProps = {
  tasks: CalendarTask[];
  controllerRef: RefObject<CalendarController | null>;
  onSelectTask: (task: CalendarTask) => void;
  onDatesChange: (title: string, view: CalendarView) => void;
};

function toDateString(date: Date) {
  return format(date, "yyyy-MM-dd");
}

function addOneDay(value: string) {
  return toDateString(addDays(parseISO(value), 1));
}

const MOBILE_QUERY = "(max-width: 640px)";

function subscribeMobile(onChange: () => void) {
  const query = window.matchMedia(MOBILE_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

function getMobileSnapshot() {
  return window.matchMedia(MOBILE_QUERY).matches;
}

function getMobileServerSnapshot() {
  return false;
}

/** FullCalendar all-day ends are exclusive; the database due date is inclusive. */
function readEventRange(event: EventApi) {
  if (!event.start) return null;

  const start = toDateString(event.start);
  const due = event.end
    ? toDateString(event.allDay ? subDays(event.end, 1) : event.end)
    : start;

  return { start, due };
}

export default function CalendarCanvas({
  tasks,
  controllerRef,
  onSelectTask,
  onDatesChange,
}: CalendarCanvasProps) {
  const calendarRef = useRef<CalendarRef>(null);
  const touchLayout = useSyncExternalStore(
    subscribeMobile,
    getMobileSnapshot,
    getMobileServerSnapshot,
  );

  useEffect(() => {
    const api = calendarRef.current?.getApi();
    if (!api) return;

    controllerRef.current = {
      prev: () => api.prev(),
      next: () => api.next(),
      today: () => api.today(),
      changeView: (view) => api.changeView(view),
    };

    return () => {
      controllerRef.current = null;
    };
  }, [controllerRef]);

  const events = useMemo(
    () =>
      tasks.map((task) => {
        const overdue = isOverdue(task.due_date, task.status);
        const palette = overdue
          ? OVERDUE_EVENT_STYLE
          : STATUS_EVENT_STYLE[task.status];

        return {
          id: task.id,
          title: task.title,
          start: task.start_date,
          end: addOneDay(task.due_date),
          allDay: true,
          editable: task.can_edit_dates,
          startEditable: task.can_edit_dates,
          durationEditable: task.can_edit_dates,
          color: palette.color,
          contrastColor: palette.contrastColor,
          extendedProps: { task },
        };
      }),
    [tasks],
  );

  async function handleDrop(info: EventDropInfo) {
    const task = info.event.extendedProps.task as CalendarTask;
    const range = readEventRange(info.event);

    if (!range || range.due < range.start) {
      info.revert();
      toast.error("Tanggal tugas tidak valid.");
      return;
    }

    const result = await updateTaskDates({
      taskId: task.id,
      startDate: range.start,
      dueDate: range.due,
    });

    if (!result.ok) {
      info.revert();
      toast.error(result.error);
      return;
    }

    toast.success("Tanggal tugas diperbarui.");
  }

  async function handleResize(info: EventResizeDoneInfo) {
    const task = info.event.extendedProps.task as CalendarTask;
    const range = readEventRange(info.event);

    if (!range || range.due < range.start) {
      info.revert();
      toast.error("Tenggat tidak boleh sebelum tanggal mulai.");
      return;
    }

    const result = await updateTaskDates({
      taskId: task.id,
      startDate: range.start,
      dueDate: range.due,
    });

    if (!result.ok) {
      info.revert();
      toast.error(result.error);
      return;
    }

    toast.success("Tenggat tugas diperbarui.");
  }

  function handleDatesSet(info: DatesSetInfo) {
    onDatesChange(info.view.title, info.view.type as CalendarView);
  }

  function handleEventClick(info: EventClickInfo) {
    onSelectTask(info.event.extendedProps.task as CalendarTask);
  }

  return (
    <FullCalendar
      ref={calendarRef}
      plugins={[dayGridPlugin, listPlugin, interactionPlugin, classicTheme]}
      locale={idLocale}
      initialView="dayGridMonth"
      headerToolbar={false}
      className="weact-fc"
      viewClass={(info) =>
        cn("weact-fc-view", `weact-fc-view-${info.view.type}`)
      }
      height="auto"
      firstDay={1}
      fixedWeekCount={false}
      dayMaxEvents={3}
      eventMinHeight={touchLayout ? 44 : undefined}
      navLinks={false}
      selectable={false}
      editable
      eventDisplay="block"
      displayEventTime={false}
      longPressDelay={400}
      noEventsClass="weact-fc-empty"
      noEventsContent={() => (
        <span className="weact-fc-empty-text">
          Tidak ada tugas pada periode ini.
        </span>
      )}
      moreLinkClass="weact-fc-more"
      moreLinkContent={(info) => `+${info.num} tugas`}
      popoverClass="weact-fc-popover"
      dayHeaderClass="weact-fc-day-header"
      dayHeaderContent={(info) => (
        <span className="weact-fc-day-header-label">{info.text}</span>
      )}
      dayCellClass={(info) =>
        cn(
          "weact-fc-day",
          info.isOther && "is-other",
          info.isToday && "is-today",
          info.isMajor && "is-major",
        )
      }
      dayCellInnerClass="weact-fc-day-inner"
      dayCellTopClass="weact-fc-day-top"
      dayCellTopContent={(info) => (
        <span
          className={cn(
            "weact-fc-day-number",
            info.isOther && "is-other",
            info.isToday && "is-today",
          )}
        >
          {info.dayNumberText}
        </span>
      )}
      listDayClass="weact-fc-list-day"
      listDayHeaderClass="weact-fc-list-day-header"
      listDayHeaderContent={(info) => (
        <span className="weact-fc-list-day-header-label">{info.text}</span>
      )}
      eventClass={(info) => {
        const task = info.event.extendedProps.task as CalendarTask;
        return cn(
          "weact-fc-event",
          isOverdue(task.due_date, task.status) && "is-overdue",
          task.status === "completed" && "is-completed",
          task.can_edit_dates && "is-editable",
        );
      }}
      eventContent={(info) => {
        const task = info.event.extendedProps.task as CalendarTask;
        const overdue = isOverdue(task.due_date, task.status);

        if (info.view.type === "listMonth") {
          return (
            <span className="weact-fc-event-line">
              <span className="weact-fc-event-title">{task.title}</span>
              <span className="weact-fc-event-meta">
                {overdue ? "Terlambat" : STATUS_LABELS[task.status]}
                {task.assignee_name ? ` · ${task.assignee_name}` : ""}
              </span>
            </span>
          );
        }

        return (
          <span className="weact-fc-event-title">
            {overdue ? <span className="sr-only">Terlambat. </span> : null}
            {task.title}
          </span>
        );
      }}
      eventDidMount={(info) => {
        const task = info.event.extendedProps.task as CalendarTask;
        const overdue = isOverdue(task.due_date, task.status);
        const when =
          task.start_date === task.due_date
            ? task.due_date
            : `${task.start_date} sampai ${task.due_date}`;
        const assignee = task.assignee_name
          ? `Pelaksana ${task.assignee_name}.`
          : "Belum ditugaskan.";

        info.el.setAttribute(
          "aria-label",
          `${task.title}. ${
            overdue ? "Terlambat" : STATUS_LABELS[task.status]
          }. ${when}. ${assignee}`,
        );
      }}
      datesSet={handleDatesSet}
      eventClick={handleEventClick}
      eventDrop={handleDrop}
      eventResize={handleResize}
      events={events}
    />
  );
}
