import type { Metadata } from "next";
import { requireProfile } from "@/lib/auth";
import { fetchNotificationPreferences } from "@/lib/notifications.server";
import { createClient } from "@/lib/supabase/server";
import { NotificationSettings } from "@/components/weact/notifications/notification-settings";

export const metadata: Metadata = {
  title: "Pengaturan",
};

export default async function SettingsRoute() {
  await requireProfile();
  const supabase = await createClient();
  const preferences = await fetchNotificationPreferences(supabase);

  return (
    <div className="space-y-6">
      <header className="rule-double pb-4">
        <h1 className="text-2xl font-semibold text-foreground">Pengaturan</h1>
      </header>

      <NotificationSettings
        initialPreferences={preferences}
        emailAvailable={false}
      />
    </div>
  );
}
