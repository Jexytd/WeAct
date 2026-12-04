"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireProfile } from "@/lib/auth";
import {
  APPROVAL_ATTACHMENT_BUCKET,
  MAX_APPROVAL_ATTACHMENT_SIZE,
  approvalAttachmentPath,
  approvalFlowDraftSchema,
  approvalRejectSchema,
  approvalRequestDraftSchema,
  approvalReturnSchema,
  isApprovalAttachmentPath,
  resolveApprovalAttachmentMime,
  type ApprovalFlowDraft,
  type ApprovalPreviewStep,
  type ApprovalRequestDraft,
  type ApprovalSubjectOption,
  type ApprovalSubjectType,
} from "@/lib/approvals";
import {
  fetchApprovalPreview,
  searchApprovalSubjects,
} from "@/lib/approvals.server";
import { createClient } from "@/lib/supabase/server";

type DbError = { code?: string; message: string; details?: string } | null;

type ActionResult = { ok: true } | { ok: false; error: string };

const uuid = z.uuid("Data yang dikirim tidak valid.");

function describeApprovalError(error: DbError, fallback: string) {
  if (!error) return fallback;

  if (error.code === "42501" || /row-level security/i.test(error.message)) {
    return "Anda tidak berwenang melakukan tindakan ini.";
  }

  if (error.code === "23505" && /code/i.test(error.message)) {
    return "Kode pengajuan bentrok. Coba lagi.";
  }

  if (error.code === "23505") {
    return "Data ini sudah ada.";
  }

  if (error.code === "P0001" || /^[A-Z][^:]*[.!]$/.test(error.message)) {
    return error.message;
  }

  return fallback;
}

function revalidateApprovals(requestId?: string) {
  revalidatePath("/approvals");
  revalidatePath("/kalender");

  if (requestId) revalidatePath(`/approvals/${requestId}`);

  revalidatePath("/", "layout");
}

// ---------------------------------------------------------------------------
// Draf pengajuan
// ---------------------------------------------------------------------------

export type ApprovalSaveInput = ApprovalRequestDraft & {
  request_id: string | null;
};

export async function saveApprovalRequest(
  input: ApprovalSaveInput,
): Promise<{ ok: true; request_id: string } | { ok: false; error: string }> {
  const parsed = approvalRequestDraftSchema
    .extend({ request_id: z.uuid().nullable() })
    .safeParse(input);

  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Pengajuan tidak valid.",
    };
  }

  const profile = await requireProfile();

  if (!profile.unit_id) {
    return {
      ok: false,
      error: "Unit Anda belum diatur. Hubungi admin sebelum membuat pengajuan.",
    };
  }

  const supabase = await createClient();

  const { data: flow, error: flowError } = await supabase
    .from("approval_flows")
    .select("id, name, subject_type, is_active")
    .eq("id", parsed.data.flow_id)
    .maybeSingle();

  if (flowError) {
    console.error("saveApprovalRequest: failed to read flow", flowError.message);
    return { ok: false, error: "Alur persetujuan belum dapat dibaca. Coba lagi." };
  }

  if (!flow || !flow.is_active) {
    return {
      ok: false,
      error: "Alur persetujuan ini sudah tidak aktif. Pilih alur lain.",
    };
  }

  if (flow.subject_type !== "general" && flow.subject_type !== parsed.data.subject_type) {
    return {
      ok: false,
      error: "Alur ini tidak berlaku untuk jenis subjek yang dipilih.",
    };
  }

  const payload = {
    flow_id: parsed.data.flow_id,
    flow_name: flow.name,
    title: parsed.data.title,
    description: parsed.data.description,
    subject_type: parsed.data.subject_type,
    subject_id:
      parsed.data.subject_type === "general" ? null : parsed.data.subject_id,
    subject_version_id:
      parsed.data.subject_type === "document"
        ? parsed.data.subject_version_id ?? null
        : null,
  };

  if (parsed.data.request_id) {
    const { error } = await supabase
      .from("approval_requests")
      .update(payload)
      .eq("id", parsed.data.request_id);

    if (error) {
      console.error("saveApprovalRequest: failed to update", error.message);
      return {
        ok: false,
        error: describeApprovalError(
          error,
          "Draf pengajuan gagal disimpan. Coba lagi.",
        ),
      };
    }

    revalidateApprovals(parsed.data.request_id);
    return { ok: true, request_id: parsed.data.request_id };
  }

  const { data: created, error } = await supabase
    .from("approval_requests")
    .insert({
      ...payload,
      requester_id: profile.id,
      unit_id: profile.unit_id,
    })
    .select("id")
    .single();

  if (error || !created) {
    console.error("saveApprovalRequest: failed to insert", error?.message);
    return {
      ok: false,
      error: describeApprovalError(
        error,
        "Draf pengajuan gagal disimpan. Coba lagi.",
      ),
    };
  }

  revalidateApprovals(created.id);
  return { ok: true, request_id: created.id };
}

