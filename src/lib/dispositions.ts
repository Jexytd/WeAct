import { z } from "zod";
import type { Database } from "@/lib/database.types";

export type LetterClassification =
  Database["public"]["Enums"]["letter_classification"];
export type IncomingLetterStatus =
  Database["public"]["Enums"]["incoming_letter_status"];
export type DispositionStatus =
  Database["public"]["Enums"]["disposition_status"];
export type DispositionRecipientStatus =
  Database["public"]["Enums"]["disposition_recipient_status"];

export const LETTERS_BUCKET = "letters";
export const LETTER_MAX_SIZE = 20 * 1024 * 1024;
export const SIGNED_URL_TTL = 5 * 60;

export const LETTER_MIME_TYPES = [
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "image/png",
  "image/jpeg",
] as const;

export type LetterMimeType = (typeof LETTER_MIME_TYPES)[number];

export const LETTER_MIME_LABELS: Record<string, string> = {
  "application/pdf": "PDF",
  "application/msword": "Word",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document":
    "Word",
  "image/png": "Gambar PNG",
  "image/jpeg": "Gambar JPEG",
};

const EXTENSION_MIME: Record<string, LetterMimeType> = {
  pdf: "application/pdf",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
};

export function resolveLetterMime(input: {
  name: string;
  type: string;
}): LetterMimeType | null {
  const direct = input.type.split(";")[0]?.trim().toLowerCase() ?? "";

  if (LETTER_MIME_TYPES.includes(direct as LetterMimeType)) {
    return direct as LetterMimeType;
  }

  const extension = input.name.split(".").pop()?.toLowerCase() ?? "";
  return EXTENSION_MIME[extension] ?? null;
}

export const LETTER_CLASSIFICATIONS: LetterClassification[] = [
  "biasa",
  "penting",
  "segera",
  "rahasia",
];

export const CLASSIFICATION_LABELS: Record<LetterClassification, string> = {
  biasa: "Biasa",
  penting: "Penting",
  segera: "Segera",
  rahasia: "Rahasia",
};

export const CLASSIFICATION_BADGE_CLASSES: Record<
  LetterClassification,
  string
> = {
  biasa: "bg-muted text-muted-foreground",
  penting: "bg-status-hold text-status-hold-foreground",
  segera: "bg-status-overdue text-status-overdue-foreground",
  rahasia: "bg-foreground text-background",
};

export const LETTER_STATUSES: IncomingLetterStatus[] = [
  "registered",
  "in_disposition",
  "completed",
  "archived",
];

export const LETTER_STATUS_LABELS: Record<IncomingLetterStatus, string> = {
  registered: "Tercatat",
  in_disposition: "Dalam disposisi",
  completed: "Selesai",
  archived: "Diarsipkan",
};

export const LETTER_STATUS_CLASSES: Record<IncomingLetterStatus, string> = {
  registered: "bg-status-todo text-status-todo-foreground",
  in_disposition: "bg-status-progress text-status-progress-foreground",
  completed: "bg-status-done text-status-done-foreground",
  archived: "bg-muted text-muted-foreground",
};

export const RECIPIENT_STATUSES: DispositionRecipientStatus[] = [
  "unread",
  "read",
  "forwarded",
  "in_progress",
  "done",
];

export const RECIPIENT_STATUS_LABELS: Record<
  DispositionRecipientStatus,
  string
> = {
  unread: "Belum dibaca",
  read: "Dibaca",
  forwarded: "Diteruskan",
  in_progress: "Dikerjakan",
  done: "Selesai",
};

export const RECIPIENT_STATUS_CLASSES: Record<
  DispositionRecipientStatus,
  string
> = {
  unread: "bg-primary/10 text-primary",
  read: "bg-status-todo text-status-todo-foreground",
  forwarded: "bg-status-progress text-status-progress-foreground",
  in_progress: "bg-status-hold text-status-hold-foreground",
  done: "bg-status-done text-status-done-foreground",
};

export const DISPOSITION_TABS = ["inbox", "sent", "letters"] as const;
export type DispositionTab = (typeof DISPOSITION_TABS)[number];

export const DISPOSITION_TAB_LABELS: Record<DispositionTab, string> = {
  inbox: "Masuk",
  sent: "Terkirim",
  letters: "Surat masuk",
};

