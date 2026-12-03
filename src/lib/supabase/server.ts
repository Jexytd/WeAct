import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import {
  supabasePublishableKey,
  supabaseUrl,
} from "@/lib/env";
import type { Database } from "@/lib/database.types";

export async function createClient() {
  const cookieStore = await cookies();

  return createServerClient<Database>(
    supabaseUrl,
    supabasePublishableKey,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) => {
              cookieStore.set(name, value, options);
            });
          } catch {
            // Server Components cannot set cookies. proxy.ts refreshes sessions.
          }
        },
      },
    },
  );
}
