"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Check,
  ClipboardCheck,
  FileText,
  Loader2,
  Search,
  Send,
  Trash2,
  TriangleAlert,
  Upload,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import {
  APPROVAL_ATTACHMENT_ACCEPT,
  APPROVAL_SUBJECT_LABELS,
  approvalFlowSubjectLabel,
  approvalRequestDraftSchema,
  flowAppliesToSubject,
  type ApprovalAttachmentItem,
  type ApprovalFlow,
  type ApprovalPreviewStep,
  type ApprovalStatus,
  type ApprovalSubjectOption,
  type ApprovalSubjectType,
} from "@/lib/approvals";
import { formatFileSize } from "@/lib/task-comment-text";
import {
  previewApprovalFlowAction,
  saveApprovalRequest,
  searchApprovalSubjectsAction,
  submitApprovalRequest,
} from "@/app/(_authenticated)/approvals/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useApprovalAttachments } from "@/components/weact/approvals/use-approval-attachments";

export type ApprovalFormRequest = {
  id: string;
  status: ApprovalStatus;
  title: string;
  description: string | null;
  flow_id: string;
  subject_type: string;
  subject_id: string | null;
  subject_version_id: string | null;
  subject_version_number?: number | null;
  subject_label: string | null;
};

type ApprovalRequestFormProps = {
  flows: ApprovalFlow[];
  request?: ApprovalFormRequest | null;
  attachments?: ApprovalAttachmentItem[];
  defaultSubject?: ApprovalSubjectOption | null;
  defaultTitle?: string;
  currentUserId: string;
  revisionNote?: string | null;
};

const SUBJECT_OPTIONS: ApprovalSubjectType[] = [
  "general",
  "task",
  "project",
  "document",
];

function normalizeSubjectType(value: string | null | undefined): ApprovalSubjectType {
  return (
    SUBJECT_OPTIONS.find((entry) => entry === value) ?? "general"
  );
}

function subjectTypeLabel(type: ApprovalSubjectType) {
  return APPROVAL_SUBJECT_LABELS[type];
}

