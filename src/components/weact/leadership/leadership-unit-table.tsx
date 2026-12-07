"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowDown,
  ArrowUp,
  ChevronsUpDown,
} from "lucide-react";
import {
  formatNumber,
  formatPercent,
  leadershipHref,
  type LeadershipParams,
  type LeadershipUnitRow,
} from "@/lib/leadership";
import { cn } from "@/lib/utils";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

type SortKey =
  | "name"
  | "active"
  | "overdue"
  | "completed"
  | "onTimeRate"
  | "risk"
  | "pending"
  | "dispositions";

type SortDirection = "asc" | "desc";

const COLUMNS: {
  key: SortKey;
  label: string;
  numeric: boolean;
}[] = [
  { key: "name", label: "Unit / Tim", numeric: false },
  { key: "active", label: "Aktif", numeric: true },
  { key: "overdue", label: "Terlambat", numeric: true },
  { key: "completed", label: "Selesai", numeric: true },
  { key: "onTimeRate", label: "Tepat waktu", numeric: true },
  { key: "risk", label: "Proyek berisiko", numeric: true },
  { key: "pending", label: "Pengajuan tertunda", numeric: true },
  { key: "dispositions", label: "Disposisi lewat batas", numeric: true },
];

function sortValue(row: LeadershipUnitRow, key: SortKey) {
  switch (key) {
    case "name":
      return row.unit_name;
    case "active":
      return row.active_tasks;
    case "overdue":
      return row.overdue_tasks;
    case "completed":
      return row.completed_period;
    case "onTimeRate":
      return row.on_time_rate ?? -1;
    case "risk":
      return row.projects_at_risk;
    case "pending":
      return row.pending_approvals;
    case "dispositions":
      return row.overdue_dispositions;
  }
}

