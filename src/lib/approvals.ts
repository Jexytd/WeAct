import { z } from "zod";
import type { AppRole } from "./roles.ts";

export const APPROVAL_STATUSES = [
  "draft",
  "pending",
  "revision",
  "approved",
  "rejected",
  "cancelled",
] as const;

export type ApprovalStatus = (typeof APPROVAL_STATUSES)[number];

export const APPROVAL_STATUS_LABELS: Record<ApprovalStatus, string> = {
  draft: "Draf",
  pending: "Menunggu persetujuan",
  revision: "Perlu revisi",
  approved: "Disetujui",
  rejected: "Ditolak",
  cancelled: "Dibatalkan",
};

export const APPROVAL_STEP_STATUSES = [
  "waiting",
  "pending",
  "approved",
  "rejected",
  "revision",
  "skipped",
  "cancelled",
] as const;

export type ApprovalStepStatus = (typeof APPROVAL_STEP_STATUSES)[number];

export const APPROVAL_STEP_STATUS_LABELS: Record<ApprovalStepStatus, string> = {
  waiting: "Menunggu",
  pending: "Menunggu tindakan",
  approved: "Disetujui",
  rejected: "Ditolak",
  revision: "Perlu revisi",
  skipped: "Dilewati",
  cancelled: "Dibatalkan",
};

export const APPROVER_TYPES = [
  "direct_manager",
  "parent_unit_manager",
  "specific_user",
  "position_in_unit",
  "project_lead",
  "team_leader",
  "org_leader",
] as const;

export type ApproverType = (typeof APPROVER_TYPES)[number];

export const APPROVER_TYPE_LABELS: Record<ApproverType, string> = {
  direct_manager: "Atasan langsung",
  parent_unit_manager: "Pimpinan unit induk",
  specific_user: "Pengguna tertentu",
  position_in_unit: "Jabatan di unit pengaju",
  project_lead: "Ketua proyek",
  team_leader: "Ketua tim pengaju",
  org_leader: "Pimpinan organisasi",
};

export const APPROVER_TYPE_DESCRIPTIONS: Record<ApproverType, string> = {
  direct_manager:
    "Ketua tim, lalu ketua unit, lalu pimpinan organisasi sesuai keanggotaan aktif.",
  parent_unit_manager: "Pimpinan tertinggi pada unit induk langsung.",
  specific_user: "Satu pengguna aktif yang dipilih langsung.",
  position_in_unit:
    "Pemegang jabatan tersebut di unit pengaju saat pengajuan dikirim.",
  project_lead: "Ketua proyek yang menjadi subjek tugas atau proyek.",
  team_leader:
    "Ketua tim utama pengaju, atau ketua tim objek tugas/proyek terkait.",
  org_leader: "Kepala Kantor atau Plt. yang sedang aktif.",
};

export const APPROVAL_ACTION_KINDS = [
  "submitted",
  "resubmitted",
  "approved",
  "rejected",
  "returned",
  "cancelled",
  "skipped",
] as const;

export type ApprovalActionKind = (typeof APPROVAL_ACTION_KINDS)[number];

export const APPROVAL_ACTION_LABELS: Record<ApprovalActionKind, string> = {
  submitted: "Diajukan",
  resubmitted: "Dikirim ulang",
  approved: "Disetujui",
  rejected: "Ditolak",
  returned: "Dikembalikan untuk revisi",
  cancelled: "Dibatalkan",
  skipped: "Dilewati",
};

export const APPROVAL_SUBJECT_TYPES = [
  "general",
  "task",
  "project",
  "document",
] as const;

export type ApprovalSubjectType = (typeof APPROVAL_SUBJECT_TYPES)[number];

export const APPROVAL_SUBJECT_LABELS: Record<ApprovalSubjectType, string> = {
  general: "Tanpa subjek",
  task: "Tugas",
  project: "Proyek",
  document: "Dokumen",
};

export const APPROVAL_FLOW_SUBJECT_TYPES = [
  "general",
  "task",
  "project",
  "document",
] as const;

export type ApprovalFlowSubjectType =
  (typeof APPROVAL_FLOW_SUBJECT_TYPES)[number];

export const APPROVAL_FLOW_SUBJECT_LABELS: Record<
  ApprovalFlowSubjectType,
  string
> = {
  general: "Semua subjek",
  task: "Tugas",
  project: "Proyek",
  document: "Dokumen",
};

export const APPROVAL_TABS = ["action", "mine", "history", "unit"] as const;

