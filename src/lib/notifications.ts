export const NOTIFICATION_TYPES = [
  "assigned",
  "mention",
  "comment",
  "status_changed",
  "due_soon",
  "due_today",
  "overdue",
  "document_updated",
  "project_added",
  "milestone_due",
  "approval_requested",
  "approval_decided",
  "approval_completed",
  "approval_reminder",
  "disposition_received",
  "disposition_completed",
  "letter_completed",
  "disposition_due",
  "disposition_overdue",
  "drive_access_granted",
  "drive_access_requested",
  "drive_file_permanently_deleted",
] as const;

export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

export type NotificationReadFilter = "all" | "unread";

export type NotificationPreference = {
  in_app: boolean;
  email: boolean;
};

export type NotificationPreferences = Record<
  NotificationType,
  NotificationPreference
>;

export type NotificationItem = {
  id: string;
  type: NotificationType;
  task_id: string | null;
  comment_id: string | null;
  project_id: string | null;
  milestone_id: string | null;
  approval_request_id: string | null;
  approval_step_id: string | null;
  letter_id: string | null;
  disposition_id: string | null;
  actor_id: string | null;
  title: string;
  body: string;
  read_at: string | null;
  created_at: string;
  actor: { id: string; full_name: string } | null;
};

export const NOTIFICATION_LABELS: Record<NotificationType, string> = {
  assigned: "Penugasan",
  mention: "Sebutan",
  comment: "Komentar",
  status_changed: "Perubahan status",
  due_soon: "Tenggat besok",
  due_today: "Tenggat hari ini",
  overdue: "Lewat tenggat",
  document_updated: "Dokumen diperbarui",
  project_added: "Anggota proyek",
  milestone_due: "Milestone jatuh tempo",
  approval_requested: "Persetujuan diminta",
  approval_decided: "Keputusan persetujuan",
  approval_completed: "Persetujuan selesai",
  approval_reminder: "Pengingat persetujuan",
  disposition_received: "Disposisi masuk",
  disposition_completed: "Disposisi selesai",
  letter_completed: "Surat selesai",
  disposition_due: "Disposisi jatuh tempo",
  disposition_overdue: "Disposisi lewat tenggat",
  drive_access_granted: "Akses Drive diberikan",
  drive_access_requested: "Permintaan akses Drive",
  drive_file_permanently_deleted: "Berkas Drive dihapus permanen",
};

export const NOTIFICATION_DESCRIPTIONS: Record<NotificationType, string> = {
  assigned: "Saat Anda ditugaskan pada sebuah tugas.",
  mention: "Saat nama Anda disebut dalam komentar.",
  comment: "Saat ada komentar baru pada tugas Anda.",
  status_changed: "Saat status tugas Anda berubah.",
  due_soon: "Pengingat sehari sebelum tenggat.",
  due_today: "Pengingat pada hari tenggat.",
  overdue: "Pengingat setelah tenggat terlewat.",
  document_updated: "Saat dokumen yang tertaut ke tugas Anda diperbarui.",
  project_added: "Saat Anda ditambahkan sebagai anggota proyek.",
  milestone_due: "Pengingat sehari sebelum milestone proyek jatuh tempo.",
  approval_requested: "Saat pengajuan memerlukan persetujuan Anda.",
  approval_decided: "Saat pengajuan yang Anda ikuti diputuskan pada suatu tahap.",
  approval_completed: "Saat pengajuan yang Anda kirim disetujui sepenuhnya.",
  approval_reminder: "Pengingat sekali setelah pengajuan menunggu dua hari kerja.",
  disposition_received: "Saat Anda menerima disposisi surat masuk.",
  disposition_completed: "Saat penerima disposisi Anda menyelesaikan tindak lanjut.",
  letter_completed: "Saat seluruh disposisi sebuah surat selesai.",
  disposition_due: "Pengingat sehari sebelum batas waktu disposisi.",
  disposition_overdue: "Pengingat setelah batas waktu disposisi terlewat.",
  drive_access_granted:
    "Saat seseorang membagikan berkas atau folder Drive kepada Anda.",
  drive_access_requested:
    "Saat seseorang meminta akses ke berkas atau folder Drive Anda.",
  drive_file_permanently_deleted:
    "Saat berkas Drive yang tertaut ke tugas dihapus permanen.",
};

const DEADLINE_TYPES = new Set<NotificationType>([
  "due_soon",
  "due_today",
  "overdue",
]);

export function isDeadlineNotification(type: NotificationType) {
  return DEADLINE_TYPES.has(type);
}

/** "9+" above nine, otherwise the plain count. Zero is hidden by the UI. */
export function notificationBadge(count: number) {
  if (count <= 0) return "";
  return count > 9 ? "9+" : String(count);
}

export type NotificationGroupKey = "today" | "yesterday" | "week" | "older";

export const NOTIFICATION_GROUPS: {
  key: NotificationGroupKey;
  label: string;
}[] = [
  { key: "today", label: "Hari ini" },
  { key: "yesterday", label: "Kemarin" },
  { key: "week", label: "Minggu ini" },
  { key: "older", label: "Lebih lama" },
];

function localDay(value: string | Date) {
  const date = typeof value === "string" ? new Date(value) : value;
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

export function notificationGroup(
  createdAt: string | Date,
  now: Date = new Date(),
): NotificationGroupKey {
  const day = localDay(createdAt);

  if (Number.isNaN(day.getTime())) return "older";

  const today = localDay(now);
  const days = Math.round((today.getTime() - day.getTime()) / 86_400_000);

  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  if (days < 7) return "week";
  return "older";
}

export function groupNotifications(
  items: NotificationItem[],
  now: Date = new Date(),
): { key: NotificationGroupKey; label: string; items: NotificationItem[] }[] {
  const buckets = new Map<NotificationGroupKey, NotificationItem[]>();

  for (const item of items) {
    const key = notificationGroup(item.created_at, now);
    const bucket = buckets.get(key);
    if (bucket) bucket.push(item);
    else buckets.set(key, [item]);
  }

  return NOTIFICATION_GROUPS.filter((group) => buckets.has(group.key)).map(
    (group) => ({ ...group, items: buckets.get(group.key) ?? [] }),
  );
}

export function notificationHref(
  item: Pick<
    NotificationItem,
    | "task_id"
    | "comment_id"
    | "project_id"
    | "milestone_id"
    | "approval_request_id"
    | "letter_id"
    | "type"
  >,
) {
  if (item.approval_request_id) {
    return `/approvals/${item.approval_request_id}`;
  }

  if (item.task_id) {
    const anchor = item.comment_id ? `#komentar-${item.comment_id}` : "";
    return `/tugas/${item.task_id}${anchor}`;
  }

  if (item.letter_id) {
    return `/dispositions/letters/${item.letter_id}`;
  }

  if (item.project_id) {
    return item.milestone_id
      ? `/projects/${item.project_id}?tab=milestone#milestone-${item.milestone_id}`
      : `/projects/${item.project_id}`;
  }

  return "/notifications";
}

/** Inline copy for the section footer above the settings page. */
export const NOTIFICATION_EMAIL_UNAVAILABLE =
  "Pengiriman email belum aktif di lingkungan ini. Pilihan Email tetap disimpan.";
