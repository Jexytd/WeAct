import type { Metadata } from "next";
import Link from "next/link";
import {
  Download,
  FileWarning,
  RotateCcw,
  ShieldCheck,
  ShieldX,
} from "lucide-react";
import { requireProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { fetchAuditRows, AUDIT_PAGE_SIZE } from "@/lib/audit.server";
import {
  auditFilterHref,
  auditFilterParams,
  auditFilterSummary,
  parseAuditFilters,
  type AuditFilters as AuditFilterState,
  type AuditLogRow,
} from "@/lib/audit";
import { PageHeader } from "@/components/weact/page-header";
import { EmptyState } from "@/components/weact/empty-state";
import { Button } from "@/components/ui/button";
import { AuditFilters as AuditFiltersBar } from "@/components/weact/audit/audit-filters";
import { AuditLogTable } from "@/components/weact/audit/audit-log-table";
import { AuditIntegrityPanel } from "@/components/weact/audit/audit-integrity-panel";
import { AuditViewerManager } from "@/components/weact/audit/audit-viewer-manager";

export const metadata: Metadata = {
  title: "Audit",
};

type PageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

type ViewerRow = {
  user_id: string;
  scope_unit_id: string | null;
  created_at: string;
  user: { full_name: string } | { full_name: string }[] | null;
  unit: { name: string } | { name: string }[] | null;
};

function firstRelation<T>(value: T | T[] | null): T | null {
  return Array.isArray(value) ? (value[0] ?? null) : value;
}

function exportHref(filters: AuditFilterState) {
  const params = auditFilterParams({ ...filters, cursor: null });
  const query = params.toString();
  return query ? `/admin/audit/export?${query}` : "/admin/audit/export";
}

export default async function AuditPage({ searchParams }: PageProps) {
  const profile = await requireProfile();
  const supabase = await createClient();
  const isAdmin = profile.role === "kepala_kantor";
  const { data: auditorFlag } = await supabase.rpc("is_auditor");
  const isAuditor = Boolean(auditorFlag);

  if (!isAdmin && !isAuditor) {
    return (
      <>
        <PageHeader
          title="Audit"
          description="Jejak aktivitas dan riwayat perubahan data kantor."
        />
        <EmptyState
          className="mt-6"
          icon={<ShieldX className="size-5" aria-hidden="true" />}
          title="Anda tidak memiliki akses ke halaman ini"
          description="Halaman audit hanya dapat dibuka oleh Kepala Kantor dan auditor yang ditunjuk."
          action={
            <Button asChild variant="outline" className="h-11 md:h-9">
              <Link href="/kalender">Kembali ke kalender</Link>
            </Button>
          }
        />
      </>
    );
  }

  const filters = parseAuditFilters(await searchParams);

  let rows: AuditLogRow[] = [];
  let hasMore = false;
  let loadFailed = false;

  try {
    const result = await fetchAuditRows(supabase, filters);
    rows = result.rows;
    hasMore = result.hasMore;
  } catch (error) {
    console.error(
      "AuditPage: failed to load audit rows",
      error instanceof Error ? error.message : error,
    );
    loadFailed = true;
  }

  const [actorsResult, unitsResult, viewersResult] = await Promise.all([
    supabase
      .from("profiles")
      .select("id, full_name, role")
      .eq("is_active", true)
      .order("full_name")
      .limit(500),
    supabase.from("units").select("id, name").order("name"),
    isAdmin
      ? supabase
          .from("audit_viewers")
          .select(
            "user_id, scope_unit_id, created_at, user:profiles!audit_viewers_user_id_fkey(full_name), unit:units!audit_viewers_scope_unit_id_fkey(name)",
          )
          .order("created_at")
      : Promise.resolve({ data: [], error: null }),
  ]);

  const actors = actorsResult.data ?? [];
  const units = unitsResult.data ?? [];
  const unitNames: Record<string, string> = Object.fromEntries(
    units.map((unit) => [unit.id, unit.name]),
  );

  const viewers = ((viewersResult.data ?? []) as unknown as ViewerRow[]).map(
    (row) => ({
      user_id: row.user_id,
      scope_unit_id: row.scope_unit_id,
      created_at: row.created_at,
      user_name: firstRelation(row.user)?.full_name ?? "Pengguna",
      unit_name: firstRelation(row.unit)?.name ?? null,
    }),
  );

  const summary = auditFilterSummary(filters);
  const lastId = rows.length > 0 ? rows[rows.length - 1]?.id : null;
  const nextHref =
    hasMore && lastId
      ? auditFilterHref(filters, { cursor: lastId })
      : null;
  const resetHref = "/admin/audit";
  const retryHref = auditFilterHref(filters);

  return (
    <>
      <PageHeader
        title="Audit"
        description="Jejak aktivitas dan riwayat perubahan data kantor."
        meta={
          <span>
            {rows.length.toLocaleString("id-ID")} catatan
            {summary ? ` · ${summary}` : ""}
          </span>
        }
        actions={
          <Button asChild variant="outline" className="h-11 gap-1.5 md:h-9">
            <a href={exportHref(filters)}>
              <Download className="size-4" aria-hidden="true" />
              Ekspor CSV
            </a>
          </Button>
        }
      />

      <div className="mt-6">
        <AuditFiltersBar filters={filters} actors={actors} units={units} />
      </div>

      <div className="mt-4">
        {loadFailed ? (
          <EmptyState
            icon={<FileWarning className="size-5" aria-hidden="true" />}
            title="Catatan audit belum dapat dimuat"
            description="Terjadi kendala saat mengambil data. Coba lagi untuk memuat ulang."
            action={
              <Button asChild variant="outline" className="h-11 md:h-9">
                <Link href={retryHref}>Coba lagi</Link>
              </Button>
            }
          />
        ) : rows.length === 0 ? (
          <EmptyState
            icon={<ShieldCheck className="size-5" aria-hidden="true" />}
            title="Tidak ada catatan untuk filter ini."
            description="Ubah rentang waktu atau filter lain untuk melihat aktivitas yang tercatat."
            action={
              <Button asChild variant="outline" className="h-11 gap-1.5 md:h-9">
                <Link href={resetHref}>
                  <RotateCcw className="size-4" aria-hidden="true" />
                  Reset filter
                </Link>
              </Button>
            }
          />
        ) : (
          <>
            <AuditLogTable rows={rows} unitNames={unitNames} />

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-muted-foreground">
                Menampilkan {rows.length.toLocaleString("id-ID")} catatan per
                halaman.
              </p>
              <div className="flex flex-wrap items-center gap-2">
                {filters.cursor ? (
                  <Button
                    asChild
                    variant="ghost"
                    className="h-11 gap-1.5 md:h-9"
                  >
                    <Link href={auditFilterHref(filters, { cursor: null })}>
                      <RotateCcw className="size-4" aria-hidden="true" />
                      Kembali ke awal
                    </Link>
                  </Button>
                ) : null}
                {nextHref ? (
                  <Button asChild variant="outline" className="h-11 md:h-9">
                    <Link href={nextHref}>Muat {AUDIT_PAGE_SIZE} berikutnya</Link>
                  </Button>
                ) : null}
              </div>
            </div>
          </>
        )}
      </div>

      {isAdmin ? (
        <div className="mt-6 space-y-6">
          <AuditIntegrityPanel />
          <AuditViewerManager
            viewers={viewers}
            people={actors.map((actor) => ({
              id: actor.id,
              full_name: actor.full_name,
              role: actor.role,
            }))}
            units={units}
          />
        </div>
      ) : null}
    </>
  );
}