export type ApprovalTab = (typeof APPROVAL_TABS)[number];

export const APPROVAL_TAB_LABELS: Record<ApprovalTab, string> = {
  action: "Perlu tindakan",
  mine: "Pengajuan saya",
  history: "Riwayat",
  unit: "Unit saya",
};

export function parseApprovalTab(
  value: string | string[] | undefined,
): ApprovalTab {
  const raw = Array.isArray(value) ? value[0] : value;
  return APPROVAL_TABS.find((tab) => tab === raw) ?? "action";
}

export const APPROVAL_ATTACHMENT_BUCKET = "approvals";
export const MAX_APPROVAL_ATTACHMENT_SIZE = 20 * 1024 * 1024;

export const APPROVAL_ATTACHMENT_MIME_TYPES = [
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-powerpoint",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "text/plain",
  "text/csv",
  "image/png",
  "image/jpeg",
] as const;

export const APPROVAL_ATTACHMENT_ACCEPT =
  ".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,.png,.jpg,.jpeg";

const APPROVAL_MIME_BY_EXTENSION: Record<string, string> = {
  pdf: "application/pdf",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ppt: "application/vnd.ms-powerpoint",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  txt: "text/plain",
  csv: "text/csv",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
};

export function resolveApprovalAttachmentMime(file: {
  name: string;
  type: string;
}) {
  const index = file.name.lastIndexOf(".");
  const extension = index >= 0 ? file.name.slice(index + 1).toLowerCase() : "";
  const byExtension = APPROVAL_MIME_BY_EXTENSION[extension];

  if (byExtension) return byExtension;

  return (APPROVAL_ATTACHMENT_MIME_TYPES as readonly string[]).includes(
    file.type,
  )
    ? file.type
    : null;
}

export function sanitizeApprovalFileName(name: string) {
  const cleaned = name
    .normalize("NFKD")
    .replace(/[^\w.\- ]+/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^[.-]+|[.-]+$/g, "")
    .slice(0, 120);

  return cleaned || "berkas";
}

export function approvalAttachmentPath(requestId: string, fileName: string) {
  return `${requestId}/${crypto.randomUUID()}-${sanitizeApprovalFileName(fileName)}`;
}

export function isApprovalAttachmentPath(path: string, requestId: string) {
  return (
    path.startsWith(`${requestId}/`) &&
    path.length > requestId.length + 1 &&
    !path.includes("\\") &&
    !path.split("/").includes("..")
  );
}

/** Jakarta calendar day number, so weekend counting matches the database helper. */
function jakartaDayNumber(value: string | Date) {
  const date = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return null;
  return Math.floor((date.getTime() + 7 * 3_600_000) / 86_400_000);
}

/** Working days (Mon-Fri) after `from` up to `to`, Asia/Jakarta. */
export function approvalWorkingDaysBetween(
  from: string | Date,
  to: string | Date = new Date(),
) {
  const start = jakartaDayNumber(from);
  const end = jakartaDayNumber(to);

  if (start === null || end === null || end <= start) return 0;

  let count = 0;

  for (let day = start + 1; day <= end; day += 1) {
    const weekday = new Date(day * 86_400_000).getUTCDay();
    if (weekday !== 0 && weekday !== 6) count += 1;
  }

  return count;
}

export function approvalStepWaitingDays(activatedAt: string | null) {
  if (!activatedAt) return 0;
  return approvalWorkingDaysBetween(activatedAt);
}

export function isApprovalStepOverdue(activatedAt: string | null) {
  return approvalStepWaitingDays(activatedAt) > 3;
}

export function approvalSubjectHref(
  subjectType: string,
  subjectId: string | null,
) {
  if (!subjectId) return null;
  if (subjectType === "task") return `/tugas/${subjectId}`;
  if (subjectType === "project") return `/projects/${subjectId}`;
  if (subjectType === "document") return `/drive/file/${subjectId}`;
  return null;
}

// ---------------------------------------------------------------------------
// Skema
// ---------------------------------------------------------------------------

