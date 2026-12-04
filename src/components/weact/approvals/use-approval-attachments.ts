"use client";

import { useState } from "react";
import {
  MAX_APPROVAL_ATTACHMENT_SIZE,
  resolveApprovalAttachmentMime,
  type ApprovalAttachmentItem,
} from "@/lib/approvals";
import { putFileToSignedUrl } from "@/lib/documents-upload";
import {
  deleteApprovalAttachment,
  discardApprovalUpload,
  finalizeApprovalAttachment,
  prepareApprovalAttachment,
} from "@/app/(_authenticated)/approvals/actions";

export type PendingApprovalUpload = {
  key: string;
  file: File;
  mime: string;
  status: "queued" | "uploading" | "error";
  error?: string;
  progress: number;
};

function fileKey() {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export function useApprovalAttachments({
  initial,
  requestId,
}: {
  initial: ApprovalAttachmentItem[];
  requestId: string | null;
}) {
  const [attachments, setAttachments] =
    useState<ApprovalAttachmentItem[]>(initial);
  const [pending, setPending] = useState<PendingApprovalUpload[]>([]);
  const [error, setError] = useState<string | null>(null);

  function updatePending(
    key: string,
    patch: Partial<PendingApprovalUpload>,
  ) {
    setPending((current) =>
      current.map((entry) =>
        entry.key === key ? { ...entry, ...patch } : entry,
      ),
    );
  }

  async function uploadEntries(
    entries: PendingApprovalUpload[],
    activeRequestId: string,
  ) {
    let failed = 0;

    for (const entry of entries) {
      updatePending(entry.key, {
        status: "uploading",
        error: undefined,
        progress: 0,
      });

      try {
        const prepared = await prepareApprovalAttachment({
          request_id: activeRequestId,
          file_name: entry.file.name,
          mime_type: entry.mime,
          size: entry.file.size,
        });

        if (!prepared.ok) {
          throw new Error(prepared.error);
        }

        await putFileToSignedUrl(
          prepared.signed_url,
          entry.file,
          prepared.mime_type,
          (progress) => updatePending(entry.key, { progress }),
        );

        const finalized = await finalizeApprovalAttachment({
          request_id: activeRequestId,
          path: prepared.path,
          file_name: entry.file.name,
          mime_type: prepared.mime_type,
        });

        if (!finalized.ok) {
          await discardApprovalUpload(activeRequestId, prepared.path);
          throw new Error(finalized.error);
        }

        setAttachments((current) => [
          ...current,
          {
            id: finalized.attachment_id,
            file_name: entry.file.name,
            mime_type: entry.mime,
            size: entry.file.size,
            created_at: new Date().toISOString(),
            uploaded_by: "",
            uploader_name: null,
            url: null,
          },
        ]);
        setPending((current) =>
          current.filter((item) => item.key !== entry.key),
        );
      } catch (uploadError) {
        failed += 1;
        updatePending(entry.key, {
          status: "error",
          error:
            uploadError instanceof Error
              ? uploadError.message
              : "Berkas gagal diunggah.",
        });
      }
    }

    return failed;
  }

  async function addFiles(files: File[]) {
    setError(null);
    const accepted: PendingApprovalUpload[] = [];
    let firstError: string | null = null;

    for (const file of files) {
      const mime = resolveApprovalAttachmentMime({
        name: file.name,
        type: file.type,
      });

      if (!mime) {
        firstError ??= `${file.name}: jenis berkas tidak didukung.`;
        continue;
      }

      if (file.size <= 0) {
        firstError ??= `${file.name}: berkas kosong tidak dapat diunggah.`;
        continue;
      }

      if (file.size > MAX_APPROVAL_ATTACHMENT_SIZE) {
        firstError ??= `${file.name}: ukuran melebihi 20 MB.`;
        continue;
      }

      accepted.push({
        key: fileKey(),
        file,
        mime,
        status: "queued",
        progress: 0,
      });
    }

    if (firstError) setError(firstError);
    if (accepted.length === 0) return;

    setPending((current) => [...current, ...accepted]);

    if (requestId) {
      await uploadEntries(accepted, requestId);
    }
  }

  /** Upload every queued file after a new draft has been created. */
  async function flush(activeRequestId: string) {
    const entries = pending.filter(
      (entry) => entry.status !== "uploading",
    );

    if (entries.length === 0) return { ok: true, failed: 0 };

    const failed = await uploadEntries(entries, activeRequestId);
    return { ok: failed === 0, failed };
  }

  function removePending(key: string) {
    setPending((current) => current.filter((entry) => entry.key !== key));
  }

  async function removeAttachment(attachmentId: string) {
    const result = await deleteApprovalAttachment(attachmentId);

    if (!result.ok) {
      setError(result.error);
      return result;
    }

    setAttachments((current) =>
      current.filter((entry) => entry.id !== attachmentId),
    );
    return result;
  }

  const uploading = pending.some((entry) => entry.status === "uploading");

  return {
    attachments,
    pending,
    uploading,
    error,
    setError,
    addFiles,
    flush,
    removePending,
    removeAttachment,
  };
}
