import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, ListChecks, Users } from "lucide-react";
import { requireProfile } from "@/lib/auth";
import { fetchNotificationPreferences } from "@/lib/notifications.server";
import { canManageUsers } from "@/lib/roles";
import { createClient } from "@/lib/supabase/server";
import { NotificationSettings } from "@/components/weact/notifications/notification-settings";

export const metadata: Metadata = {
  title: "Pengaturan",
};

const ADMIN_LINKS = [
  {
    href: "/admin/letter-registrars",
    title: "Registrar surat",
    description:
      "Tentukan pegawai yang boleh mencatat surat masuk untuk setiap unit.",
    icon: Users,
  },
  {
    href: "/admin/disposition-instructions",
    title: "Instruksi disposisi",
    description:
      "Kelola daftar arahan yang dapat dipilih pemberi disposisi.",
    icon: ListChecks,
  },
];

export default async function SettingsRoute() {
  const profile = await requireProfile();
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

      {canManageUsers(profile.role) ? (
        <section aria-labelledby="pengaturan-surat">
          <h2
            id="pengaturan-surat"
            className="text-base font-semibold text-foreground"
          >
            Pengaturan surat
          </h2>
          <p className="mt-1 text-[13px] text-muted-foreground">
            Pengaturan ini hanya tersedia untuk Kepala Kantor.
          </p>

          <div className="mt-4 grid gap-3 md:grid-cols-2">
            {ADMIN_LINKS.map((item) => {
              const Icon = item.icon;

              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className="group flex items-start gap-3 rounded-lg border border-border bg-card p-4 transition-colors hover:border-primary/40 hover:bg-muted/30 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                >
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground group-hover:text-foreground">
                    <Icon className="size-4" aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium text-foreground">
                      {item.title}
                    </span>
                    <span className="mt-0.5 block text-xs leading-relaxed text-muted-foreground">
                      {item.description}
                    </span>
                  </span>
                  <ArrowRight
                    className="mt-0.5 size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5"
                    aria-hidden="true"
                  />
                </Link>
              );
            })}
          </div>
        </section>
      ) : null}
    </div>
  );
}