export function ApprovalRequestForm({
  flows,
  request,
  attachments = [],
  defaultSubject = null,
  defaultTitle = "",
  currentUserId,
  revisionNote = null,
}: ApprovalRequestFormProps) {
  const router = useRouter();
  const isRevision = request?.status === "revision";

  const initialSubjectType = request
    ? normalizeSubjectType(request.subject_type)
    : (defaultSubject?.type ?? "general");

  const initialSubject = useMemo<ApprovalSubjectOption | null>(() => {
    if (defaultSubject) return defaultSubject;
    if (request && request.subject_id) {
      return {
        type: normalizeSubjectType(request.subject_type) as Exclude<
          ApprovalSubjectType,
          "general"
        >,
        id: request.subject_id,
        label: request.subject_label ?? "Subjek pengajuan",
        detail: request.subject_version_number
          ? `Versi ${request.subject_version_number}`
          : null,
        version_id: request.subject_version_id,
      };
    }
    return null;
  }, [defaultSubject, request]);

  const initialFlowId = useMemo(() => {
    if (request) return request.flow_id;
    const candidate = flows.find(
      (flow) => flow.is_active && flowAppliesToSubject(flow, initialSubjectType),
    );
    return candidate?.id ?? "";
  }, [flows, initialSubjectType, request]);

  const [requestId, setRequestId] = useState(request?.id ?? null);
  const [flowId, setFlowId] = useState(initialFlowId);
  const [title, setTitle] = useState(request?.title ?? defaultTitle);
  const [description, setDescription] = useState(request?.description ?? "");
  const [subjectType, setSubjectType] =
    useState<ApprovalSubjectType>(initialSubjectType);
  const [subject, setSubject] = useState<ApprovalSubjectOption | null>(
    initialSubject,
  );
  const [subjectQuery, setSubjectQuery] = useState("");
  const [subjectResults, setSubjectResults] = useState<ApprovalSubjectOption[]>(
    [],
  );
  const [subjectSearching, setSubjectSearching] = useState(false);
  const [preview, setPreview] = useState<ApprovalPreviewStep[]>([]);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [sending, setSending] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [deletingAttachmentId, setDeletingAttachmentId] = useState<
    string | null
  >(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const attachmentState = useApprovalAttachments({
    initial: attachments,
    requestId,
  });

  const selectableFlows = useMemo(
    () =>
      flows.filter(
        (flow) =>
          flowAppliesToSubject(flow, subjectType) &&
          (flow.is_active || flow.id === request?.flow_id),
      ),
    [flows, subjectType, request?.flow_id],
  );

  const selectedFlow = flows.find((flow) => flow.id === flowId) ?? null;

  useEffect(() => {
    let cancelled = false;

    async function loadPreview() {
      setFieldErrors({});
      setFormError(null);

      if (!flowId) {
        setPreview([]);
        setPreviewError(null);
        return;
      }

      setPreviewLoading(true);
      setPreviewError(null);

      const result = await previewApprovalFlowAction(
        flowId,
        subjectType,
        subjectType === "general" ? null : subject?.id ?? null,
      );

      if (cancelled) return;

      if (result.ok) {
        setPreview(result.steps);
      } else {
        setPreview([]);
        setPreviewError(result.error);
      }

      setPreviewLoading(false);
    }

    void loadPreview();

    return () => {
      cancelled = true;
    };
  }, [flowId, subjectType, subject?.id]);

  useEffect(() => {
    if (subjectType === "general" || subject) return;

    const needle = subjectQuery.trim();

    if (needle.length < 2) return;

    let cancelled = false;

    const timer = window.setTimeout(() => {
      setSubjectSearching(true);

      void searchApprovalSubjectsAction(subjectType, needle).then((rows) => {
        if (cancelled) return;
        setSubjectResults(rows);
        setSubjectSearching(false);
      });
    }, 300);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [subjectQuery, subjectType, subject]);

  function updateSubjectQuery(value: string) {
    setSubjectQuery(value);

    if (value.trim().length < 2) {
      setSubjectResults([]);
      setSubjectSearching(false);
    }
  }

  const missingSteps = preview.filter((step) => !step.approver_id);
  const previewReady =
    !previewLoading && !previewError && preview.length > 0;
  const subjectReady = subjectType === "general" || subject !== null;
  const submitDisabled =
    saving ||
    sending ||
    attachmentState.uploading ||
    !flowId ||
    !previewReady ||
    missingSteps.length > 0 ||
    !subjectReady;

  function changeSubjectType(next: ApprovalSubjectType) {
    setSubjectType(next);
    setSubject(null);
    setSubjectQuery("");
    setSubjectResults([]);
    setFieldErrors((current) => ({ ...current, subject_id: "" }));

    const candidate = flows.find(
      (flow) => flow.is_active && flowAppliesToSubject(flow, next),
    );

    if (
      !flowId ||
      !flows.some(
        (flow) => flow.id === flowId && flowAppliesToSubject(flow, next),
      )
    ) {
      setFlowId(candidate?.id ?? "");
    }
  }

  function chooseSubject(option: ApprovalSubjectOption) {
    setSubject(option);
    setSubjectQuery("");
    setSubjectResults([]);
    setFieldErrors((current) => ({ ...current, subject_id: "" }));

    if (!title.trim()) {
      setTitle(option.label);
    }
  }

  function validate() {
    const parsed = approvalRequestDraftSchema.safeParse({
      flow_id: flowId,
      title,
      description,
      subject_type: subjectType,
      subject_id: subjectType === "general" ? null : subject?.id ?? null,
      subject_version_id:
        subjectType === "document" ? subject?.version_id ?? null : null,
    });

    if (!parsed.success) {
      const next: Record<string, string> = {};

      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? "form");
        next[key] ??= issue.message;
      }

      setFieldErrors(next);
      setFormError("Periksa kembali data pengajuan.");
      return null;
    }

    setFieldErrors({});
    setFormError(null);
    return parsed.data;
  }

  async function persist() {
    const payload = validate();
    if (!payload) return null;

    setSaving(true);

    try {
      const saved = await saveApprovalRequest({
        request_id: requestId,
        ...payload,
      });

      if (!saved.ok) {
        setFormError(saved.error);
        return null;
      }

      setRequestId(saved.request_id);

      const flushed = await attachmentState.flush(saved.request_id);

      if (!flushed.ok) {
        toast.warning(
          "Draf tersimpan, tetapi sebagian lampiran gagal diunggah. Periksa daftar lampiran.",
        );
      }

      return saved.request_id;
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveDraft() {
    if (saving || sending) return;

    const id = await persist();
    if (!id) return;

    toast.success("Draf pengajuan disimpan.");
    router.push(`/approvals/${id}`);
    router.refresh();
  }

  async function handleConfirmSend() {
    if (sending) return;

    setSending(true);

    try {
      const id = await persist();
      if (!id) return;

      const result = await submitApprovalRequest(id);

      if (!result.ok) {
        setFormError(result.error);
        return;
      }

      setConfirmOpen(false);
      toast.success(
        isRevision ? "Pengajuan dikirim ulang." : "Pengajuan berhasil dikirim.",
      );
      router.push(`/approvals/${id}`);
      router.refresh();
    } finally {
      setSending(false);
    }
  }

  async function handleDeleteAttachment(attachmentId: string) {
    setDeletingAttachmentId(attachmentId);
    const result = await attachmentState.removeAttachment(attachmentId);
    setDeletingAttachmentId(null);

    if (result.ok) {
      toast.success("Lampiran dihapus.");
    }
  }

  return (
    <>
      {isRevision && revisionNote ? (
        <div
          role="note"
          className="mt-5 rounded-md border border-status-hold/40 bg-status-hold/20 px-3 py-2.5 text-sm text-foreground"
        >
          <p className="font-medium">Catatan revisi</p>
          <p className="mt-0.5 whitespace-pre-line text-muted-foreground">
            {revisionNote}
          </p>
        </div>
      ) : null}

      <div className="mt-6 grid items-start gap-5 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
        <div className="space-y-5">
          <section className="rounded-lg border border-border bg-card">
            <header className="border-b border-border px-4 py-3">
              <h2 className="font-heading text-lg leading-snug font-semibold">
                Detail pengajuan
              </h2>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Tentukan alur, judul, dan subjek yang diajukan.
              </p>
            </header>

            <div className="space-y-4 px-4 py-4">
              <div className="space-y-1.5">
                <Label htmlFor="approval-flow">Alur persetujuan</Label>
                <Select
                  value={flowId}
                  onValueChange={(value) => {
                    setFlowId(value);
                    setFieldErrors((current) => ({ ...current, flow_id: "" }));
                  }}
                >
                  <SelectTrigger
                    id="approval-flow"
                    aria-label="Pilih alur persetujuan"
                    aria-invalid={Boolean(fieldErrors.flow_id)}
                    className="h-11 w-full md:h-9"
                  >
                    <SelectValue placeholder="Pilih alur" />
                  </SelectTrigger>
                  <SelectContent>
                    {selectableFlows.map((flow) => (
                      <SelectItem key={flow.id} value={flow.id}>
                        {flow.name}
                        {!flow.is_active ? " (tidak aktif)" : ""}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {fieldErrors.flow_id ? (
                  <p className="text-xs text-destructive">{fieldErrors.flow_id}</p>
                ) : selectedFlow ? (
                  <p className="text-xs text-muted-foreground">
                    {selectedFlow.description
                      ? `${selectedFlow.description} `
                      : ""}
                    {approvalFlowSubjectLabel(selectedFlow.subject_type)} ·{" "}
                    {selectedFlow.steps.length} tahap
                    {!selectedFlow.is_active
                      ? " · Alur ini sudah tidak aktif, pilih alur lain sebelum menyimpan."
                      : ""}
                  </p>
                ) : null}
                {selectableFlows.length === 0 ? (
                  <p
                    role="alert"
                    className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs text-destructive"
                  >
                    Belum ada alur persetujuan aktif untuk jenis subjek ini.
                    Hubungi admin.
                  </p>
                ) : null}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="approval-title">Judul pengajuan</Label>
                <Input
                  id="approval-title"
                  value={title}
                  onChange={(event) => {
                    setTitle(event.target.value);
                    setFieldErrors((current) => ({ ...current, title: "" }));
                  }}
                  maxLength={180}
                  placeholder="Contoh: Persetujuan laporan kegiatan"
                  aria-invalid={Boolean(fieldErrors.title)}
                  className="h-11 md:h-9"
                />
                {fieldErrors.title ? (
                  <p className="text-xs text-destructive">{fieldErrors.title}</p>
                ) : null}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="approval-description">
                  Deskripsi{" "}
                  <span className="font-normal text-muted-foreground">
                    (opsional)
                  </span>
                </Label>
                <Textarea
                  id="approval-description"
                  value={description}
                  onChange={(event) => setDescription(event.target.value)}
                  maxLength={5000}
                  rows={4}
                  placeholder="Jelaskan konteks pengajuan, hal yang perlu diperiksa, atau tautan pendukung."
                  aria-invalid={Boolean(fieldErrors.description)}
                />
                <p className="text-right text-xs text-muted-foreground tnum">
                  {description.length}/5.000
                </p>
                {fieldErrors.description ? (
                  <p className="text-xs text-destructive">
                    {fieldErrors.description}
                  </p>
                ) : null}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="approval-subject-type">Subjek pengajuan</Label>
                <Select
                  value={subjectType}
                  onValueChange={(value) =>
                    changeSubjectType(value as ApprovalSubjectType)
                  }
                >
                  <SelectTrigger
                    id="approval-subject-type"
                    aria-label="Pilih jenis subjek"
                    className="h-11 w-full md:h-9"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {SUBJECT_OPTIONS.map((type) => (
                      <SelectItem key={type} value={type}>
                        {subjectTypeLabel(type)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>

                {subjectType !== "general" ? (
                  subject ? (
                    <div className="flex items-start justify-between gap-3 rounded-md border border-border bg-muted/30 px-3 py-2.5">
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-muted-foreground">
                          {subjectTypeLabel(subjectType)}
                        </p>
                        <p className="mt-0.5 text-sm font-medium break-words text-foreground">
                          {subject.label}
                        </p>
                        {subject.detail ? (
                          <p className="mt-0.5 text-xs text-muted-foreground">
                            {subject.detail}
                          </p>
                        ) : null}
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-8 shrink-0"
                        onClick={() => {
                          setSubject(null);
                          setSubjectQuery("");
                          setSubjectResults([]);
                          setSubjectSearching(false);
                        }}
                      >
                        <X aria-hidden="true" />
                        Ganti
                      </Button>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <div className="relative">
                        <Search
                          className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
                          aria-hidden="true"
                        />
                        <Input
                          type="search"
                          value={subjectQuery}
                          onChange={(event) =>
                            updateSubjectQuery(event.target.value)
                          }
                          placeholder={`Cari ${subjectTypeLabel(subjectType).toLowerCase()}`}
                          aria-label={`Cari ${subjectTypeLabel(subjectType).toLowerCase()}`}
                          aria-invalid={Boolean(fieldErrors.subject_id)}
                          className="h-11 w-full pl-8 md:h-9"
                        />
                      </div>

                      {subjectSearching ? (
                        <p className="text-xs text-muted-foreground">
                          Mencari…
                        </p>
                      ) : subjectQuery.trim().length >= 2 &&
                        subjectResults.length === 0 ? (
                        <p className="text-xs text-muted-foreground">
                          Tidak ada hasil. Ketik judul yang lain.
                        </p>
                      ) : subjectResults.length > 0 ? (
                        <ul className="divide-y divide-border/70 overflow-hidden rounded-md border border-border bg-card">
                          {subjectResults.map((option) => (
                            <li key={option.id}>
                              <button
                                type="button"
                                onClick={() => chooseSubject(option)}
                                className="flex min-h-11 w-full items-start justify-between gap-3 px-3 py-2 text-left hover:bg-muted/40 focus-visible:bg-muted/40 focus-visible:outline-none"
                              >
                                <span className="min-w-0">
                                  <span className="block text-sm font-medium break-words text-foreground">
                                    {option.label}
                                  </span>
                                  {option.detail ? (
                                    <span className="mt-0.5 block text-xs text-muted-foreground">
                                      {option.detail}
                                    </span>
                                  ) : null}
                                </span>
                                <Check
                                  className="mt-0.5 size-4 shrink-0 text-muted-foreground"
                                  aria-hidden="true"
                                />
                              </button>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="text-xs text-muted-foreground">
                          Ketik minimal 2 karakter untuk mencari.
                        </p>
                      )}

                      {fieldErrors.subject_id ? (
                        <p className="text-xs text-destructive">
                          {fieldErrors.subject_id}
                        </p>
                      ) : null}
                    </div>
                  )
                ) : (
                  <p className="text-xs text-muted-foreground">
                    Pengajuan umum tanpa tautan ke tugas, proyek, atau dokumen.
                  </p>
                )}
              </div>
            </div>
          </section>

          <section className="rounded-lg border border-border bg-card">
            <header className="border-b border-border px-4 py-3">
              <h2 className="font-heading text-lg leading-snug font-semibold">
                Lampiran
              </h2>
              <p className="mt-0.5 text-xs text-muted-foreground">
                PDF, Word, Excel, PowerPoint, TXT, CSV, PNG, atau JPG. Maksimal
                20 MB per berkas.
              </p>
            </header>

            <div className="space-y-3 px-4 py-4">
              <input
                ref={fileInputRef}
                type="file"
                accept={APPROVAL_ATTACHMENT_ACCEPT}
                multiple
                className="sr-only"
                onChange={(event) => {
                  void attachmentState.addFiles(
                    Array.from(event.target.files ?? []),
                  );
                  event.target.value = "";
                }}
                tabIndex={-1}
              />

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex w-full flex-col items-center justify-center rounded-lg border border-dashed border-border bg-muted/40 px-4 py-5 text-center transition-colors hover:border-foreground/30 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
              >
                <Upload
                  className="size-5 text-muted-foreground"
                  aria-hidden="true"
                />
                <span className="mt-2 text-sm font-medium text-foreground">
                  Tambah lampiran
                </span>
                <span className="mt-0.5 text-xs text-muted-foreground">
                  Klik untuk memilih satu atau beberapa berkas
                </span>
              </button>

              {!requestId && attachmentState.pending.length > 0 ? (
                <p className="text-xs text-muted-foreground">
                  Lampiran akan diunggah setelah draf pengajuan disimpan.
                </p>
              ) : null}

              {attachmentState.error ? (
                <p role="alert" className="text-xs text-destructive">
                  {attachmentState.error}
                </p>
              ) : null}

              {attachmentState.attachments.length > 0 ? (
                <ul className="divide-y divide-border/70 rounded-md border border-border">
                  {attachmentState.attachments.map((attachment) => (
                    <li
                      key={attachment.id}
                      className="flex items-center gap-3 px-3 py-2"
                    >
                      <FileText
                        className="size-4 shrink-0 text-muted-foreground"
                        aria-hidden="true"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm text-foreground">
                          {attachment.file_name}
                        </p>
                        <p className="text-xs text-muted-foreground tnum">
                          {formatFileSize(attachment.size)}
                        </p>
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Hapus lampiran ${attachment.file_name}`}
                        disabled={deletingAttachmentId === attachment.id}
                        onClick={() =>
                          void handleDeleteAttachment(attachment.id)
                        }
                      >
                        {deletingAttachmentId === attachment.id ? (
                          <Loader2
                            className="animate-spin"
                            aria-hidden="true"
                          />
                        ) : (
                          <Trash2 aria-hidden="true" />
                        )}
                      </Button>
                    </li>
                  ))}
                </ul>
              ) : null}

              {attachmentState.pending.length > 0 ? (
                <ul className="space-y-2">
                  {attachmentState.pending.map((entry) => (
                    <li
                      key={entry.key}
                      className="rounded-md border border-border px-3 py-2"
                    >
                      <div className="flex items-center gap-3">
                        <FileText
                          className="size-4 shrink-0 text-muted-foreground"
                          aria-hidden="true"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm text-foreground">
                            {entry.file.name}
                          </p>
                          <p className="text-xs text-muted-foreground tnum">
                            {formatFileSize(entry.file.size)}
                            {entry.status === "uploading"
                              ? ` · Mengunggah ${entry.progress}%`
                              : entry.status === "queued"
                                ? " · Menunggu disimpan"
                                : " · Gagal diunggah"}
                          </p>
                        </div>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          aria-label={`Hapus ${entry.file.name} dari daftar`}
                          onClick={() =>
                            attachmentState.removePending(entry.key)
                          }
                        >
                          <X aria-hidden="true" />
                        </Button>
                      </div>
                      {entry.status === "uploading" ? (
                        <div
                          className="mt-2 h-1 overflow-hidden rounded-full bg-muted"
                          role="progressbar"
                          aria-valuenow={entry.progress}
                          aria-valuemin={0}
                          aria-valuemax={100}
                          aria-label={`Progres unggahan ${entry.file.name}`}
                        >
                          <div
                            className="h-full bg-primary transition-[width]"
                            style={{ width: `${entry.progress}%` }}
                          />
                        </div>
                      ) : null}
                      {entry.error ? (
                        <p className="mt-1 text-xs text-destructive">
                          {entry.error}
                        </p>
                      ) : null}
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          </section>
        </div>

        <aside className="space-y-4 lg:sticky lg:top-6">
          <section className="rounded-lg border border-border bg-card">
            <header className="border-b border-border px-4 py-3">
              <h2 className="font-heading text-lg leading-snug font-semibold">
                Penyetuju
              </h2>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Penyetuju ditentukan saat pengajuan dikirim.
              </p>
            </header>

            <div className="space-y-3 px-4 py-4">
              {!flowId ? (
                <p className="text-sm text-muted-foreground">
                  Pilih alur persetujuan untuk melihat penyetuju.
                </p>
              ) : previewLoading ? (
                <div className="space-y-2" aria-busy="true">
                  <span className="sr-only">Memuat penyetuju</span>
                  {Array.from({ length: 3 }).map((_, index) => (
                    <div key={index} className="flex items-center gap-3">
                      <Skeleton className="size-7 rounded-full" />
                      <div className="flex-1 space-y-1.5">
                        <Skeleton className="h-3.5 w-2/3" />
                        <Skeleton className="h-3 w-1/2" />
                      </div>
                    </div>
                  ))}
                </div>
              ) : previewError ? (
                <p role="alert" className="text-sm text-destructive">
                  {previewError}
                </p>
              ) : preview.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  Alur ini belum memiliki tahap.
                </p>
              ) : (
                <ol className="space-y-3">
                  {preview.map((step) => {
                    const self = step.approver_id === currentUserId;

                    return (
                      <li key={step.step_order} className="flex gap-3">
                        <span
                          className={cn(
                            "flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-medium tnum",
                            step.approver_id
                              ? "bg-muted text-foreground"
                              : "bg-status-overdue text-status-overdue-foreground",
                          )}
                          aria-hidden="true"
                        >
                          {step.step_order}
                        </span>
                        <div className="min-w-0">
                          <p className="text-sm font-medium break-words text-foreground">
                            {step.step_name}
                          </p>
                          {step.approver_id ? (
                            <>
                              <p className="mt-0.5 text-sm text-muted-foreground">
                                {step.approver_name ?? "Pengguna"}
                              </p>
                              {step.approver_position ||
                              step.approver_unit_name ? (
                                <p className="text-xs text-muted-foreground">
                                  {[step.approver_position, step.approver_unit_name]
                                    .filter(Boolean)
                                    .join(" · ")}
                                </p>
                              ) : null}
                              {self ? (
                                <p className="mt-1 text-xs text-muted-foreground">
                                  Anda penyetuju tahap ini. Tahap akan dilewati
                                  saat pengajuan dikirim.
                                </p>
                              ) : null}
                            </>
                          ) : (
                            <p className="mt-0.5 text-sm text-destructive">
                              Belum ada penyetuju
                            </p>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ol>
              )}

              {missingSteps.length > 0 ? (
                <div
                  role="alert"
                  className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs text-destructive"
                >
                  <p className="flex items-start gap-1.5 font-medium">
                    <TriangleAlert
                      className="mt-0.5 size-3.5 shrink-0"
                      aria-hidden="true"
                    />
                    Pengajuan belum dapat dikirim.
                  </p>
                  <p className="mt-1">
                    Tahap &ldquo;{missingSteps[0].step_name}&rdquo; tidak
                    memiliki penyetuju. Hubungi admin.
                  </p>
                </div>
              ) : null}
            </div>
          </section>

          {formError ? (
            <p
              role="alert"
              className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive"
            >
              {formError}
            </p>
          ) : null}

          <section className="rounded-lg border border-border bg-card px-4 py-4">
            <div className="flex flex-col gap-2">
              <Button
                type="button"
                className="h-11 w-full"
                disabled={submitDisabled}
                onClick={() => setConfirmOpen(true)}
              >
                {sending ? (
                  <Loader2 className="animate-spin" aria-hidden="true" />
                ) : (
                  <Send aria-hidden="true" />
                )}
                {isRevision ? "Kirim ulang pengajuan" : "Kirim pengajuan"}
              </Button>
              <Button
                type="button"
                variant="outline"
                className="h-11 w-full"
                disabled={saving || sending || attachmentState.uploading}
                onClick={() => void handleSaveDraft()}
              >
                {saving ? (
                  <Loader2 className="animate-spin" aria-hidden="true" />
                ) : (
                  <ClipboardCheck aria-hidden="true" />
                )}
                Simpan draf
              </Button>
              {isRevision ? (
                <p className="text-xs text-muted-foreground">
                  Pengajuan akan dimulai lagi dari tahap pertama dengan
                  penyetuju terbaru.
                </p>
              ) : null}
            </div>
          </section>

          <p className="px-1 text-xs text-muted-foreground">
            Setelah dikirim, pengajuan tidak dapat diubah. Tarik kembali hanya
            dapat dilakukan selama statusnya masih menunggu persetujuan.
          </p>
        </aside>
      </div>

      <AlertDialog
        open={confirmOpen}
        onOpenChange={(open) => {
          if (!open && sending) return;
          setConfirmOpen(open);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="font-heading text-lg">
              {isRevision ? "Kirim ulang pengajuan?" : "Kirim pengajuan?"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {isRevision
                ? "Pengajuan akan dimulai lagi dari tahap pertama dengan penyetuju yang ditentukan ulang saat ini."
                : "Pengajuan akan diteruskan ke penyetuju sesuai alur yang dipilih."}{" "}
              Setelah dikirim, isi pengajuan tidak dapat diubah.
            </AlertDialogDescription>
          </AlertDialogHeader>

          {selectedFlow ? (
            <p className="rounded-md border border-border bg-muted/40 px-3 py-2 text-sm text-muted-foreground">
              Alur <span className="font-medium text-foreground">{selectedFlow.name}</span>{" "}
              · {preview.length} tahap
            </p>
          ) : null}

          {formError ? (
            <p role="alert" className="text-sm text-destructive">
              {formError}
            </p>
          ) : null}

          <AlertDialogFooter>
            <AlertDialogCancel className="h-11 md:h-9" disabled={sending}>
              Batal
            </AlertDialogCancel>
            <AlertDialogAction
              className="h-11 md:h-9"
              disabled={sending}
              onClick={(event) => {
                event.preventDefault();
                void handleConfirmSend();
              }}
            >
              {sending ? (
                <Loader2 className="animate-spin" aria-hidden="true" />
              ) : (
                <Send aria-hidden="true" />
              )}
              {sending ? "Mengirim…" : "Kirim pengajuan"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <p className="sr-only" aria-live="polite">
        {previewLoading
          ? "Memuat penyetuju"
          : missingSteps.length > 0
            ? "Ada tahap tanpa penyetuju"
            : preview.length > 0
              ? "Semua tahap memiliki penyetuju"
              : ""}
      </p>
    </>
  );
}
