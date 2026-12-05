import { cookies, headers } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import {
  supabasePublishableKey,
  supabaseUrl,
} from "@/lib/env";
import type { Database } from "@/lib/database.types";

export async function createClient() {
  const cookieStore = await cookies();
  const requestHeaders = await headers();
  const forwarded: Record<string, string> = {};
  const forwardedFor = requestHeaders.get("x-forwarded-for");
  const userAgent = requestHeaders.get("user-agent");

  if (forwardedFor) forwarded["x-forwarded-for"] = forwardedFor;
  if (userAgent) forwarded["user-agent"] = userAgent;

  return createServerClient<Database>(
    supabaseUrl,
    supabasePublishableKey,
    {
      global: { headers: forwarded },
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
