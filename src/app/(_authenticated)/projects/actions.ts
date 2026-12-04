"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import {
  milestoneDraftSchema,
  milestoneStatusSchema,
  projectDraftSchema,
  projectRoleSchema,
  type MilestoneDraft,
  type ProjectCreateResult,
  type ProjectDraft,
  type ProjectResult,
} from "@/lib/projects";
import { taskStatusSchema } from "@/lib/task";

const uuid = z.uuid("Data yang dikirim tidak valid.");

type DbError = { code?: string; message: string; details?: string } | null;

function describeProjectError(error: DbError, fallback: string) {
  if (!error) return fallback;

  if (error.code === "23505") {
    return "Kode proyek sudah dipakai. Pilih kode lain.";
  }

  if (error.code === "23503") {
    return "Unit, ketua, atau pengguna yang dipilih tidak valid.";
  }

  if (error.message.includes("projects_code_key")) {
    return "Kode proyek sudah dipakai. Pilih kode lain.";
  }

  if (error.message.includes("projects_dates_check")) {
    return "Tenggat tidak boleh sebelum tanggal mulai.";
  }

  if (error.message.includes("Ketua proyek harus pengguna aktif")) {
    return "Ketua proyek harus pengguna aktif.";
  }

  if (error.message.includes("Minimal satu ketua proyek")) {
    return "Minimal satu ketua proyek harus tetap ada.";
  }

  if (error.message.includes("Ganti ketua proyek")) {
    return "Ganti ketua proyek melalui pengaturan proyek terlebih dahulu.";
  }

  if (error.message.includes("Pelaksana tugas")) {
    return "Ganti atau kosongkan pelaksana tugas terlebih dahulu.";
  }

  if (error.message.includes("row-level security")) {
    return "Anda tidak berwenang melakukan perubahan ini.";
  }

  return fallback;
}

function revalidateProject(projectId: string) {
  revalidatePath("/projects");
  revalidatePath(`/projects/${projectId}`);
  revalidatePath("/tugas");
  revalidatePath("/kalender");
}

export async function createProject(
  values: ProjectDraft,
): Promise<ProjectCreateResult> {
  const parsed = projectDraftSchema.safeParse(values);

  if (!parsed.success) {
    return { ok: false, error: "Data proyek belum lengkap atau tidak valid." };
  }

  const profile = await requireProfile();
  const supabase = await createClient();
  const projectId = crypto.randomUUID();

  // Insert without returning: the select policy cannot see the new project
  // before projects_add_lead creates its membership row in the same statement.
  const { error } = await supabase.from("projects").insert({
    id: projectId,
    name: parsed.data.name,
    code: parsed.data.code,
    description: parsed.data.description || null,
    unit_id: parsed.data.unit_id,
    lead_id: parsed.data.lead_id,
    status: parsed.data.status,
    start_date: parsed.data.start_date,
    due_date: parsed.data.due_date,
    created_by: profile.id,
  });

  if (error) {
    console.error("createProject: failed", error.message);
    return {
      ok: false,
      error: describeProjectError(error, "Proyek gagal dibuat. Coba lagi."),
    };
  }

  const memberIds = [...new Set(parsed.data.member_ids)].filter(
    (userId) => userId !== parsed.data.lead_id,
  );

  if (memberIds.length > 0) {
    const { error: memberError } = await supabase
      .from("project_members")
      .upsert(
        memberIds.map((userId) => ({
          project_id: projectId,
          user_id: userId,
          role: "member" as const,
          added_by: profile.id,
        })),
        { onConflict: "project_id,user_id", ignoreDuplicates: true },
      );

    if (memberError) {
      console.error("createProject: members failed", memberError.message);
      revalidateProject(projectId);
      return {
        ok: true,
        id: projectId,
        warning:
          "Proyek dibuat, tetapi sebagian anggota awal gagal ditambahkan. Tambahkan lewat tab Anggota.",
      };
    }
  }

  revalidateProject(projectId);

  return { ok: true, id: projectId };
}

