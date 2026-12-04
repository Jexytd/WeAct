"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  ArrowDown,
  ArrowUp,
  Check,
  ChevronRight,
  CircleOff,
  GripVertical,
  Loader2,
  Plus,
  Save,
  Sparkles,
  Trash2,
  TriangleAlert,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import {
  APPROVAL_FLOW_SUBJECT_LABELS,
  APPROVER_TYPES,
  APPROVER_TYPE_DESCRIPTIONS,
  APPROVER_TYPE_LABELS,
  approvalFlowDraftSchema,
  approvalFlowSubjectLabel,
  type ApprovalAdminFlow,
  type ApprovalFlowStepDraft,
  type ApprovalFlowSubjectType,
  type ApprovalPersonOption,
  type ApprovalPositionOption,
  type ApprovalUnitOption,
  type ApproverType,
} from "@/lib/approvals";
import {
  deleteApprovalFlow,
  saveApprovalFlow,
  seedDefaultApprovalFlows,
  setApprovalFlowActive,
} from "@/app/(_authenticated)/approvals/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
import { EmptyState } from "@/components/weact/empty-state";

type EditableStep = {
  key: string;
  name: string;
  approver_type: ApproverType;
  specific_user_id: string;
  position_id: string;
};

type EditorState = {
  id: string | null;
  name: string;
  description: string;
  subject_type: ApprovalFlowSubjectType;
  unit_id: string;
  steps: EditableStep[];
  used: boolean;
};

const MAX_STEPS = 6;

