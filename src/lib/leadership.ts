import {
  differenceInCalendarDays,
  endOfMonth,
  endOfQuarter,
  endOfWeek,
  endOfYear,
  format,
  parseISO,
  startOfMonth,
  startOfQuarter,
  startOfWeek,
  startOfYear,
} from "date-fns";
import { id as localeId } from "date-fns/locale";

export const LEADERSHIP_PERIODS = [
  "minggu",
  "bulan",
  "triwulan",
  "tahun",
  "kustom",
] as const;

export type LeadershipPeriod = (typeof LEADERSHIP_PERIODS)[number];

export const LEADERSHIP_PERIOD_LABELS: Record<LeadershipPeriod, string> = {
  minggu: "Minggu ini",
  bulan: "Bulan ini",
  triwulan: "Triwulan ini",
  tahun: "Tahun ini",
  kustom: "Rentang kustom",
};

export const LEADERSHIP_SECTIONS = [
  "ringkasan",
  "perbandingan-unit",
  "beban-kerja",
  "proyek-risiko",
] as const;

export type LeadershipSection = (typeof LEADERSHIP_SECTIONS)[number];

export const LEADERSHIP_SECTION_LABELS: Record<LeadershipSection, string> = {
  ringkasan: "Ringkasan",
  "perbandingan-unit": "Perbandingan unit",
  "beban-kerja": "Beban kerja pegawai",
  "proyek-risiko": "Proyek berisiko",
};

export type LeadershipUnit = {
  id: string;
  name: string;
  short_name: string | null;
  parent_id: string | null;
  sort_order: number;
};

export type LeadershipTeam = {
  id: string;
  unit_id: string;
  code: string;
  name: string;
  short_name: string | null;
  sort_order: number;
};

export type LeadershipParams = {
  period: LeadershipPeriod;
  periodStart: string;
  periodEnd: string;
  unitId: string | null;
  teamId: string | null;
  includeChildren: boolean;
  customFrom: string | null;
  customTo: string | null;
};

export type LeadershipSummaryRow = {
  active_tasks: number;
  overdue_tasks: number;
  completed_period: number;
  on_time_period: number;
  on_time_rate: number | null;
  prev_completed: number;
  prev_on_time: number;
  prev_on_time_rate: number | null;
  projects_active: number;
  projects_at_risk: number;
  pending_approvals: number;
  overdue_dispositions: number;
  done_missing_completion: number;
  completion_data_since: string | null;
};

export type LeadershipTrendRow = {
  bucket_start: string;
  completed: number;
  on_time: number;
};

export type LeadershipWorkloadRow = {
  profile_id: string;
  full_name: string;
  position_name: string | null;
  role: string;
  active_tasks: number;
  overdue_tasks: number;
  due_7d: number;
  open_dispositions: number;
};

export type LeadershipUnitRow = {
  unit_id: string;
  unit_name: string;
  active_tasks: number;
  overdue_tasks: number;
  completed_period: number;
  on_time_period: number;
  on_time_rate: number | null;
  projects_at_risk: number;
  pending_approvals: number;
  overdue_dispositions: number;
  team_id: string | null;
};

export type LeadershipProjectRiskRow = {
  project_id: string;
  name: string;
  code: string;
  lead_name: string | null;
  unit_id: string;
  unit_name: string | null;
  progress_percent: number;
  elapsed_percent: number;
  due_date: string;
  remaining_days: number;
  reason: string;
};

export type LeadershipBottleneckRow = {
  kind: string;
  ref_id: string;
  name: string;
  context: string;
  subject: string | null;
  item_count: number;
  oldest_days: number;
  is_sensitive: boolean;
};

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function firstParam(value: string | string[] | undefined | null) {
  const raw = Array.isArray(value) ? value[0] : value;
  return raw?.trim() ?? "";
}

