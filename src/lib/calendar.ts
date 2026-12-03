import type { TaskPriority, TaskStatus } from "@/lib/roles";
import { subtreeIds } from "@/lib/tree";

export type CalendarTask = {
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
  creator_name: string | null;
  unit_id: string;
  unit_name: string | null;
  can_edit_dates: boolean;
};

export type CalendarUnit = {
  id: string;
  name: string;
  parent_id: string | null;
};

export type CalendarPerson = {
  id: string;
  full_name: string;
};

export type CalendarView =
  | "dayGridMonth"
  | "dayGridWeek"
  | "dayGridDay"
  | "listMonth";

export const CALENDAR_VIEWS: { value: CalendarView; label: string }[] = [
  { value: "dayGridMonth", label: "Bulan" },
  { value: "dayGridWeek", label: "Minggu" },
  { value: "dayGridDay", label: "Hari" },
  { value: "listMonth", label: "Agenda" },
];

export type CalendarController = {
  prev: () => void;
  next: () => void;
  today: () => void;
  changeView: (view: CalendarView) => void;
};

/**
 * Event fill and text colours read straight from the design tokens, so the
 * calendar and the status badges can never drift apart.
 */
export const STATUS_EVENT_STYLE: Record<
  TaskStatus,
  { color: string; contrastColor: string }
> = {
  todo: {
    color: "var(--status-todo)",
    contrastColor: "var(--status-todo-foreground)",
  },
  in_progress: {
    color: "var(--status-progress)",
    contrastColor: "var(--status-progress-foreground)",
  },
  on_hold: {
    color: "var(--status-hold)",
    contrastColor: "var(--status-hold-foreground)",
  },
  completed: {
    color: "var(--status-done)",
    contrastColor: "var(--status-done-foreground)",
  },
};

export const OVERDUE_EVENT_STYLE = {
  color: "var(--status-overdue)",
  contrastColor: "var(--status-overdue-foreground)",
} as const;

/** Every unit at or below `rootId`, matching public.can_access_unit(). */
export function unitSubtreeIds(
  units: CalendarUnit[],
  rootId: string | null,
): Set<string> {
  if (!rootId) return new Set();
  return subtreeIds(units, rootId);
}
