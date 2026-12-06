"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  ChevronRight,
  ClipboardCheck,
  Clock,
  Plus,
  Search,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { subtreeIds } from "@/lib/tree";
import {
  APPROVAL_STATUSES,
  APPROVAL_STATUS_LABELS,
  APPROVAL_TAB_LABELS,
  isApprovalStepOverdue,
  parseApprovalTab,
  type ApprovalDrilldown,
  type ApprovalListItem,
  type ApprovalStatus,
  type ApprovalTab,
} from "@/lib/approvals";
import type { ApprovalUnitOption } from "@/lib/approvals.server";
import { formatShortDate } from "@/lib/format";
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
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/components/ui/tabs";
import { ApprovalStatusBadge } from "@/components/weact/approvals/approval-status-badge";
import { EmptyState } from "@/components/weact/empty-state";

type DateFilter = "all" | "7" | "30" | "90";

type ApprovalsListProps = {
  rows: ApprovalListItem[];
  units: ApprovalUnitOption[];
  visibleUnitIds: string[];
  canViewUnit: boolean;
  isAdmin: boolean;
  canCreate: boolean;
  currentUserId: string;
  initialTab: ApprovalTab;
  initialFilters: ApprovalDrilldown;
};

function matchesTab(
  row: ApprovalListItem,
  tab: ApprovalTab,
  props: Pick<
    ApprovalsListProps,
    "currentUserId" | "visibleUnitIds" | "canViewUnit" | "isAdmin"
  >,
) {
  if (tab === "action") return row.my_pending_step_order !== null;
  if (tab === "mine") return row.requester_id === props.currentUserId;
  if (tab === "history") return row.my_history;

  if (!props.canViewUnit) return false;
  if (props.isAdmin) return true;
  return props.visibleUnitIds.includes(row.unit_id);
}

function dateCutoff(filter: DateFilter) {
  if (filter === "all") return null;
  const days = Number(filter);
  const cutoff = new Date();
  cutoff.setHours(0, 0, 0, 0);
  cutoff.setDate(cutoff.getDate() - days);
  return cutoff;
}

function requestDate(row: ApprovalListItem) {
  return row.submitted_at ?? row.created_at;
}

function EmptyForTab({
  tab,
  filtersActive,
  canCreate,
  onReset,
}: {
  tab: ApprovalTab;
  filtersActive: boolean;
  canCreate: boolean;
  onReset: () => void;
}) {
  if (filtersActive) {
    return (
      <EmptyState
        className="rounded-none border-0 bg-transparent py-12"
        icon={<Search className="size-5" aria-hidden="true" />}
        title="Tidak ada pengajuan yang cocok"
        description="Ubah kata kunci atau saringan untuk melihat pengajuan lain."
        action={
          <Button
            type="button"
            variant="outline"
            className="h-11 md:h-9"
            onClick={onReset}
          >
            Hapus filter
          </Button>
        }
      />
    );
  }

  if (tab === "action") {
    return (
      <EmptyState
        className="rounded-none border-0 bg-transparent py-12"
        icon={<ClipboardCheck className="size-5" aria-hidden="true" />}
        title="Tidak ada pengajuan yang perlu tindakan Anda"
        description="Pengajuan yang menunggu persetujuan Anda akan muncul di sini."
      />
    );
  }

  if (tab === "mine") {
    return (
      <EmptyState
        className="rounded-none border-0 bg-transparent py-12"
        icon={<ClipboardCheck className="size-5" aria-hidden="true" />}
        title="Belum ada pengajuan"
        description="Ajukan persetujuan untuk tugas, proyek, atau dokumen yang Anda kerjakan."
        action={
          canCreate ? (
            <Button asChild className="h-11 md:h-9">
              <Link href="/approvals/new">
                <Plus aria-hidden="true" />
                Ajukan persetujuan
              </Link>
            </Button>
          ) : undefined
        }
      />
    );
  }

  if (tab === "history") {
    return (
      <EmptyState
        className="rounded-none border-0 bg-transparent py-12"
        icon={<Clock className="size-5" aria-hidden="true" />}
        title="Belum ada riwayat persetujuan"
        description="Pengajuan yang pernah Anda setujui, tolak, atau kembalikan akan tercatat di sini."
      />
    );
  }

  return (
    <EmptyState
      className="rounded-none border-0 bg-transparent py-12"
      icon={<ClipboardCheck className="size-5" aria-hidden="true" />}
      title="Belum ada pengajuan unit"
      description="Pengajuan dari unit yang Anda pimpin akan muncul di sini."
    />
  );
}

