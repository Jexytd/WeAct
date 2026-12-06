import { z } from "zod";
import type { Database } from "@/lib/database.types";

export type AppRole = Database["public"]["Enums"]["app_role"];
export type TaskStatus = Database["public"]["Enums"]["task_status"];
export type TaskPriority = Database["public"]["Enums"]["task_priority"];

export const ROLES: AppRole[] = [
  "kepala_kantor",
  "wakil_kepala",
  "kepala_bagian",
  "kepala_subbagian",
  "ketua_tim",
  "staf",
];

export const ROLE_LABELS: Record<AppRole, string> = {
  kepala_kantor: "Kepala Kantor",
  wakil_kepala: "Wakil Kepala",
  kepala_bagian: "Kepala Bagian",
  kepala_subbagian: "Kepala Subbagian",
  ketua_tim: "Ketua Tim",
  staf: "Staf",
};

export const ROLE_DESCRIPTIONS: Record<AppRole, string> = {
  kepala_kantor: "Administrator sistem dan pemegang keputusan tertinggi.",
  wakil_kepala: "Melihat seluruh kantor dan membantu kepemimpinan.",
  kepala_bagian: "Memimpin bagian, membuat tugas, dan memantau bawahannya.",
  kepala_subbagian: "Memimpin subbagian dan memantau pelaksanaan tugas.",
  ketua_tim: "Memimpin tim kerja dan membagi tugas kepada anggotanya.",
  staf: "Mengerjakan tugas yang diberikan dan dapat menjadi kolaborator.",
};

/** Peran akses yang tampil di Organisasi dan Pengguna. */
export type OrgRole = {
  id: string;
  name: string;
  description: string | null;
  base_role: AppRole;
  sort_order: number;
  is_system: boolean;
};

export const roleDraftSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Nama peran wajib diisi.")
    .max(60, "Nama peran maksimal 60 karakter."),
  description: z
    .string()
    .trim()
    .max(200, "Deskripsi maksimal 200 karakter."),
  base_role: z.enum(ROLES as [AppRole, ...AppRole[]]),
  sort_order: z
    .number({ error: "Urutan harus berupa angka." })
    .int("Urutan harus bilangan bulat.")
    .min(0, "Urutan tidak boleh negatif.")
    .max(9999, "Urutan maksimal 9999."),
});

export type RoleDraft = z.infer<typeof roleDraftSchema>;

export const EMPTY_ROLE_DRAFT: RoleDraft = {
  name: "",
  description: "",
  base_role: "staf",
  sort_order: 0,
};

/** Label peran buatan, dengan label sistem sebagai cadangan. */
export function displayRoleName(
  role: Pick<OrgRole, "name"> | null | undefined,
  fallback: AppRole,
) {
  return role?.name ?? ROLE_LABELS[fallback];
}

export const STATUSES: TaskStatus[] = [
  "todo",
  "in_progress",
  "done",
  "cancelled",
];

export const STATUS_LABELS: Record<TaskStatus, string> = {
  todo: "Belum dikerjakan",
  in_progress: "Sedang dikerjakan",
  done: "Selesai",
  cancelled: "Dibatalkan",
};

export const STATUS_DESCRIPTIONS: Record<TaskStatus, string> = {
  todo: "Tugas sudah diterima tetapi belum dikerjakan.",
  in_progress: "Tugas sedang dikerjakan.",
  done: "Tugas sudah selesai dan diserahkan.",
  cancelled: "Tugas dibatalkan dan tidak dihitung dalam progres.",
};

export const PRIORITIES: TaskPriority[] = ["low", "normal", "high", "urgent"];

export const PRIORITY_LABELS: Record<TaskPriority, string> = {
  low: "Rendah",
  normal: "Normal",
  high: "Tinggi",
  urgent: "Mendesak",
};

export function canManageOrg(role: AppRole) {
  return role === "kepala_kantor" || role === "wakil_kepala";
}

export function canManageUsers(role: AppRole) {
  return role === "kepala_kantor";
}

export function canCreateTasks(role: AppRole) {
  return role !== "staf";
}

export function isLeader(role: AppRole) {
  return role !== "staf";
}

export function seesAllTasks(role: AppRole) {
  return role === "kepala_kantor" || role === "wakil_kepala";
}