function stepKey() {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function emptyEditor(): EditorState {
  return {
    id: null,
    name: "",
    description: "",
    subject_type: "general",
    unit_id: "",
    steps: [
      {
        key: stepKey(),
        name: "Persetujuan atasan langsung",
        approver_type: "direct_manager",
        specific_user_id: "",
        position_id: "",
      },
    ],
    used: false,
  };
}

function editorFromFlow(flow: ApprovalAdminFlow): EditorState {
  return {
    id: flow.id,
    name: flow.name,
    description: flow.description ?? "",
    subject_type: (flow.subject_type === "general"
      ? "general"
      : flow.subject_type) as ApprovalFlowSubjectType,
    unit_id: flow.unit_id ?? "",
    steps: flow.steps.map((step) => ({
      key: step.id,
      name: step.name,
      approver_type: step.approver_type,
      specific_user_id: step.specific_user_id ?? "",
      position_id: step.position_id ?? "",
    })),
    used: flow.used,
  };
}

function approverSummary(
  step: EditableStep,
  people: ApprovalPersonOption[],
  positions: ApprovalPositionOption[],
) {
  if (step.approver_type === "specific_user") {
    const person = people.find((entry) => entry.id === step.specific_user_id);
    return person?.full_name ?? "Pilih pengguna";
  }

  if (step.approver_type === "position_in_unit") {
    const position = positions.find((entry) => entry.id === step.position_id);
    return position?.title ?? "Pilih jabatan";
  }

  return APPROVER_TYPE_LABELS[step.approver_type];
}

function SortableStep({
  step,
  index,
  total,
  people,
  positions,
  subjectType,
  disabled,
  onChange,
  onRemove,
  onMove,
}: {
  step: EditableStep;
  index: number;
  total: number;
  people: ApprovalPersonOption[];
  positions: ApprovalPositionOption[];
  subjectType: ApprovalFlowSubjectType;
  disabled: boolean;
  onChange: (patch: Partial<EditableStep>) => void;
  onRemove: () => void;
  onMove: (direction: -1 | 1) => void;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: step.key, disabled });

  const projectLeadAllowed =
    subjectType === "task" || subjectType === "project";

  return (
    <li
      ref={setNodeRef}
      style={{
        transform: CSS.Transform.toString(transform),
        transition,
      }}
      className={cn(
        "rounded-lg border border-border bg-card",
        isDragging && "z-10 border-ring shadow-md",
      )}
    >
      <div className="flex items-start gap-2 px-3 pt-3">
        <button
          type="button"
          className="mt-0.5 flex size-7 shrink-0 cursor-grab items-center justify-center rounded text-muted-foreground hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none active:cursor-grabbing"
          aria-label={`Geser tahap ${index + 1}`}
          disabled={disabled}
          {...attributes}
          {...listeners}
        >
          <GripVertical className="size-4" aria-hidden="true" />
        </button>

        <span
          className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-medium text-foreground tnum"
          aria-hidden="true"
        >
          {index + 1}
        </span>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <p className="text-sm font-medium text-foreground">
              Tahap {index + 1}
            </p>
            <div className="flex items-center gap-0.5">
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={`Naikkan tahap ${index + 1}`}
                title="Naikkan"
                disabled={disabled || index === 0}
                onClick={() => onMove(-1)}
              >
                <ArrowUp aria-hidden="true" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={`Turunkan tahap ${index + 1}`}
                title="Turunkan"
                disabled={disabled || index === total - 1}
                onClick={() => onMove(1)}
              >
                <ArrowDown aria-hidden="true" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={`Hapus tahap ${index + 1}`}
                title="Hapus tahap"
                className="text-muted-foreground hover:text-destructive"
                disabled={disabled || total === 1}
                onClick={onRemove}
              >
                <Trash2 aria-hidden="true" />
              </Button>
            </div>
          </div>

          <div className="mt-2 space-y-3 pb-3">
            <div className="space-y-1">
              <Label htmlFor={`step-name-${step.key}`}>Nama tahap</Label>
              <Input
                id={`step-name-${step.key}`}
                value={step.name}
                maxLength={120}
                disabled={disabled}
                placeholder="Contoh: Persetujuan Kepala Bagian"
                onChange={(event) => onChange({ name: event.target.value })}
                className="h-11 md:h-9"
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor={`step-approver-${step.key}`}>
                  Jenis penyetuju
                </Label>
                <Select
                  value={step.approver_type}
                  disabled={disabled}
                  onValueChange={(value) =>
                    onChange({
                      approver_type: value as ApproverType,
                      specific_user_id: "",
                      position_id: "",
                    })
                  }
                >
                  <SelectTrigger
                    id={`step-approver-${step.key}`}
                    aria-label={`Jenis penyetuju tahap ${index + 1}`}
                    className="h-11 w-full md:h-9"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {APPROVER_TYPES.map((type) => (
                      <SelectItem
                        key={type}
                        value={type}
                        disabled={type === "project_lead" && !projectLeadAllowed}
                      >
                        {APPROVER_TYPE_LABELS[type]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {step.approver_type === "specific_user" ? (
                <div className="space-y-1">
                  <Label htmlFor={`step-user-${step.key}`}>Pengguna</Label>
                  <Select
                    value={step.specific_user_id}
                    disabled={disabled}
                    onValueChange={(value) =>
                      onChange({ specific_user_id: value })
                    }
                  >
                    <SelectTrigger
                      id={`step-user-${step.key}`}
                      aria-label={`Pilih pengguna untuk tahap ${index + 1}`}
                      className="h-11 w-full md:h-9"
                    >
                      <SelectValue placeholder="Pilih pengguna" />
                    </SelectTrigger>
                    <SelectContent>
                      {people.map((person) => (
                        <SelectItem key={person.id} value={person.id}>
                          {person.full_name}
                          {person.unit_name ? ` · ${person.unit_name}` : ""}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              ) : step.approver_type === "position_in_unit" ? (
                <div className="space-y-1">
                  <Label htmlFor={`step-position-${step.key}`}>Jabatan</Label>
                  <Select
                    value={step.position_id}
                    disabled={disabled}
                    onValueChange={(value) => onChange({ position_id: value })}
                  >
                    <SelectTrigger
                      id={`step-position-${step.key}`}
                      aria-label={`Pilih jabatan untuk tahap ${index + 1}`}
                      className="h-11 w-full md:h-9"
                    >
                      <SelectValue placeholder="Pilih jabatan" />
                    </SelectTrigger>
                    <SelectContent>
                      {positions.map((position) => (
                        <SelectItem key={position.id} value={position.id}>
                          {position.title}
                          {position.unit_name ? ` · ${position.unit_name}` : ""}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              ) : (
                <div className="space-y-1">
                  <p className="text-xs text-muted-foreground">
                    {APPROVER_TYPE_DESCRIPTIONS[step.approver_type]}
                  </p>
                </div>
              )}
            </div>

            <p className="text-xs text-muted-foreground">
              Penyetuju: {approverSummary(step, people, positions)}
            </p>
          </div>
        </div>
      </div>
    </li>
  );
}

export function ApprovalFlowAdmin({
  flows,
  people,
  positions,
  units,
}: {
  flows: ApprovalAdminFlow[];
  people: ApprovalPersonOption[];
  positions: ApprovalPositionOption[];
  units: ApprovalUnitOption[];
}) {
  const router = useRouter();
  const [editor, setEditor] = useState<EditorState>(() =>
    flows.length > 0 ? editorFromFlow(flows[0]) : emptyEditor(),
  );
  const [saving, setSaving] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [busyFlowId, setBusyFlowId] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [stepError, setStepError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ApprovalAdminFlow | null>(
    null,
  );

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );

  const projectLeadInvalid =
    editor.subject_type !== "task" &&
    editor.subject_type !== "project" &&
    editor.steps.some((step) => step.approver_type === "project_lead");

  const selectedFlow = useMemo(
    () => flows.find((flow) => flow.id === editor.id) ?? null,
    [flows, editor.id],
  );

  function selectFlow(flow: ApprovalAdminFlow) {
    setEditor(editorFromFlow(flow));
    setFormError(null);
    setStepError(null);
  }

  function startNew() {
    setEditor(emptyEditor());
    setFormError(null);
    setStepError(null);
  }

  function updateStep(key: string, patch: Partial<EditableStep>) {
    setEditor((current) => ({
      ...current,
      steps: current.steps.map((step) =>
        step.key === key ? { ...step, ...patch } : step,
      ),
    }));
    setStepError(null);
  }

  function addStep() {
    setEditor((current) => {
      if (current.steps.length >= MAX_STEPS) return current;

      return {
        ...current,
        steps: [
          ...current.steps,
          {
            key: stepKey(),
            name: "",
            approver_type: "direct_manager",
            specific_user_id: "",
            position_id: "",
          },
        ],
      };
    });
  }

  function removeStep(key: string) {
    setEditor((current) => ({
      ...current,
      steps: current.steps.filter((step) => step.key !== key),
    }));
  }

  function moveStep(index: number, direction: -1 | 1) {
    setEditor((current) => {
      const next = index + direction;
      if (next < 0 || next >= current.steps.length) return current;

      return {
        ...current,
        steps: arrayMove(current.steps, index, next),
      };
    });
  }

  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (!over || active.id === over.id) return;

    setEditor((current) => {
      const from = current.steps.findIndex((step) => step.key === active.id);
      const to = current.steps.findIndex((step) => step.key === over.id);
      if (from < 0 || to < 0) return current;

      return { ...current, steps: arrayMove(current.steps, from, to) };
    });
  }

  async function handleSave() {
    if (saving) return;

    const draftSteps: ApprovalFlowStepDraft[] = editor.steps.map((step) => ({
      name: step.name,
      approver_type: step.approver_type,
      specific_user_id:
        step.approver_type === "specific_user"
          ? step.specific_user_id || null
          : null,
      position_id:
        step.approver_type === "position_in_unit"
          ? step.position_id || null
          : null,
    }));

    const parsed = approvalFlowDraftSchema.safeParse({
      id: editor.id,
      name: editor.name,
      description: editor.description,
      subject_type: editor.subject_type,
      unit_id: editor.unit_id || null,
      steps: draftSteps,
    });

    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      const path = issue?.path.join(".") ?? "";
      const message = issue?.message ?? "Periksa kembali alur.";

      if (path.startsWith("steps")) {
        setStepError(message);
      } else {
        setFormError(message);
      }
      return;
    }

    setSaving(true);
    setFormError(null);
    setStepError(null);

    try {
      const result = await saveApprovalFlow(parsed.data);

      if (!result.ok) {
        setFormError(result.error);
        return;
      }

      setEditor((current) => ({
        ...current,
        id: result.flow_id,
        used: false,
      }));

      toast.success(
        result.duplicated
          ? "Alur baru dibuat. Alur lama dinonaktifkan agar riwayat tetap utuh."
          : "Alur persetujuan disimpan.",
      );
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleActive(flow: ApprovalAdminFlow) {
    setBusyFlowId(flow.id);
    const result = await setApprovalFlowActive(flow.id, !flow.is_active);
    setBusyFlowId(null);

    if (!result.ok) {
      toast.error(result.error);
      return;
    }

    toast.success(
      flow.is_active ? "Alur dinonaktifkan." : "Alur diaktifkan kembali.",
    );
    router.refresh();
  }

  async function handleDelete() {
    const target = deleteTarget;
    if (!target) return;

    setBusyFlowId(target.id);
    const result = await deleteApprovalFlow(target.id);
    setBusyFlowId(null);

    if (!result.ok) {
      toast.error(result.error);
      return;
    }

    setDeleteTarget(null);
    toast.success("Alur persetujuan dihapus.");

    if (editor.id === target.id) {
      const remaining = flows.filter((flow) => flow.id !== target.id);
      setEditor(remaining.length > 0 ? editorFromFlow(remaining[0]) : emptyEditor());
    }

    router.refresh();
  }

  async function handleSeed() {
    setSeeding(true);
    const result = await seedDefaultApprovalFlows();
    setSeeding(false);

    if (!result.ok) {
      toast.error(result.error);
      return;
    }

    toast.success(
      result.created > 0
        ? `${result.created} alur bawaan dimuat.`
        : "Alur bawaan sudah tersedia.",
    );
    router.refresh();
  }

  if (flows.length === 0) {
    return (
      <EmptyState
        className="mt-6"
        icon={<Sparkles className="size-5" aria-hidden="true" />}
        title="Belum ada alur persetujuan"
        description="Muat alur bawaan untuk memulai, lalu sesuaikan penyetuju dan urutan tahap sesuai kebutuhan kantor."
        action={
          <Button
            type="button"
            className="h-11 md:h-9"
            disabled={seeding}
            onClick={() => void handleSeed()}
          >
            {seeding ? (
              <Loader2 className="animate-spin" aria-hidden="true" />
            ) : (
              <Sparkles aria-hidden="true" />
            )}
            Muat alur bawaan
          </Button>
        }
      />
    );
  }

  return (
    <>
      <div className="mt-6 grid items-start gap-5 lg:grid-cols-[minmax(0,19rem)_minmax(0,1fr)]">
        <aside className="rounded-lg border border-border bg-card">
          <header className="flex items-center justify-between gap-2 border-b border-border px-3 py-2.5">
            <div>
              <h2 className="font-heading text-base font-semibold">
                Daftar alur
              </h2>
              <p className="text-xs text-muted-foreground tnum">
                {flows.length} alur
              </p>
            </div>
            <Button
              type="button"
              size="sm"
              className="h-9"
              onClick={startNew}
            >
              <Plus aria-hidden="true" />
              Baru
            </Button>
          </header>

          <ul className="max-h-[28rem] divide-y divide-border/70 overflow-y-auto">
            {flows.map((flow) => {
              const active = flow.id === editor.id;
              const busy = busyFlowId === flow.id;

              return (
                <li key={flow.id}>
                  <button
                    type="button"
                    onClick={() => selectFlow(flow)}
                    aria-current={active ? "true" : undefined}
                    className={cn(
                      "flex w-full items-start gap-2 px-3 py-3 text-left hover:bg-muted/40 focus-visible:bg-muted/40 focus-visible:outline-none",
                      active && "bg-muted/50",
                    )}
                  >
                    <ChevronRight
                      className={cn(
                        "mt-0.5 size-4 shrink-0 text-muted-foreground",
                        active && "text-foreground",
                      )}
                      aria-hidden="true"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-medium break-words text-foreground">
                        {flow.name}
                      </span>
                      <span className="mt-0.5 block text-xs text-muted-foreground">
                        {approvalFlowSubjectLabel(flow.subject_type)} ·{" "}
                        {flow.unit_name ?? "Semua unit"} · {flow.steps.length}{" "}
                        tahap
                      </span>
                      <span className="mt-1 flex flex-wrap items-center gap-1">
                        <span
                          className={cn(
                            "inline-flex items-center gap-1 rounded-[4px] px-1.5 py-0.5 text-[10px] font-medium",
                            flow.is_active
                              ? "bg-status-done text-status-done-foreground"
                              : "bg-muted text-muted-foreground",
                          )}
                        >
                          {flow.is_active ? "Aktif" : "Nonaktif"}
                        </span>
                        {flow.used ? (
                          <span className="inline-flex items-center gap-1 rounded-[4px] bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                            {flow.usage_count} pengajuan
                          </span>
                        ) : null}
                        {busy ? (
                          <Loader2
                            className="size-3 animate-spin text-muted-foreground"
                            aria-hidden="true"
                          />
                        ) : null}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </aside>

        <section className="rounded-lg border border-border bg-card">
          <header className="border-b border-border px-4 py-3">
            <h2 className="font-heading text-lg leading-snug font-semibold">
              {editor.id ? "Ubah alur" : "Alur baru"}
            </h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Atur nama, jenis subjek, dan urutan tahap persetujuan.
            </p>
          </header>

          <div className="space-y-5 px-4 py-4">
            {editor.used ? (
              <div
                role="note"
                className="rounded-md border border-status-hold/50 bg-status-hold/20 px-3 py-2.5 text-sm"
              >
                <p className="flex items-start gap-1.5 font-medium text-foreground">
                  <TriangleAlert
                    className="mt-0.5 size-4 shrink-0"
                    aria-hidden="true"
                  />
                  Alur ini sudah dipakai pengajuan.
                </p>
                <p className="mt-1 text-muted-foreground">
                  Menyimpan perubahan akan membuat alur baru yang aktif dan
                  menonaktifkan alur ini. Pengajuan lama tetap memakai susunan
                  penyetuju yang sudah dibekukan.
                </p>
              </div>
            ) : null}

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="flow-name">Nama alur</Label>
                <Input
                  id="flow-name"
                  value={editor.name}
                  maxLength={120}
                  disabled={saving}
                  placeholder="Contoh: Persetujuan Umum"
                  onChange={(event) =>
                    setEditor((current) => ({
                      ...current,
                      name: event.target.value,
                    }))
                  }
                  className="h-11 md:h-9"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="flow-subject">Berlaku untuk</Label>
                <Select
                  value={editor.subject_type}
                  disabled={saving}
                  onValueChange={(value) =>
                    setEditor((current) => ({
                      ...current,
                      subject_type: value as ApprovalFlowSubjectType,
                    }))
                  }
                >
                  <SelectTrigger
                    id="flow-subject"
                    aria-label="Jenis subjek alur"
                    className="h-11 w-full md:h-9"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {(
                      Object.keys(
                        APPROVAL_FLOW_SUBJECT_LABELS,
                      ) as ApprovalFlowSubjectType[]
                    ).map((type) => (
                      <SelectItem key={type} value={type}>
                        {APPROVAL_FLOW_SUBJECT_LABELS[type]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">
                  Alur &ldquo;Semua subjek&rdquo; dapat dipakai untuk tugas,
                  proyek, dokumen, maupun pengajuan tanpa subjek.
                </p>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="flow-unit">Unit</Label>
                <Select
                  value={editor.unit_id || "all"}
                  disabled={saving}
                  onValueChange={(value) =>
                    setEditor((current) => ({
                      ...current,
                      unit_id: value === "all" ? "" : value,
                    }))
                  }
                >
                  <SelectTrigger
                    id="flow-unit"
                    aria-label="Unit alur"
                    className="h-11 w-full md:h-9"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Semua unit</SelectItem>
                    {units.map((unit) => (
                      <SelectItem key={unit.id} value={unit.id}>
                        {unit.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">
                  Alur khusus unit hanya muncul untuk pegawai unit tersebut.
                </p>
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="flow-description">
                  Deskripsi{" "}
                  <span className="font-normal text-muted-foreground">
                    (opsional)
                  </span>
                </Label>
                <Input
                  id="flow-description"
                  value={editor.description}
                  maxLength={500}
                  disabled={saving}
                  placeholder="Kapan alur ini digunakan"
                  onChange={(event) =>
                    setEditor((current) => ({
                      ...current,
                      description: event.target.value,
                    }))
                  }
                  className="h-11 md:h-9"
                />
              </div>
            </div>

            <div className="space-y-3">
              <div className="flex flex-wrap items-end justify-between gap-2">
                <div>
                  <h3 className="text-sm font-medium text-foreground">
                    Tahap persetujuan
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    Minimal 1, maksimal {MAX_STEPS} tahap. Urutkan dari tahap
                    pertama hingga terakhir.
                  </p>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-11 md:h-9"
                  disabled={saving || editor.steps.length >= MAX_STEPS}
                  onClick={addStep}
                >
                  <Plus aria-hidden="true" />
                  Tambah tahap
                </Button>
              </div>

              {stepError ? (
                <p role="alert" className="text-sm text-destructive">
                  {stepError}
                </p>
              ) : null}

              {projectLeadInvalid ? (
                <p
                  role="alert"
                  className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs text-destructive"
                >
                  Penyetuju ketua proyek hanya berlaku untuk alur tugas atau
                  proyek. Ganti jenis penyetuju pada tahap yang memakainya.
                </p>
              ) : null}

              <DndContext
                sensors={sensors}
                collisionDetection={closestCenter}
                onDragEnd={handleDragEnd}
              >
                <SortableContext
                  items={editor.steps.map((step) => step.key)}
                  strategy={verticalListSortingStrategy}
                >
                  <ol className="space-y-2">
                    {editor.steps.map((step, index) => (
                      <SortableStep
                        key={step.key}
                        step={step}
                        index={index}
                        total={editor.steps.length}
                        people={people}
                        positions={positions}
                        subjectType={editor.subject_type}
                        disabled={saving}
                        onChange={(patch) => updateStep(step.key, patch)}
                        onRemove={() => removeStep(step.key)}
                        onMove={(direction) => moveStep(index, direction)}
                      />
                    ))}
                  </ol>
                </SortableContext>
              </DndContext>
            </div>

            {formError ? (
              <p
                role="alert"
                className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive"
              >
                {formError}
              </p>
            ) : null}
          </div>

          <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-4 py-3">
            <div className="flex flex-wrap items-center gap-2">
              {selectedFlow ? (
                <>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-11 md:h-9"
                    disabled={busyFlowId === selectedFlow.id || saving}
                    onClick={() => void handleToggleActive(selectedFlow)}
                  >
                    {selectedFlow.is_active ? (
                      <CircleOff aria-hidden="true" />
                    ) : (
                      <Check aria-hidden="true" />
                    )}
                    {selectedFlow.is_active ? "Nonaktifkan" : "Aktifkan"}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-11 text-destructive hover:text-destructive md:h-9"
                    disabled={
                      selectedFlow.used ||
                      busyFlowId === selectedFlow.id ||
                      saving
                    }
                    title={
                      selectedFlow.used
                        ? "Alur yang sudah dipakai pengajuan tidak dapat dihapus."
                        : "Hapus alur"
                    }
                    onClick={() => setDeleteTarget(selectedFlow)}
                  >
                    <Trash2 aria-hidden="true" />
                    Hapus
                  </Button>
                </>
              ) : null}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {selectedFlow ? (
                <Button
                  type="button"
                  variant="ghost"
                  className="h-11 md:h-9"
                  disabled={saving}
                  onClick={startNew}
                >
                  Baru
                </Button>
              ) : null}
              <Button
                type="button"
                className="h-11 md:h-9"
                disabled={saving || projectLeadInvalid}
                onClick={() => void handleSave()}
              >
                {saving ? (
                  <Loader2 className="animate-spin" aria-hidden="true" />
                ) : (
                  <Save aria-hidden="true" />
                )}
                {saving ? "Menyimpan…" : "Simpan alur"}
              </Button>
            </div>
          </footer>
        </section>
      </div>

      <AlertDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open && busyFlowId !== null) return;
          if (!open) setDeleteTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="font-heading text-lg">
              Hapus alur &ldquo;{deleteTarget?.name}&rdquo;?
            </AlertDialogTitle>
            <AlertDialogDescription>
              Alur yang belum pernah dipakai akan dihapus permanen. Tindakan
              ini tidak dapat dibatalkan.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="h-11 md:h-9">
              Batal
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              className="h-11 md:h-9"
              disabled={busyFlowId !== null}
              onClick={(event) => {
                event.preventDefault();
                void handleDelete();
              }}
            >
              {busyFlowId !== null ? (
                <Loader2 className="animate-spin" aria-hidden="true" />
              ) : (
                <Trash2 aria-hidden="true" />
              )}
              Hapus alur
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