export function parseDispositionTab(
  value: string | string[] | undefined | null,
): DispositionTab {
  const raw = Array.isArray(value) ? value[0] : value;
  return DISPOSITION_TABS.includes(raw as DispositionTab)
    ? (raw as DispositionTab)
    : "inbox";
}

function firstParam(value: string | string[] | undefined | null) {
  const raw = Array.isArray(value) ? value[0] : value;
  return raw?.trim() ?? "";
}

export function parseDispositionFilters(
  params: Record<string, string | string[] | undefined>,
): DispositionListFilters {
  const status = firstParam(params.status);
  const classification = firstParam(params.classification);
  const datePattern = /^\d{4}-\d{2}-\d{2}$/;

  return {
    q: firstParam(params.q).slice(0, 120),
    status: LETTER_STATUSES.includes(status as IncomingLetterStatus)
      ? (status as IncomingLetterStatus)
      : "all",
    classification: LETTER_CLASSIFICATIONS.includes(
      classification as LetterClassification,
    )
      ? (classification as LetterClassification)
      : "all",
    from: datePattern.test(firstParam(params.from)) ? firstParam(params.from) : "",
    to: datePattern.test(firstParam(params.to)) ? firstParam(params.to) : "",
    showDone: firstParam(params.show) === "done",
    overdue: firstParam(params.lewat) === "1",
  };
}

const MANAGER_ROLE_RANK: Record<string, number> = {
  kepala_kantor: 5,
  wakil_kepala: 4,
  kepala_bagian: 3,
  kepala_subbagian: 2,
  ketua_tim: 1,
};

/**
 * Penerima pertama bawaan: pejabat aktif di unit tujuan, diutamakan yang
 * jabatannya paling tinggi. Dipakai form pendaftaran sebelum pengguna memilih
 * sendiri.
 */
export function defaultAddresseeId(
  unitId: string | null,
  people: LetterPersonOption[],
): string | null {
  if (!unitId) return null;

  const candidates = people.filter(
    (person) => person.unit_id === unitId && MANAGER_ROLE_RANK[person.role] != null,
  );

  candidates.sort((left, right) => {
    const rank = MANAGER_ROLE_RANK[right.role] - MANAGER_ROLE_RANK[left.role];
    if (rank !== 0) return rank;
    return left.full_name.localeCompare(right.full_name);
  });

  return candidates[0]?.id ?? null;
}

// ---------------------------------------------------------------------------
// Bentuk data
// ---------------------------------------------------------------------------

export type DispositionInstruction = {
  id: string;
  name: string;
  sort_order: number;
  is_active: boolean;
};

export type DispositionInstructionRef = {
  id: string;
  name: string;
};

export type DispositionRecipientItem = {
  id: string;
  disposition_id: string;
  recipient_id: string;
  recipient_name: string;
  unit_name: string | null;
  status: DispositionRecipientStatus;
  read_at: string | null;
  done_at: string | null;
  completion_note: string | null;
  task_id: string | null;
  created_at: string;
};

export type DispositionNode = {
  id: string;
  letter_id: string;
  parent_id: string | null;
  giver_id: string;
  giver_name: string;
  note: string;
  due_date: string;
  status: DispositionStatus;
  completed_at: string | null;
  created_at: string;
  instructions: DispositionInstructionRef[];
  recipients: DispositionRecipientItem[];
  children: DispositionNode[];
  depth: number;
};

export type DispositionEventType =
  | "registered"
  | "disposition_created"
  | "read"
  | "forwarded"
  | "task_created"
  | "completed"
  | "reopened"
  | "letter_completed"
  | "archived";

export const DISPOSITION_EVENT_LABELS: Record<DispositionEventType, string> = {
  registered: "Surat dicatat",
  disposition_created: "Disposisi dibuat",
  read: "Disposisi dibaca",
  forwarded: "Diteruskan",
  task_created: "Tugas dibuat",
  completed: "Disposisi diselesaikan",
  reopened: "Disposisi dibuka kembali",
  letter_completed: "Surat selesai",
  archived: "Surat diarsipkan",
};

export type DispositionEventItem = {
  id: number;
  letter_id: string;
  disposition_id: string | null;
  recipient_id: string | null;
  actor_id: string | null;
  actor_name: string | null;
  type: DispositionEventType;
  note: string | null;
  created_at: string;
};

