import "server-only";

import { cache } from "react";
import { requireProfile, type Profile } from "@/lib/auth";
import { isLeader, seesAllTasks } from "@/lib/roles";
import { createClient } from "@/lib/supabase/server";
import { subtreeIds } from "@/lib/tree";
import {
  LEADERSHIP_SECTION_LABELS,
  buildCsv,
  formatPeriodSlug,
  leadershipQuery,
  todayJakarta,
  unitFileCode,
  type LeadershipBottleneckRow,
  type LeadershipParams,
  type LeadershipProjectRiskRow,
  type LeadershipSection,
  type LeadershipSummaryRow,
  type LeadershipTeam,
  type LeadershipTrendRow,
  type LeadershipUnit,
  type LeadershipUnitRow,
  type LeadershipWorkloadRow,
} from "@/lib/leadership";

export class LeadershipAccessError extends Error {
  constructor(message = "Anda tidak memiliki akses ke Dashboard Pimpinan.") {
    super(message);
    this.name = "LeadershipAccessError";
  }
}

export type LeadershipHeaderData = {
  profile: Profile;
  units: LeadershipUnit[];
  teams: LeadershipTeam[];
  allowedUnitIds: Set<string>;
  allowedTeamIds: Set<string>;
  selectedUnitId: string | null;
  selectedUnitName: string | null;
  selectedTeamId: string | null;
  selectedTeam: LeadershipTeam | null;
  scopeLabel: string;
  seesAll: boolean;
  orgLeader: boolean;
  updatedAt: Date;
};

function first<T>(value: T | T[] | null | undefined): T | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

/**
 * Unit tree the signed-in leader may pick from, plus the effective selection.
 * Staff never reaches this function; they receive null and the page shows the
 * no-access state.
 */
