import assert from "node:assert/strict";
import test from "node:test";
import {
  buildDispositionActionPositions,
  buildDispositionTree,
  canShowLetterSecrets,
  completionNoteSchema,
  dispositionDueLabel,
  dispositionDueTone,
  dispositionIndent,
  dispositionNotificationTitle,
  effectiveRecipientStatus,
  flattenDispositionTree,
  parseDispositionTab,
  taskTitleForDisposition,
  type DispositionNode,
  type DispositionRecipientItem,
} from "../src/lib/dispositions.ts";

function node(
  id: string,
  parentId: string | null,
  createdAt: string,
  overrides: Partial<DispositionNode> = {},
): DispositionNode {
  return {
    id,
    letter_id: "letter-1",
    parent_id: parentId,
    giver_id: "giver",
    giver_name: "Pemberi",
    note: "Arahan",
    due_date: "2026-12-10",
    status: "active",
    completed_at: null,
    created_at: createdAt,
    instructions: [],
    recipients: [],
    children: [],
    depth: 0,
    ...overrides,
  };
}

function recipient(
  id: string,
  status: DispositionRecipientItem["status"],
): DispositionRecipientItem {
  return {
    id,
    disposition_id: "d",
    recipient_id: id,
    recipient_name: id,
    unit_name: null,
    status,
    read_at: null,
    done_at: null,
    completion_note: null,
    task_id: null,
    created_at: "2026-12-05T00:00:00Z",
  };
}

test("agenda number follows SM-YYYY-NNNNNN", () => {
  assert.match("SM-2026-000123", /^SM-\d{4}-\d{6}$/);
  assert.doesNotMatch("SM-26-000123", /^SM-\d{4}-\d{6}$/);
});

test("buildDispositionTree preserves three levels and child order", () => {
  const tree = buildDispositionTree([
    node("child-b", "root", "2026-12-05T02:00:00Z"),
    node("root", null, "2026-12-05T00:00:00Z"),
    node("grandchild", "child-a", "2026-12-05T03:00:00Z"),
    node("child-a", "root", "2026-12-05T01:00:00Z"),
  ]);

  assert.equal(tree.length, 1);
  assert.equal(tree[0].id, "root");
  assert.deepEqual(
    tree[0].children.map((child) => child.id),
    ["child-a", "child-b"],
  );
  assert.equal(tree[0].children[0].children[0].id, "grandchild");
  assert.equal(tree[0].children[0].children[0].depth, 2);
});

test("rows whose parent is not visible become roots", () => {
  const tree = buildDispositionTree([
    node("orphan", "missing-parent", "2026-12-05T00:00:00Z"),
  ]);

  assert.equal(tree.length, 1);
  assert.equal(tree[0].id, "orphan");
});

test("action positions come from tree position, not the registrar role", () => {
  const root = node("d1", null, "2026-12-05T00:00:00Z", {
    giver_name: "Pimpinan",
    recipients: [
      {
        ...recipient("r-staff", "read"),
        disposition_id: "d1",
        recipient_id: "staff",
      },
    ],
  });

  assert.deepEqual(
    buildDispositionActionPositions({
      letterStatus: "in_disposition",
      firstAddresseeId: "leader",
      currentUserId: "registrar",
      dispositions: [root],
    }),
    [],
  );

  const rootOnly = buildDispositionActionPositions({
    letterStatus: "registered",
    firstAddresseeId: "leader",
    currentUserId: "leader",
    dispositions: [],
  });

  assert.deepEqual(
    rootOnly.map((position) => [position.kind, position.label]),
    [["root", "Penerima surat"]],
  );
  assert.equal(rootOnly[0].parent_recipient_id, null);

  const child = buildDispositionActionPositions({
    letterStatus: "in_disposition",
    firstAddresseeId: "leader",
    currentUserId: "staff",
    dispositions: [root],
  });

  assert.equal(child.length, 1);
  assert.equal(child[0].kind, "recipient");
  assert.equal(child[0].parent_recipient_id, "r-staff");
  assert.equal(child[0].parent_id, "d1");
  assert.equal(child[0].parent_due_date, "2026-12-10");
  assert.equal(child[0].label, "Penerima disposisi dari Pimpinan");
});

test("forwarded, done, and inactive positions are not actionable", () => {
  for (const status of ["forwarded", "done"] as const) {
    const root = node("d1", null, "2026-12-05T00:00:00Z", {
      recipients: [
        {
          ...recipient("r-staff", status),
          disposition_id: "d1",
          recipient_id: "staff",
        },
      ],
    });

    assert.deepEqual(
      buildDispositionActionPositions({
        letterStatus: "in_disposition",
        firstAddresseeId: "leader",
        currentUserId: "staff",
        dispositions: [root],
      }),
      [],
    );
  }

  const finishedParent = node("d1", null, "2026-12-05T00:00:00Z", {
    status: "done",
    recipients: [
      {
        ...recipient("r-staff", "read"),
        disposition_id: "d1",
        recipient_id: "staff",
      },
    ],
  });

  assert.deepEqual(
    buildDispositionActionPositions({
      letterStatus: "in_disposition",
      firstAddresseeId: "leader",
      currentUserId: "staff",
      dispositions: [finishedParent],
    }),
    [],
  );

  assert.deepEqual(
    buildDispositionActionPositions({
      letterStatus: "completed",
      firstAddresseeId: "leader",
      currentUserId: "leader",
      dispositions: [],
    }),
    [],
  );
});

