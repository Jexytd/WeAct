import assert from "node:assert/strict";
import test from "node:test";
import {
  APPROVAL_ACTION_LABELS,
  APPROVAL_ATTACHMENT_BUCKET,
  APPROVAL_FLOW_SUBJECT_LABELS,
  APPROVAL_STATUS_LABELS,
  APPROVAL_STEP_STATUS_LABELS,
  APPROVAL_TAB_LABELS,
  MAX_APPROVAL_ATTACHMENT_SIZE,
  approvalAttachmentPath,
  approvalFlowDraftSchema,
  approvalFlowSubjectLabel,
  approvalRejectSchema,
  approvalRequestDraftSchema,
  approvalReturnSchema,
  approvalStepWaitingDays,
  approvalSubjectHref,
  approvalWorkingDaysBetween,
  flowAppliesToSubject,
  isApprovalAttachmentPath,
  isApprovalStepOverdue,
  parseApprovalTab,
  resolveApprovalAttachmentMime,
  sanitizeApprovalFileName,
} from "../src/lib/approvals.ts";

const REQUEST_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

function step(overrides: Record<string, unknown> = {}) {
  return {
    name: "Persetujuan Atasan Langsung",
    approver_type: "direct_manager",
    specific_user_id: null,
    position_id: null,
    ...overrides,
  };
}

function flow(overrides: Record<string, unknown> = {}) {
  return {
    id: null,
    name: "Alur Uji",
    description: "",
    subject_type: "general",
    unit_id: null,
    steps: [step()],
    ...overrides,
  };
}

test("label status pengajuan dan tahap sesuai istilah Indonesia", () => {
  assert.equal(APPROVAL_STATUS_LABELS.draft, "Draf");
  assert.equal(APPROVAL_STATUS_LABELS.pending, "Menunggu persetujuan");
  assert.equal(APPROVAL_STATUS_LABELS.revision, "Perlu revisi");
  assert.equal(APPROVAL_STATUS_LABELS.approved, "Disetujui");
  assert.equal(APPROVAL_STATUS_LABELS.rejected, "Ditolak");
  assert.equal(APPROVAL_STATUS_LABELS.cancelled, "Dibatalkan");

  assert.equal(APPROVAL_STEP_STATUS_LABELS.waiting, "Menunggu");
  assert.equal(APPROVAL_STEP_STATUS_LABELS.pending, "Menunggu tindakan");
  assert.equal(APPROVAL_STEP_STATUS_LABELS.skipped, "Dilewati");
  assert.equal(APPROVAL_ACTION_LABELS.returned, "Dikembalikan untuk revisi");
  assert.equal(APPROVAL_ACTION_LABELS.resubmitted, "Dikirim ulang");

  assert.equal(APPROVAL_FLOW_SUBJECT_LABELS.general, "Semua subjek");
  assert.equal(APPROVAL_FLOW_SUBJECT_LABELS.document, "Dokumen");
  assert.equal(APPROVAL_TAB_LABELS.action, "Perlu tindakan");
  assert.equal(APPROVAL_TAB_LABELS.unit, "Unit saya");
});

test("parseApprovalTab: tab tidak dikenal kembali ke Perlu tindakan", () => {
  assert.equal(parseApprovalTab(undefined), "action");
  assert.equal(parseApprovalTab("riwayat"), "action");
  assert.equal(parseApprovalTab(["history", "mine"]), "history");
  assert.equal(parseApprovalTab("mine"), "mine");
});

test("flowAppliesToSubject: alur umum berlaku untuk semua, alur khusus tidak", () => {
  assert.equal(flowAppliesToSubject({ subject_type: "general" }, "general"), true);
  assert.equal(flowAppliesToSubject({ subject_type: "general" }, "task"), true);
  assert.equal(flowAppliesToSubject({ subject_type: "task" }, "task"), true);
  assert.equal(flowAppliesToSubject({ subject_type: "task" }, "project"), false);
  assert.equal(flowAppliesToSubject({ subject_type: "task" }, "general"), false);
});