// ---------------------------------------------------------------------------
// Lampiran
// ---------------------------------------------------------------------------

const prepareAttachmentSchema = z.object({
  request_id: z.uuid("Pengajuan tidak valid."),
  file_name: z
    .string()
    .trim()
    .min(1, "Nama berkas wajib diisi.")
    .max(255, "Nama berkas maksimal 255 karakter."),
  mime_type: z.string().min(1, "Jenis berkas tidak dikenal."),
  size: z
    .number()
    .int()
    .positive("Berkas kosong tidak dapat diunggah.")
    .max(MAX_APPROVAL_ATTACHMENT_SIZE, "Ukuran berkas maksimal 20 MB."),
});

async function loadEditableRequest(requestId: string) {
  const supabase = await createClient();
  const profile = await requireProfile();

  const { data } = await supabase
    .from("approval_requests")
    .select("id, requester_id, status")
    .eq("id", requestId)
    .maybeSingle();

  if (!data || data.requester_id !== profile.id) {
    return { supabase, error: "Pengajuan tidak ditemukan." as string };
  }

  if (data.status !== "draft" && data.status !== "revision") {
    return {
      supabase,
      error: "Lampiran hanya dapat diubah pada draf atau pengajuan yang perlu revisi.",
    };
  }

  return { supabase, error: null };
}

export async function prepareApprovalAttachment(input: {
  request_id: string;
  file_name: string;
  mime_type: string;
  size: number;
}): Promise<
  | { ok: true; path: string; signed_url: string; mime_type: string }
  | { ok: false; error: string }
> {
  const parsed = prepareAttachmentSchema.safeParse(input);

  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Berkas tidak valid.",
    };
  }

  const canonicalMime = resolveApprovalAttachmentMime({
    name: parsed.data.file_name,
    type: parsed.data.mime_type,
  });

  if (!canonicalMime) {
    return { ok: false, error: "Jenis berkas tidak didukung." };
  }

  const editable = await loadEditableRequest(parsed.data.request_id);

  if (editable.error) return { ok: false, error: editable.error };

  const path = approvalAttachmentPath(
    parsed.data.request_id,
    parsed.data.file_name,
  );

  const { data: signed, error } = await editable.supabase.storage
    .from(APPROVAL_ATTACHMENT_BUCKET)
    .createSignedUploadUrl(path);

  if (error || !signed) {
    console.error("prepareApprovalAttachment: failed to sign", error?.message);
    return {
      ok: false,
      error: "Unggahan belum dapat disiapkan. Coba lagi.",
    };
  }

  return {
    ok: true,
    path,
    signed_url: signed.signedUrl,
    mime_type: canonicalMime,
  };
}

const finalizeAttachmentSchema = z.object({
  request_id: z.uuid("Pengajuan tidak valid."),
  path: z.string().min(1, "Lokasi berkas tidak valid."),
  file_name: z
    .string()
    .trim()
    .min(1, "Nama berkas wajib diisi.")
    .max(255, "Nama berkas maksimal 255 karakter."),
  mime_type: z.string().min(1, "Jenis berkas tidak dikenal."),
});