function MyActionMarker({ show }: { show: boolean }) {
  if (!show) return null;

  return (
    <span
      className="inline-flex items-center gap-1 rounded-[4px] bg-primary/10 px-1.5 py-0.5 text-[10px] font-medium text-primary"
      aria-label="Perlu tindakan Anda"
    >
      <span className="size-1.5 rounded-full bg-primary" aria-hidden="true" />
      Tindakan Anda
    </span>
  );
}

function WaitingBadge({
  days,
  overdue,
}: {
  days: number;
  overdue: boolean;
}) {
  if (!overdue) return null;

  return (
    <span className="inline-flex items-center gap-1 rounded-[4px] bg-status-overdue px-1.5 py-0.5 text-[10px] font-medium text-status-overdue-foreground">
      <Clock className="size-3" aria-hidden="true" />
      Tertunda {days} hari
    </span>
  );
}

function ApprovalRow({
  row,
  myAction,
}: {
  row: ApprovalListItem;
  myAction: boolean;
}) {
  const overdue = myAction
    ? false
    : row.status === "pending" &&
      isApprovalStepOverdue(row.current_step_activated_at);

  return (
    <li
      className={cn(
        "px-4 py-3 hover:bg-muted/30",
        myAction && "bg-primary/[0.035]",
      )}
    >
      <div className="lg:hidden">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className="font-mono text-[11px] text-muted-foreground">
                {row.code}
              </span>
              <MyActionMarker show={myAction} />
            </div>
            <Link
              href={`/approvals/${row.id}`}
              className="mt-0.5 inline-flex min-h-11 items-center text-sm font-medium break-words text-foreground underline-offset-4 hover:underline md:min-h-0"
            >
              {row.title}
            </Link>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {row.flow_name}
            </p>
          </div>
          <ApprovalStatusBadge status={row.status} />
        </div>

        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-muted-foreground">
          <span className="truncate">
            {row.requester_name ?? "Pengguna"} · {row.unit_name ?? "Tanpa unit"}
          </span>
          <span className="tnum">{formatShortDate(requestDate(row))}</span>
        </div>

        <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
          {row.current_step_name ? (
            <span className="rounded bg-muted px-1.5 py-0.5 text-muted-foreground">
              Tahap {row.current_step_order}: {row.current_step_name}
            </span>
          ) : (
            <span className="text-muted-foreground">Tidak ada tahap aktif</span>
          )}
          <WaitingBadge days={row.waiting_days} overdue={overdue} />
        </div>
      </div>

      <div className="hidden grid-cols-[6.5rem_minmax(0,1.9fr)_minmax(0,1.1fr)_minmax(0,1fr)_minmax(0,1.15fr)_6.5rem_8.5rem] items-center gap-4 lg:grid">
        <span className="font-mono text-xs text-muted-foreground">
          {row.code}
        </span>

        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <Link
              href={`/approvals/${row.id}`}
              className="text-sm font-medium break-words text-foreground underline-offset-4 hover:underline"
            >
              {row.title}
            </Link>
            <MyActionMarker show={myAction} />
          </div>
          {row.subject_label ? (
            <p className="mt-0.5 line-clamp-1 text-xs text-muted-foreground">
              {row.subject_label}
            </p>
          ) : null}
        </div>

        <div className="min-w-0">
          <p className="truncate text-sm text-foreground">
            {row.requester_name ?? "Pengguna"}
          </p>
          <p className="truncate text-xs text-muted-foreground">
            {row.unit_name ?? "Tanpa unit"}
          </p>
        </div>

        <span className="truncate text-sm text-muted-foreground">
          {row.flow_name}
        </span>

        <div className="min-w-0">
          {row.current_step_name ? (
            <>
              <p className="text-xs text-muted-foreground tnum">
                Tahap {row.current_step_order}
              </p>
              <p className="truncate text-sm text-foreground">
                {row.current_step_name}
              </p>
              <WaitingBadge days={row.waiting_days} overdue={overdue} />
            </>
          ) : (
            <span className="text-sm text-muted-foreground">-</span>
          )}
        </div>

        <span className="text-sm text-muted-foreground tnum">
          {formatShortDate(requestDate(row))}
        </span>

        <div className="flex items-center justify-between gap-2">
          <ApprovalStatusBadge status={row.status} />
          <ChevronRight
            className="size-4 text-muted-foreground"
            aria-hidden="true"
          />
        </div>
      </div>
    </li>
  );
}