export async function loadLeadershipHeader(
  params: LeadershipParams,
): Promise<LeadershipHeaderData | null> {
  const profile = await requireProfile();

  if (!isLeader(profile.role)) return null;

  const supabase = await createClient();
  const today = todayJakarta();

  const [unitsResult, teamsResult, membershipsResult, positionsResult] =
    await Promise.all([
      supabase
        .from("units")
        .select("id, name, short_name, parent_id, sort_order")
        .eq("is_active", true)
        .order("sort_order", { ascending: true })
        .order("name", { ascending: true }),
      supabase
        .from("teams")
        .select("id, unit_id, code, name, short_name, sort_order")
        .eq("is_active", true)
        .order("sort_order", { ascending: true })
        .order("name", { ascending: true }),
      supabase
        .from("org_memberships")
        .select("unit_id, team_id, position_id")
        .eq("user_id", profile.id)
        .lte("start_date", today)
        .or(`end_date.is.null,end_date.gte.${today}`),
      supabase
        .from("positions")
        .select("id, scope, is_leader")
        .eq("is_active", true),
    ]);

  if (unitsResult.error) {
    throw new Error(`loadLeadershipHeader: ${unitsResult.error.message}`);
  }

  if (teamsResult.error) {
    throw new Error(`loadLeadershipHeader: ${teamsResult.error.message}`);
  }

  if (membershipsResult.error) {
    throw new Error(`loadLeadershipHeader: ${membershipsResult.error.message}`);
  }

  if (positionsResult.error) {
    throw new Error(`loadLeadershipHeader: ${positionsResult.error.message}`);
  }

  const units = (unitsResult.data ?? []) as LeadershipUnit[];
  const teams = (teamsResult.data ?? []) as LeadershipTeam[];
  const positions = new Map(
    (positionsResult.data ?? []).map((position) => [position.id, position]),
  );

  const ledUnitIds = new Set<string>();
  const ledTeamIds = new Set<string>();
  let orgLeader = false;

  for (const membership of membershipsResult.data ?? []) {
    const position = positions.get(membership.position_id);
    if (!position?.is_leader) continue;

    if (position.scope === "organization") {
      orgLeader = true;
    } else if (position.scope === "unit" && membership.unit_id) {
      ledUnitIds.add(membership.unit_id);
    } else if (position.scope === "team" && membership.team_id) {
      ledTeamIds.add(membership.team_id);
    }
  }

  const seesAll = seesAllTasks(profile.role) || orgLeader;
  const allowedUnitIds = new Set<string>();

  if (seesAll) {
    for (const unit of units) allowedUnitIds.add(unit.id);
  } else if (ledUnitIds.size > 0) {
    for (const unitId of ledUnitIds) {
      for (const id of subtreeIds(units, unitId)) allowedUnitIds.add(id);
    }
  } else if (ledTeamIds.size > 0) {
    for (const team of teams) {
      if (ledTeamIds.has(team.id)) allowedUnitIds.add(team.unit_id);
    }
  } else {
    for (const id of subtreeIds(units, profile.unit_id)) {
      allowedUnitIds.add(id);
    }
  }

  const allowedTeamIds = new Set<string>();

  for (const team of teams) {
    if (!allowedUnitIds.has(team.unit_id)) continue;

    // Ketua tim murni hanya melihat tim yang dipimpinnya.
    if (!seesAll && ledTeamIds.size > 0 && ledUnitIds.size === 0) {
      if (!ledTeamIds.has(team.id)) continue;
    }

    allowedTeamIds.add(team.id);
  }

  let selectedTeam =
    params.teamId && allowedTeamIds.has(params.teamId)
      ? (teams.find((team) => team.id === params.teamId) ?? null)
      : null;

  if (
    !selectedTeam &&
    !seesAll &&
    ledTeamIds.size > 0 &&
    ledUnitIds.size === 0
  ) {
    selectedTeam =
      teams.find(
        (team) =>
          ledTeamIds.has(team.id) && allowedTeamIds.has(team.id),
      ) ?? null;
  }

  let selectedUnitId = selectedTeam
    ? selectedTeam.unit_id
    : params.unitId && allowedUnitIds.has(params.unitId)
      ? params.unitId
      : null;

  const selectedUnit = selectedUnitId
    ? (units.find((unit) => unit.id === selectedUnitId) ?? null)
    : null;

  if (!selectedUnit) selectedUnitId = null;

  const ownUnit = profile.unit_id
    ? (units.find((unit) => unit.id === profile.unit_id) ?? null)
    : null;

  const scopeLabel = selectedTeam
    ? `Tim · ${selectedTeam.name}`
    : selectedUnit
      ? selectedUnit.name
      : seesAll
        ? "Seluruh instansi"
        : ownUnit
          ? `Unit saya · ${ownUnit.name}`
          : "Unit belum diatur";

  return {
    profile,
    units,
    teams,
    allowedUnitIds,
    allowedTeamIds,
    selectedUnitId,
    selectedUnitName: selectedUnit?.name ?? null,
    selectedTeamId: selectedTeam?.id ?? null,
    selectedTeam,
    scopeLabel,
    seesAll,
    orgLeader,
    updatedAt: new Date(),
  };
}

function rpcArgs(params: LeadershipParams) {
  return {
    // Tipe generasi menulis p_unit_id wajib string, tetapi SQL menerima NULL
    // untuk "semua unit". p_team_id opsional sehingga null dikirim undefined.
    p_unit_id: params.unitId as string,
    p_team_id: params.teamId ?? undefined,
    p_include_children: params.includeChildren,
    p_period_start: params.periodStart,
    p_period_end: params.periodEnd,
  };
}

export async function fetchLeadershipSummary(
  params: LeadershipParams,
): Promise<LeadershipSummaryRow> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc(
    "leadership_summary",
    rpcArgs(params),
  );

  if (error) throw new Error(`leadership_summary: ${error.message}`);

  const row = first(data as LeadershipSummaryRow[] | null);
  if (!row) throw new Error("leadership_summary: respons kosong");

  return row;
}

export async function fetchLeadershipTrend(
  params: LeadershipParams,
): Promise<LeadershipTrendRow[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc(
    "leadership_trend",
    rpcArgs(params),
  );

  if (error) throw new Error(`leadership_trend: ${error.message}`);
  return (data ?? []) as LeadershipTrendRow[];
}