export async function finalizeApprovalAttachment(input: {
  request_id: string;
  path: string;
  file_name: string;
  mime_type: string;
}): Promise<{ ok: true; attachment_id: string } | { ok: false; error: string }> {
  const parsed = finalizeAttachmentSchema.safeParse(input);

  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Berkas tidak valid.",
    };
  }

  if (!isApprovalAttachmentPath(parsed.data.path, parsed.data.request_id)) {
    return { ok: false, error: "Lokasi berkas tidak valid." };
  }

  const canonicalMime = resolveApprovalAttachmentMime({
    name: parsed.data.file_name,
    type: parsed.data.mime_type,
  });

  if (!canonicalMime || canonicalMime !== parsed.data.mime_type) {
    return { ok: false, error: "Jenis berkas tidak didukung." };
  }

  const editable = await loadEditableRequest(parsed.data.request_id);

  if (editable.error) return { ok: false, error: editable.error };

  const { data: info, error: infoError } = await editable.supabase.storage
    .from(APPROVAL_ATTACHMENT_BUCKET)
    .info(parsed.data.path);

  if (infoError || !info) {
    console.error("finalizeApprovalAttachment: failed to inspect", infoError?.message);
    return {
      ok: false,
      error: "Berkas belum selesai diunggah. Coba lagi.",
    };
  }

  const size = Number((info as unknown as Record<string, unknown>).size ?? 0);

  if (!Number.isFinite(size) || size <= 0) {
    await editable.supabase.storage
      .from(APPROVAL_ATTACHMENT_BUCKET)
      .remove([parsed.data.path]);
    return { ok: false, error: "Berkas kosong tidak dapat disimpan." };
  }

  if (size > MAX_APPROVAL_ATTACHMENT_SIZE) {
    await editable.supabase.storage
      .from(APPROVAL_ATTACHMENT_BUCKET)
      .remove([parsed.data.path]);
    return { ok: false, error: "Ukuran berkas maksimal 20 MB." };
  }

  const profile = await requireProfile();

  const { data: created, error } = await editable.supabase
    .from("approval_attachments")
    .insert({
      request_id: parsed.data.request_id,
      file_path: parsed.data.path,
      file_name: parsed.data.file_name,
      mime_type: canonicalMime,
      size,
      uploaded_by: profile.id,
    })
    .select("id")
    .single();

  if (error || !created) {
    console.error("finalizeApprovalAttachment: failed to insert", error?.message);
    await editable.supabase.storage
      .from(APPROVAL_ATTACHMENT_BUCKET)
      .remove([parsed.data.path]);
    return {
      ok: false,
      error: describeApprovalError(
        error,
        "Lampiran gagal disimpan. Coba lagi.",
      ),
    };
  }

  revalidateApprovals(parsed.data.request_id);
  return { ok: true, attachment_id: created.id };
}

export async function discardApprovalUpload(
  requestId: string,
  path: string,
): Promise<ActionResult> {
  if (!uuid.safeParse(requestId).success) {
    return { ok: false, error: "Pengajuan tidak valid." };
  }

  if (!isApprovalAttachmentPath(path, requestId)) {
    return { ok: false, error: "Lokasi berkas tidak valid." };
  }

  const editable = await loadEditableRequest(requestId);

  if (editable.error) return { ok: false, error: editable.error };

  const { error } = await editable.supabase.storage
    .from(APPROVAL_ATTACHMENT_BUCKET)
    .remove([path]);

  if (error) {
    console.error("discardApprovalUpload: failed", error.message);
  }

  return { ok: true };
}

