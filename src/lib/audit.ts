import type { Database, Json } from "@/lib/database.types";
import { formatShortDate } from "@/lib/format";
import { PRIORITY_LABELS, ROLE_LABELS } from "@/lib/roles";

export type AuditLogRow = Database["public"]["Tables"]["audit_logs"]["Row"];

export const AUDIT_ACTIONS = [
  "create",
  "update",
  "delete",
  "role_change",
  "login",
  "login_failed",
  "logout",
  "file_access",
  "export",
  "integrity_check",
  "access_request",
] as const;

export type AuditAction = (typeof AUDIT_ACTIONS)[number];

export type AuditBadgeTone =
  | "success"
  | "info"
  | "destructive"
  | "warning"
  | "neutral";

export const AUDIT_ACTION_LABELS: Record<AuditAction, string> = {
  create: "Dibuat",
  update: "Diubah",
  delete: "Dihapus",
  role_change: "Perubahan peran",
  login: "Login",
  login_failed: "Login gagal",
  logout: "Logout",
  file_access: "Akses berkas",
  export: "Ekspor",
  integrity_check: "Cek integritas",
  access_request: "Permintaan akses",
};

export const AUDIT_ACTION_TONES: Record<AuditAction, AuditBadgeTone> = {
  create: "success",
  update: "info",
  delete: "destructive",
  role_change: "warning",
  login_failed: "warning",
  login: "neutral",
  logout: "neutral",
  file_access: "neutral",
  export: "neutral",
  integrity_check: "neutral",
  access_request: "warning",
};

export const AUDIT_ENTITY_LABELS: Record<string, string> = {
  unit: "Unit",
  position: "Jabatan",
  profile: "Pengguna",
  letter_registrar: "Registrar surat",
  audit_viewer: "Akses auditor",
  task: "Tugas",
  task_document: "Dokumen tugas",
  task_collaborator: "Kolaborator tugas",
  task_attachment: "Lampiran tugas",
  task_folder_link: "Tautan folder tugas",
  project: "Proyek",
  project_member: "Anggota proyek",
  milestone: "Milestone",
  doc_folder: "Folder dokumen",
  document: "Dokumen",
  document_version: "Versi dokumen",
  approval_flow: "Alur persetujuan",
  approval_flow_step: "Langkah alur",
  approval_request: "Permintaan persetujuan",
  approval_request_step: "Langkah persetujuan",
  approval_attachment: "Lampiran persetujuan",
  incoming_letter: "Surat masuk",
  incoming_letter_content: "Isi surat",
  incoming_letter_file: "Berkas surat",
  disposition: "Disposisi",
  disposition_recipient: "Penerima disposisi",
  disposition_instruction: "Instruksi disposisi",
  disposition_instruction_link: "Tautan instruksi",
  auth: "Sesi pengguna",
  audit_logs: "Jejak audit",
  backup: "Cadangan data",
  drive_folder_access_request: "Permintaan akses folder",
};

export const AUDIT_ENTITY_GROUPS: { label: string; types: string[] }[] = [
  {
    label: "Organisasi",
    types: ["unit", "position", "profile", "letter_registrar"],
  },
  {
    label: "Tugas dan proyek",
    types: [
      "task",
      "task_document",
      "task_collaborator",
      "task_attachment",
      "task_folder_link",
      "project",
      "project_member",
      "milestone",
    ],
  },
  {
    label: "Dokumen",
    types: ["doc_folder", "document", "document_version"],
  },
  {
    label: "Persetujuan",
    types: [
      "approval_flow",
      "approval_flow_step",
      "approval_request",
      "approval_request_step",
      "approval_attachment",
    ],
  },
  {
    label: "Surat dan disposisi",
    types: [
      "incoming_letter",
      "incoming_letter_content",
      "incoming_letter_file",
      "disposition",
      "disposition_recipient",
      "disposition_instruction",
      "disposition_instruction_link",
    ],
  },
  {
    label: "Sistem",
    types: ["audit_viewer", "auth", "audit_logs", "backup"],
  },
];

