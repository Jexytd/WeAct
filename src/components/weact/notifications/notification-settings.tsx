"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { updateNotificationPreference } from "@/app/(_authenticated)/notifications/actions";
import {
  NOTIFICATION_DESCRIPTIONS,
  NOTIFICATION_LABELS,
  NOTIFICATION_TYPES,
  NOTIFICATION_EMAIL_UNAVAILABLE,
  type NotificationPreferences,
  type NotificationType,
} from "@/lib/notifications";

type Channel = "in_app" | "email";

export function NotificationSettings({
  initialPreferences,
  emailAvailable,
}: {
  initialPreferences: NotificationPreferences;
  emailAvailable: boolean;
}) {
  const [preferences, setPreferences] = useState(initialPreferences);
  const [pending, setPending] = useState<string[]>([]);

  async function handleChange(
    type: NotificationType,
    channel: Channel,
    value: boolean,
  ) {
    const key = `${type}:${channel}`;
    if (pending.includes(key)) return;

    const previous = preferences[type][channel];
    setPreferences((current) => ({
      ...current,
      [type]: { ...current[type], [channel]: value },
    }));
    setPending((current) => [...current, key]);

    const result = await updateNotificationPreference({ type, channel, value });

    setPending((current) => current.filter((entry) => entry !== key));

    if (!result.ok) {
      setPreferences((current) => ({
        ...current,
        [type]: { ...current[type], [channel]: previous },
      }));
      toast.error(result.error);
      return;
    }

    toast.success("Pengaturan disimpan");
  }

  return (
    <section aria-labelledby="pengaturan-notifikasi">
      <h2
        id="pengaturan-notifikasi"
        className="text-base font-semibold text-foreground"
      >
        Pengaturan notifikasi
      </h2>
      <p className="mt-1 text-[13px] text-muted-foreground">
        Pilih jenis notifikasi yang ingin Anda terima di aplikasi atau melalui
        email.
      </p>

      <div className="mt-4 overflow-hidden rounded-lg border border-border bg-card">
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead className="h-11 px-4 text-xs text-muted-foreground">
                Jenis notifikasi
              </TableHead>
              <TableHead className="h-11 w-24 px-2 text-center text-xs text-muted-foreground">
                Aplikasi
              </TableHead>
              <TableHead className="h-11 w-24 px-2 text-center text-xs text-muted-foreground">
                Email
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {NOTIFICATION_TYPES.map((type) => {
              const label = NOTIFICATION_LABELS[type];
              const appKey = `${type}:in_app`;
              const emailKey = `${type}:email`;

              return (
                <TableRow key={type} className="hover:bg-transparent">
                  <TableCell className="px-4 py-3 whitespace-normal">
                    <span className="block text-sm font-medium text-foreground">
                      {label}
                    </span>
                    <span className="mt-0.5 block text-xs text-muted-foreground">
                      {NOTIFICATION_DESCRIPTIONS[type]}
                    </span>
                  </TableCell>
                  <TableCell className="px-2 py-3 text-center">
                    <Switch
                      checked={preferences[type].in_app}
                      onCheckedChange={(value) =>
                        void handleChange(type, "in_app", value)
                      }
                      disabled={pending.includes(appKey)}
                      aria-label={`${label} melalui aplikasi`}
                    />
                  </TableCell>
                  <TableCell className="px-2 py-3 text-center">
                    <Switch
                      checked={preferences[type].email}
                      onCheckedChange={(value) =>
                        void handleChange(type, "email", value)
                      }
                      disabled={pending.includes(emailKey)}
                      aria-label={`${label} melalui email`}
                    />
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>

      {!emailAvailable ? (
        <p className="mt-3 text-xs text-muted-foreground">
          {NOTIFICATION_EMAIL_UNAVAILABLE}
        </p>
      ) : null}
    </section>
  );
}