export function LeadershipUnitTable({
  units,
  params,
}: {
  units: LeadershipUnitRow[];
  params: LeadershipParams;
}) {
  const router = useRouter();
  const [sort, setSort] = useState<{
    key: SortKey;
    direction: SortDirection;
  }>({ key: "name", direction: "asc" });

  const sorted = useMemo(() => {
    const copy = [...units];

    copy.sort((left, right) => {
      const a = sortValue(left, sort.key);
      const b = sortValue(right, sort.key);
      const result =
        typeof a === "string" && typeof b === "string"
          ? a.localeCompare(b, "id")
          : Number(a) - Number(b);

      return sort.direction === "asc" ? result : -result;
    });

    return copy;
  }, [units, sort]);

  const maxOverdue = Math.max(
    ...units.map((unit) => unit.overdue_tasks),
    1,
  );

  function toggleSort(key: SortKey) {
    setSort((current) =>
      current.key === key
        ? {
            key,
            direction: current.direction === "asc" ? "desc" : "asc",
          }
        : { key, direction: key === "name" ? "asc" : "desc" },
    );
  }

  function openRow(
    event: React.MouseEvent<HTMLTableRowElement>,
    unitId: string,
    teamId: string | null,
  ) {
    if ((event.target as HTMLElement).closest("a, button")) return;
    router.push(leadershipHref(params, { unitId, teamId }));
  }

  return (
    <>
      <Table>
        <caption className="sr-only">
          Perbandingan angka setiap unit atau tim pada periode yang dipilih.
          Klik nama untuk memilih unit atau tim tersebut.
        </caption>
        <TableHeader>
          <TableRow className="bg-muted/40 hover:bg-muted/40">
            {COLUMNS.map((column) => {
              const active = sort.key === column.key;

              return (
                <TableHead
                  key={column.key}
                  aria-sort={
                    active
                      ? sort.direction === "asc"
                        ? "ascending"
                        : "descending"
                      : "none"
                  }
                  className={cn(
                    "px-3 py-2 text-xs",
                    column.numeric && "text-right",
                    column.key === "name" &&
                      "sticky left-0 z-10 bg-muted",
                  )}
                >
                  <button
                    type="button"
                    onClick={() => toggleSort(column.key)}
                    className={cn(
                      "inline-flex min-h-8 items-center gap-1 rounded-sm px-1 -mx-1 hover:text-foreground",
                      column.numeric && "justify-end",
                    )}
                  >
                    {column.label}
                    {active ? (
                      sort.direction === "asc" ? (
                        <ArrowUp className="size-3" aria-hidden="true" />
                      ) : (
                        <ArrowDown className="size-3" aria-hidden="true" />
                      )
                    ) : (
                      <ChevronsUpDown
                        className="size-3 opacity-40"
                        aria-hidden="true"
                      />
                    )}
                  </button>
                </TableHead>
              );
            })}
          </TableRow>
        </TableHeader>
        <TableBody>
          {sorted.map((unit) => {
            const href = leadershipHref(params, {
              unitId: unit.unit_id,
              teamId: unit.team_id,
            });
            const overdueWidth = (unit.overdue_tasks / maxOverdue) * 100;

            return (
              <TableRow
                key={unit.team_id ?? unit.unit_id}
                className="group cursor-pointer"
                onClick={(event) =>
                  openRow(event, unit.unit_id, unit.team_id)
                }
              >
                <TableCell className="sticky left-0 z-10 border-r border-border bg-card px-3 py-2.5 transition-colors group-hover:bg-muted">
                  <Link
                    href={href}
                    className="font-medium text-foreground underline-offset-4 hover:underline"
                  >
                    {unit.unit_name}
                  </Link>
                  {unit.team_id ? (
                    <span className="ml-2 text-[11px] font-normal text-muted-foreground">
                      Tim
                    </span>
                  ) : null}
                </TableCell>
                <TableCell className="px-3 py-2.5 text-right tnum">
                  {formatNumber(unit.active_tasks)}
                </TableCell>
                <TableCell className="px-3 py-2.5 text-right">
                  <span className="inline-flex items-center justify-end gap-2">
                    {unit.overdue_tasks > 0 ? (
                      <span
                        className="h-1 w-10 shrink-0 overflow-hidden rounded-full bg-muted"
                        aria-hidden="true"
                      >
                        <span
                          className="block h-full bg-destructive"
                          style={{ width: `${overdueWidth}%` }}
                        />
                      </span>
                    ) : null}
                    <span
                      className={cn(
                        "tnum",
                        unit.overdue_tasks > 0 && "text-destructive",
                      )}
                    >
                      {formatNumber(unit.overdue_tasks)}
                    </span>
                  </span>
                </TableCell>
                <TableCell className="px-3 py-2.5 text-right tnum">
                  {formatNumber(unit.completed_period)}
                </TableCell>
                <TableCell className="px-3 py-2.5 text-right tnum">
                  {formatPercent(unit.on_time_rate)}
                </TableCell>
                <TableCell
                  className={cn(
                    "px-3 py-2.5 text-right tnum",
                    unit.projects_at_risk > 0 &&
                      "text-status-hold-foreground",
                  )}
                >
                  {formatNumber(unit.projects_at_risk)}
                </TableCell>
                <TableCell
                  className={cn(
                    "px-3 py-2.5 text-right tnum",
                    unit.pending_approvals > 0 &&
                      "text-status-hold-foreground",
                  )}
                >
                  {formatNumber(unit.pending_approvals)}
                </TableCell>
                <TableCell
                  className={cn(
                    "px-3 py-2.5 text-right tnum",
                    unit.overdue_dispositions > 0 && "text-destructive",
                  )}
                >
                  {formatNumber(unit.overdue_dispositions)}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>

      <p className="border-t border-border px-3 py-2 text-[11px] text-muted-foreground sm:hidden">
        Geser tabel untuk melihat kolom lainnya. Nama unit atau tim tetap
        terlihat.
      </p>
    </>
  );
}