export const approvalRequestDraftSchema = z
  .object({
    flow_id: z.uuid("Pilih alur persetujuan."),
    title: z
      .string()
      .trim()
      .min(1, "Judul pengajuan wajib diisi.")
      .max(180, "Judul pengajuan maksimal 180 karakter."),
    description: z
      .string()
      .trim()
      .max(5000, "Deskripsi maksimal 5.000 karakter."),
    subject_type: z.enum(APPROVAL_SUBJECT_TYPES),
    subject_id: z.uuid("Subjek pengajuan tidak valid.").nullable(),
    subject_version_id: z
      .uuid("Versi dokumen tidak valid.")
      .nullable()
      .optional(),
  })
  .superRefine((value, ctx) => {
    if (value.subject_type !== "general" && !value.subject_id) {
      ctx.addIssue({
        code: "custom",
        path: ["subject_id"],
        message: "Pilih subjek pengajuan atau ubah menjadi tanpa subjek.",
      });
    }

    if (value.subject_type === "general" && value.subject_id) {
      ctx.addIssue({
        code: "custom",
        path: ["subject_id"],
        message: "Subjek harus kosong bila jenis subjek tanpa subjek.",
      });
    }

    if (
      value.subject_type !== "document" &&
      value.subject_version_id
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["subject_version_id"],
        message: "Versi hanya dapat dipilih untuk subjek dokumen.",
      });
    }

    if (value.subject_type === "general" && value.subject_version_id) {
      ctx.addIssue({
        code: "custom",
        path: ["subject_version_id"],
        message: "Subjek tanpa tautan tidak memiliki versi.",
      });
    }
  });

export type ApprovalRequestDraft = z.infer<typeof approvalRequestDraftSchema>;

export const approvalFlowStepDraftSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, "Nama tahap wajib diisi.")
      .max(120, "Nama tahap maksimal 120 karakter."),
    approver_type: z.enum(APPROVER_TYPES),
    specific_user_id: z.uuid().nullable(),
    position_id: z.uuid().nullable(),
  })
  .superRefine((value, ctx) => {
    if (value.approver_type === "specific_user" && !value.specific_user_id) {
      ctx.addIssue({
        code: "custom",
        path: ["specific_user_id"],
        message: "Pilih pengguna untuk tahap ini.",
      });
    }

    if (value.approver_type === "position_in_unit" && !value.position_id) {
      ctx.addIssue({
        code: "custom",
        path: ["position_id"],
        message: "Pilih jabatan untuk tahap ini.",
      });
    }
  });

export const approvalFlowDraftSchema = z
  .object({
    id: z.uuid().nullable(),
    name: z
      .string()
      .trim()
      .min(1, "Nama alur wajib diisi.")
      .max(120, "Nama alur maksimal 120 karakter."),
    description: z
      .string()
      .trim()
      .max(500, "Deskripsi alur maksimal 500 karakter."),
    subject_type: z.enum(APPROVAL_FLOW_SUBJECT_TYPES),
    unit_id: z.uuid("Unit alur tidak valid.").nullable(),
    steps: z
      .array(approvalFlowStepDraftSchema)
      .min(1, "Alur harus memiliki minimal satu tahap.")
      .max(6, "Alur maksimal memiliki enam tahap."),
  })
  .superRefine((value, ctx) => {
    if (
      value.subject_type !== "task" &&
      value.subject_type !== "project" &&
      value.steps.some((step) => step.approver_type === "project_lead")
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["steps"],
        message:
          "Penyetuju ketua proyek hanya berlaku untuk alur tugas atau proyek.",
      });
    }
  });

export type ApprovalFlowDraft = z.infer<typeof approvalFlowDraftSchema>;
export type ApprovalFlowStepDraft = z.infer<
  typeof approvalFlowStepDraftSchema
>;

export const approvalRejectSchema = z.object({
  note: z
    .string()
    .trim()
    .min(10, "Catatan penolakan minimal 10 karakter.")
    .max(2000, "Catatan maksimal 2.000 karakter."),
});

export const approvalReturnSchema = z.object({
  note: z
    .string()
    .trim()
    .min(1, "Catatan pengembalian wajib diisi.")
    .max(2000, "Catatan maksimal 2.000 karakter."),
});

// ---------------------------------------------------------------------------
// Bentuk data untuk UI
// ---------------------------------------------------------------------------

export type ApprovalFlowStep = {
  id: string;
  step_order: number;
  name: string;
  approver_type: ApproverType;
  specific_user_id: string | null;
  position_id: string | null;
};

export type ApprovalFlow = {
  id: string;
  name: string;
  description: string | null;
  subject_type: ApprovalSubjectType | string;
  unit_id: string | null;
  is_active: boolean;
  steps: ApprovalFlowStep[];
};

export type ApprovalPersonOption = {
  id: string;
  full_name: string;
  role: AppRole;
  unit_name: string | null;
  position_title: string | null;
};