export const AUDIT_FIELD_LABELS: Record<string, string> = {
  id: "ID",
  name: "Nama",
  short_name: "Nama singkat",
  parent_id: "Induk",
  sort_order: "Urutan",
  title: "Judul",
  unit_id: "Unit",
  created_at: "Dibuat",
  updated_at: "Diperbarui",
  email: "Email",
  full_name: "Nama lengkap",
  role: "Peran",
  position_id: "Jabatan",
  is_active: "Status aktif",
  avatar_url: "Foto profil",
  phone: "Telepon",
  profile_id: "Pengguna",
  user_id: "Pengguna",
  scope_unit_id: "Cakupan unit",
  created_by: "Dibuat oleh",
  description: "Deskripsi",
  status: "Status",
  priority: "Prioritas",
  progress: "Progres",
  assignee_id: "Pelaksana",
  creator_id: "Pembuat",
  project_id: "Proyek",
  milestone_id: "Milestone",
  parent_task_id: "Tugas induk",
  start_date: "Tanggal mulai",
  due_date: "Tenggat",
  completed_at: "Selesai pada",
  board_position: "Posisi papan",
  deleted_at: "Dihapus pada",
  task_id: "Tugas",
  document_id: "Dokumen",
  code: "Kode",
  lead_id: "Ketua",
  end_date: "Tanggal selesai",
  archived_at: "Diarsipkan pada",
  folder_id: "Folder",
  current_version_id: "Versi aktif",
  file_path: "Lokasi berkas",
  file_name: "Nama berkas",
  size: "Ukuran",
  mime_type: "Tipe berkas",
  note: "Catatan",
  uploaded_by: "Diunggah oleh",
  version_number: "Nomor versi",
  letter_number: "Nomor surat",
  sender: "Pengirim",
  received_at: "Diterima pada",
  classification: "Klasifikasi",
  destination_unit_id: "Unit tujuan",
  letter_id: "Surat",
  subject: "Perihal",
  summary: "Ringkasan",
  flow_id: "Alur",
  request_id: "Permintaan",
  step_order: "Urutan langkah",
  approver_type: "Jenis penyetuju",
  approver_id: "Penyetuju",
  approver_position_id: "Jabatan penyetuju",
  action: "Aksi",
  comment: "Komentar",
  acted_at: "Diproses pada",
  acted_by: "Diproses oleh",
  disposition_id: "Disposisi",
  instruction_id: "Instruksi",
  instruction: "Instruksi",
  recipient_id: "Penerima",
  is_sensitive: "Data sensitif",
  entity_type: "Jenis data",
  entity_id: "ID data",
  occurred_at: "Waktu",
  old_values: "Nilai lama",
  new_values: "Nilai baru",
  changed_fields: "Field berubah",
  ip_address: "Alamat IP",
  user_agent: "User agent",
  row_hash: "Hash baris",
  prev_hash: "Hash sebelumnya",
  version_id: "Versi",
  attachment_id: "Lampiran",
  reason: "Alasan",
  filters: "Filter",
  row_count: "Jumlah baris",
  checked: "Diperiksa",
  valid: "Valid",
  first_broken_id: "ID rusak pertama",
  from_id: "Dari ID",
  to_id: "Sampai ID",
  phase: "Tahap",
};

export const AUDIT_VALUE_LABELS: Record<string, string> = {
  ...ROLE_LABELS,
  ...PRIORITY_LABELS,
  todo: "Belum dikerjakan",
  in_progress: "Sedang dikerjakan",
  done: "Selesai",
  cancelled: "Dibatalkan",
  planning: "Perencanaan",
  active: "Aktif",
  on_hold: "Ditunda",
  completed: "Selesai",
  open: "Berjalan",
  draft: "Draf",
  pending: "Menunggu",
  revision: "Revisi",
  approved: "Disetujui",
  rejected: "Ditolak",
  waiting: "Menunggu",
  skipped: "Dilewati",
  submitted: "Diajukan",
  returned: "Dikembalikan",
  resubmitted: "Diajukan ulang",
  registered: "Terdaftar",
  in_disposition: "Dalam disposisi",
  archived: "Diarsipkan",
  unread: "Belum dibaca",
  read: "Dibaca",
  forwarded: "Diteruskan",
  lead: "Ketua",
  member: "Anggota",
  viewer: "Pengamat",
  low: "Rendah",
  normal: "Normal",
  high: "Tinggi",
  urgent: "Mendesak",
  biasa: "Biasa",
  penting: "Penting",
  segera: "Segera",
  rahasia: "Rahasia",
  direct_manager: "Atasan langsung",
  parent_unit_manager: "Kepala unit induk",
  specific_user: "Pengguna tertentu",
  position_in_unit: "Jabatan di unit",
  project_lead: "Ketua proyek",
};

const ENUM_FIELDS = new Set([
  "role",
  "status",
  "priority",
  "classification",
  "action",
  "entity_type",
  "approver_type",
  "recipient_status",
]);

const DATE_TIME_FIELDS = new Set([
  "occurred_at",
  "created_at",
  "updated_at",
  "completed_at",
  "archived_at",
  "deleted_at",
  "received_at",
  "acted_at",
]);

const ID_MONTHS: Record<string, string> = {
  jan: "Jan",
  feb: "Feb",
  mar: "Mar",
  apr: "Apr",
  may: "Mei",
  jun: "Jun",
  jul: "Jul",
  aug: "Agu",
  sep: "Sep",
  oct: "Okt",
  nov: "Nov",
  dec: "Des",
};

