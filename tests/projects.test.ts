import assert from "node:assert/strict";
import test from "node:test";
import {
  BOARD_MOVE_NETWORK_ERROR,
  MOVE_TASK_ERROR_TITLE,
  commitBoardMove,
  getTaskTiming,
  kanbanColumns,
  kanbanFiltersFromParams,
  midpointPosition,
  normalizeBoardPositions,
  placeTaskOnBoard,
  projectBoardHref,
  projectProgress,
  projectTaskHref,
  safeProjectReturnPath,
  sortBoardTasks,
  type ProjectBoardTask,
} from "../src/lib/projects.ts";

function boardTask(
  id: string,
  status: ProjectBoardTask["status"],
  boardPosition: number,
  createdAt = "2026-12-01T00:00:00.000Z",
): ProjectBoardTask {
  return {
    id,
    title: id,
    description: null,
    status,
    priority: "normal",
    progress: null,
    start_date: "2026-12-01",
    due_date: "2026-12-31",
    assignee_id: null,
    assignee_name: null,
    milestone_id: null,
    milestone_title: null,
    board_position: boardPosition,
    created_at: createdAt,
    comment_count: 0,
    attachment_count: 0,
  };
}

test("projectProgress: tugas dibatalkan tidak dihitung", () => {
  const progress = projectProgress([
    { status: "done" },
    { status: "cancelled" },
    { status: "todo" },
  ]);

  assert.equal(progress.total, 3);
  assert.equal(progress.cancelled, 1);
  assert.equal(progress.done, 1);
  assert.equal(progress.active, 2);
  assert.equal(progress.percent, 50);
  assert.equal(progress.label, "1/2 tugas");
});

test("projectProgress: semua dibatalkan berarti belum ada tugas", () => {
  const progress = projectProgress([
    { status: "cancelled" },
    { status: "cancelled" },
  ]);

  assert.equal(progress.active, 0);
  assert.equal(progress.percent, 0);
  assert.equal(progress.label, "Belum ada tugas");
});

test("getTaskTiming: selesai dan dibatalkan tidak pernah terlambat", () => {
  const done = getTaskTiming("2020-01-01", "done");
  const cancelled = getTaskTiming("2020-01-01", "cancelled");

  assert.equal(done.overdue, false);
  assert.equal(cancelled.overdue, false);
  assert.equal(done.finished, true);
  assert.equal(cancelled.finished, true);
});

test("midpointPosition: sisip tengah, awal, dan akhir", () => {
  assert.equal(midpointPosition(10, 20), 15);
  assert.equal(midpointPosition(null, 20), 19);
  assert.equal(midpointPosition(10, null), 11);
  assert.equal(midpointPosition(null, null), 0);
});

test("placeTaskOnBoard: menyisip di antara dua kartu memakai titik tengah", () => {
  const tasks = [
    boardTask("a", "todo", 1024, "2026-12-01T00:00:00.000Z"),
    boardTask("b", "todo", 2048, "2026-12-02T00:00:00.000Z"),
    boardTask("c", "done", 1024, "2026-12-03T00:00:00.000Z"),
  ];

  const placement = placeTaskOnBoard(tasks, "c", "todo", 1);

  assert.ok(placement);
  assert.equal(placement.position, 1536);
  const moved = placement.tasks.find((task) => task.id === "c");
  assert.equal(moved?.status, "todo");
  assert.equal(moved?.board_position, 1536);
});

test("placeTaskOnBoard: pindah ke awal kolom", () => {
  const tasks = [
    boardTask("a", "todo", 1024),
    boardTask("b", "todo", 2048),
    boardTask("c", "todo", 3072),
  ];

  const placement = placeTaskOnBoard(tasks, "c", "todo", 0);

  assert.ok(placement);
  assert.equal(placement.position, 1023);
  const order = sortBoardTasks(placement.tasks).map((task) => task.id);
  assert.deepEqual(order, ["c", "a", "b"]);
});

test("normalizeBoardPositions: posisi kembar dinomori ulang per kolom", () => {
  const tasks = [
    boardTask("a", "todo", 5, "2026-12-01T00:00:00.000Z"),
    boardTask("b", "todo", 5, "2026-12-02T00:00:00.000Z"),
    boardTask("c", "done", 5),
  ];

  const normalized = normalizeBoardPositions(tasks);
  const todo = sortBoardTasks(
    normalized.filter((task) => task.status === "todo"),
  );

  assert.equal(todo[0].board_position, 1024);
  assert.equal(todo[1].board_position, 2048);
  const done = normalized.find((task) => task.id === "c");
  assert.equal(done?.board_position, 1024);
});

test("kanbanColumns: kolom batal hanya saat toggle aktif", () => {
  assert.deepEqual(
    kanbanColumns(false).map((column) => column.status),
    ["todo", "in_progress", "done"],
  );
  assert.deepEqual(
    kanbanColumns(true).map((column) => column.status),
    ["todo", "in_progress", "done", "cancelled"],
  );
});