export async function updateProject(
  projectId: string,
  values: ProjectDraft,
): Promise<ProjectResult> {
  const parsedId = uuid.safeParse(projectId);
  const parsed = projectDraftSchema.safeParse(values);

  if (!parsedId.success || !parsed.success) {
    return { ok: false, error: "Data proyek belum lengkap atau tidak valid." };
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from("projects")
    .update({
      name: parsed.data.name,
      code: parsed.data.code,
      description: parsed.data.description || null,
      unit_id: parsed.data.unit_id,
      lead_id: parsed.data.lead_id,
      status: parsed.data.status,
      start_date: parsed.data.start_date,
      due_date: parsed.data.due_date,
    })
    .eq("id", parsedId.data);

  if (error) {
    console.error("updateProject: failed", error.message);
    return {
      ok: false,
      error: describeProjectError(error, "Proyek gagal diperbarui. Coba lagi."),
    };
  }

  revalidateProject(parsedId.data);

  return { ok: true };
}

export async function setProjectArchived(
  projectId: string,
  archived: boolean,
): Promise<ProjectResult> {
  const parsed = uuid.safeParse(projectId);

  if (!parsed.success) {
    return { ok: false, error: "Proyek tidak valid." };
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from("projects")
    .update({ archived_at: archived ? new Date().toISOString() : null })
    .eq("id", parsed.data);

  if (error) {
    console.error("setProjectArchived: failed", error.message);
    return {
      ok: false,
      error: describeProjectError(
        error,
        "Status arsip proyek gagal diubah. Coba lagi.",
      ),
    };
  }

  revalidateProject(parsed.data);

  return { ok: true };
}

export async function createMilestone(
  projectId: string,
  values: MilestoneDraft,
): Promise<ProjectResult> {
  const parsedId = uuid.safeParse(projectId);
  const parsed = milestoneDraftSchema.safeParse(values);

  if (!parsedId.success || !parsed.success) {
    return { ok: false, error: "Data milestone belum lengkap atau tidak valid." };
  }

  const profile = await requireProfile();
  const supabase = await createClient();

  const { error } = await supabase.from("milestones").insert({
    project_id: parsedId.data,
    title: parsed.data.title,
    due_date: parsed.data.due_date,
    sort_order: parsed.data.sort_order,
    created_by: profile.id,
  });

  if (error) {
    console.error("createMilestone: failed", error.message);
    return {
      ok: false,
      error: describeProjectError(error, "Milestone gagal dibuat. Coba lagi."),
    };
  }

  revalidateProject(parsedId.data);

  return { ok: true };
}

export async function updateMilestone(
  milestoneId: string,
  values: MilestoneDraft,
): Promise<ProjectResult> {
  const parsedId = uuid.safeParse(milestoneId);
  const parsed = milestoneDraftSchema.safeParse(values);

  if (!parsedId.success || !parsed.success) {
    return { ok: false, error: "Data milestone belum lengkap atau tidak valid." };
  }

  const supabase = await createClient();
  const { data: milestone, error: fetchError } = await supabase
    .from("milestones")
    .select("project_id")
    .eq("id", parsedId.data)
    .maybeSingle();

  if (fetchError || !milestone) {
    return { ok: false, error: "Milestone tidak ditemukan." };
  }

  const { error } = await supabase
    .from("milestones")
    .update({
      title: parsed.data.title,
      due_date: parsed.data.due_date,
      sort_order: parsed.data.sort_order,
    })
    .eq("id", parsedId.data);

  if (error) {
    console.error("updateMilestone: failed", error.message);
    return {
      ok: false,
      error: describeProjectError(
        error,
        "Milestone gagal diperbarui. Coba lagi.",
      ),
    };
  }

  revalidateProject(milestone.project_id);

  return { ok: true };
}

export async function setMilestoneStatus(
  milestoneId: string,
  status: "open" | "done",
): Promise<ProjectResult> {
  const parsedId = uuid.safeParse(milestoneId);
  const parsedStatus = milestoneStatusSchema.safeParse(status);

  if (!parsedId.success || !parsedStatus.success) {
    return { ok: false, error: "Milestone tidak valid." };
  }

  const supabase = await createClient();
  const { data: milestone, error: fetchError } = await supabase
    .from("milestones")
    .select("project_id")
    .eq("id", parsedId.data)
    .maybeSingle();

  if (fetchError || !milestone) {
    return { ok: false, error: "Milestone tidak ditemukan." };
  }

  const { error } = await supabase
    .from("milestones")
    .update({ status: parsedStatus.data })
    .eq("id", parsedId.data);

  if (error) {
    console.error("setMilestoneStatus: failed", error.message);
    return {
      ok: false,
      error: describeProjectError(
        error,
        "Status milestone gagal diubah. Coba lagi.",
      ),
    };
  }

  revalidateProject(milestone.project_id);

  return { ok: true };
}

export async function deleteMilestone(
  milestoneId: string,
): Promise<ProjectResult> {
  const parsed = uuid.safeParse(milestoneId);

  if (!parsed.success) {
    return { ok: false, error: "Milestone tidak valid." };
  }

  const supabase = await createClient();
  const { data: milestone, error: fetchError } = await supabase
    .from("milestones")
    .select("project_id")
    .eq("id", parsed.data)
    .maybeSingle();

  if (fetchError || !milestone) {
    return { ok: false, error: "Milestone tidak ditemukan." };
  }

  const { error } = await supabase
    .from("milestones")
    .delete()
    .eq("id", parsed.data);

  if (error) {
    console.error("deleteMilestone: failed", error.message);
    return {
      ok: false,
      error: describeProjectError(
        error,
        "Milestone gagal dihapus. Coba lagi.",
      ),
    };
  }

  revalidateProject(milestone.project_id);

  return { ok: true };
}

export async function addProjectMember(
  projectId: string,
  userId: string,
  role: "lead" | "member" | "viewer",
): Promise<ProjectResult> {
  const parsedProject = uuid.safeParse(projectId);
  const parsedUser = uuid.safeParse(userId);
  const parsedRole = projectRoleSchema.safeParse(role);

  if (
    !parsedProject.success ||
    !parsedUser.success ||
    !parsedRole.success
  ) {
    return { ok: false, error: "Data anggota belum lengkap atau tidak valid." };
  }

  const profile = await requireProfile();
  const supabase = await createClient();

  const { error } = await supabase.from("project_members").insert({
    project_id: parsedProject.data,
    user_id: parsedUser.data,
    role: parsedRole.data,
    added_by: profile.id,
  });

  if (error) {
    console.error("addProjectMember: failed", error.message);
    return {
      ok: false,
      error:
        error.code === "23505"
          ? "Pengguna ini sudah menjadi anggota proyek."
          : describeProjectError(
              error,
              "Anggota gagal ditambahkan. Coba lagi.",
            ),
    };
  }

  revalidateProject(parsedProject.data);

  return { ok: true };
}

export async function updateProjectMemberRole(
  projectId: string,
  userId: string,
  role: "lead" | "member" | "viewer",
): Promise<ProjectResult> {
  const parsedProject = uuid.safeParse(projectId);
  const parsedUser = uuid.safeParse(userId);
  const parsedRole = projectRoleSchema.safeParse(role);

  if (
    !parsedProject.success ||
    !parsedUser.success ||
    !parsedRole.success
  ) {
    return { ok: false, error: "Data anggota belum lengkap atau tidak valid." };
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from("project_members")
    .update({ role: parsedRole.data })
    .eq("project_id", parsedProject.data)
    .eq("user_id", parsedUser.data);

  if (error) {
    console.error("updateProjectMemberRole: failed", error.message);
    return {
      ok: false,
      error: describeProjectError(
        error,
        "Peran anggota gagal diubah. Coba lagi.",
      ),
    };
  }

  revalidateProject(parsedProject.data);

  return { ok: true };
}

/**
 * Removing someone who still owns tasks needs a destination. The caller sends
 * null for "clear PIC", and the task list in the dialog shows the impact first.
 */
export async function removeProjectMember(
  projectId: string,
  userId: string,
  replacementId: string | null,
): Promise<ProjectResult> {
  const parsedProject = uuid.safeParse(projectId);
  const parsedUser = uuid.safeParse(userId);
  const parsedReplacement =
    replacementId === null ? null : uuid.safeParse(replacementId);

  if (
    !parsedProject.success ||
    !parsedUser.success ||
    (parsedReplacement !== null && !parsedReplacement.success)
  ) {
    return { ok: false, error: "Data anggota belum lengkap atau tidak valid." };
  }

  const supabase = await createClient();

  const { data: tasks, error: taskError } = await supabase
    .from("tasks")
    .select("id")
    .eq("project_id", parsedProject.data)
    .eq("assignee_id", parsedUser.data);

  if (taskError) {
    return { ok: false, error: "Tugas anggota tidak dapat dibaca. Coba lagi." };
  }

  if ((tasks ?? []).length > 0) {
    if (parsedReplacement) {
      const { error: reassignError } = await supabase
        .from("tasks")
        .update({ assignee_id: parsedReplacement.data })
        .eq("project_id", parsedProject.data)
        .eq("assignee_id", parsedUser.data);

      if (reassignError) {
        console.error(
          "removeProjectMember: reassign failed",
          reassignError.message,
        );
        return {
          ok: false,
          error:
            "Pelaksana tugas gagal diganti. Pastikan pengganti adalah anggota proyek.",
        };
      }
    } else {
      const { error: clearError } = await supabase
        .from("tasks")
        .update({ assignee_id: null })
        .eq("project_id", parsedProject.data)
        .eq("assignee_id", parsedUser.data);

      if (clearError) {
        console.error("removeProjectMember: clear failed", clearError.message);
        return {
          ok: false,
          error: "Pelaksana tugas gagal dikosongkan. Coba lagi.",
        };
      }
    }
  }

  const { error } = await supabase
    .from("project_members")
    .delete()
    .eq("project_id", parsedProject.data)
    .eq("user_id", parsedUser.data);

  if (error) {
    console.error("removeProjectMember: failed", error.message);
    return {
      ok: false,
      error: describeProjectError(
        error,
        "Anggota gagal dikeluarkan. Coba lagi.",
      ),
    };
  }

  revalidateProject(parsedProject.data);

  return { ok: true };
}

export async function moveProjectTask(
  taskId: string,
  status: "todo" | "in_progress" | "done" | "cancelled",
  boardPosition: number,
): Promise<ProjectResult> {
  const parsedId = uuid.safeParse(taskId);
  const parsedStatus = taskStatusSchema.safeParse(status);

  if (
    !parsedId.success ||
    !parsedStatus.success ||
    !Number.isFinite(boardPosition)
  ) {
    return { ok: false, error: "Data perpindahan tugas tidak valid." };
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from("tasks")
    .update({ status: parsedStatus.data, board_position: boardPosition })
    .eq("id", parsedId.data);

  if (error) {
    console.error("moveProjectTask: failed", error.message);
    return {
      ok: false,
      error: describeProjectError(
        error,
        "Gagal memindahkan tugas. Coba lagi.",
      ),
    };
  }

  revalidatePath("/projects");
  revalidatePath("/tugas");

  return { ok: true };
}