export async function deleteApprovalAttachment(
  attachmentId: string,
): Promise<ActionResult> {
  if (!uuid.safeParse(attachmentId).success) {
    return { ok: false, error: "Lampiran tidak valid." };
  }

  const supabase = await createClient();
  const { data: attachment } = await supabase
    .from("approval_attachments")
    .select("id, request_id, file_path")
    .eq("id", attachmentId)
    .maybeSingle();

  if (!attachment) {
    return { ok: false, error: "Lampiran tidak ditemukan." };
  }

  const editable = await loadEditableRequest(attachment.request_id);

  if (editable.error) return { ok: false, error: editable.error };

  const { error } = await editable.supabase
    .from("approval_attachments")
    .delete()
    .eq("id", attachmentId);

  if (error) {
    console.error("deleteApprovalAttachment: failed", error.message);
    return {
      ok: false,
      error: describeApprovalError(error, "Lampiran gagal dihapus. Coba lagi."),
    };
  }

  const { error: storageError } = await editable.supabase.storage
    .from(APPROVAL_ATTACHMENT_BUCKET)
    .remove([attachment.file_path]);

  if (storageError) {
    console.error(
      "deleteApprovalAttachment: failed to remove object",
      storageError.message,
    );
  }

  revalidateApprovals(attachment.request_id);
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Transisi status
// ---------------------------------------------------------------------------

async function runRequestTransition(
  requestId: string,
  run: (supabase: Awaited<ReturnType<typeof createClient>>) => PromiseLike<{
    error: DbError;
  }>,
  fallback: string,
): Promise<ActionResult> {
  if (!uuid.safeParse(requestId).success) {
    return { ok: false, error: "Pengajuan tidak valid." };
  }

  const supabase = await createClient();
  const { error } = await run(supabase);

  if (error) {
    console.error("runRequestTransition: failed", error.message);
    return { ok: false, error: describeApprovalError(error, fallback) };
  }

  revalidateApprovals(requestId);
  return { ok: true };
}

export async function submitApprovalRequest(
  requestId: string,
): Promise<ActionResult> {
  return runRequestTransition(
    requestId,
    (supabase) => supabase.rpc("submit_approval", { p_request_id: requestId }),
    "Pengajuan gagal dikirim. Coba lagi.",
  );
}

export async function approveApprovalStep(
  requestId: string,
  stepOrder: number,
  note?: string,
): Promise<ActionResult> {
  if (!uuid.safeParse(requestId).success || !Number.isInteger(stepOrder)) {
    return { ok: false, error: "Data persetujuan tidak valid." };
  }

  return runRequestTransition(
    requestId,
    (supabase) =>
      supabase.rpc("approve_step", {
        p_request_id: requestId,
        p_step_order: stepOrder,
        p_note: note?.trim() ? note.trim() : undefined,
      }),
    "Persetujuan gagal disimpan. Coba lagi.",
  );
}

export async function rejectApprovalStep(
  requestId: string,
  stepOrder: number,
  note: string,
): Promise<ActionResult> {
  const parsed = approvalRejectSchema.safeParse({ note });

  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Catatan penolakan wajib diisi.",
    };
  }

  if (!uuid.safeParse(requestId).success || !Number.isInteger(stepOrder)) {
    return { ok: false, error: "Data persetujuan tidak valid." };
  }

  return runRequestTransition(
    requestId,
    (supabase) =>
      supabase.rpc("reject_step", {
        p_request_id: requestId,
        p_step_order: stepOrder,
        p_note: parsed.data.note,
      }),
    "Penolakan gagal disimpan. Coba lagi.",
  );
}

export async function returnApprovalStep(
  requestId: string,
  stepOrder: number,
  note: string,
): Promise<ActionResult> {
  const parsed = approvalReturnSchema.safeParse({ note });

  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Catatan pengembalian wajib diisi.",
    };
  }

  if (!uuid.safeParse(requestId).success || !Number.isInteger(stepOrder)) {
    return { ok: false, error: "Data persetujuan tidak valid." };
  }

  return runRequestTransition(
    requestId,
    (supabase) =>
      supabase.rpc("return_step", {
        p_request_id: requestId,
        p_step_order: stepOrder,
        p_note: parsed.data.note,
      }),
    "Pengembalian gagal disimpan. Coba lagi.",
  );
}

export async function cancelApprovalRequest(
  requestId: string,
  note?: string,
): Promise<ActionResult> {
  const parsed = z
    .string()
    .trim()
    .max(2000, "Catatan maksimal 2.000 karakter.")
    .safeParse(note ?? "");

  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Catatan tidak valid.",
    };
  }

  return runRequestTransition(
    requestId,
    (supabase) =>
      supabase.rpc("cancel_request", {
        p_request_id: requestId,
        p_note: parsed.data.length > 0 ? parsed.data : undefined,
      }),
    "Pengajuan gagal dibatalkan. Coba lagi.",
  );
}

// ---------------------------------------------------------------------------
// Pratinjau dan pencarian subjek
// ---------------------------------------------------------------------------

export async function previewApprovalFlowAction(
  flowId: string,
  subjectType: ApprovalSubjectType,
  subjectId: string | null,
): Promise<{ ok: true; steps: ApprovalPreviewStep[] } | { ok: false; error: string }> {
  if (!uuid.safeParse(flowId).success) {
    return { ok: false, error: "Alur persetujuan tidak valid." };
  }

  try {
    const steps = await fetchApprovalPreview(flowId, subjectType, subjectId);
    return { ok: true, steps };
  } catch (error) {
    console.error(
      "previewApprovalFlowAction: failed",
      error instanceof Error ? error.message : error,
    );
    return {
      ok: false,
      error: "Pratinjau penyetuju belum dapat dimuat. Coba lagi.",
    };
  }
}