export type ApprovalAdminFlow = ApprovalFlow & {
  used: boolean;
  usage_count: number;
  unit_name: string | null;
};

export type ApprovalPositionOption = {
  id: string;
  title: string;
  unit_name: string | null;
};

export type ApprovalUnitOption = {
  id: string;
  name: string;
};

export type ApprovalSubjectOption = {
  type: Exclude<ApprovalSubjectType, "general">;
  id: string;
  label: string;
  detail: string | null;
  version_id?: string | null;
};

export type ApprovalPreviewStep = {
  step_order: number;
  step_name: string;
  approver_id: string | null;
  approver_name: string | null;
  approver_position: string | null;
  approver_unit_name: string | null;
};

export type ApprovalListItem = {
  id: string;
  code: string;
  title: string;
  status: ApprovalStatus;
  flow_name: string;
  subject_type: string;
  subject_id: string | null;
  subject_label: string | null;
  requester_id: string;
  requester_name: string | null;
  unit_id: string;
  unit_name: string | null;
  created_at: string;
  submitted_at: string | null;
  current_step_order: number | null;
  current_step_name: string | null;
  current_step_activated_at: string | null;
  my_pending_step_order: number | null;
  my_history: boolean;
  waiting_days: number;
};

export type ApprovalStepItem = {
  id: string;
  step_order: number;
  name: string;
  approver_type: ApproverType;
  approver_id: string;
  approver_name: string | null;
  approver_position: string | null;
  approver_unit_name: string | null;
  status: ApprovalStepStatus;
  activated_at: string | null;
  decided_at: string | null;
  note: string | null;
};

export type ApprovalActionItem = {
  id: number;
  step_order: number | null;
  action: ApprovalActionKind;
  note: string | null;
  created_at: string;
  actor_id: string | null;
  actor_name: string | null;
  step_name: string | null;
};

export type ApprovalAttachmentItem = {
  id: string;
  file_name: string;
  mime_type: string;
  size: number;
  created_at: string;
  uploaded_by: string;
  uploader_name: string | null;
  url: string | null;
};

export type ApprovalDetailData = {
  id: string;
  code: string;
  title: string;
  description: string | null;
  status: ApprovalStatus;
  flow_id: string;
  flow_name: string;
  subject_type: string;
  subject_id: string | null;
  subject_version_id: string | null;
  subject_version_number: number | null;
  subject_label: string | null;
  requester_id: string;
  requester_name: string | null;
  requester_role: AppRole | null;
  unit_name: string | null;
  created_at: string;
  submitted_at: string | null;
  completed_at: string | null;
  current_step_order: number | null;
  steps: ApprovalStepItem[];
  actions: ApprovalActionItem[];
  attachments: ApprovalAttachmentItem[];
};

export type ApprovalDetailPermissions = {
  can_edit: boolean;
  can_submit: boolean;
  can_cancel: boolean;
  can_decide: boolean;
  is_admin: boolean;
  my_pending_step_order: number | null;
  my_pending_step_name: string | null;
};

export function flowAppliesToSubject(
  flow: Pick<ApprovalFlow, "subject_type">,
  subjectType: ApprovalSubjectType,
) {
  if (subjectType === "general") return flow.subject_type === "general";
  return flow.subject_type === "general" || flow.subject_type === subjectType;
}

export function approvalFlowSubjectLabel(subjectType: string) {
  if (subjectType === "general") return "Semua subjek";
  return (
    APPROVAL_SUBJECT_LABELS[subjectType as ApprovalSubjectType] ?? subjectType
  );
}

// ---------------------------------------------------------------------------
// Drill-down dari Dashboard Pimpinan
// ---------------------------------------------------------------------------

export type ApprovalDrilldown = {
  unitId: string | null;
  includeChildren: boolean;
  overdueOnly: boolean;
};

const DRILLDOWN_UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function drilldownValue(value: string | string[] | undefined) {
  const raw = Array.isArray(value) ? value[0] : value;
  return raw?.trim() ?? "";
}

/** Membaca saringan daftar persetujuan yang dipakai tautan drill-down. */
export function parseApprovalDrilldown(
  params: Record<string, string | string[] | undefined>,
): ApprovalDrilldown {
  const rawUnit = drilldownValue(params.unit);

  return {
    unitId: DRILLDOWN_UUID_PATTERN.test(rawUnit) ? rawUnit : null,
    includeChildren: drilldownValue(params.sub) !== "0",
    overdueOnly: drilldownValue(params.tertunda) === "1",
  };
}
