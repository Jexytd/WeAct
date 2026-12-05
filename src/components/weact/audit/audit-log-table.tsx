"use client";

import { useState } from "react";
import { ChevronRight, LockKeyhole } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  auditDiffFields,
  auditEntityLabel,
  auditEntitySummary,
  auditFieldLabel,
  formatAuditTime,
  type AuditLogRow,
} from "@/lib/audit";
import { AuditActionBadge } from "@/components/weact/audit/audit-action-badge";
import { AuditDetailSheet } from "@/components/weact/audit/audit-detail-sheet";

function FieldChips({ row }: { row: AuditLogRow }) {
  const fields = auditDiffFields(row);

  if (fields.length === 0) {
    return <span className="text-xs text-muted-foreground">—</span>;
  }

  const visible = fields.slice(0, 3);
  const rest = fields.length - visible.length;

  return (
    <span className="flex flex-wrap items-center gap-1">
      {visible.map((field) => (
        <span
          key={field}
          className="inline-flex max-w-32 items-center truncate rounded border border-border bg-muted/60 px-1.5 py-0.5 text-[11px] text-muted-foreground"
          title={auditFieldLabel(field)}
        >
          {auditFieldLabel(field)}
        </span>
      ))}
      {rest > 0 ? (
        <span className="text-[11px] font-medium text-muted-foreground">
          +{rest}
        </span>
      ) : null}
    </span>
  );
}

function EntityCell({ row }: { row: AuditLogRow }) {
  const summary = auditEntitySummary(row);

  return (
    <span className="flex min-w-0 items-start gap-1.5">
      {row.is_sensitive ? (
        <LockKeyhole
          className="mt-0.5 size-4 shrink-0 text-status-hold-foreground"
          aria-label="Data sensitif"
        />
      ) : null}
      <span className="min-w-0">
        <span className="block truncate text-sm font-medium text-foreground">
          {auditEntityLabel(row.entity_type)}
        </span>
        {summary ? (
          <span className="block truncate text-xs text-muted-foreground">
            {summary}
          </span>
        ) : null}
      </span>
    </span>
  );
}

export function AuditLogTable({
  rows,
  unitNames,
}: {
  rows: AuditLogRow[];
  unitNames: Record<string, string>;
}) {
  const [selected, setSelected] = useState<AuditLogRow | null>(null);
  const [open, setOpen] = useState(false);

  function openRow(row: AuditLogRow) {
    setSelected(row);
    setOpen(true);
  }

  return (
    <>
      <div className="hidden overflow-x-auto rounded-lg border border-border bg-card md:block">
        <table className="w-full min-w-[52rem] text-left text-sm">
          <thead className="border-b border-border bg-muted/50 text-xs text-muted-foreground">
            <tr>
              <th scope="col" className="w-40 px-2 py-2.5 font-medium">
                Waktu
              </th>
              <th scope="col" className="px-2 py-2.5 font-medium">
                Pelaku
              </th>
              <th scope="col" className="w-36 px-2 py-2.5 font-medium">
                Aksi
              </th>
              <th scope="col" className="min-w-44 px-2 py-2.5 font-medium">
                Data
              </th>
              <th scope="col" className="min-w-36 px-2 py-2.5 font-medium">
                Field berubah
              </th>
              <th scope="col" className="w-24 px-2 py-2.5 font-medium">
                IP
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/70">
            {rows.map((row) => (
              <tr
                key={row.id}
                tabIndex={0}
                onClick={() => openRow(row)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    openRow(row);
                  }
                }}
                aria-label={`Buka detail catatan audit ${row.id}`}
                className={cn(
                  "cursor-pointer align-top transition-colors hover:bg-muted/40 focus-visible:bg-muted/60 focus-visible:outline-2 focus-visible:outline-ring",
                  selected?.id === row.id && "bg-muted/40",
                )}
              >
                <td className="px-2 py-2.5 align-top text-xs whitespace-nowrap text-muted-foreground tnum">
                  {formatAuditTime(row.occurred_at)}
                </td>
                <td className="max-w-44 px-2 py-2.5 align-top">
                  <span className="block truncate text-sm text-foreground">
                    {row.actor_name ?? "Sistem"}
                  </span>
                </td>
                <td className="px-2 py-2.5 align-top">
                  <AuditActionBadge action={row.action} />
                </td>
                <td className="px-2 py-2.5 align-top">
                  <EntityCell row={row} />
                </td>
                <td className="px-2 py-2.5 align-top">
                  <FieldChips row={row} />
                </td>
                <td className="px-2 py-2.5 align-top font-mono text-[11px] text-muted-foreground">
                  {row.ip_address ? String(row.ip_address) : "—"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="space-y-2 md:hidden">
        {rows.map((row) => (
          <button
            key={row.id}
            type="button"
            onClick={() => openRow(row)}
            className="block w-full rounded-lg border border-border bg-card p-3 text-left transition-colors hover:bg-muted/40 focus-visible:outline-2 focus-visible:outline-ring"
          >
            <span className="flex items-center justify-between gap-2">
              <AuditActionBadge action={row.action} />
              <span className="text-[11px] text-muted-foreground tnum">
                {formatAuditTime(row.occurred_at)}
              </span>
            </span>
            <span className="mt-2 flex items-start justify-between gap-2">
              <EntityCell row={row} />
              <ChevronRight
                className="mt-0.5 size-4 shrink-0 text-muted-foreground"
                aria-hidden="true"
              />
            </span>
            <span className="mt-1.5 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs text-muted-foreground">
                {row.actor_name ?? "Sistem"}
              </span>
              <FieldChips row={row} />
            </span>
          </button>
        ))}
      </div>

      <AuditDetailSheet
        key={selected?.id ?? "empty"}
        row={selected}
        open={open}
        onOpenChange={setOpen}
        unitNames={unitNames}
      />
    </>
  );
}