test("approvalFlowSubjectLabel: general dan jenis subjek", () => {
  assert.equal(approvalFlowSubjectLabel("general"), "Semua subjek");
  assert.equal(approvalFlowSubjectLabel("task"), "Tugas");
  assert.equal(approvalFlowSubjectLabel("lainnya"), "lainnya");
});

test("approvalWorkingDaysBetween: akhir pekan dilewati, zona Jakarta", () => {
  assert.equal(
    approvalWorkingDaysBetween(
      "2026-12-04T08:00:00+07:00",
      "2026-12-07T08:00:00+07:00",
    ),
    1,
  );
  assert.equal(
    approvalWorkingDaysBetween(
      "2026-12-03T08:00:00+07:00",
      "2026-12-08T08:00:00+07:00",
    ),
    3,
  );
  assert.equal(
    approvalWorkingDaysBetween(
      "2026-12-05T08:00:00+07:00",
      "2026-12-06T08:00:00+07:00",
    ),
    0,
  );
  assert.equal(
    approvalWorkingDaysBetween(
      "2026-12-07T08:00:00+07:00",
      "2026-12-04T08:00:00+07:00",
    ),
    0,
  );
  assert.equal(approvalWorkingDaysBetween("bukan tanggal"), 0);
});

test("isApprovalStepOverdue: tertunda lebih dari tiga hari kerja", () => {
  assert.equal(isApprovalStepOverdue(null), false);
  assert.equal(
    isApprovalStepOverdue(new Date().toISOString()),
    false,
  );

  const now = new Date();
  const longAgo = new Date(now.getTime() - 10 * 86_400_000);
  assert.equal(approvalStepWaitingDays(longAgo.toISOString()) > 3, true);
  assert.equal(isApprovalStepOverdue(longAgo.toISOString()), true);

  const recent = new Date(now.getTime() - 2 * 86_400_000);
  assert.equal(isApprovalStepOverdue(recent.toISOString()), false);
});

test("approvalSubjectHref: tautan subjek tugas, proyek, dan dokumen", () => {
  assert.equal(approvalSubjectHref("task", "t1"), "/tugas/t1");
  assert.equal(approvalSubjectHref("project", "p1"), "/projects/p1");
  assert.equal(approvalSubjectHref("document", "d1"), "/drive/file/d1");
  assert.equal(approvalSubjectHref("general", null), null);
  assert.equal(approvalSubjectHref("task", null), null);
});

test("approvalRequestDraftSchema: subjek harus konsisten", () => {
  const base = {
    flow_id: REQUEST_ID,
    title: "Pengajuan uji",
    description: "",
    subject_type: "general" as const,
    subject_id: null,
    subject_version_id: null,
  };

  assert.equal(approvalRequestDraftSchema.safeParse(base).success, true);
  assert.equal(
    approvalRequestDraftSchema.safeParse({
      ...base,
      subject_type: "task",
      subject_id: null,
    }).success,
    false,
  );
  assert.equal(
    approvalRequestDraftSchema.safeParse({
      ...base,
      subject_id: REQUEST_ID,
    }).success,
    false,
  );
  assert.equal(
    approvalRequestDraftSchema.safeParse({ ...base, title: "   " }).success,
    false,
  );
  assert.equal(
    approvalRequestDraftSchema.safeParse({
      ...base,
      subject_type: "document",
      subject_id: REQUEST_ID,
      subject_version_id: REQUEST_ID,
    }).success,
    true,
  );
  assert.equal(
    approvalRequestDraftSchema.safeParse({
      ...base,
      subject_type: "task",
      subject_id: REQUEST_ID,
      subject_version_id: REQUEST_ID,
    }).success,
    false,
  );
  assert.equal(
    approvalRequestDraftSchema.safeParse({
      ...base,
      subject_version_id: REQUEST_ID,
    }).success,
    false,
  );
});

test("approvalRejectSchema: catatan penolakan minimal sepuluh karakter", () => {
  assert.equal(approvalRejectSchema.safeParse({ note: "123456789" }).success, false);
  assert.equal(
    approvalRejectSchema.safeParse({ note: "  1234567890  " }).success,
    true,
  );
  assert.equal(approvalRejectSchema.safeParse({ note: "" }).success, false);
});

