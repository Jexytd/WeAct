import { NextResponse, type NextRequest } from "next/server";
import { requireProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { fetchAuditExportRows, AUDIT_EXPORT_LIMIT } from "@/lib/audit.server";
import {
  auditActionLabel,
  auditEntityLabel,
  auditFilterSummary,
  formatAuditTime,
  parseAuditFilters,
} from "@/lib/audit";

export const dynamic = "force-dynamic";

const HEADERS = [
  "Waktu",
  "Pelaku",
  "Aksi",
  "Jenis data",
  "ID data",
  "Unit",
  "Field berubah",
  "Alamat IP",
  "Sensitif",
];

function csvCell(value: string | number | boolean | null | undefined) {
  const text = value === null || value === undefined ? "" : String(value);
  return `"${text.replaceAll('"', '""')}"`;
}

function csvLine(cells: (string | number | boolean | null | undefined)[]) {
  return cells.map(csvCell).join(";");
}

export async function GET(request: NextRequest) {
  const profile = await requireProfile();
  const supabase = await createClient();

  const { data: isAuditorRow } = await supabase.rpc("is_auditor");
  const isAdmin = profile.role === "kepala_kantor";

  if (!isAdmin && !isAuditorRow) {
    return NextResponse.json(
      { error: "Anda tidak memiliki akses ke halaman ini." },
      { status: 403 },
    );
  }

  const searchParams: Record<string, string | string[]> = {};
  request.nextUrl.searchParams.forEach((value, key) => {
    const existing = searchParams[key];
    searchParams[key] = existing
      ? Array.isArray(existing)
        ? [...existing, value]
        : [existing, value]
      : value;
  });

  const filters = { ...parseAuditFilters(searchParams), cursor: null };

  let rows;
  try {
    rows = await fetchAuditExportRows(supabase, filters, AUDIT_EXPORT_LIMIT);
  } catch (error) {
    console.error(
      "audit export: failed to load rows",
      error instanceof Error ? error.message : error,
    );
    return NextResponse.json(
      { error: "Ekspor audit belum dapat dibuat. Coba lagi." },
      { status: 500 },
    );
  }

  const { data: units } = await supabase.from("units").select("id, name");
  const unitNames = new Map((units ?? []).map((unit) => [unit.id, unit.name]));

  const lines = [
    csvLine(HEADERS),
    ...rows.map((row) =>
      csvLine([
        formatAuditTime(row.occurred_at),
        row.actor_name ?? "Sistem",
        auditActionLabel(row.action),
        auditEntityLabel(row.entity_type),
        row.entity_id,
        row.unit_id ? (unitNames.get(row.unit_id) ?? "") : "",
        (row.changed_fields ?? []).join(", "),
        row.ip_address ? String(row.ip_address) : "",
        row.is_sensitive ? "Ya" : "Tidak",
      ]),
    ),
  ];

  const { error: logError } = await supabase.rpc("log_event", {
    p_action: "export",
    p_entity_type: "audit_logs",
    p_changed_fields: [
      "row_count",
      "filters",
      "format",
      "truncated",
    ],
    p_new_values: {
      row_count: rows.length,
      filters: auditFilterSummary(filters) || "semua catatan",
      format: "csv",
      truncated: rows.length >= AUDIT_EXPORT_LIMIT,
    },
  });

  if (logError) {
    console.error("audit export: failed to log export", logError.message);
  }

  const stamp = new Date()
    .toISOString()
    .slice(0, 16)
    .replace(/[-:T]/g, "")
    .replace(/(\d{8})(\d{4})/, "$1-$2");

  return new NextResponse(`\uFEFF${lines.join("\r\n")}\r\n`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="audit-weact-${stamp}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
