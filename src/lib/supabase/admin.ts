import "server-only";

import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { supabaseUrl } from "@/lib/env";
import { getServiceRoleKey } from "@/lib/env.server";
import type { Database } from "@/lib/database.types";

/**
 * Service-role client. Never import this from a Client Component.
 * Used only for first-run bootstrap and admin account creation.
 */
export function createAdminClient(headers?: Record<string, string>) {
  return createSupabaseClient<Database>(
    supabaseUrl,
    getServiceRoleKey(),
    {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
      ...(headers ? { global: { headers } } : {}),
    },
  );
}