export type LetterFileItem = {
  id: string;
  file_name: string;
  mime_type: string;
  size: number;
  created_at: string;
  url: string | null;
};

export type LetterListItem = {
  id: string;
  agenda_number: string;
  subject: string | null;
  sender: string;
  classification: LetterClassification;
  status: IncomingLetterStatus;
  letter_date: string;
  received_date: string;
  created_at: string;
  unit_name: string | null;
  addressee_name: string | null;
  instructions: string[];
  due_date: string | null;
  my_recipient_id: string | null;
  my_recipient_status: DispositionRecipientStatus | null;
  unread: boolean;
  can_act: boolean;
  done_for_me: boolean;
};

export type LetterPersonOption = {
  id: string;
  full_name: string;
  role: string;
  unit_id: string | null;
  unit_name: string | null;
};

export type LetterUnitOption = {
  id: string;
  name: string;
  parent_id: string | null;
};

export type LetterFormOptions = {
  units: LetterUnitOption[];
  registrableUnitIds: string[];
  people: LetterPersonOption[];
  instructions: DispositionInstruction[];
  canRegister: boolean;
  currentUserId: string;
  currentUnitId: string | null;
  isAdmin: boolean;
};

export type DispositionActionPosition = {
  key: string;
  kind: "root" | "recipient";
  parent_recipient_id: string | null;
  parent_id: string | null;
  giver_name: string | null;
  parent_due_date: string | null;
  label: string;
};

export type LetterPermissions = {
  is_admin: boolean;
  is_registrar: boolean;
  can_archive: boolean;
  can_print: boolean;
  my_recipient_id: string | null;
  my_recipient_status: DispositionRecipientStatus | null;
  can_convert_task: boolean;
  can_complete: boolean;
  blocked_by_children: boolean;
  action_positions: DispositionActionPosition[];
  reopenable_node_ids: string[];
};

export type LetterDetail = {
  id: string;
  agenda_number: string;
  letter_number: string;
  letter_date: string;
  received_date: string;
  sender: string;
  classification: LetterClassification;
  status: IncomingLetterStatus;
  subject: string | null;
  summary: string | null;
  restricted: boolean;
  unit_id: string;
  unit_name: string | null;
  addressee_id: string;
  addressee_name: string | null;
  registrar_name: string | null;
  created_at: string;
  completed_at: string | null;
  archived_at: string | null;
  files: LetterFileItem[];
  tree: DispositionNode[];
  events: DispositionEventItem[];
  permissions: LetterPermissions;
  people: LetterPersonOption[];
  instructions: DispositionInstruction[];
  current_user_id: string;
};

export type DispositionsPageData = {
  inbox: LetterListItem[];
  sent: LetterListItem[];
  letters: LetterListItem[];
  unreadCount: number;
  isRegistrar: boolean;
  canRegister: boolean;
};

export type DispositionListFilters = {
  q: string;
  status: IncomingLetterStatus | "all";
  classification: LetterClassification | "all";
  from: string;
  to: string;
  showDone: boolean;
  /** Hanya disposisi yang belum selesai dan sudah lewat tenggat. */
  overdue: boolean;
};

// ---------------------------------------------------------------------------
// Pohon disposisi
// ---------------------------------------------------------------------------

function compareCreated(left: DispositionNode, right: DispositionNode) {
  if (left.created_at === right.created_at) return left.id.localeCompare(right.id);
  return left.created_at.localeCompare(right.created_at);
}

/**
 * Menyusun baris disposisi datar menjadi pohon. Baris dengan induk yang tidak
 * ikut terambil (mis. tidak terlihat karena RLS) diperlakukan sebagai akar agar
 * tidak hilang dari tampilan.
 */
export function buildDispositionTree(rows: DispositionNode[]): DispositionNode[] {
  const byId = new Map<string, DispositionNode>();

  for (const row of rows) {
    byId.set(row.id, { ...row, children: [], depth: 0 });
  }

  const roots: DispositionNode[] = [];

  for (const node of byId.values()) {
    const parent = node.parent_id ? byId.get(node.parent_id) : null;

    if (parent && parent.id !== node.id) {
      parent.children.push(node);
    } else {
      roots.push(node);
    }
  }

  const visited = new Set<string>();

  function assignDepth(node: DispositionNode, depth: number) {
    if (visited.has(node.id)) return;
    visited.add(node.id);
    node.depth = depth;
    node.children.sort(compareCreated);
    for (const child of node.children) {
      assignDepth(child, depth + 1);
    }
  }

  roots.sort(compareCreated);
  for (const root of roots) {
    assignDepth(root, 0);
  }

  return roots;
}

