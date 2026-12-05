"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ChevronDown,
  ChevronUp,
  ExternalLink,
  History,
  ShieldAlert,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  auditDiffFields,
  auditEntityHref,
  auditEntityLabel,
  auditEntitySummary,
  auditFieldLabel,
  auditFilterHref,
  auditValues,
  DEFAULT_AUDIT_FILTERS,
  formatAuditTime,
  formatAuditValue,
  type AuditLogRow,
} from "@/lib/audit";
import type { Json } from "@/lib/database.types";
import { AuditActionBadge } from "@/components/weact/audit/audit-action-badge";

function ValueCell({ field, value }: { field: string; value: Json | undefined }) {
  if (value !== null && typeof value === "object") {
    return (
      <pre className="max-h-48 overflow-auto rounded bg-muted/60 p-2 font-mono text-[11px] leading-relaxed break-words whitespace-pre-wrap">
        {formatAuditValue(field, value)}
      </pre>
    );
  }

  return (
    <span className="break-words whitespace-pre-wrap">
      {formatAuditValue(field, value)}
    </span>
  );
}

function MetaRow({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="grid grid-cols-[7rem_minmax(0,1fr)] gap-3 px-4 py-2.5">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="min-w-0 text-sm break-words">{children}</dd>
    </div>
  );
}

export function AuditDetailSheet({
  row,
  open,
  onOpenChange,
  unitNames,
}: {
  row: AuditLogRow | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  unitNames: Record<string, string>;
}) {
  const [showAll, setShowAll] = useState(false);

  if (!row) return null;

  const fields = auditDiffFields(row);
  const visibleFields = showAll ? fields : fields.slice(0, 8);
  const { old, new: next } = auditValues(row);
  const href = auditEntityHref(row);
  const summary = auditEntitySummary(row);
  const unitName = row.unit_id ? unitNames[row.unit_id] ?? null : null;
  const historyHref = row.entity_id
    ? auditFilterHref({
        ...DEFAULT_AUDIT_FILTERS,
        days: "all",
        entities: [row.entity_type],
        entityId: row.entity_id,
      })
    : null;
  const showHistoryLink =
    Boolean(historyHref) &&
    row.entity_type !== "auth" &&
    row.entity_type !== "backup" &&
    row.entity_type !== "audit_logs";

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className="gap-0 p-0"
        style={{ width: 640, maxWidth: "100%" }}
        aria-describedby={undefined}
      >
        <SheetHeader className="border-b border-border px-4 py-4 pr-14">
          <div className="flex flex-wrap items-center gap-2">
            <AuditActionBadge action={row.action} />
            {row.is_sensitive ? (
              <span className="inline-flex items-center gap-1 rounded-md bg-status-hold px-2 py-0.5 text-xs font-medium text-status-hold-foreground">
                <ShieldAlert className="size-4" aria-hidden="true" />
                Sensitif
              </span>
            ) : null}
          </div>
          <SheetTitle className="mt-1">
            {auditEntityLabel(row.entity_type)}
            {summary ? ` · ${summary}` : ""}
          </SheetTitle>
          <SheetDescription>
            Catatan #{row.id} · {formatAuditTime(row.occurred_at)}
          </SheetDescription>
        </SheetHeader>

        <div className="min-h-0 flex-1 overflow-y-auto">
          {row.is_sensitive ? (
            <div className="mx-4 mt-4 rounded-md border border-status-hold-foreground/20 bg-status-hold/50 px-3 py-2 text-xs text-status-hold-foreground">
              Catatan ini ditandai sensitif. Nilai tertentu disamarkan.
            </div>
          ) : null}

          <dl className="mt-2 divide-y divide-border/70">
            <MetaRow label="Waktu">
              <span className="tnum">{formatAuditTime(row.occurred_at)}</span>
            </MetaRow>
            <MetaRow label="Pelaku">{row.actor_name ?? "Sistem"}</MetaRow>
            <MetaRow label="Unit">{unitName ?? "—"}</MetaRow>
            <MetaRow label="Jenis data">
              {auditEntityLabel(row.entity_type)}
            </MetaRow>
            <MetaRow label="ID data">
              <span className="font-mono text-xs break-all">
                {row.entity_id ?? "—"}
              </span>
            </MetaRow>
            <MetaRow label="Alamat IP">
              <span className="font-mono text-xs">
                {row.ip_address ? String(row.ip_address) : "—"}
              </span>
            </MetaRow>
            <MetaRow label="User agent">
              <span className="text-xs text-muted-foreground">
                {row.user_agent ?? "—"}
              </span>
            </MetaRow>
            <MetaRow label="Hash">
              <span
                className="font-mono text-[11px] break-all text-muted-foreground"
                title={row.row_hash}
              >
                {row.row_hash.slice(0, 24)}…
              </span>
            </MetaRow>
          </dl>

          <section className="border-t border-border px-4 py-4">
            <div className="flex items-center justify-between gap-3">
              <h3 className="font-heading text-base font-semibold">
                Perubahan data
              </h3>
              {fields.length > 8 ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-8 gap-1"
                  onClick={() => setShowAll((value) => !value)}
                >
                  {showAll ? (
                    <>
                      <ChevronUp className="size-4" aria-hidden="true" />
                      Ringkas
                    </>
                  ) : (
                    <>
                      <ChevronDown className="size-4" aria-hidden="true" />
                      Lihat semua
                    </>
                  )}
                </Button>
              ) : null}
            </div>

            {fields.length === 0 ? (
              <p className="mt-3 text-sm text-muted-foreground">
                Tidak ada rincian nilai untuk catatan ini.
              </p>
            ) : (
              <div className="mt-3 overflow-x-auto rounded-md border border-border">
                <table className="w-full min-w-[34rem] text-left text-xs">
                  <thead className="bg-muted/60 text-muted-foreground">
                    <tr>
                      <th className="px-3 py-2 font-medium">Field</th>
                      <th className="px-3 py-2 font-medium">Sebelum</th>
                      <th className="px-3 py-2 font-medium">Sesudah</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/70">
                    {visibleFields.map((field) => (
                      <tr key={field} className="align-top">
                        <th className="w-36 px-3 py-2 font-medium text-foreground">
                          {auditFieldLabel(field)}
                        </th>
                        <td className="max-w-56 px-3 py-2 text-muted-foreground">
                          <ValueCell field={field} value={old?.[field]} />
                        </td>
                        <td className="max-w-56 px-3 py-2 text-foreground">
                          <ValueCell field={field} value={next?.[field]} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {fields.length > visibleFields.length ? (
              <p className="mt-2 text-xs text-muted-foreground">
                {fields.length - visibleFields.length} field lainnya
                disembunyikan.
              </p>
            ) : null}
          </section>
        </div>

        <div className="flex flex-wrap gap-2 border-t border-border px-4 py-3">
          {href ? (
            <Button asChild variant="outline" className="h-11 gap-1.5 md:h-9">
              <Link href={href}>
                <ExternalLink className="size-4" aria-hidden="true" />
                Buka data
              </Link>
            </Button>
          ) : null}
          {showHistoryLink && historyHref ? (
            <Button asChild variant="outline" className="h-11 gap-1.5 md:h-9">
              <Link href={historyHref} onClick={() => onOpenChange(false)}>
                <History className="size-4" aria-hidden="true" />
                Lihat semua riwayat data ini
              </Link>
            </Button>
          ) : null}
        </div>
      </SheetContent>
    </Sheet>
  );
}