export async function fetchLeadershipUnits(
  params: LeadershipParams,
): Promise<LeadershipUnitRow[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc(
    "leadership_units",
    rpcArgs(params),
  );

  if (error) throw new Error(`leadership_units: ${error.message}`);
  return (data ?? []) as LeadershipUnitRow[];
}

export async function fetchLeadershipWorkload(
  params: LeadershipParams,
): Promise<LeadershipWorkloadRow[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc(
    "leadership_workload",
    rpcArgs(params),
  );

  if (error) throw new Error(`leadership_workload: ${error.message}`);
  return (data ?? []) as LeadershipWorkloadRow[];
}

export async function fetchLeadershipProjectsAtRisk(
  params: LeadershipParams,
): Promise<LeadershipProjectRiskRow[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc(
    "leadership_projects_at_risk",
    rpcArgs(params),
  );

  if (error) {
    throw new Error(`leadership_projects_at_risk: ${error.message}`);
  }

  return (data ?? []) as LeadershipProjectRiskRow[];
}

export async function fetchLeadershipBottlenecks(
  params: LeadershipParams,
): Promise<LeadershipBottleneckRow[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc(
    "leadership_bottlenecks",
    rpcArgs(params),
  );

  if (error) throw new Error(`leadership_bottlenecks: ${error.message}`);
  return (data ?? []) as LeadershipBottleneckRow[];
}

const summaryRows = cache(
  async (params: LeadershipParams): Promise<LeadershipSummaryRow> =>
    fetchLeadershipSummary(params),
);

const trendRows = cache(
  async (params: LeadershipParams): Promise<LeadershipTrendRow[]> =>
    fetchLeadershipTrend(params),
);

const unitRows = cache(
  async (params: LeadershipParams): Promise<LeadershipUnitRow[]> =>
    fetchLeadershipUnits(params),
);

const workloadRows = cache(
  async (params: LeadershipParams): Promise<LeadershipWorkloadRow[]> =>
    fetchLeadershipWorkload(params),
);

const riskRows = cache(
  async (params: LeadershipParams): Promise<LeadershipProjectRiskRow[]> =>
    fetchLeadershipProjectsAtRisk(params),
);

const bottleneckRows = cache(
  async (params: LeadershipParams): Promise<LeadershipBottleneckRow[]> =>
    fetchLeadershipBottlenecks(params),
);

export const leadershipData = {
  summary: summaryRows,
  trend: trendRows,
  units: unitRows,
  workload: workloadRows,
  projectsAtRisk: riskRows,
  bottlenecks: bottleneckRows,
};

export type LeadershipExport = {
  csv: string;
  filename: string;
  section: LeadershipSection;
};

/**
 * Builds the CSV for one dashboard section and records the export in
 * audit_logs. The audit write happens before the response is returned so an
 * export cannot leave the app without a trace.
 */
