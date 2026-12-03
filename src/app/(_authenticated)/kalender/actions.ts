"use server";

import { format, isValid, parseISO } from "date-fns";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireProfile } from "@/lib/auth";
import { isLeader, seesAllTasks } from "@/lib/roles";
import { createClient } from "@/lib/supabase/server";

const dateString = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Format tanggal tidak valid.");

const updateDatesInput = z.object({
  taskId: z.string().uuid(),
  startDate: dateString,
  dueDate: dateString,
});

export type UpdateTaskDatesResult =
  | { ok: true }
  | { ok: false; error: string };

function isRealDate(value: string) {
  const date = parseISO(value);
  return isValid(date) && format(date, "yyyy-MM-dd") === value;
}

/**
 * Moves a task's dates. Dragging shifts both dates; resizing only moves due.
 * Only the creator, an all-seeing role, or a leader over the task's unit may
 * change dates, the same rule enforced by protect_task_fields in the database.
 */
export async function updateTaskDates(input: {
  taskId: string;
  startDate: string;
  dueDate: string;
}): Promise<UpdateTaskDatesResult> {
  const parsed = updateDatesInput.safeParse(input);

  if (!parsed.success) {
    return { ok: false, error: "Tanggal yang dikirim tidak valid." };
  }

  const { taskId, startDate, dueDate } = parsed.data;

  if (!isRealDate(startDate) || !isRealDate(dueDate)) {
    return { ok: false, error: "Tanggal yang dikirim tidak valid." };
  }

  if (dueDate < startDate) {
    return { ok: false, error: "Tenggat tidak boleh sebelum tanggal mulai." };
  }

  const profile = await requireProfile();
  const supabase = await createClient();

  const { data: task, error: fetchError } = await supabase
    .from("tasks")
    .select("id, creator_id, unit_id")
    .eq("id", taskId)
    .maybeSingle();

  if (fetchError) {
    console.error("updateTaskDates: failed to read task", fetchError.message);
    return { ok: false, error: "Tugas tidak dapat dibaca. Coba lagi." };
  }

  if (!task) {
    return { ok: false, error: "Tugas tidak ditemukan atau tidak dapat diakses." };
  }

  let allowed =
    seesAllTasks(profile.role) || task.creator_id === profile.id;

  if (!allowed && isLeader(profile.role)) {
    const { data: hasUnitAccess } = await supabase.rpc("can_access_unit", {
      target: task.unit_id,
    });
    allowed = hasUnitAccess === true;
  }

  if (!allowed) {
    return {
      ok: false,
      error: "Anda tidak berwenang mengubah tanggal tugas ini.",
    };
  }

  const { error: updateError } = await supabase
    .from("tasks")
    .update({ start_date: startDate, due_date: dueDate })
    .eq("id", taskId);

  if (updateError) {
    console.error("updateTaskDates: failed to update", updateError.message);
    return { ok: false, error: "Tanggal gagal disimpan. Coba lagi." };
  }

  revalidatePath("/kalender");

  return { ok: true };
}