test("approvalReturnSchema: catatan pengembalian wajib diisi", () => {
  assert.equal(approvalReturnSchema.safeParse({ note: "" }).success, false);
  assert.equal(approvalReturnSchema.safeParse({ note: "   " }).success, false);
  assert.equal(approvalReturnSchema.safeParse({ note: "Perbaiki lampiran" }).success, true);
});

test("approvalFlowDraftSchema: 1-6 tahap dan target penyetuju", () => {
  assert.equal(approvalFlowDraftSchema.safeParse(flow()).success, true);
  assert.equal(
    approvalFlowDraftSchema.safeParse(flow({ steps: [] })).success,
    false,
  );
  assert.equal(
    approvalFlowDraftSchema.safeParse(
      flow({ steps: Array.from({ length: 7 }, () => step()) }),
    ).success,
    false,
  );

  const specific = flow({
    steps: [step({ approver_type: "specific_user", specific_user_id: null })],
  });
  assert.equal(approvalFlowDraftSchema.safeParse(specific).success, false);

  const position = flow({
    steps: [step({ approver_type: "position_in_unit", position_id: null })],
  });
  assert.equal(approvalFlowDraftSchema.safeParse(position).success, false);

  const projectLeadGeneral = flow({
    steps: [step({ approver_type: "project_lead" })],
  });
  assert.equal(
    approvalFlowDraftSchema.safeParse(projectLeadGeneral).success,
    false,
  );

  const projectLeadTask = flow({
    subject_type: "task",
    steps: [step({ approver_type: "project_lead" })],
  });
  assert.equal(approvalFlowDraftSchema.safeParse(projectLeadTask).success, true);

  assert.equal(
    approvalFlowDraftSchema.safeParse(flow({ unit_id: REQUEST_ID })).success,
    true,
  );
  assert.equal(
    approvalFlowDraftSchema.safeParse(flow({ unit_id: "semua-unit" })).success,
    false,
  );
});

test("resolveApprovalAttachmentMime: ekstensi lebih diutamakan", () => {
  assert.equal(
    resolveApprovalAttachmentMime({ name: "Laporan.DOCX", type: "" }),
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  );
  assert.equal(
    resolveApprovalAttachmentMime({ name: "foto.png", type: "image/png" }),
    "image/png",
  );
  assert.equal(
    resolveApprovalAttachmentMime({ name: "data.bin", type: "application/x-msdownload" }),
    null,
  );
  assert.equal(
    resolveApprovalAttachmentMime({ name: "tanpa-ekstensi", type: "text/plain" }),
    "text/plain",
  );
});

test("sanitizeApprovalFileName: aman dan tetap terbaca", () => {
  assert.equal(
    sanitizeApprovalFileName("Laporan Akhir (Final).pdf"),
    "Laporan-Akhir-Final.pdf",
  );
  assert.equal(sanitizeApprovalFileName("../../etc/passwd"), "etcpasswd");
  assert.equal(sanitizeApprovalFileName("   "), "berkas");
  assert.ok(sanitizeApprovalFileName("x".repeat(300)).length <= 120);
});

test("approvalAttachmentPath dan isApprovalAttachmentPath: path per pengajuan", () => {
  const path = approvalAttachmentPath(REQUEST_ID, "Berkas Uji.pdf");

  assert.ok(path.startsWith(`${REQUEST_ID}/`));
  assert.ok(path.endsWith("-Berkas-Uji.pdf"));
  assert.equal(isApprovalAttachmentPath(path, REQUEST_ID), true);
  assert.equal(isApprovalAttachmentPath(path, "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"), false);
  assert.equal(isApprovalAttachmentPath(`${REQUEST_ID}/../rahasia.pdf`, REQUEST_ID), false);
  assert.equal(isApprovalAttachmentPath(`${REQUEST_ID}/folder\\berkas.pdf`, REQUEST_ID), false);
  assert.equal(isApprovalAttachmentPath(`${REQUEST_ID}/`, REQUEST_ID), false);
  assert.equal(APPROVAL_ATTACHMENT_BUCKET, "approvals");
  assert.equal(MAX_APPROVAL_ATTACHMENT_SIZE, 20 * 1024 * 1024);
});
