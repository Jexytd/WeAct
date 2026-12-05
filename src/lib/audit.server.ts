import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import type { AuditFilters, AuditLogRow } from "@/lib/audit";

type Client = SupabaseClient<Database>;

export const AUDIT_PAGE_SIZE = 50;
export const AUDIT_EXPORT_LIMIT = 10_000;

function sinceIso(filters: AuditFilters) {
  if (filters.days === "all") return null;
  return new Date(Date.now() - filters.days * 86_400_000).toISOString();
}

export async function fetchAuditRows(
  supabase: Client,
  filters: AuditFilters,
  options: { cursor?: number | null; limit?: number } = {},
): Promise<{ rows: AuditLogRow[]; hasMore: boolean }> {
  const limit = options.limit ?? AUDIT_PAGE_SIZE;
  const cursor = options.cursor ?? filters.cursor;
  const since = sinceIso(filters);

  let query = supabase
    .from("audit_logs")
    .select("*")
    .order("id", { ascending: false })
    .limit(limit + 1);

  if (since) query = query.gte("occurred_at", since);
  if (filters.actor) query = query.eq("actor_id", filters.actor);
  if (filters.actions.length > 0) query = query.in("action", filters.actions);
  if (filters.entities.length > 0) {
    query = query.in("entity_type", filters.entities);
  }
  if (filters.unit) query = query.eq("unit_id", filters.unit);
  if (filters.entityId) {
    query = query.ilike("entity_id", `%${filters.entityId}%`);
  }
  if (cursor) query = query.lt("id", cursor);

  const { data, error } = await query;

  if (error) {
    throw new Error(`fetchAuditRows: ${error.message}`);
  }

  const rows = (data ?? []) as AuditLogRow[];

  return {
    rows: rows.slice(0, limit),
    hasMore: rows.length > limit,
  };
}

export async function fetchAuditExportRows(
  supabase: Client,
  filters: AuditFilters,
  max = AUDIT_EXPORT_LIMIT,
): Promise<AuditLogRow[]> {
  const since = sinceIso(filters);
  const rows: AuditLogRow[] = [];
  let cursor: number | null = null;

  while (rows.length < max) {
    const pageSize = Math.min(1000, max - rows.length);

    let query = supabase
      .from("audit_logs")
      .select("*")
      .order("id", { ascending: false })
      .limit(pageSize);

    if (since) query = query.gte("occurred_at", since);
    if (filters.actor) query = query.eq("actor_id", filters.actor);
    if (filters.actions.length > 0) query = query.in("action", filters.actions);
    if (filters.entities.length > 0) {
      query = query.in("entity_type", filters.entities);
    }
    if (filters.unit) query = query.eq("unit_id", filters.unit);
    if (filters.entityId) {
      query = query.ilike("entity_id", `%${filters.entityId}%`);
    }
    if (cursor) query = query.lt("id", cursor);

    const { data, error } = await query;

    if (error) {
      throw new Error(`fetchAuditExportRows: ${error.message}`);
    }

    const page = (data ?? []) as AuditLogRow[];
    rows.push(...page);

    if (page.length < pageSize) break;

    cursor = page[page.length - 1]?.id ?? null;
    if (!cursor) break;
  }

  return rows.slice(0, max);
}
