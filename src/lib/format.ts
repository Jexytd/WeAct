import { format, formatDistanceToNowStrict, isValid, parseISO } from "date-fns";
import { id } from "date-fns/locale";

export function toDate(value: string | Date | null | undefined) {
  if (!value) return null;
  const date = typeof value === "string" ? parseISO(value) : value;
  return isValid(date) ? date : null;
}

/** "2 Desember 2026" */
export function formatLongDate(value: string | Date | null | undefined) {
  const date = toDate(value);
  if (!date) return "-";
  return format(date, "d MMMM yyyy", { locale: id });
}

/** "2 Des 2026" */
export function formatShortDate(value: string | Date | null | undefined) {
  const date = toDate(value);
  if (!date) return "-";
  return format(date, "d MMM yyyy", { locale: id });
}

/** "2 Des" */
export function formatDayMonth(value: string | Date | null | undefined) {
  const date = toDate(value);
  if (!date) return "-";
  return format(date, "d MMM", { locale: id });
}

/** "Senin, 2 Desember 2026" */
export function formatFullDate(value: string | Date | null | undefined) {
  const date = toDate(value);
  if (!date) return "-";
  return format(date, "EEEE, d MMMM yyyy", { locale: id });
}

/** "2 Des 2026, 14.05" */
export function formatDateTime(value: string | Date | null | undefined) {
  const date = toDate(value);
  if (!date) return "-";
  return format(date, "d MMM yyyy, HH.mm", { locale: id });
}

/** "3 hari lalu" */
export function formatRelative(value: string | Date | null | undefined) {
  const date = toDate(value);
  if (!date) return "-";
  return formatDistanceToNowStrict(date, { locale: id, addSuffix: true });
}

/** Local ISO date for <input type="date">. */
export function toDateInputValue(value: string | Date | null | undefined) {
  const date = toDate(value);
  if (!date) return "";
  return format(date, "yyyy-MM-dd");
}

export function todayInputValue() {
  return format(new Date(), "yyyy-MM-dd");
}

/** Tanggal kalender Asia/Jakarta dalam format yyyy-MM-dd. */
export function jakartaDate(value: string | Date = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(typeof value === "string" ? new Date(value) : value);
}

export function isOverdue(dueDate: string, status: string) {
  if (status === "done" || status === "cancelled") return false;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) return false;
  return dueDate < jakartaDate();
}

export function daysUntil(dueDate: string) {
  const due = toDate(dueDate);
  if (!due) return null;
  const today = toDate(jakartaDate());
  if (!today) return null;
  return Math.round((due.getTime() - today.getTime()) / 86_400_000);
}