export type FlatDispositionNode = {
  node: DispositionNode;
  depth: number;
};

/** Baris yang terlihat dengan memperhatikan node yang diciutkan. */
export function flattenDispositionTree(
  nodes: DispositionNode[],
  collapsed: ReadonlySet<string> = new Set(),
): FlatDispositionNode[] {
  const result: FlatDispositionNode[] = [];

  function visit(node: DispositionNode) {
    result.push({ node, depth: node.depth });

    if (collapsed.has(node.id)) return;
    for (const child of node.children) visit(child);
  }

  for (const node of nodes) visit(node);

  return result;
}

/** Indentasi maksimal 12 px per tingkat, dibatasi agar tetap terbaca di ponsel. */
export function dispositionIndent(depth: number) {
  return Math.min(Math.max(depth, 0), 5) * 12;
}

/**
 * Posisi yang boleh dipakai pengguna untuk mendisposisikan surat. Hak datang
 * dari posisi pada pohon, bukan dari peran: penerima surat pertama (akar) atau
 * penerima disposisi yang belum selesai/forward (turunan). Registrar yang
 * tidak berada di pohon tidak mendapat posisi apa pun.
 */
export function buildDispositionActionPositions(input: {
  letterStatus: IncomingLetterStatus;
  firstAddresseeId: string;
  currentUserId: string;
  dispositions: DispositionNode[];
}): DispositionActionPosition[] {
  if (
    input.letterStatus !== "registered" &&
    input.letterStatus !== "in_disposition"
  ) {
    return [];
  }

  const positions: DispositionActionPosition[] = [];

  if (input.firstAddresseeId === input.currentUserId) {
    positions.push({
      key: "root",
      kind: "root",
      parent_recipient_id: null,
      parent_id: null,
      giver_name: null,
      parent_due_date: null,
      label: "Penerima surat",
    });
  }

  function visit(dispositions: DispositionNode[]) {
    for (const disposition of [...dispositions].sort(compareCreated)) {
      if (disposition.status === "active") {
        const mine = disposition.recipients.find(
          (recipient) =>
            recipient.recipient_id === input.currentUserId &&
            recipient.status !== "done" &&
            recipient.status !== "forwarded",
        );

        if (mine) {
          positions.push({
            key: mine.id,
            kind: "recipient",
            parent_recipient_id: mine.id,
            parent_id: disposition.id,
            giver_name: disposition.giver_name,
            parent_due_date: disposition.due_date,
            label: `Penerima disposisi dari ${disposition.giver_name}`,
          });
        }
      }

      visit(disposition.children);
    }
  }

  visit(input.dispositions);

  return positions;
}

export function countTreeNodes(nodes: DispositionNode[]): number {
  let total = 0;
  for (const node of nodes) {
    total += 1 + countTreeNodes(node.children);
  }
  return total;
}

/** Status penerima yang paling relevan untuk baris daun. */
export function effectiveRecipientStatus(
  recipients: DispositionRecipientItem[],
  currentUserId?: string,
): DispositionRecipientStatus | null {
  if (recipients.length === 0) return null;

  const mine = currentUserId
    ? recipients.filter((recipient) => recipient.recipient_id === currentUserId)
    : [];

  const pool = mine.length > 0 ? mine : recipients;

  if (pool.every((recipient) => recipient.status === "done")) return "done";
  if (pool.some((recipient) => recipient.status === "in_progress")) {
    return "in_progress";
  }
  if (pool.some((recipient) => recipient.status === "forwarded")) {
    return "forwarded";
  }
  if (pool.some((recipient) => recipient.status === "read")) return "read";
  return "unread";
}

// ---------------------------------------------------------------------------
// Tanggal dan tenggat
// ---------------------------------------------------------------------------

function localMidnight(value: string | Date): Date | null {
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return null;
    return new Date(value.getFullYear(), value.getMonth(), value.getDate());
  }

  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const date = new Date(year, month, day);

  return Number.isNaN(date.getTime()) ? null : date;
}