test("commitBoardMove: menerapkan optimistic lalu menyimpan posisi midpoint", async () => {
  const tasks = [
    boardTask("a", "todo", 1024, "2026-12-01T00:00:00.000Z"),
    boardTask("b", "todo", 2048, "2026-12-02T00:00:00.000Z"),
    boardTask("c", "done", 1024, "2026-12-03T00:00:00.000Z"),
  ];
  const optimistic: ProjectBoardTask[][] = [];
  let persisted: { id: string; status: string; position: number } | null = null;

  const outcome = await commitBoardMove(
    tasks,
    "c",
    "todo",
    1,
    async (taskId, status, position) => {
      persisted = { id: taskId, status, position };
      return { ok: true };
    },
    (next) => optimistic.push(next),
  );

  assert.equal(outcome.ok, true);
  assert.deepEqual(persisted, { id: "c", status: "todo", position: 1536 });
  assert.equal(optimistic.length, 1);
  assert.equal(
    optimistic[0].find((task) => task.id === "c")?.status,
    "todo",
  );
  if (outcome.ok) assert.equal(outcome.position, 1536);
});

test("commitBoardMove: kegagalan server mengembalikan snapshot dan pesan", async () => {
  const tasks = [
    boardTask("a", "todo", 1024),
    boardTask("b", "in_progress", 2048),
    boardTask("c", "done", 3072),
  ];
  const snapshot = structuredClone(tasks);

  const outcome = await commitBoardMove(
    tasks,
    "c",
    "todo",
    0,
    async () => ({ ok: false, error: "Server menolak perpindahan." }),
  );

  assert.equal(outcome.ok, false);
  if (outcome.ok) return;
  assert.equal(outcome.error, "Server menolak perpindahan.");
  assert.equal(outcome.tasks, tasks);
  assert.deepEqual(outcome.tasks, snapshot);
});

test("commitBoardMove: jaringan terputus tidak menyentuh database dan memulihkan kartu", async () => {
  const tasks = [
    boardTask("a", "todo", 1024),
    boardTask("b", "todo", 2048),
    boardTask("c", "todo", 3072),
  ];
  const snapshot = structuredClone(tasks);
  const database = structuredClone(tasks);
  const optimistic: ProjectBoardTask[][] = [];

  const outcome = await commitBoardMove(
    tasks,
    "c",
    "in_progress",
    0,
    async () => {
      // Offline: request tidak pernah sampai ke server, jadi database tetap.
      throw new Error("Failed to fetch");
    },
    (next) => optimistic.push(next),
  );

  assert.equal(outcome.ok, false);
  if (outcome.ok) return;
  assert.equal(outcome.error, BOARD_MOVE_NETWORK_ERROR);
  assert.equal(outcome.tasks, tasks);
  assert.deepEqual(outcome.tasks, snapshot);
  assert.deepEqual(database, snapshot);
  assert.equal(optimistic.length, 1);
  assert.equal(MOVE_TASK_ERROR_TITLE, "Gagal memindahkan tugas");
});

test("projectBoardHref: mempertahankan tab dan filter Kanban", () => {
  const href = projectBoardHref("p1", "kanban", {
    assignee: "u1",
    priority: "high",
    milestone: "m1",
    mine: true,
  });
  const url = new URL(href, "http://localhost");

  assert.equal(url.pathname, "/projects/p1");
  assert.equal(url.searchParams.get("tab"), "kanban");
  assert.equal(url.searchParams.get("assignee"), "u1");
  assert.equal(url.searchParams.get("priority"), "high");
  assert.equal(url.searchParams.get("milestone"), "m1");
  assert.equal(url.searchParams.get("mine"), "1");
  assert.equal(projectBoardHref("p1", "summary"), "/projects/p1");
});

test("projectTaskHref: from hanya diterima untuk proyek yang sama", () => {
  const from = projectBoardHref("p1", "kanban", {
    assignee: "all",
    priority: "all",
    milestone: "all",
    mine: false,
  });
  const href = projectTaskHref("t1", from);
  const url = new URL(href, "http://localhost");

  assert.equal(url.pathname, "/tugas/t1");
  assert.equal(
    safeProjectReturnPath(url.searchParams.get("from"), "p1"),
    from,
  );
  assert.equal(safeProjectReturnPath(from, "p2"), null);
  assert.equal(safeProjectReturnPath("https://evil.test/projects/p1", "p1"), null);
  assert.equal(safeProjectReturnPath("/projects/p1/../p2", "p1"), null);
  assert.equal(safeProjectReturnPath(null, "p1"), null);
  assert.equal(safeProjectReturnPath(from, null), null);
});

test("kanbanFiltersFromParams: hanya menerima nilai yang valid", () => {
  const params = new URLSearchParams({
    assignee: "u1",
    priority: "urgent",
    milestone: "none",
    mine: "1",
  });

  assert.deepEqual(kanbanFiltersFromParams(params, ["u1"], ["m1"]), {
    assignee: "u1",
    priority: "urgent",
    milestone: "none",
    mine: true,
  });
  assert.deepEqual(
    kanbanFiltersFromParams(
      new URLSearchParams({
        assignee: "outsider",
        priority: "extreme",
        milestone: "other",
      }),
      ["u1"],
      ["m1"],
    ),
    { assignee: "all", priority: "all", milestone: "all", mine: false },
  );
});
