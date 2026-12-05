"use client";

import { useCallback, useEffect, useState } from "react";
import { History } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { createClient } from "@/lib/supabase/client";
import {
  auditActionLabel,
  auditDiffFields,
  auditFieldLabel,
  formatAuditTime,
  type AuditLogRow,
} from "@/lib/audit";
import { formatRelative } from "@/lib/format";
import { AuditActionBadge } from "@/components/weact/audit/audit-action-badge";

type HistoryRow = Pick<
  AuditLogRow,
  | "id"
  | "occurred_at"
  | "actor_name"
  | "action"
  | "changed_fields"
  | "old_values"
  | "new_values"
>;

const PAGE_SIZE = 20;

function HistorySkeleton() {
  return (
    <div className="space-y-3 p-4">
      {[0, 1, 2].map((item) => (
        <div key={item} className="flex items-start gap-3">
          <Skeleton className="size-8 rounded-md" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-4 w-40" />
            <Skeleton className="h-3 w-56" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function ChangeHistory({
  entityType,
  entityId,
  title = "Riwayat perubahan",
  className,
}: {
  entityType: string;
  entityId: string;
  title?: string;
  className?: string;
}) {
  const [rows, setRows] = useState<HistoryRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);

  const load = useCallback(
    async (offset: number) => {
      const supabase = createClient();
      const { data, error: queryError } = await supabase.rpc(
        "entity_history",
        {
          p_entity_type: entityType,
          p_entity_id: entityId,
          p_limit: PAGE_SIZE + 1,
          p_offset: offset,
        },
      );

      if (queryError) {
        throw new Error(queryError.message);
      }

      return (data ?? []) as HistoryRow[];
    },
    [entityId, entityType],
  );

  const loadFirst = useCallback(() => {
    setLoading(true);
    setError(null);

    load(0)
      .then((data) => {
        setRows(data.slice(0, PAGE_SIZE));
        setHasMore(data.length > PAGE_SIZE);
        setLoading(false);
      })
      .catch((loadError: unknown) => {
        console.error(
          "ChangeHistory: failed to load",
          loadError instanceof Error ? loadError.message : loadError,
        );
        setError("Riwayat perubahan belum dapat dimuat.");
        setRows([]);
        setHasMore(false);
        setLoading(false);
      });
  }, [load]);

  useEffect(() => {
    let cancelled = false;

    load(0)
      .then((data) => {
        if (cancelled) return;
        setRows(data.slice(0, PAGE_SIZE));
        setHasMore(data.length > PAGE_SIZE);
        setLoading(false);
      })
      .catch((loadError: unknown) => {
        if (cancelled) return;
        console.error(
          "ChangeHistory: failed to load",
          loadError instanceof Error ? loadError.message : loadError,
        );
        setError("Riwayat perubahan belum dapat dimuat.");
        setRows([]);
        setHasMore(false);
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [load]);

  async function loadMore() {
    if (loadingMore) return;

    setLoadingMore(true);
    setError(null);

    try {
      const data = await load(rows.length);
      setRows((current) => [...current, ...data.slice(0, PAGE_SIZE)]);
      setHasMore(data.length > PAGE_SIZE);
    } catch (loadError) {
      console.error(
        "ChangeHistory: failed to load more",
        loadError instanceof Error ? loadError.message : loadError,
      );
      setError("Riwayat berikutnya belum dapat dimuat.");
    } finally {
      setLoadingMore(false);
    }
  }

  return (
    <section
      className={cn("rounded-lg border border-border bg-card", className)}
    >
      <header className="flex items-center gap-2 border-b border-border px-4 py-3">
        <History className="size-4 text-muted-foreground" aria-hidden="true" />
        <h2 className="font-heading text-base font-semibold">{title}</h2>
      </header>

      {loading ? (
        <HistorySkeleton />
      ) : rows.length === 0 ? (
        <p className="px-4 py-6 text-sm text-muted-foreground">
          {error ?? "Belum ada riwayat perubahan."}
        </p>
      ) : (
        <ol className="divide-y divide-border/70">
          {rows.map((row) => {
            const fields = auditDiffFields(row);
            const visible = fields.slice(0, 4);
            const rest = fields.length - visible.length;

            return (
              <li key={row.id} className="px-4 py-3">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <AuditActionBadge action={row.action} />
                  <span className="text-sm font-medium text-foreground">
                    {row.actor_name ?? "Sistem"}
                  </span>
                  <span
                    className="text-xs text-muted-foreground"
                    title={formatAuditTime(row.occurred_at)}
                    suppressHydrationWarning
                  >
                    {formatRelative(row.occurred_at)}
                  </span>
                </div>

                <div className="mt-1.5 flex flex-wrap items-center gap-1">
                  {visible.map((field) => (
                    <span
                      key={field}
                      className="inline-flex max-w-40 items-center truncate rounded border border-border bg-muted/60 px-1.5 py-0.5 text-[11px] text-muted-foreground"
                    >
                      {auditFieldLabel(field)}
                    </span>
                  ))}
                  {rest > 0 ? (
                    <span className="text-[11px] font-medium text-muted-foreground">
                      +{rest}
                    </span>
                  ) : null}
                  {fields.length === 0 ? (
                    <span className="text-xs text-muted-foreground">
                      {auditActionLabel(row.action)}
                    </span>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ol>
      )}

      {error && rows.length > 0 ? (
        <p className="px-4 pb-2 text-xs text-destructive" role="alert">
          {error}
        </p>
      ) : null}

      {hasMore ? (
        <div className="border-t border-border px-4 py-3">
          <Button
            type="button"
            variant="outline"
            className="h-11 w-full md:h-9"
            disabled={loadingMore}
            onClick={() => void loadMore()}
          >
            {loadingMore ? "Memuat…" : "Muat lebih banyak"}
          </Button>
        </div>
      ) : null}

      {error && rows.length === 0 ? (
        <div className="border-t border-border px-4 py-3">
          <Button
            type="button"
            variant="outline"
            className="h-11 md:h-9"
            onClick={loadFirst}
          >
            Coba lagi
          </Button>
        </div>
      ) : null}
    </section>
  );
}