/** Selisih hari (due - today). Negatif berarti sudah lewat. */
export function dueDayOffset(
  dueDate: string,
  today: string | Date = new Date(),
): number | null {
  const due = localMidnight(dueDate);
  const base = localMidnight(today);

  if (!due || !base) return null;

  return Math.round((due.getTime() - base.getTime()) / 86_400_000);
}

export type DispositionDueTone = "overdue" | "soon" | "normal" | "done";

export function dispositionDueTone(
  dueDate: string,
  status: DispositionStatus | "done" | null | undefined,
  today: string | Date = new Date(),
): DispositionDueTone {
  if (status === "done") return "done";

  const offset = dueDayOffset(dueDate, today);

  if (offset === null) return "normal";
  if (offset < 0) return "overdue";
  if (offset <= 2) return "soon";
  return "normal";
}

export const DUE_TONE_CLASSES: Record<DispositionDueTone, string> = {
  overdue: "text-status-overdue-foreground",
  soon: "text-status-hold-foreground",
  normal: "text-muted-foreground",
  done: "text-muted-foreground",
};

/** "Lewat 2 hari", "Hari ini", "Besok", atau "12 Des". */
export function dispositionDueLabel(
  dueDate: string,
  today: string | Date = new Date(),
): string {
  const offset = dueDayOffset(dueDate, today);

  if (offset === null) return "-";
  if (offset < 0) return `Lewat ${Math.abs(offset)} hari`;
  if (offset === 0) return "Hari ini";
  if (offset === 1) return "Besok";

  const date = localMidnight(dueDate);
  if (!date) return "-";

  return new Intl.DateTimeFormat("id-ID", {
    day: "numeric",
    month: "short",
  }).format(date);
}

// ---------------------------------------------------------------------------
// Teks dan notifikasi
// ---------------------------------------------------------------------------

export function taskTitleForDisposition(subject: string | null | undefined) {
  const clean = subject?.trim();
  return `[Disposisi] ${clean && clean.length > 0 ? clean : "Surat masuk"}`;
}

export function dispositionNotificationTitle(input: {
  classification: LetterClassification;
  subject: string | null | undefined;
}) {
  const clean = input.subject?.trim();
  const base = `Disposisi baru: ${clean && clean.length > 0 ? clean : "surat masuk"}`;
  return input.classification === "segera" ? `Segera — ${base}` : base;
}

export function letterFileHref(letterId: string, fileId: string) {
  return `/dispositions/letters/${letterId}?file=${fileId}`;
}

export function letterPrintHref(letterId: string) {
  return `/dispositions/letters/${letterId}/print`;
}

// ---------------------------------------------------------------------------
// Skema validasi
// ---------------------------------------------------------------------------

export const uuidSchema = z.uuid("Data yang dikirim tidak valid.");

const dateOnly = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Tanggal tidak valid.");

function jakartaToday() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

type LetterDateFields = {
  letter_date: string;
  received_date: string;
};

function checkLetterDates(
  value: LetterDateFields,
  ctx: z.RefinementCtx,
) {
  if (value.received_date < value.letter_date) {
    ctx.addIssue({
      code: "custom",
      path: ["received_date"],
      message: "Tanggal diterima tidak boleh sebelum tanggal surat.",
    });
  }

  const today = jakartaToday();

  if (value.letter_date > today) {
    ctx.addIssue({
      code: "custom",
      path: ["letter_date"],
      message: "Tanggal surat tidak boleh di masa depan.",
    });
  }

  if (value.received_date > today) {
    ctx.addIssue({
      code: "custom",
      path: ["received_date"],
      message: "Tanggal diterima tidak boleh di masa depan.",
    });
  }
}

const letterFieldsSchema = z.object({
  letter_number: z
    .string()
    .trim()
    .min(1, "Nomor surat wajib diisi.")
    .max(120, "Nomor surat maksimal 120 karakter."),
  letter_date: dateOnly,
  received_date: dateOnly,
  sender: z
    .string()
    .trim()
    .min(1, "Pengirim wajib diisi.")
    .max(180, "Pengirim maksimal 180 karakter."),
  subject: z
    .string()
    .trim()
    .min(1, "Perihal wajib diisi.")
    .max(200, "Perihal maksimal 200 karakter."),
  summary: z
    .string()
    .trim()
    .max(5000, "Ringkasan maksimal 5.000 karakter.")
    .optional(),
  classification: z.enum(["biasa", "penting", "segera", "rahasia"], {
    message: "Klasifikasi tidak valid.",
  }),
  destination_unit_id: uuidSchema,
  first_addressee_id: uuidSchema,
});

