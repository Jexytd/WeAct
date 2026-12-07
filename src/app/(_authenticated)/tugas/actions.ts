"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireProfile } from "@/lib/auth";
import { canCreateTasks, isLeader, seesAllTasks } from "@/lib/roles";
import { createClient } from "@/lib/supabase/server";
import {
  subtaskDraftSchema,
  taskDraftSchema,
  taskProgressSchema,
  taskStatusSchema,
  type TaskCreateResult,
  type TaskDraft,
  type TaskResult,
  type SubtaskDraft,
} from "@/lib/task";

const uuid = z.uuid("Data yang dikirim tidak valid.");

type DbError = { code?: string; message: string } | null;

function describeTaskError(error: DbError, fallback: string) {
  if (!error) return fallback;

  if (error.code === "23503") {
    return "Unit atau pelaksana yang dipilih tidak valid.";
  }

  if (error.code === "23505") {
    return "Data ini sudah tercatat.";
  }

  if (error.message.includes("tasks_dates_check")) {
    return "Tenggat tidak boleh sebelum tanggal mulai.";
  }

  if (error.message.includes("Pelaksana hanya dapat")) {
    return "Pelaksana hanya dapat mengubah status dan progres tugas.";
  }

  if (error.message.includes("Pelaksana tugas harus menjadi anggota proyek")) {
    return "Pelaksana tugas harus menjadi anggota proyek.";
  }

  if (error.message.includes("peran pengamat tidak dapat menjadi pelaksana")) {
    return "Anggota dengan peran pengamat tidak dapat menjadi pelaksana.";
  }

  if (error.message.includes("Milestone harus berasal dari proyek")) {
    return "Milestone harus berasal dari proyek tugas yang sama.";
  }

  if (error.message.includes("Milestone hanya dapat dipakai")) {
    return "Pilih proyek terlebih dahulu sebelum memilih milestone.";
  }

  if (error.message.includes("Proyek tugas tidak ditemukan")) {
    return "Proyek tugas tidak ditemukan atau tidak dapat diakses.";
  }

  if (
    error.code === "42501" ||
    error.message.includes("row-level security")
  ) {
    return "Anda tidak berwenang mengubah tugas ini.";
  }

  return fallback;
}

