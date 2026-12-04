import { requireProfile } from "@/lib/auth";
import { fetchNotificationBootstrap } from "@/lib/notifications.server";
import { createClient } from "@/lib/supabase/server";
import { AppShell } from "@/components/weact/app-shell";

export default async function AuthenticatedLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const profile = await requireProfile();
  const supabase = await createClient();
  const notifications = await fetchNotificationBootstrap(supabase).catch(
    (error: unknown) => {
      console.error(
        "AuthenticatedLayout: notification bootstrap failed",
        error instanceof Error ? error.message : error,
      );
      return { items: [], unreadCount: 0 };
    },
  );

  return (
    <AppShell
      profile={{
        id: profile.id,
        full_name: profile.full_name,
        email: profile.email,
        role: profile.role,
      }}
      notifications={notifications}
    >
      {children}
    </AppShell>
  );
}
