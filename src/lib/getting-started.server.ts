import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import type { GettingStartedCounts } from "@/lib/getting-started";
import {
  canManageOrg,
  canManageUsers,
  isLeader,
  type AppRole,
} from "@/lib/roles";

type Client = SupabaseClient<Database>;

type CountQuery = PromiseLike<{
  count: number | null;
  error: { message: string } | null;
}>;

async function readCount(label: string, query: CountQuery) {
  const { count, error } = await query;

  if (error) {
    console.error(
      `loadGettingStartedCounts: ${label} count failed`,
      error.message,
    );
    return null;
  }

  return count ?? 0;
}

export async function loadGettingStartedCounts(
  supabase: Client,
  role: AppRole,
): Promise<GettingStartedCounts> {
  const needsOrg = canManageOrg(role);
  const needsAdmin = canManageUsers(role);
  const needsWork = isLeader(role);

  const [
    units,
    activeProfiles,
    letterRegistrars,
    approvalFlows,
    projects,
    tasks,
  ] = await Promise.all([
    needsOrg
      ? readCount(
          "units",
          supabase.from("units").select("id", { count: "exact", head: true }),
        )
      : Promise.resolve(null),
    needsAdmin
      ? readCount(
          "profiles",
          supabase
            .from("profiles")
            .select("id", { count: "exact", head: true })
            .eq("is_active", true),
        )
      : Promise.resolve(null),
    needsAdmin
      ? readCount(
          "letter_registrars",
          supabase
            .from("letter_registrars")
            .select("unit_id", { count: "exact", head: true }),
        )
      : Promise.resolve(null),
    needsAdmin
      ? readCount(
          "approval_flows",
          supabase
            .from("approval_flows")
            .select("id", { count: "exact", head: true })
            .eq("is_active", true),
        )
      : Promise.resolve(null),
    needsWork
      ? readCount(
          "projects",
          supabase.from("projects").select("id", { count: "exact", head: true }),
        )
      : Promise.resolve(null),
    needsWork
      ? readCount(
          "tasks",
          supabase.from("tasks").select("id", { count: "exact", head: true }),
        )
      : Promise.resolve(null),
  ]);

  return {
    units,
    activeProfiles,
    letterRegistrars,
    approvalFlows,
    projects,
    tasks,
  };
}