export async function searchApprovalSubjectsAction(
  subjectType: ApprovalSubjectType,
  query: string,
): Promise<ApprovalSubjectOption[]> {
  if (subjectType === "general") return [];

  try {
    return await searchApprovalSubjects(subjectType, query);
  } catch (error) {
    console.error(
      "searchApprovalSubjectsAction: failed",
      error instanceof Error ? error.message : error,
    );
    return [];
  }
}

// ---------------------------------------------------------------------------
// Admin alur
// ---------------------------------------------------------------------------

export async function saveApprovalFlow(
  draft: ApprovalFlowDraft,
): Promise<
  | { ok: true; flow_id: string; duplicated: boolean }
  | { ok: false; error: string }
> {
  const parsed = approvalFlowDraftSchema.safeParse(draft);

  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Alur tidak valid.",
    };
  }

  const supabase = await createClient();

  const { data, error } = await supabase.rpc("save_approval_flow", {
    p_flow_id: parsed.data.id as string,
    p_name: parsed.data.name,
    p_description: parsed.data.description || "",
    p_subject_type: parsed.data.subject_type,
    p_unit_id: parsed.data.unit_id ?? undefined,
    p_steps: parsed.data.steps.map((step) => ({
      name: step.name,
      approver_type: step.approver_type,
      specific_user_id:
        step.approver_type === "specific_user" ? step.specific_user_id : null,
      position_id:
        step.approver_type === "position_in_unit" ? step.position_id : null,
    })),
  });

  if (error) {
    console.error("saveApprovalFlow: failed", error.message);
    return {
      ok: false,
      error: describeApprovalError(error, "Alur gagal disimpan. Coba lagi."),
    };
  }

  const row = Array.isArray(data) ? data[0] : data;

  if (!row?.saved_flow_id) {
    return { ok: false, error: "Alur gagal disimpan. Coba lagi." };
  }

  revalidatePath("/admin/approval-flows");
  revalidatePath("/approvals/new");
  revalidatePath("/approvals");

  return {
    ok: true,
    flow_id: row.saved_flow_id,
    duplicated: Boolean(row.duplicated),
  };
}

export async function setApprovalFlowActive(
  flowId: string,
  active: boolean,
): Promise<ActionResult> {
  if (!uuid.safeParse(flowId).success) {
    return { ok: false, error: "Alur persetujuan tidak valid." };
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("set_approval_flow_active", {
    p_flow_id: flowId,
    p_active: active,
  });

  if (error) {
    console.error("setApprovalFlowActive: failed", error.message);
    return {
      ok: false,
      error: describeApprovalError(error, "Status alur gagal diubah. Coba lagi."),
    };
  }

  revalidatePath("/admin/approval-flows");
  revalidatePath("/approvals/new");
  revalidatePath("/approvals");
  return { ok: true };
}

export async function deleteApprovalFlow(
  flowId: string,
): Promise<ActionResult> {
  if (!uuid.safeParse(flowId).success) {
    return { ok: false, error: "Alur persetujuan tidak valid." };
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("delete_approval_flow", {
    p_flow_id: flowId,
  });

  if (error) {
    console.error("deleteApprovalFlow: failed", error.message);
    return {
      ok: false,
      error: describeApprovalError(error, "Alur gagal dihapus. Coba lagi."),
    };
  }

  revalidatePath("/admin/approval-flows");
  revalidatePath("/approvals/new");
  revalidatePath("/approvals");
  return { ok: true };
}

export async function seedDefaultApprovalFlows(): Promise<
  { ok: true; created: number } | { ok: false; error: string }
> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("seed_default_approval_flows");

  if (error) {
    console.error("seedDefaultApprovalFlows: failed", error.message);
    return {
      ok: false,
      error: describeApprovalError(
        error,
        "Alur bawaan gagal dimuat. Coba lagi.",
      ),
    };
  }

  revalidatePath("/admin/approval-flows");
  revalidatePath("/approvals/new");
  revalidatePath("/approvals");

  return { ok: true, created: Number(data ?? 0) };
}
