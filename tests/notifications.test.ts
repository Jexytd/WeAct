import assert from "node:assert/strict";
import test from "node:test";
import {
  NOTIFICATION_DESCRIPTIONS,
  NOTIFICATION_LABELS,
  NOTIFICATION_TYPES,
  groupNotifications,
  isDeadlineNotification,
  notificationBadge,
  notificationGroup,
  notificationHref,
  type NotificationItem,
} from "../src/lib/notifications.ts";

function item(id: string, createdAt: Date): NotificationItem {
  return {
    id,
    type: "assigned",
    task_id: "task-1",
    comment_id: null,
    project_id: null,
    milestone_id: null,
    approval_request_id: null,
    approval_step_id: null,
    letter_id: null,
    disposition_id: null,
    actor_id: null,
    title: "Judul",
    body: "Isi",
    read_at: null,
    created_at: createdAt.toISOString(),
    actor: null,
  };
}

test("notificationBadge: kosong saat nol, 9+ di atas sembilan", () => {
  assert.equal(notificationBadge(0), "");
  assert.equal(notificationBadge(1), "1");
  assert.equal(notificationBadge(9), "9");
  assert.equal(notificationBadge(10), "9+");
});

test("notificationGroup: hari ini, kemarin, minggu ini, lebih lama", () => {
  const now = new Date(2026, 11, 4, 12);
  const at = (day: number) => new Date(2026, 11, day, 12);

  assert.equal(notificationGroup(at(4), now), "today");
  assert.equal(notificationGroup(at(3), now), "yesterday");
  assert.equal(notificationGroup(at(1), now), "week");
  assert.equal(
    notificationGroup(new Date(2026, 10, 20, 12), now),
    "older",
  );
});

test("groupNotifications: hanya grup berisi dan urut", () => {
  const now = new Date(2026, 11, 4, 12);
  const groups = groupNotifications(
    [
      item("a", new Date(2026, 11, 4, 8)),
      item("b", new Date(2026, 11, 2, 8)),
      item("c", new Date(2026, 10, 20, 8)),
    ],
    now,
  );

  assert.deepEqual(
    groups.map((group) => group.key),
    ["today", "week", "older"],
  );
  assert.deepEqual(
    groups.map((group) => group.items.map((entry) => entry.id)),
    [["a"], ["b"], ["c"]],
  );
});

test("notificationHref: membuka tugas, komentar, proyek, persetujuan, dan surat", () => {
  const base = {
    task_id: null,
    comment_id: null,
    project_id: null,
    milestone_id: null,
    approval_request_id: null,
    letter_id: null,
    type: "assigned" as const,
  };

  assert.equal(
    notificationHref({ ...base, task_id: "task-1" }),
    "/tugas/task-1",
  );
  assert.equal(
    notificationHref({ ...base, task_id: "task-1", comment_id: "comment-9" }),
    "/tugas/task-1#komentar-comment-9",
  );
  assert.equal(
    notificationHref({ ...base, project_id: "project-2" }),
    "/projects/project-2",
  );
  assert.equal(
    notificationHref({
      ...base,
      project_id: "project-2",
      milestone_id: "milestone-3",
    }),
    "/projects/project-2?tab=milestone#milestone-milestone-3",
  );
  assert.equal(
    notificationHref({ ...base, approval_request_id: "approval-5" }),
    "/approvals/approval-5",
  );
  assert.equal(
    notificationHref({ ...base, letter_id: "letter-4" }),
    "/dispositions/letters/letter-4",
  );
  assert.equal(notificationHref(base), "/notifications");
});

test("isDeadlineNotification: hanya jenis tenggat", () => {
  assert.equal(isDeadlineNotification("due_soon"), true);
  assert.equal(isDeadlineNotification("due_today"), true);
  assert.equal(isDeadlineNotification("overdue"), true);
  assert.equal(isDeadlineNotification("assigned"), false);
  assert.equal(isDeadlineNotification("comment"), false);
});

test("label dan deskripsi tersedia untuk semua jenis", () => {
  assert.equal(NOTIFICATION_TYPES.length, 22);
  assert.ok(NOTIFICATION_TYPES.includes("drive_access_granted"));
  assert.ok(NOTIFICATION_TYPES.includes("drive_access_requested"));
  assert.ok(NOTIFICATION_TYPES.includes("drive_file_permanently_deleted"));

  for (const type of NOTIFICATION_TYPES) {
    assert.ok(NOTIFICATION_LABELS[type].length > 0);
    assert.ok(NOTIFICATION_DESCRIPTIONS[type].length > 0);
  }
});