/** "09 Des 2026 14:03:22 WIB" */
export function formatAuditTime(value: string | null | undefined) {
  if (!value) return "—";

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";

  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Jakarta",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);

  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value ?? "";

  const month =
    ID_MONTHS[get("month").toLowerCase()] ?? get("month").toUpperCase();

  return `${get("day")} ${month} ${get("year")} ${get("hour")}:${get("minute")}:${get("second")} WIB`;
}

export function auditActionLabel(action: string) {
  return (
    AUDIT_ACTION_LABELS[action as AuditAction] ??
    action.replaceAll("_", " ")
  );
}

export function auditActionTone(action: string): AuditBadgeTone {
  return AUDIT_ACTION_TONES[action as AuditAction] ?? "neutral";
}

export function auditEntityLabel(entityType: string) {
  return (
    AUDIT_ENTITY_LABELS[entityType] ??
    entityType.replaceAll("_", " ")
  );
}

export function auditFieldLabel(field: string) {
  return (
    AUDIT_FIELD_LABELS[field] ??
    field.replaceAll("_", " ").replace(/^./, (char) => char.toUpperCase())
  );
}

function asRecord(value: Json | null): Record<string, Json | undefined> | null {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return null;
  }
  return value as Record<string, Json | undefined>;
}

export function auditValues(
  row: Pick<AuditLogRow, "old_values" | "new_values">,
) {
  return {
    old: asRecord(row.old_values),
    new: asRecord(row.new_values),
  };
}

export function auditDiffFields(
  row: Pick<AuditLogRow, "changed_fields" | "old_values" | "new_values">,
) {
  if (row.changed_fields && row.changed_fields.length > 0) {
    return row.changed_fields;
  }

  const { old, new: next } = auditValues(row);
  const keys = new Set([...Object.keys(old ?? {}), ...Object.keys(next ?? {})]);

  return [...keys]
    .filter((key) => key !== "updated_at" && key !== "board_position")
    .filter((key) => (old?.[key] ?? null) !== (next?.[key] ?? null))
    .sort();
}

export function formatAuditValue(field: string, value: Json | undefined) {
  if (value === null || value === undefined) return "—";

  if (typeof value === "boolean") {
    if (field === "is_active") return value ? "Aktif" : "Nonaktif";
    return value ? "Ya" : "Tidak";
  }

  if (typeof value === "number") {
    return new Intl.NumberFormat("id-ID").format(value);
  }

  if (typeof value === "string") {
    if (value.length === 0) return "—";
    if (ENUM_FIELDS.has(field) && AUDIT_VALUE_LABELS[value]) {
      return AUDIT_VALUE_LABELS[value];
    }
    if (DATE_TIME_FIELDS.has(field)) return formatAuditTime(value);
    if (field.endsWith("_date")) return formatShortDate(value);
    return value;
  }

  if (Array.isArray(value)) {
    if (value.length === 0) return "—";
    return value
      .map((item) => (typeof item === "string" ? item : JSON.stringify(item)))
      .join(", ");
  }

  return JSON.stringify(value, null, 2);
}

export function auditEntitySummary(
  row: Pick<AuditLogRow, "entity_type" | "old_values" | "new_values">,
) {
  const { old, new: next } = auditValues(row);
  const values = next ?? old;
  if (!values) {
    return row.entity_type === "incoming_letter" ? "Data rahasia" : null;
  }

  const keys = [
    "title",
    "name",
    "full_name",
    "file_name",
    "letter_number",
    "subject",
    "code",
    "email",
  ];

  for (const key of keys) {
    const value = values[key];
    if (typeof value === "string" && value.trim().length > 0) {
      return value;
    }
  }

  return null;
}

export type AuditEntityRef = Pick<
  AuditLogRow,
  "entity_type" | "entity_id" | "old_values" | "new_values"
>;

/** Route to open the audited record, when the app has one. */
export function auditEntityHref(row: AuditEntityRef) {
  const id = row.entity_id;
  if (!id) return null;

  const { old, new: next } = auditValues(row);
  const values = next ?? old;
  const uuidPattern =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

  const parentId = id.includes(":") ? id.split(":")[0] : id;
  if (!uuidPattern.test(parentId)) {
    if (row.entity_type === "audit_logs" || row.entity_type === "audit_viewer") {
      return "/admin/audit";
    }
    return null;
  }

  switch (row.entity_type) {
    case "task":
      return `/tugas/${parentId}`;
    case "task_document":
    case "task_collaborator":
      return `/tugas/${parentId}`;
    case "project":
      return `/projects/${parentId}`;
    case "project_member":
      return `/projects/${parentId}`;
    case "milestone": {
      const projectId =
        typeof values?.project_id === "string" ? values.project_id : null;
      return projectId ? `/projects/${projectId}?tab=milestones` : null;
    }
    case "document":
      return `/drive/file/${parentId}`;
    case "document_version": {
      const fileId =
        typeof values?.file_id === "string"
          ? values.file_id
          : typeof values?.document_id === "string"
            ? values.document_id
            : null;
      return fileId ? `/drive/file/${fileId}` : "/drive/recent";
    }
    case "doc_folder":
      return `/drive/folder/${parentId}`;
    case "profile":
      return "/pengguna";
    case "unit":
    case "position":
      return "/organisasi";
    case "audit_viewer":
    case "audit_logs":
      return "/admin/audit";
    default:
      return null;
  }
}