function asDate(value: string): Date | null {
  if (!DATE_PATTERN.test(value)) return null;
  const parsed = parseISO(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function isoDate(value: Date) {
  return format(value, "yyyy-MM-dd");
}

/** Tanggal hari ini menurut zona waktu kantor (Asia/Jakarta). */
export function todayJakarta() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function periodRange(
  period: LeadershipPeriod,
  today: Date,
  customFrom: string,
  customTo: string,
): { start: Date; end: Date } {
  if (period === "minggu") {
    return {
      start: startOfWeek(today, { weekStartsOn: 1 }),
      end: endOfWeek(today, { weekStartsOn: 1 }),
    };
  }

  if (period === "triwulan") {
    return { start: startOfQuarter(today), end: endOfQuarter(today) };
  }

  if (period === "tahun") {
    return { start: startOfYear(today), end: endOfYear(today) };
  }

  if (period === "kustom") {
    const from = asDate(customFrom);
    const to = asDate(customTo);

    if (from && to && from <= to) {
      return { start: from, end: to };
    }
  }

  return { start: startOfMonth(today), end: endOfMonth(today) };
}

export function parseLeadershipParams(
  searchParams: Record<string, string | string[] | undefined>,
  todayValue = todayJakarta(),
): LeadershipParams {
  const today = asDate(todayValue) ?? new Date();

  const rawPeriod = firstParam(searchParams.periode);
  const period = LEADERSHIP_PERIODS.includes(rawPeriod as LeadershipPeriod)
    ? (rawPeriod as LeadershipPeriod)
    : "bulan";

  const rawUnit = firstParam(searchParams.unit);
  const unitId = UUID_PATTERN.test(rawUnit) ? rawUnit : null;

  const rawTeam = firstParam(searchParams.tim);
  const teamId = UUID_PATTERN.test(rawTeam) ? rawTeam : null;

  const customFrom = firstParam(searchParams.dari);
  const customTo = firstParam(searchParams.sampai);
  const includeChildren = firstParam(searchParams.sub) !== "0";

  const { start, end } = periodRange(period, today, customFrom, customTo);

  return {
    period,
    periodStart: isoDate(start),
    periodEnd: isoDate(end),
    unitId,
    teamId,
    includeChildren,
    customFrom: asDate(customFrom) ? customFrom : null,
    customTo: asDate(customTo) ? customTo : null,
  };
}

export function formatPeriodRange(startValue: string, endValue: string) {
  const start = asDate(startValue);
  const end = asDate(endValue);

  if (!start || !end) return "-";

  if (startValue === endValue) {
    return format(start, "d MMMM yyyy", { locale: localeId });
  }

  if (
    start.getFullYear() === end.getFullYear() &&
    start.getMonth() === end.getMonth()
  ) {
    return `${format(start, "d")}–${format(end, "d MMMM yyyy", {
      locale: localeId,
    })}`;
  }

  if (start.getFullYear() === end.getFullYear()) {
    return `${format(start, "d MMM", { locale: localeId })} – ${format(
      end,
      "d MMM yyyy",
      { locale: localeId },
    )}`;
  }

  return `${format(start, "d MMM yyyy", { locale: localeId })} – ${format(
    end,
    "d MMM yyyy",
    { locale: localeId },
  )}`;
}

export function formatPeriodContext(params: LeadershipParams) {
  const today = todayJakarta();
  const current =
    params.periodStart <= today && today <= params.periodEnd;

  return `${current ? "Saat ini" : "Periode"}: ${formatPeriodRange(
    params.periodStart,
    params.periodEnd,
  )}`;
}

export function formatPeriodSlug(params: LeadershipParams) {
  return `${params.periodStart}_${params.periodEnd}`;
}

export function formatJakartaTime(value: Date = new Date()) {
  return new Intl.DateTimeFormat("id-ID", {
    timeZone: "Asia/Jakarta",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(value);
}

export function formatJakartaDateTime(value: Date = new Date()) {
  return new Intl.DateTimeFormat("id-ID", {
    timeZone: "Asia/Jakarta",
    dateStyle: "long",
    timeStyle: "short",
  }).format(value);
}

export function leadershipQuery(
  params: LeadershipParams,
  overrides: Partial<{
    period: LeadershipPeriod;
    periodStart: string;
    periodEnd: string;
    unitId: string | null;
    teamId: string | null;
    includeChildren: boolean;
  }> = {},
) {
  const period = overrides.period ?? params.period;
  const periodStart = overrides.periodStart ?? params.periodStart;
  const periodEnd = overrides.periodEnd ?? params.periodEnd;
  const unitId =
    overrides.unitId === undefined ? params.unitId : overrides.unitId;
  const teamId =
    overrides.teamId === undefined ? params.teamId : overrides.teamId;
  const includeChildren = overrides.includeChildren ?? params.includeChildren;

  const query = new URLSearchParams();
  query.set("periode", period);

  if (period === "kustom") {
    query.set("dari", periodStart);
    query.set("sampai", periodEnd);
  }

  if (unitId) query.set("unit", unitId);
  if (teamId) query.set("tim", teamId);
  if (!includeChildren) query.set("sub", "0");

  return query.toString();
}

export function leadershipHref(
  params: LeadershipParams,
  overrides: Partial<{
    period: LeadershipPeriod;
    periodStart: string;
    periodEnd: string;
    unitId: string | null;
    teamId: string | null;
    includeChildren: boolean;
  }> = {},
) {
  return `/pimpinan?${leadershipQuery(params, overrides)}`;
}

export function listHref(
  path: string,
  params: LeadershipParams,
  extra: Record<string, string | null | undefined> = {},
) {
  const query = new URLSearchParams();

  if (params.unitId) query.set("unit", params.unitId);
  if (params.teamId) query.set("tim", params.teamId);
  query.set("sub", params.includeChildren ? "1" : "0");

  for (const [key, value] of Object.entries(extra)) {
    if (value) query.set(key, value);
  }

  const serialized = query.toString();
  return serialized ? `${path}?${serialized}` : path;
}

export function flattenUnitTree(
  units: LeadershipUnit[],
  allowedIds?: Set<string>,
) {
  const allowed = allowedIds ?? new Set(units.map((unit) => unit.id));
  const children = new Map<string | null, LeadershipUnit[]>();

  for (const unit of units) {
    if (!allowed.has(unit.id)) continue;
    const parent =
      unit.parent_id && allowed.has(unit.parent_id) ? unit.parent_id : null;
    const bucket = children.get(parent) ?? [];
    bucket.push(unit);
    children.set(parent, bucket);
  }

  for (const bucket of children.values()) {
    bucket.sort(
      (a, b) =>
        a.sort_order - b.sort_order || a.name.localeCompare(b.name, "id"),
    );
  }

  const result: (LeadershipUnit & { depth: number })[] = [];

  function visit(parent: string | null, depth: number) {
    for (const unit of children.get(parent) ?? []) {
      result.push({ ...unit, depth });
      visit(unit.id, depth + 1);
    }
  }

  visit(null, 0);
  return result;
}

export type LeadershipScopeNode =
  | {
      kind: "unit";
      id: string;
      unitId: string;
      name: string;
      depth: number;
    }
  | {
      kind: "team";
      id: string;
      unitId: string;
      name: string;
      depth: number;
    };

/** Pohon pilihan cakupan: unit lalu tim di bawah unitnya. */
export function flattenScopeTree(
  units: LeadershipUnit[],
  teams: LeadershipTeam[],
  allowedUnitIds?: Set<string>,
  allowedTeamIds?: Set<string>,
): LeadershipScopeNode[] {
  const allowedUnits = allowedUnitIds ?? new Set(units.map((unit) => unit.id));
  const allowedTeams =
    allowedTeamIds ?? new Set(teams.map((team) => team.id));
  const byUnit = new Map<string, LeadershipTeam[]>();

  for (const team of teams) {
    if (!allowedTeams.has(team.id)) continue;
    if (!allowedUnits.has(team.unit_id)) continue;
    const bucket = byUnit.get(team.unit_id) ?? [];
    bucket.push(team);
    byUnit.set(team.unit_id, bucket);
  }

  for (const bucket of byUnit.values()) {
    bucket.sort(
      (a, b) =>
        a.sort_order - b.sort_order || a.name.localeCompare(b.name, "id"),
    );
  }

  const result: LeadershipScopeNode[] = [];

  for (const unit of flattenUnitTree(units, allowedUnits)) {
    result.push({
      kind: "unit",
      id: unit.id,
      unitId: unit.id,
      name: unit.name,
      depth: unit.depth,
    });

    for (const team of byUnit.get(unit.id) ?? []) {
      result.push({
        kind: "team",
        id: team.id,
        unitId: team.unit_id,
        name: team.name,
        depth: unit.depth + 1,
      });
    }
  }

  return result;
}

const numberFormatter = new Intl.NumberFormat("id-ID");

export function formatNumber(value: number | null | undefined) {
  if (value === null || value === undefined) return "—";
  return numberFormatter.format(value);
}

export function formatPercent(value: number | null | undefined) {
  if (value === null || value === undefined) return "—";

  return `${new Intl.NumberFormat("id-ID", {
    maximumFractionDigits: 1,
    minimumFractionDigits: 0,
  }).format(value)}%`;
}

export function formatDelta(
  current: number | null | undefined,
  previous: number | null | undefined,
) {
  if (current === null || current === undefined) return null;
  if (previous === null || previous === undefined) return null;

  const diff = Math.round((current - previous) * 10) / 10;

  if (diff === 0) return "Sama dengan periode sebelumnya";

  const sign = diff > 0 ? "+" : "−";
  return `${sign}${formatPercent(Math.abs(diff))} poin dari periode sebelumnya`;
}

export function median(values: number[]) {
  if (values.length === 0) return 0;

  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);

  if (sorted.length % 2 === 1) return sorted[middle] ?? 0;

  return ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2;
}

export function isHighWorkload(activeTasks: number, medianActive: number) {
  return medianActive > 0 && activeTasks > medianActive * 1.5;
}

export function round1(value: number) {
  return Math.round(value * 10) / 10;
}

export function elapsedPercent(
  startDate: string,
  dueDate: string,
  todayValue = todayJakarta(),
) {
  const start = asDate(startDate);
  const due = asDate(dueDate);
  const today = asDate(todayValue);

  if (!start || !due || !today) return 0;
  if (today >= due) return 100;
  if (today <= start || due <= start) return 0;

  return round1(
    (differenceInCalendarDays(today, start) * 100) /
      differenceInCalendarDays(due, start),
  );
}

export function projectRiskState(input: {
  status: string;
  start_date: string;
  due_date: string;
  progress_percent: number;
  today?: string;
}) {
  const today = input.today ?? todayJakarta();
  const due = asDate(input.due_date);
  const todayDate = asDate(today);

  if (!due || !todayDate) {
    return {
      atRisk: false,
      progress: input.progress_percent,
      elapsed: 0,
      remainingDays: 0,
    };
  }

  const elapsed = elapsedPercent(input.start_date, input.due_date, today);
  const remainingDays = differenceInCalendarDays(due, todayDate);
  const atRisk =
    input.status === "active" &&
    (remainingDays < 0 || input.progress_percent < elapsed - 20);

  return {
    atRisk,
    progress: input.progress_percent,
    elapsed,
    remainingDays,
  };
}

export function unitFileCode(
  units: LeadershipUnit[],
  unitId: string | null,
  team: LeadershipTeam | null = null,
) {
  if (team) {
    return (
      team.short_name?.trim() ||
      team.name
    )
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40) || "tim";
  }

  if (!unitId) return "semua-unit";

  const unit = units.find((entry) => entry.id === unitId);
  const source = unit?.short_name?.trim() || unit?.name || "unit";

  return source
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40) || "unit";
}

function csvCell(value: string | number | null | undefined) {
  if (value === null || value === undefined) return "";

  const text = String(value);
  if (/[",\r\n]/.test(text)) {
    return `"${text.replaceAll('"', '""')}"`;
  }

  return text;
}

export function buildCsv(
  headers: string[],
  rows: (string | number | null | undefined)[][],
) {
  const lines = [headers, ...rows].map((row) => row.map(csvCell).join(","));
  return `\uFEFF${lines.join("\r\n")}\r\n`;
}