export async function loadLeadershipExport(
  section: LeadershipSection,
  params: LeadershipParams,
): Promise<LeadershipExport> {
  const header = await loadLeadershipHeader(params);

  if (!header) {
    throw new LeadershipAccessError();
  }

  const effective: LeadershipParams = {
    ...params,
    unitId: header.selectedUnitId,
    teamId: header.selectedTeamId,
    includeChildren: header.selectedTeamId ? false : params.includeChildren,
  };

  let headers: string[];
  let rows: (string | number | null | undefined)[][];

  if (section === "ringkasan") {
    const summary = await leadershipData.summary(effective);

    headers = ["Metrik", "Nilai", "Keterangan"];
    rows = [
      [
        "Tugas aktif",
        summary.active_tasks,
        "Tugas berstatus belum dikerjakan atau sedang dikerjakan.",
      ],
      [
        "Tugas terlambat",
        summary.overdue_tasks,
        "Tugas aktif dengan tenggat sebelum hari ini.",
      ],
      [
        "Diselesaikan dalam periode",
        summary.completed_period,
        "Tugas selesai dengan tanggal selesai di dalam periode.",
      ],
      [
        "Tepat waktu",
        summary.on_time_period,
        "Tugas selesai di periode dengan tanggal selesai tidak melewati tenggat.",
      ],
      [
        "Tingkat tepat waktu",
        summary.on_time_rate,
        "Persentase tepat waktu dari tugas yang selesai di periode.",
      ],
      ["Proyek aktif", summary.projects_active, "Proyek berstatus aktif."],
      [
        "Proyek berisiko",
        summary.projects_at_risk,
        "Proyek aktif yang lewat tenggat atau progres tertinggal 20 poin.",
      ],
      [
        "Pengajuan tertunda",
        summary.pending_approvals,
        "Pengajuan dengan tahap aktif lebih dari tiga hari kerja.",
      ],
      [
        "Disposisi lewat batas",
        summary.overdue_dispositions,
        "Surat dengan penerima belum selesai dan tenggat sudah lewat.",
      ],
      [
        "Data penyelesaian tersedia sejak",
        summary.completion_data_since,
        "Tanggal selesai paling awal yang tercatat.",
      ],
      [
        "Tugas selesai tanpa data penyelesaian",
        summary.done_missing_completion,
        "Tugas lama yang tanggal selesainya tidak dapat dipulihkan.",
      ],
    ];
  } else if (section === "perbandingan-unit") {
    const units = await leadershipData.units(effective);

    headers = [
      "Unit",
      "Tugas aktif",
      "Terlambat",
      "Selesai",
      "Tepat waktu",
      "Tingkat tepat waktu",
      "Proyek berisiko",
      "Pengajuan tertunda",
      "Disposisi lewat batas",
    ];
    rows = units.map((unit) => [
      unit.unit_name,
      unit.active_tasks,
      unit.overdue_tasks,
      unit.completed_period,
      unit.on_time_period,
      unit.on_time_rate,
      unit.projects_at_risk,
      unit.pending_approvals,
      unit.overdue_dispositions,
    ]);
  } else if (section === "beban-kerja") {
    const workload = await leadershipData.workload(effective);

    headers = [
      "Pegawai",
      "Jabatan",
      "Tugas aktif",
      "Terlambat",
      "Jatuh tempo 7 hari",
      "Disposisi terbuka",
    ];
    rows = workload.map((row) => [
      row.full_name,
      row.position_name,
      row.active_tasks,
      row.overdue_tasks,
      row.due_7d,
      row.open_dispositions,
    ]);
  } else {
    const projects = await leadershipData.projectsAtRisk(effective);

    headers = [
      "Proyek",
      "Kode",
      "Ketua",
      "Unit",
      "Progres (%)",
      "Waktu berjalan (%)",
      "Tenggat",
      "Sisa hari",
      "Alasan",
    ];
    rows = projects.map((project) => [
      project.name,
      project.code,
      project.lead_name,
      project.unit_name,
      project.progress_percent,
      project.elapsed_percent,
      project.due_date,
      project.remaining_days,
      project.reason === "lewat_tenggat"
        ? "Lewat tenggat"
        : "Progres tertinggal",
    ]);
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("leadership_log_export", {
    p_section: section,
    // Sama seperti rpcArgs: SQL menerima NULL, tipe generasi menulis string.
    p_unit_id: effective.unitId as string,
    p_team_id: effective.teamId ?? undefined,
    p_include_children: effective.includeChildren,
    p_period_start: effective.periodStart,
    p_period_end: effective.periodEnd,
  });

  if (error) {
    throw new Error(`leadership_log_export: ${error.message}`);
  }

  const filename = `weact-pimpinan-${unitFileCode(
    header.units,
    effective.unitId,
    header.selectedTeam,
  )}-${formatPeriodSlug(effective)}.csv`;

  return {
    csv: buildCsv(headers, rows),
    filename,
    section,
  };
}

/** Query string for a drill-down list that keeps the dashboard selection. */
export function leadershipListQuery(params: LeadershipParams) {
  return leadershipQuery(params);
}

export { LEADERSHIP_SECTION_LABELS };