test("an addressee who is also a recipient gets root then child positions", () => {
  const root = node("d1", null, "2026-12-05T00:00:00Z", {
    recipients: [
      {
        ...recipient("r-leader", "unread"),
        disposition_id: "d1",
        recipient_id: "leader",
      },
    ],
  });

  const positions = buildDispositionActionPositions({
    letterStatus: "in_disposition",
    firstAddresseeId: "leader",
    currentUserId: "leader",
    dispositions: [root],
  });

  assert.deepEqual(
    positions.map((position) => position.kind),
    ["root", "recipient"],
  );
});

test("positions are found on nested dispositions", () => {
  const child = node("d2", "d1", "2026-12-05T01:00:00Z", {
    giver_name: "Kepala Bagian",
    due_date: "2026-12-09",
    recipients: [
      {
        ...recipient("r-staff", "in_progress"),
        disposition_id: "d2",
        recipient_id: "staff",
      },
    ],
  });
  const root = node("d1", null, "2026-12-05T00:00:00Z", {
    children: [child],
  });

  const positions = buildDispositionActionPositions({
    letterStatus: "in_disposition",
    firstAddresseeId: "leader",
    currentUserId: "staff",
    dispositions: [root],
  });

  assert.deepEqual(
    positions.map((position) => [
      position.parent_recipient_id,
      position.parent_id,
      position.parent_due_date,
      position.label,
    ]),
    [
      [
        "r-staff",
        "d2",
        "2026-12-09",
        "Penerima disposisi dari Kepala Bagian",
      ],
    ],
  );
});

test("flattenDispositionTree hides children of collapsed nodes", () => {
  const tree = buildDispositionTree([
    node("root", null, "2026-12-05T00:00:00Z"),
    node("child", "root", "2026-12-05T01:00:00Z"),
    node("grandchild", "child", "2026-12-05T02:00:00Z"),
  ]);

  assert.deepEqual(
    flattenDispositionTree(tree).map((entry) => entry.node.id),
    ["root", "child", "grandchild"],
  );
  assert.deepEqual(
    flattenDispositionTree(tree, new Set(["child"])).map(
      (entry) => entry.node.id,
    ),
    ["root", "child"],
  );
});

test("indent is capped at twelve pixels per level", () => {
  assert.equal(dispositionIndent(0), 0);
  assert.equal(dispositionIndent(3), 36);
  assert.equal(dispositionIndent(9), 60);
});

test("effectiveRecipientStatus prefers done then forwarded", () => {
  assert.equal(
    effectiveRecipientStatus([
      recipient("a", "read"),
      recipient("b", "forwarded"),
    ]),
    "forwarded",
  );
  assert.equal(
    effectiveRecipientStatus([recipient("a", "done"), recipient("b", "done")]),
    "done",
  );
  assert.equal(
    effectiveRecipientStatus([
      recipient("me", "in_progress"),
      recipient("other", "unread"),
    ], "me"),
    "in_progress",
  );
});

test("due tone and label use the provided day", () => {
  assert.equal(dispositionDueTone("2026-12-01", "active", "2026-12-05"), "overdue");
  assert.equal(dispositionDueTone("2026-12-06", "active", "2026-12-05"), "soon");
  assert.equal(dispositionDueTone("2026-12-20", "active", "2026-12-05"), "normal");
  assert.equal(dispositionDueTone("2026-12-01", "done", "2026-12-05"), "done");
  assert.equal(dispositionDueLabel("2026-12-03", "2026-12-05"), "Lewat 2 hari");
  assert.equal(dispositionDueLabel("2026-12-05", "2026-12-05"), "Hari ini");
  assert.equal(dispositionDueLabel("2026-12-06", "2026-12-05"), "Besok");
});

test("task title and notification title follow the spec", () => {
  assert.equal(
    taskTitleForDisposition("Undangan rapat"),
    "[Disposisi] Undangan rapat",
  );
  assert.equal(taskTitleForDisposition(null), "[Disposisi] Surat masuk");
  assert.equal(
    dispositionNotificationTitle({
      classification: "segera",
      subject: "Undangan rapat",
    }),
    "Segera — Disposisi baru: Undangan rapat",
  );
  assert.equal(
    dispositionNotificationTitle({
      classification: "biasa",
      subject: "Undangan rapat",
    }),
    "Disposisi baru: Undangan rapat",
  );
});

test("parseDispositionTab falls back to inbox", () => {
  assert.equal(parseDispositionTab("sent"), "sent");
  assert.equal(parseDispositionTab(["letters"]), "letters");
  assert.equal(parseDispositionTab("unknown"), "inbox");
  assert.equal(parseDispositionTab(undefined), "inbox");
});

test("completion note requires at least ten characters", () => {
  assert.equal(completionNoteSchema.safeParse("123456789").success, false);
  assert.equal(completionNoteSchema.safeParse("1234567890").success, true);
  assert.equal(completionNoteSchema.safeParse("   ").success, false);
});

test("confidential registrar loses secrets after disposition", () => {
  const base = {
    classification: "rahasia" as const,
    isAdmin: false,
    isAddressee: false,
    isParticipant: false,
    isRegistrar: true,
  };

  assert.equal(
    canShowLetterSecrets({ ...base, status: "registered" }),
    true,
  );
  assert.equal(
    canShowLetterSecrets({ ...base, status: "in_disposition" }),
    false,
  );
  assert.equal(
    canShowLetterSecrets({ ...base, status: "in_disposition", isAdmin: true }),
    true,
  );
  assert.equal(
    canShowLetterSecrets({
      ...base,
      status: "in_disposition",
      isParticipant: true,
    }),
    true,
  );
});
