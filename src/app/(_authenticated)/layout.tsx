import { requireProfile } from "@/lib/auth";
import { fetchPendingApprovalCount } from "@/lib/approvals.server";
import { countDispositionUnread } from "@/lib/dispositions.server";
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
  const [auditorResult, notifications, pendingApprovals, unreadDispositions] =
    await Promise.all([
      supabase.rpc("is_auditor"),
      fetchNotificationBootstrap(supabase).catch((error: unknown) => {
        console.error(
          "AuthenticatedLayout: notification bootstrap failed",
          error instanceof Error ? error.message : error,
        );
        return { items: [], unreadCount: 0 };
      }),
      fetchPendingApprovalCount(supabase, profile.id).catch((error: unknown) => {
        console.error(
          "AuthenticatedLayout: pending approval count failed",
          error instanceof Error ? error.message : error,
        );
        return 0;
      }),
      countDispositionUnread().catch((error: unknown) => {
        console.error(
          "AuthenticatedLayout: disposition badge failed",
          error instanceof Error ? error.message : error,
        );
        return 0;
      }),
    ]);

  const isAuditor = Boolean(auditorResult.data);

  return (
    <AppShell
      profile={{
        id: profile.id,
        full_name: profile.full_name,
        email: profile.email,
        role: profile.role,
      }}
      notifications={notifications}
      pendingApprovals={pendingApprovals}
      unreadDispositions={unreadDispositions}
      isAuditor={isAuditor}
    >
      {children}
    </AppShell>
  );
}