function normalizeDescription(value: string) {
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

async function canAccessUnit(
  supabase: Awaited<ReturnType<typeof createClient>>,
  unitId: string,
) {
  const { data, error } = await supabase.rpc("can_access_unit", {
    target: unitId,
  });
  return !error && data === true;
}

async function canAssignTo(
  supabase: Awaited<ReturnType<typeof createClient>>,
  profileId: string,
) {
  const { data, error } = await supabase.rpc("can_assign_to", {
    target_profile: profileId,
  });
  return !error && data === true;
}

async function canEditTask(
  supabase: Awaited<ReturnType<typeof createClient>>,
  taskId: string,
) {
  const { data, error } = await supabase.rpc("can_edit_task", {
    target_task: taskId,
  });
  return !error && data === true;
}

async function canEditProjectTasks(
  supabase: Awaited<ReturnType<typeof createClient>>,
  projectId: string,
) {
  const { data, error } = await supabase.rpc("can_edit_project_tasks", {
    target_project: projectId,
  });
  return !error && data === true;
}

async function leadsTeam(
  supabase: Awaited<ReturnType<typeof createClient>>,
  profileId: string,
  teamId: string,
) {
  const { data, error } = await supabase.rpc("led_team_ids", {
    p_user: profileId,
  });
  return !error && Array.isArray(data) && data.includes(teamId);
}

async function isTeamMember(
  supabase: Awaited<ReturnType<typeof createClient>>,
  profileId: string,
  teamId: string,
) {
  const { data, error } = await supabase.rpc("is_team_member", {
    p_user: profileId,
    p_team: teamId,
  });
  return !error && data === true;
}

async function readTeamUnit(
  supabase: Awaited<ReturnType<typeof createClient>>,
  teamId: string,
) {
  const { data, error } = await supabase
    .from("teams")
    .select("id, unit_id, is_active")
    .eq("id", teamId)
    .maybeSingle();

  if (error) {
    console.error("readTeamUnit: failed to read team", error.message);
    return { ok: false as const, error: "Tim tidak dapat dibaca. Coba lagi." };
  }

  if (!data || !data.is_active) {
    return {
      ok: false as const,
      error: "Tim tidak ditemukan atau sudah nonaktif.",
    };
  }

  return { ok: true as const, unitId: data.unit_id };
}

function revalidateTask(taskId: string) {
  revalidatePath("/tugas");
  revalidatePath(`/tugas/${taskId}`);
  revalidatePath("/kalender");
}

export async function createTask(
  values: TaskDraft,
  parentTaskId: string | null = null,
): Promise<TaskCreateResult> {
  const parsed = taskDraftSchema.safeParse(values);

  if (!parsed.success) {
    return { ok: false, error: "Data tugas belum lengkap atau tidak valid." };
  }

  if (parentTaskId !== null && !uuid.safeParse(parentTaskId).success) {
    return { ok: false, error: "Induk tugas tidak valid." };
  }

  const profile = await requireProfile();
  const supabase = await createClient();
  let unitId = parsed.data.unit_id;
  let teamId = parsed.data.team_id;
  let parentId: string | null = null;
  let projectId = parsed.data.project_id;
  let milestoneId = parsed.data.milestone_id;

  if (parentTaskId) {
    const { data: parent, error: parentError } = await supabase
      .from("tasks")
      .select("id, unit_id, parent_task_id")
      .eq("id", parentTaskId)
      .maybeSingle();

    if (parentError) {
      console.error("createTask: failed to read parent", parentError.message);
      return { ok: false, error: "Induk tugas tidak dapat dibaca. Coba lagi." };
    }

    if (!parent) {
      return { ok: false, error: "Induk tugas tidak ditemukan." };
    }

    if (parent.parent_task_id) {
      return {
        ok: false,
        error: "Subtask tidak dapat memiliki subtask lagi.",
      };
    }

    unitId = parent.unit_id;
    teamId = null;
    parentId = parent.id;
    projectId = null;
    milestoneId = null;
  }

  let teamUnitId: string | null = null;
  let teamAccess = false;

  if (teamId) {
    const teamResult = await readTeamUnit(supabase, teamId);

    if (!teamResult.ok) {
      return { ok: false, error: teamResult.error };
    }

    teamUnitId = teamResult.unitId;
    unitId = teamUnitId;
    teamAccess = await leadsTeam(supabase, profile.id, teamId);

    if (
      parsed.data.assignee_id &&
      !seesAllTasks(profile.role) &&
      !(await isTeamMember(supabase, parsed.data.assignee_id, teamId))
    ) {
      return {
        ok: false,
        error: "Pelaksana yang dipilih bukan anggota tim ini.",
      };
    }
  }

  if (projectId) {
    const { data: project, error: projectError } = await supabase
      .from("projects")
      .select("id, unit_id")
      .eq("id", projectId)
      .maybeSingle();

    if (projectError) {
      console.error("createTask: failed to read project", projectError.message);
      return { ok: false, error: "Proyek tidak dapat dibaca. Coba lagi." };
    }

    if (!project) {
      return {
        ok: false,
        error: "Proyek tidak ditemukan atau tidak dapat diakses.",
      };
    }

    if (!(await canEditProjectTasks(supabase, projectId))) {
      return {
        ok: false,
        error: "Anda tidak berwenang menambah tugas di proyek ini.",
      };
    }

    if (teamUnitId && teamUnitId !== project.unit_id) {
      return {
        ok: false,
        error: "Tim yang dipilih bukan bagian dari unit proyek ini.",
      };
    }

    unitId = project.unit_id;
  } else if (!canCreateTasks(profile.role) && !teamAccess) {
    return {
      ok: false,
      error: "Hanya pimpinan yang dapat membuat tugas.",
    };
  }

  if (
    !projectId &&
    !teamAccess &&
    !(await canAccessUnit(supabase, unitId))
  ) {
    return {
      ok: false,
      error: "Anda tidak berwenang menugaskan di unit ini.",
    };
  }

  if (
    parsed.data.assignee_id &&
    !projectId &&
    !(await canAssignTo(supabase, parsed.data.assignee_id))
  ) {
    return {
      ok: false,
      error: "Pelaksana yang dipilih berada di luar jangkauan Anda.",
    };
  }

  const { data, error } = await supabase
    .from("tasks")
    .insert({
      title: parsed.data.title,
      description: normalizeDescription(parsed.data.description),
      unit_id: unitId,
      team_id: teamId,
      creator_id: profile.id,
      assignee_id: parsed.data.assignee_id,
      priority: parsed.data.priority,
      start_date: parsed.data.start_date,
      due_date: parsed.data.due_date,
      parent_task_id: parentId,
      project_id: projectId,
      milestone_id: milestoneId,
    })
    .select("id")
    .single();

  if (error || !data) {
    console.error("createTask: failed to insert", error?.message);
    return {
      ok: false,
      error: describeTaskError(error, "Tugas gagal dibuat. Coba lagi."),
    };
  }

  revalidateTask(data.id);

  return { ok: true, id: data.id };
}

export async function createSubtask(
  parentTaskId: string,
  values: SubtaskDraft,
): Promise<TaskCreateResult> {
  const parsedParent = uuid.safeParse(parentTaskId);
  const parsed = subtaskDraftSchema.safeParse(values);

  if (!parsedParent.success || !parsed.success) {
    return { ok: false, error: "Data subtask belum lengkap atau tidak valid." };
  }

  const profile = await requireProfile();

  if (!canCreateTasks(profile.role)) {
    return { ok: false, error: "Hanya pimpinan yang dapat membuat subtask." };
  }

  const supabase = await createClient();

  const { data: parent, error: parentError } = await supabase
    .from("tasks")
    .select("id, unit_id, parent_task_id")
    .eq("id", parsedParent.data)
    .maybeSingle();

  if (parentError) {
    console.error("createSubtask: failed to read parent", parentError.message);
    return { ok: false, error: "Induk tugas tidak dapat dibaca. Coba lagi." };
  }

  if (!parent) {
    return { ok: false, error: "Induk tugas tidak ditemukan." };
  }

  if (parent.parent_task_id) {
    return { ok: false, error: "Subtask tidak dapat memiliki subtask lagi." };
  }

  if (!(await canAccessUnit(supabase, parent.unit_id))) {
    return {
      ok: false,
      error: "Anda tidak berwenang menugaskan di unit ini.",
    };
  }

  if (
    parsed.data.assignee_id &&
    !(await canAssignTo(supabase, parsed.data.assignee_id))
  ) {
    return {
      ok: false,
      error: "Pelaksana yang dipilih berada di luar jangkauan Anda.",
    };
  }

  const { data, error } = await supabase
    .from("tasks")
    .insert({
      title: parsed.data.title,
      description: null,
      unit_id: parent.unit_id,
      creator_id: profile.id,
      assignee_id: parsed.data.assignee_id,
      priority: parsed.data.priority,
      start_date: parsed.data.start_date,
      due_date: parsed.data.due_date,
      parent_task_id: parent.id,
    })
    .select("id")
    .single();

  if (error || !data) {
    console.error("createSubtask: failed to insert", error?.message);
    return {
      ok: false,
      error: describeTaskError(error, "Subtask gagal dibuat. Coba lagi."),
    };
  }

  revalidateTask(parent.id);

  return { ok: true, id: data.id };
}

export async function updateTask(
  taskId: string,
  values: TaskDraft,
): Promise<TaskResult> {
  const parsedId = uuid.safeParse(taskId);
  const parsed = taskDraftSchema.safeParse(values);

  if (!parsedId.success || !parsed.success) {
    return { ok: false, error: "Data tugas belum lengkap atau tidak valid." };
  }

  const profile = await requireProfile();
  const supabase = await createClient();

  const { data: task, error: fetchError } = await supabase
    .from("tasks")
    .select("id, creator_id, unit_id, team_id, parent_task_id, project_id")
    .eq("id", parsedId.data)
    .maybeSingle();

  if (fetchError) {
    console.error("updateTask: failed to read task", fetchError.message);
    return { ok: false, error: "Tugas tidak dapat dibaca. Coba lagi." };
  }

  if (!task) {
    return {
      ok: false,
      error: "Tugas tidak ditemukan atau tidak dapat diakses.",
    };
  }

  const currentProjectEditable = task.project_id
    ? await canEditProjectTasks(supabase, task.project_id)
    : false;
  const targetProjectEditable = parsed.data.project_id
    ? await canEditProjectTasks(supabase, parsed.data.project_id)
    : false;

  const allowed =
    seesAllTasks(profile.role) ||
    task.creator_id === profile.id ||
    (isLeader(profile.role) && (await canAccessUnit(supabase, task.unit_id))) ||
    (task.team_id !== null &&
      (await leadsTeam(supabase, profile.id, task.team_id))) ||
    currentProjectEditable ||
    targetProjectEditable;

  if (!allowed) {
    return { ok: false, error: "Anda tidak berwenang mengubah tugas ini." };
  }

  const projectId = task.parent_task_id ? null : parsed.data.project_id;
  const milestoneId = projectId ? parsed.data.milestone_id : null;
  const teamId = task.parent_task_id
    ? task.team_id
    : parsed.data.team_id;
  let unitId = task.parent_task_id ? task.unit_id : parsed.data.unit_id;

  let teamUnitId: string | null = null;
  let teamAccess = false;

  if (teamId) {
    const teamResult = await readTeamUnit(supabase, teamId);

    if (!teamResult.ok) {
      return { ok: false, error: teamResult.error };
    }

    teamUnitId = teamResult.unitId;
    teamAccess = await leadsTeam(supabase, profile.id, teamId);

    if (
      parsed.data.assignee_id &&
      !seesAllTasks(profile.role) &&
      !(await isTeamMember(supabase, parsed.data.assignee_id, teamId))
    ) {
      return {
        ok: false,
        error: "Pelaksana yang dipilih bukan anggota tim ini.",
      };
    }
  }

  if (projectId) {
    const { data: project, error: projectError } = await supabase
      .from("projects")
      .select("id, unit_id")
      .eq("id", projectId)
      .maybeSingle();

    if (projectError) {
      console.error("updateTask: failed to read project", projectError.message);
      return { ok: false, error: "Proyek tidak dapat dibaca. Coba lagi." };
    }

    if (!project) {
      return {
        ok: false,
        error: "Proyek tidak ditemukan atau tidak dapat diakses.",
      };
    }

    if (!(await canEditProjectTasks(supabase, projectId))) {
      return {
        ok: false,
        error: "Anda tidak berwenang mengubah tugas di proyek ini.",
      };
    }

    if (teamUnitId && teamUnitId !== project.unit_id) {
      return {
        ok: false,
        error: "Tim yang dipilih bukan bagian dari unit proyek ini.",
      };
    }

    unitId = project.unit_id;
    if (teamUnitId) unitId = teamUnitId;
  } else {
    if (teamUnitId) unitId = teamUnitId;

    if (!teamAccess && !(await canAccessUnit(supabase, unitId))) {
      return {
        ok: false,
        error: "Anda tidak berwenang menugaskan di unit ini.",
      };
    }
  }

  if (
    parsed.data.assignee_id &&
    !projectId &&
    !(await canAssignTo(supabase, parsed.data.assignee_id))
  ) {
    return {
      ok: false,
      error: "Pelaksana yang dipilih berada di luar jangkauan Anda.",
    };
  }

  const { error: updateError } = await supabase
    .from("tasks")
    .update({
      title: parsed.data.title,
      description: normalizeDescription(parsed.data.description),
      unit_id: unitId,
      team_id: teamId,
      assignee_id: parsed.data.assignee_id,
      priority: parsed.data.priority,
      start_date: parsed.data.start_date,
      due_date: parsed.data.due_date,
      project_id: projectId,
      milestone_id: milestoneId,
    })
    .eq("id", task.id);

  if (updateError) {
    console.error("updateTask: failed to update", updateError.message);
    return {
      ok: false,
      error: describeTaskError(updateError, "Perubahan gagal disimpan."),
    };
  }

  revalidateTask(task.id);

  return { ok: true };
}

export async function updateTaskStatus(
  taskId: string,
  status: string,
): Promise<TaskResult> {
  const parsedId = uuid.safeParse(taskId);
  const parsedStatus = taskStatusSchema.safeParse(status);

  if (!parsedId.success || !parsedStatus.success) {
    return { ok: false, error: "Status yang dikirim tidak valid." };
  }

  const supabase = await createClient();

  if (!(await canEditTask(supabase, parsedId.data))) {
    return { ok: false, error: "Anda tidak berwenang mengubah status tugas ini." };
  }

  const { error } = await supabase
    .from("tasks")
    .update({ status: parsedStatus.data })
    .eq("id", parsedId.data);

  if (error) {
    console.error("updateTaskStatus: failed to update", error.message);
    return {
      ok: false,
      error: describeTaskError(error, "Status gagal disimpan. Coba lagi."),
    };
  }

  revalidateTask(parsedId.data);

  return { ok: true };
}

export async function updateTaskProgress(
  taskId: string,
  progress: number | null,
): Promise<TaskResult> {
  const parsedId = uuid.safeParse(taskId);
  const parsedProgress = taskProgressSchema.safeParse(progress);

  if (!parsedId.success || !parsedProgress.success) {
    return { ok: false, error: "Progres harus berupa angka 0 sampai 100." };
  }

  const supabase = await createClient();

  if (!(await canEditTask(supabase, parsedId.data))) {
    return { ok: false, error: "Anda tidak berwenang mengubah progres tugas ini." };
  }

  const { data: task, error: fetchError } = await supabase
    .from("tasks")
    .select("status")
    .eq("id", parsedId.data)
    .maybeSingle();

  if (fetchError) {
    console.error("updateTaskProgress: failed to read task", fetchError.message);
    return { ok: false, error: "Tugas tidak dapat dibaca. Coba lagi." };
  }

  if (!task) {
    return { ok: false, error: "Tugas tidak ditemukan." };
  }

  const nextProgress =
    task.status === "done" ? 100 : parsedProgress.data;

  const { error } = await supabase
    .from("tasks")
    .update({ progress: nextProgress })
    .eq("id", parsedId.data);

  if (error) {
    console.error("updateTaskProgress: failed to update", error.message);
    return {
      ok: false,
      error: describeTaskError(error, "Progres gagal disimpan. Coba lagi."),
    };
  }

  revalidateTask(parsedId.data);

  return { ok: true };
}

export async function addCollaborator(
  taskId: string,
  profileId: string,
): Promise<TaskResult> {
  const parsedTask = uuid.safeParse(taskId);
  const parsedProfile = uuid.safeParse(profileId);

  if (!parsedTask.success || !parsedProfile.success) {
    return { ok: false, error: "Data kolaborator tidak valid." };
  }

  const supabase = await createClient();

  if (!(await canEditTask(supabase, parsedTask.data))) {
    return {
      ok: false,
      error: "Anda tidak berwenang mengubah kolaborator tugas ini.",
    };
  }

  const { data: person, error: personError } = await supabase
    .from("profiles")
    .select("id, is_active")
    .eq("id", parsedProfile.data)
    .maybeSingle();

  if (personError) {
    console.error("addCollaborator: failed to read profile", personError.message);
    return { ok: false, error: "Profil tidak dapat dibaca. Coba lagi." };
  }

  if (!person || !person.is_active) {
    return { ok: false, error: "Kolaborator tidak ditemukan atau tidak aktif." };
  }

  const profile = await requireProfile();

  const { error } = await supabase.from("task_collaborators").insert({
    task_id: parsedTask.data,
    profile_id: parsedProfile.data,
    added_by: profile.id,
  });

  if (error) {
    if (error.code === "23505") {
      return { ok: false, error: "Orang ini sudah menjadi kolaborator." };
    }

    console.error("addCollaborator: failed to insert", error.message);
    return {
      ok: false,
      error: describeTaskError(error, "Kolaborator gagal ditambahkan."),
    };
  }

  revalidateTask(parsedTask.data);

  return { ok: true };
}

export async function removeCollaborator(
  taskId: string,
  profileId: string,
): Promise<TaskResult> {
  const parsedTask = uuid.safeParse(taskId);
  const parsedProfile = uuid.safeParse(profileId);

  if (!parsedTask.success || !parsedProfile.success) {
    return { ok: false, error: "Data kolaborator tidak valid." };
  }

  const supabase = await createClient();

  if (!(await canEditTask(supabase, parsedTask.data))) {
    return {
      ok: false,
      error: "Anda tidak berwenang mengubah kolaborator tugas ini.",
    };
  }

  const { error } = await supabase
    .from("task_collaborators")
    .delete()
    .eq("task_id", parsedTask.data)
    .eq("profile_id", parsedProfile.data);

  if (error) {
    console.error("removeCollaborator: failed to delete", error.message);
    return {
      ok: false,
      error: describeTaskError(error, "Kolaborator gagal dikeluarkan."),
    };
  }

  revalidateTask(parsedTask.data);

  return { ok: true };
}

export async function deleteTask(taskId: string): Promise<TaskResult> {
  const parsedId = uuid.safeParse(taskId);

  if (!parsedId.success) {
    return { ok: false, error: "Tugas tidak valid." };
  }

  const profile = await requireProfile();
  const supabase = await createClient();

  const { data: task, error: fetchError } = await supabase
    .from("tasks")
    .select("id, creator_id, unit_id, team_id")
    .eq("id", parsedId.data)
    .maybeSingle();

  if (fetchError) {
    console.error("deleteTask: failed to read task", fetchError.message);
    return { ok: false, error: "Tugas tidak dapat dibaca. Coba lagi." };
  }

  if (!task) {
    return {
      ok: false,
      error: "Tugas tidak ditemukan atau tidak dapat diakses.",
    };
  }

  const allowed =
    seesAllTasks(profile.role) ||
    task.creator_id === profile.id ||
    (isLeader(profile.role) && (await canAccessUnit(supabase, task.unit_id))) ||
    (task.team_id !== null &&
      (await leadsTeam(supabase, profile.id, task.team_id)));

  if (!allowed) {
    return { ok: false, error: "Anda tidak berwenang menghapus tugas ini." };
  }

  const { error } = await supabase
    .from("tasks")
    .delete()
    .eq("id", task.id);

  if (error) {
    console.error("deleteTask: failed to delete", error.message);
    return {
      ok: false,
      error: describeTaskError(error, "Tugas gagal dihapus. Coba lagi."),
    };
  }

  revalidateTask(task.id);

  return { ok: true };
}