export function ApprovalsList({
  rows,
  units,
  visibleUnitIds,
  canViewUnit,
  isAdmin,
  canCreate,
  currentUserId,
  initialTab,
  initialFilters,
}: ApprovalsListProps) {
  const initial = parseApprovalTab(initialTab);
  const [tab, setTab] = useState<ApprovalTab>(
    initial === "unit" && !canViewUnit ? "action" : initial,
  );
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | ApprovalStatus>(
    "all",
  );
  const [flowFilter, setFlowFilter] = useState("all");
  const [dateFilter, setDateFilter] = useState<DateFilter>("all");
  const [unitFilterId, setUnitFilterId] = useState(
    initialFilters.unitId &&
      units.some((unit) => unit.id === initialFilters.unitId)
      ? initialFilters.unitId
      : "all",
  );
  const [overdueOnly, setOverdueOnly] = useState(initialFilters.overdueOnly);

  const unitScope = useMemo(() => {
    if (unitFilterId === "all") return null;
    if (!initialFilters.includeChildren) return new Set([unitFilterId]);
    return subtreeIds(units, unitFilterId);
  }, [units, unitFilterId, initialFilters.includeChildren]);

  const unitOptions = useMemo(
    () =>
      units.filter(
        (unit) => isAdmin || visibleUnitIds.includes(unit.id),
      ),
    [units, isAdmin, visibleUnitIds],
  );

  const flows = useMemo(
    () =>
      Array.from(new Set(rows.map((row) => row.flow_name))).sort((left, right) =>
        left.localeCompare(right, "id"),
      ),
    [rows],
  );

  const scope = { currentUserId, visibleUnitIds, canViewUnit, isAdmin };

  const tabRows = useMemo(
    () => rows.filter((row) => matchesTab(row, tab, scope)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rows, tab, currentUserId, canViewUnit, isAdmin, visibleUnitIds],
  );

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const cutoff = dateCutoff(dateFilter);

    return tabRows.filter((row) => {
      if (overdueOnly) {
        if (
          row.status !== "pending" ||
          !isApprovalStepOverdue(row.current_step_activated_at)
        ) {
          return false;
        }
      }

      if (unitScope && !unitScope.has(row.unit_id)) return false;

      if (statusFilter !== "all" && row.status !== statusFilter) return false;
      if (flowFilter !== "all" && row.flow_name !== flowFilter) return false;

      if (cutoff) {
        const created = new Date(requestDate(row));
        if (Number.isNaN(created.getTime()) || created < cutoff) return false;
      }

      if (needle) {
        const haystack = [
          row.code,
          row.title,
          row.flow_name,
          row.requester_name ?? "",
          row.unit_name ?? "",
          row.subject_label ?? "",
        ]
          .join(" ")
          .toLowerCase();

        if (!haystack.includes(needle)) return false;
      }

      return true;
    });
  }, [
    tabRows,
    query,
    statusFilter,
    flowFilter,
    dateFilter,
    overdueOnly,
    unitScope,
  ]);

  const sorted = useMemo(() => {
    return [...filtered].sort((left, right) => {
      if (tab === "action") {
        return (left.current_step_activated_at ?? left.created_at).localeCompare(
          right.current_step_activated_at ?? right.created_at,
        );
      }

      return requestDate(right).localeCompare(requestDate(left));
    });
  }, [filtered, tab]);

  const filtersActive =
    query.trim().length > 0 ||
    statusFilter !== "all" ||
    flowFilter !== "all" ||
    dateFilter !== "all" ||
    unitFilterId !== "all" ||
    overdueOnly;

  function resetFilters() {
    setQuery("");
    setStatusFilter("all");
    setFlowFilter("all");
    setDateFilter("all");
    setUnitFilterId("all");
    setOverdueOnly(false);
  }

  const counts = useMemo(
    () => ({
      action: rows.filter((row) => matchesTab(row, "action", scope)).length,
      mine: rows.filter((row) => matchesTab(row, "mine", scope)).length,
      history: rows.filter((row) => matchesTab(row, "history", scope)).length,
      unit: rows.filter((row) => matchesTab(row, "unit", scope)).length,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rows, currentUserId, canViewUnit, isAdmin, visibleUnitIds],
  );

  const tabs: ApprovalTab[] = canViewUnit
    ? ["action", "mine", "history", "unit"]
    : ["action", "mine", "history"];

  return (
    <Tabs
      value={tab}
      onValueChange={(value) => {
        setTab(parseApprovalTab(value));
        resetFilters();
      }}
      className="mt-6"
    >
      <div className="overflow-x-auto border-b border-border">
        <TabsList variant="line" className="h-auto min-w-max gap-2.5 p-0 sm:gap-4">
          {tabs.map((entry) => (
            <TabsTrigger
              key={entry}
              value={entry}
              className="flex-none gap-1.5 px-0 pb-2.5 text-xs sm:text-[13px]"
            >
              {APPROVAL_TAB_LABELS[entry]}
              <span className="tnum text-xs text-muted-foreground">
                {counts[entry]}
              </span>
            </TabsTrigger>
          ))}
        </TabsList>
      </div>

      {initialFilters.unitId || initialFilters.overdueOnly ? (
        <div className="mt-3 flex flex-wrap items-center gap-2 rounded-md border border-border bg-muted/30 px-3 py-2 text-xs">
          <span className="text-muted-foreground">
            Disaring dari Dashboard Pimpinan.
          </span>
          {initialFilters.unitId ? (
            <Select value={unitFilterId} onValueChange={setUnitFilterId}>
              <SelectTrigger
                aria-label="Saring unit pengajuan"
                className="h-8 w-52"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Semua unit</SelectItem>
                {unitOptions.map((unit) => (
                  <SelectItem key={unit.id} value={unit.id}>
                    {unit.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : null}
          {overdueOnly ? (
            <span className="rounded bg-status-overdue px-1.5 py-0.5 font-medium text-status-overdue-foreground">
              Tertunda lebih dari 3 hari kerja
            </span>
          ) : null}
          <Link
            href="/approvals"
            className="ml-auto font-medium text-foreground underline underline-offset-4"
          >
            Hapus saringan
          </Link>
        </div>
      ) : null}

      <div className="mt-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,0.9fr)_minmax(0,0.9fr)_minmax(0,0.8fr)_auto]">
        <div className="relative">
          <Search
            className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Cari kode, judul, pengaju, atau subjek"
            aria-label="Cari pengajuan"
            className="h-11 w-full pl-8 md:h-9"
          />
        </div>

        <Select
          value={statusFilter}
          onValueChange={(value) =>
            setStatusFilter(value as "all" | ApprovalStatus)
          }
        >
          <SelectTrigger
            aria-label="Saring status pengajuan"
            className="h-11 w-full md:h-9"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Semua status</SelectItem>
            {APPROVAL_STATUSES.map((status) => (
              <SelectItem key={status} value={status}>
                {APPROVAL_STATUS_LABELS[status]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select value={flowFilter} onValueChange={setFlowFilter}>
          <SelectTrigger
            aria-label="Saring alur persetujuan"
            className="h-11 w-full md:h-9"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Semua alur</SelectItem>
            {flows.map((flow) => (
              <SelectItem key={flow} value={flow}>
                {flow}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select
          value={dateFilter}
          onValueChange={(value) => setDateFilter(value as DateFilter)}
        >
          <SelectTrigger
            aria-label="Saring tanggal pengajuan"
            className="h-11 w-full md:h-9"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Semua tanggal</SelectItem>
            <SelectItem value="7">7 hari terakhir</SelectItem>
            <SelectItem value="30">30 hari terakhir</SelectItem>
            <SelectItem value="90">90 hari terakhir</SelectItem>
          </SelectContent>
        </Select>

        <Button
          type="button"
          variant="outline"
          className="h-11 md:h-9"
          onClick={resetFilters}
          disabled={!filtersActive}
        >
          Hapus filter
        </Button>
      </div>

      <p className="mt-2 text-xs text-muted-foreground tnum">
        Menampilkan {sorted.length} dari {tabRows.length} pengajuan
      </p>

      <section className="mt-3 overflow-hidden rounded-lg border border-border bg-card">
        {tabs.map((entry) => (
          <TabsContent key={entry} value={entry} className="mt-0">
            {sorted.length > 0 ? (
              <>
                <div className="hidden grid-cols-[6.5rem_minmax(0,1.9fr)_minmax(0,1.1fr)_minmax(0,1fr)_minmax(0,1.15fr)_6.5rem_8.5rem] gap-4 border-b border-border bg-muted/40 px-4 py-2 text-xs font-medium text-muted-foreground lg:grid">
                  <span>Kode</span>
                  <span>Judul</span>
                  <span>Pengaju</span>
                  <span>Alur</span>
                  <span>Tahap saat ini</span>
                  <span>Tanggal</span>
                  <span>Status</span>
                </div>
                <ul className="divide-y divide-border/70">
                  {sorted.map((row) => (
                    <ApprovalRow
                      key={row.id}
                      row={row}
                      myAction={row.my_pending_step_order !== null}
                    />
                  ))}
                </ul>
              </>
            ) : (
              <EmptyForTab
                tab={entry}
                filtersActive={filtersActive}
                canCreate={canCreate}
                onReset={resetFilters}
              />
            )}
          </TabsContent>
        ))}
      </section>
    </Tabs>
  );
}