/** Bagian form pendaftaran yang dapat divalidasi sebelum berkas diunggah. */
export const letterDraftSchema = letterFieldsSchema.superRefine(checkLetterDates);

export const registerLetterSchema = letterFieldsSchema
  .extend({
    letter_id: uuidSchema,
    files: z
      .array(
        z.object({
          path: z.string().min(1),
          file_name: z.string().min(1).max(200),
          mime_type: z.enum(LETTER_MIME_TYPES),
          size: z
            .number()
            .int()
            .positive()
            .max(LETTER_MAX_SIZE, "Ukuran berkas maksimal 20 MB."),
        }),
      )
      .min(1, "Lampiran surat wajib diisi minimal satu berkas."),
    confirm_duplicate: z.boolean().default(false),
  })
  .superRefine(checkLetterDates);

export const dispositionDraftSchema = z.object({
  letter_id: uuidSchema,
  parent_recipient_id: uuidSchema.nullable().default(null),
  note: z
    .string()
    .trim()
    .min(1, "Arahan disposisi wajib diisi.")
    .max(5000, "Arahan disposisi maksimal 5.000 karakter."),
  due_date: dateOnly,
  instruction_ids: z
    .array(uuidSchema)
    .min(1, "Pilih minimal satu instruksi disposisi."),
  recipient_ids: z
    .array(uuidSchema)
    .min(1, "Pilih minimal satu penerima disposisi."),
});

export const completionNoteSchema = z
  .string()
  .trim()
  .min(10, "Catatan penyelesaian minimal 10 karakter.")
  .max(2000, "Catatan penyelesaian maksimal 2.000 karakter.");

export const reopenNoteSchema = z
  .string()
  .trim()
  .min(10, "Alasan membuka kembali minimal 10 karakter.")
  .max(2000, "Alasan membuka kembali maksimal 2.000 karakter.");

export const instructionDraftSchema = z.object({
  id: uuidSchema.nullable().default(null),
  name: z
    .string()
    .trim()
    .min(1, "Nama instruksi wajib diisi.")
    .max(120, "Nama instruksi maksimal 120 karakter."),
  sort_order: z
    .number()
    .int()
    .min(0, "Urutan tidak valid.")
    .max(999, "Urutan maksimal 999."),
  is_active: z.boolean().default(true),
});

export const prepareLetterUploadSchema = z.object({
  unit_id: uuidSchema,
  letter_id: uuidSchema.nullable().default(null),
  file_name: z.string().trim().min(1).max(255),
  mime_type: z.enum(LETTER_MIME_TYPES, {
    message: "Jenis berkas tidak didukung.",
  }),
  size: z
    .number()
    .int()
    .min(1, "Berkas kosong tidak dapat diunggah.")
    .max(LETTER_MAX_SIZE, "Ukuran berkas maksimal 20 MB."),
});

export type PrepareLetterUploadInput = z.infer<
  typeof prepareLetterUploadSchema
>;

export const letterRegistrarAssignmentSchema = z.object({
  unit_id: uuidSchema,
  profile_id: uuidSchema,
});

// ---------------------------------------------------------------------------
// Pintasan tampilan
// ---------------------------------------------------------------------------

/**
 * Cermin `can_view_letter_secrets` di basis data, dipakai untuk unit test dan
 * penentuan tampilan tanpa memanggil server.
 */
export function canShowLetterSecrets(input: {
  classification: LetterClassification;
  status: IncomingLetterStatus;
  isAdmin: boolean;
  isAddressee: boolean;
  isParticipant: boolean;
  isRegistrar: boolean;
}) {
  if (input.isAdmin || input.isAddressee || input.isParticipant) return true;

  if (!input.isRegistrar) return false;

  return input.classification !== "rahasia" || input.status === "registered";
}

export function nextCompletionHint(input: {
  taskStatus: string;
  recipientStatus: DispositionRecipientStatus;
}) {
  return input.taskStatus === "done" &&
    input.recipientStatus !== "done"
    ? "Tugas sudah selesai. Buka disposisi untuk menandainya selesai."
    : null;
}
