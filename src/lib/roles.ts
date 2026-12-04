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