export type AuditRange = 7 | 30 | 90 | "all";

export type AuditFilters = {
  days: AuditRange;
  actor: string | null;
  actions: AuditAction[];
  entities: string[];
  unit: string | null;
  entityId: string;
  cursor: number | null;
};

export const DEFAULT_AUDIT_FILTERS: AuditFilters = {
  days: 7,
  actor: null,
  actions: [],
  entities: [],
  unit: null,
  entityId: "",
  cursor: null,
};

export function parseAuditDays(value: string | string[] | undefined): AuditRange {
  const raw = Array.isArray(value) ? value[0] : value;
  if (raw === "all") return "all";
  if (raw === "30") return 30;
  if (raw === "90") return 90;
  return 7;
}

function parseList(value: string | string[] | undefined) {
  const raw = Array.isArray(value) ? value.join(",") : value;
  if (!raw) return [];
  return [...new Set(raw.split(",").map((item) => item.trim()).filter(Boolean))];
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function parseAuditFilters(
  searchParams: Record<string, string | string[] | undefined>,
): AuditFilters {
  const actorRaw = Array.isArray(searchParams.actor)
    ? searchParams.actor[0]
    : searchParams.actor;
  const unitRaw = Array.isArray(searchParams.unit)
    ? searchParams.unit[0]
    : searchParams.unit;
  const entityIdRaw = Array.isArray(searchParams.entity_id)
    ? searchParams.entity_id[0]
    : searchParams.entity_id;
  const cursorRaw = Array.isArray(searchParams.cursor)
    ? searchParams.cursor[0]
    : searchParams.cursor;

  const actions = parseList(searchParams.actions).filter((action) =>
    AUDIT_ACTIONS.includes(action as AuditAction),
  ) as AuditAction[];

  const entities = parseList(searchParams.entities).filter(
    (entity) => entity in AUDIT_ENTITY_LABELS,
  );

  const cursor = cursorRaw ? Number.parseInt(cursorRaw, 10) : null;

  return {
    days: parseAuditDays(searchParams.days),
    actor: actorRaw && UUID_PATTERN.test(actorRaw) ? actorRaw : null,
    actions,
    entities,
    unit: unitRaw && UUID_PATTERN.test(unitRaw) ? unitRaw : null,
    entityId: (entityIdRaw ?? "").trim().slice(0, 200),
    cursor: cursor && Number.isFinite(cursor) && cursor > 0 ? cursor : null,
  };
}

export function auditFilterParams(filters: AuditFilters) {
  const params = new URLSearchParams();

  if (filters.days !== 7) params.set("days", String(filters.days));
  if (filters.actor) params.set("actor", filters.actor);
  if (filters.actions.length > 0) params.set("actions", filters.actions.join(","));
  if (filters.entities.length > 0) {
    params.set("entities", filters.entities.join(","));
  }
  if (filters.unit) params.set("unit", filters.unit);
  if (filters.entityId) params.set("entity_id", filters.entityId);
  if (filters.cursor) params.set("cursor", String(filters.cursor));

  return params;
}

export function auditFilterHref(
  filters: AuditFilters,
  overrides: Partial<AuditFilters> = {},
) {
  const params = auditFilterParams({ ...filters, ...overrides });
  const query = params.toString();
  return query ? `/admin/audit?${query}` : "/admin/audit";
}

export function auditFilterSummary(filters: AuditFilters) {
  const parts: string[] = [];

  if (filters.days !== "all") parts.push(`${filters.days} hari terakhir`);
  if (filters.actor) parts.push("pelaku dipilih");
  if (filters.actions.length > 0) {
    parts.push(`${filters.actions.length} aksi`);
  }
  if (filters.entities.length > 0) {
    parts.push(`${filters.entities.length} jenis data`);
  }
  if (filters.unit) parts.push("unit dipilih");
  if (filters.entityId) parts.push(`pencarian "${filters.entityId}"`);

  return parts.join(" · ");
}

export function isAuditAction(value: string): value is AuditAction {
  return AUDIT_ACTIONS.includes(value as AuditAction);
}
