import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { requireProfile } from "@/lib/auth";
import type { Database } from "@/lib/database.types";
import { createClient } from "@/lib/supabase/server";
import { isLeader } from "@/lib/roles";
import { subtreeIds } from "@/lib/tree";
import {
  APPROVAL_ATTACHMENT_BUCKET,
  approvalStepWaitingDays,
  type ApprovalAdminFlow,
  type ApprovalAttachmentItem,
  type ApprovalDetailData,
  type ApprovalDetailPermissions,
  type ApprovalFlow,
  type ApprovalListItem,
  type ApprovalPersonOption,
  type ApprovalPositionOption,
  type ApprovalPreviewStep,
  type ApprovalSubjectOption,
  type ApprovalSubjectType,
  type ApprovalUnitOption as BaseApprovalUnitOption,
} from "@/lib/approvals";

type Client = SupabaseClient<Database>;

const REQUEST_LIST_SELECT = `id, code, title, status, flow_name, subject_type, subject_id,
  subject_label, requester_id, unit_id, created_at, submitted_at, current_step_order,
  requester:profiles!approval_requests_requester_id_fkey(id, full_name),
  unit:units!approval_requests_unit_id_fkey(name),
  steps:approval_request_steps(step_order, name, status, approver_id, activated_at, decided_at)`;

type ListStepJoin = {
  step_order: number;
  name: string;
  status: Database["public"]["Enums"]["approval_step_status"];
  approver_id: string;
  activated_at: string | null;
  decided_at: string | null;
};

type ListRow = {
  id: string;
  code: string;
  title: string;
  status: Database["public"]["Enums"]["approval_status"];
  flow_name: string;
  subject_type: string;
  subject_id: string | null;
  subject_label: string | null;
  requester_id: string;
  unit_id: string;
  created_at: string;
  submitted_at: string | null;
  current_step_order: number | null;
  requester: { id: string; full_name: string } | { id: string; full_name: string }[] | null;
  unit: { name: string } | { name: string }[] | null;
  steps: ListStepJoin[];
};

function joined<T>(value: T | T[] | null): T | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value;
}

export type ApprovalUnitOption = BaseApprovalUnitOption & {
  parent_id: string | null;
};

export type ApprovalsPageData = {
  rows: ApprovalListItem[];
  units: ApprovalUnitOption[];
  visibleUnitIds: string[];
  canViewUnit: boolean;
  isAdmin: boolean;
  canCreate: boolean;
  currentUserId: string;
};

export async function loadApprovalsPage(): Promise<ApprovalsPageData | null> {
  const profile = await requireProfile();
  const supabase = await createClient();

  const [requestsResult, unitsResult] = await Promise.all([
    supabase
      .from("approval_requests")
      .select(REQUEST_LIST_SELECT)
      .order("created_at", { ascending: false })
      .limit(300),
    supabase.from("units").select("id, name, parent_id").order("name"),
  ]);

  if (requestsResult.error || unitsResult.error) {
    console.error(
      "loadApprovalsPage: failed",
      requestsResult.error?.message ?? unitsResult.error?.message,
    );
    return null;
  }

  const rows = ((requestsResult.data ?? []) as unknown as ListRow[]).map(
    (row): ApprovalListItem => {
      const requester = joined(row.requester);
      const unit = joined(row.unit);
      const currentStep =
        row.steps.find((step) => step.status === "pending") ??
        row.steps.find((step) => step.step_order === row.current_step_order) ??
        null;
      const myPending = row.steps.find(
        (step) => step.status === "pending" && step.approver_id === profile.id,
      );

      return {
        id: row.id,
        code: row.code,
        title: row.title,
        status: row.status,
        flow_name: row.flow_name,
        subject_type: row.subject_type,
        subject_id: row.subject_id,
        subject_label: row.subject_label,
        requester_id: row.requester_id,
        requester_name: requester?.full_name ?? null,
        unit_id: row.unit_id,
        unit_name: unit?.name ?? null,
        created_at: row.created_at,
        submitted_at: row.submitted_at,
        current_step_order: row.current_step_order,
        current_step_name: currentStep?.name ?? null,
        current_step_activated_at: currentStep?.activated_at ?? null,
        my_pending_step_order: myPending?.step_order ?? null,
        my_history: row.steps.some(
          (step) =>
            step.approver_id === profile.id &&
            step.status !== "waiting" &&
            step.status !== "pending" &&
            step.status !== "cancelled",
        ),
        waiting_days:
          currentStep?.status === "pending"
            ? approvalStepWaitingDays(currentStep.activated_at)
            : 0,
      };
    },
  );

  const visibleUnitIds = Array.from(
    subtreeIds(unitsResult.data ?? [], profile.unit_id),
  );

  return {
    rows,
    units: unitsResult.data ?? [],
    visibleUnitIds,
    canViewUnit: isLeader(profile.role),
    isAdmin: profile.role === "kepala_kantor",
    canCreate: profile.unit_id !== null,
    currentUserId: profile.id,
  };
}

export async function fetchPendingApprovalCount(
  supabase: Client,
  userId: string,
): Promise<number> {
  const { count, error } = await supabase
    .from("approval_request_steps")
    .select("id", { count: "exact", head: true })
    .eq("approver_id", userId)
    .eq("status", "pending");

  if (error) {
    throw new Error(`fetchPendingApprovalCount: ${error.message}`);
  }

  return count ?? 0;
}

export type DashboardApprovalItem = {
  request_id: string;
  code: string;
  title: string;
  step_name: string;
  step_order: number;
  activated_at: string | null;
  requester_name: string | null;
  waiting_days: number;
};

export async function loadDashboardPendingApprovals(
  supabase: Client,
  userId: string,
): Promise<{ items: DashboardApprovalItem[]; count: number }> {
  const [stepsResult, count] = await Promise.all([
    supabase
      .from("approval_request_steps")
      .select(
        `step_order, name, activated_at,
         request:approval_requests!inner(
           id, code, title,
           requester:profiles!approval_requests_requester_id_fkey(full_name)
         )`,
      )
      .eq("approver_id", userId)
      .eq("status", "pending")
      .order("activated_at", { ascending: true })
      .limit(3),
    fetchPendingApprovalCount(supabase, userId),
  ]);

  if (stepsResult.error) {
    console.error(
      "loadDashboardPendingApprovals: failed",
      stepsResult.error.message,
    );
    return { items: [], count: 0 };
  }

  type DashboardRow = {
    step_order: number;
    name: string;
    activated_at: string | null;
    request:
      | {
          id: string;
          code: string;
          title: string;
          requester:
            | { full_name: string }
            | { full_name: string }[]
            | null;
        }
      | {
          id: string;
          code: string;
          title: string;
          requester:
            | { full_name: string }
            | { full_name: string }[]
            | null;
        }[]
      | null;
  };

  const items = ((stepsResult.data ?? []) as unknown as DashboardRow[])
    .map((row): DashboardApprovalItem | null => {
      const request = joined(row.request);
      if (!request) return null;
      const requester = joined(request.requester);

      return {
        request_id: request.id,
        code: request.code,
        title: request.title,
        step_name: row.name,
        step_order: row.step_order,
        activated_at: row.activated_at,
        requester_name: requester?.full_name ?? null,
        waiting_days: approvalStepWaitingDays(row.activated_at),
      };
    })
    .filter((item): item is DashboardApprovalItem => item !== null);

  return { items, count };
}

export async function fetchApprovalPreview(
  flowId: string,
  subjectType: ApprovalSubjectType,
  subjectId: string | null,
): Promise<ApprovalPreviewStep[]> {
  const supabase = await createClient();

  const { data, error } = await supabase.rpc("preview_approval_flow", {
    p_flow_id: flowId,
    p_subject_type: subjectType,
    p_subject_id: subjectType === "general" ? undefined : subjectId ?? undefined,
  });

  if (error) {
    throw new Error(`fetchApprovalPreview: ${error.message}`);
  }

  return (data ?? []) as ApprovalPreviewStep[];
}

// ---------------------------------------------------------------------------
// Formulir pengajuan
// ---------------------------------------------------------------------------

export type ApprovalFormData = {
  flows: ApprovalFlow[];
  people: ApprovalPersonOption[];
  positions: ApprovalPositionOption[];
};

type FlowRow = {
  id: string;
  name: string;
  description: string | null;
  subject_type: string;
  unit_id: string | null;
  is_active: boolean;
  steps: {
    id: string;
    step_order: number;
    name: string;
    approver_type: Database["public"]["Enums"]["approval_approver_type"];
    specific_user_id: string | null;
    position_id: string | null;
  }[];
};

function mapFlow(row: FlowRow): ApprovalFlow {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    subject_type: row.subject_type,
    unit_id: row.unit_id,
    is_active: row.is_active,
    steps: [...(row.steps ?? [])]
      .sort((left, right) => left.step_order - right.step_order)
      .map((step) => ({
        id: step.id,
        step_order: step.step_order,
        name: step.name,
        approver_type: step.approver_type,
        specific_user_id: step.specific_user_id,
        position_id: step.position_id,
      })),
  };
}

export async function loadApprovalFormData(
  unitId?: string,
): Promise<ApprovalFormData | null> {
  const supabase = await createClient();

  let flowsQuery = supabase
    .from("approval_flows")
    .select(
      `id, name, description, subject_type, unit_id, is_active,
       steps:approval_flow_steps(id, step_order, name, approver_type, specific_user_id, position_id)`,
    )
    .eq("is_active", true);

  if (unitId) {
    flowsQuery = flowsQuery.or(`unit_id.is.null,unit_id.eq.${unitId}`);
  }

  const [flowsResult, peopleResult, positionsResult] = await Promise.all([
    flowsQuery
      .order("name")
      .order("step_order", { referencedTable: "steps", ascending: true }),
    supabase
      .from("profiles")
      .select(
        `id, full_name, role,
         unit:units!profiles_unit_id_fkey(name),
         position:positions!profiles_position_id_fkey(title)`,
      )
      .eq("is_active", true)
      .order("full_name"),
    supabase
      .from("positions")
      .select("id, title, unit:units(name)")
      .order("title"),
  ]);

  if (flowsResult.error || peopleResult.error || positionsResult.error) {
    console.error(
      "loadApprovalFormData: failed",
      flowsResult.error?.message ??
        peopleResult.error?.message ??
        positionsResult.error?.message,
    );
    return null;
  }

  type PersonRow = {
    id: string;
    full_name: string;
    role: ApprovalPersonOption["role"];
    unit: { name: string } | { name: string }[] | null;
    position: { title: string } | { title: string }[] | null;
  };

  type PositionRow = {
    id: string;
    title: string;
    unit: { name: string } | { name: string }[] | null;
  };

  return {
    flows: ((flowsResult.data ?? []) as unknown as FlowRow[]).map(mapFlow),
    people: ((peopleResult.data ?? []) as unknown as PersonRow[]).map(
      (row) => ({
        id: row.id,
        full_name: row.full_name,
        role: row.role,
        unit_name: joined(row.unit)?.name ?? null,
        position_title: joined(row.position)?.title ?? null,
      }),
    ),
    positions: ((positionsResult.data ?? []) as unknown as PositionRow[]).map(
      (row) => ({
        id: row.id,
        title: row.title,
        unit_name: joined(row.unit)?.name ?? null,
      }),
    ),
  };
}

export async function loadApprovalFlowById(
  flowId: string,
): Promise<ApprovalFlow | null> {
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("approval_flows")
    .select(
      `id, name, description, subject_type, unit_id, is_active,
       steps:approval_flow_steps(id, step_order, name, approver_type, specific_user_id, position_id)`,
    )
    .eq("id", flowId)
    .order("step_order", { referencedTable: "steps", ascending: true })
    .maybeSingle();

  if (error || !data) {
    if (error) {
      console.error("loadApprovalFlowById: failed", error.message);
    }
    return null;
  }

  return mapFlow(data as unknown as FlowRow);
}

export async function loadApprovalSubject(
  subjectType: ApprovalSubjectType,
  subjectId: string,
  subjectVersionId: string | null = null,
): Promise<ApprovalSubjectOption | null> {
  if (subjectType === "general") return null;

  const supabase = await createClient();

  if (subjectType === "task") {
    const { data } = await supabase
      .from("tasks")
      .select("id, title, project:projects(name)")
      .eq("id", subjectId)
      .maybeSingle();

    if (!data) return null;

    return {
      type: "task",
      id: data.id,
      label: data.title,
      detail: joined(data.project)?.name ?? null,
      version_id: null,
    };
  }

  if (subjectType === "project") {
    const { data } = await supabase
      .from("projects")
      .select("id, name, code")
      .eq("id", subjectId)
      .maybeSingle();

    if (!data) return null;

    return {
      type: "project",
      id: data.id,
      label: data.name,
      detail: data.code,
      version_id: null,
    };
  }

  const { data } = await supabase
    .from("documents")
    .select(
      `id, title,
       current_version:document_versions!documents_current_version_fkey(id, version_number)`,
    )
    .eq("id", subjectId)
    .is("deleted_at", null)
    .maybeSingle();

  if (!data) return null;

  const current = joined(data.current_version);

  if (!subjectVersionId) {
    return {
      type: "document",
      id: data.id,
      label: data.title,
      detail: current?.version_number ? `Versi ${current.version_number}` : null,
      version_id: current?.id ?? null,
    };
  }

  const { data: version } = await supabase
    .from("document_versions")
    .select("id, version_number")
    .eq("id", subjectVersionId)
    .eq("document_id", data.id)
    .maybeSingle();

  if (!version) return null;

  return {
    type: "document",
    id: data.id,
    label: data.title,
    detail: `Versi ${version.version_number}`,
    version_id: version.id,
  };
}

export async function searchApprovalSubjects(
  subjectType: ApprovalSubjectType,
  rawQuery: string,
): Promise<ApprovalSubjectOption[]> {
  if (subjectType === "general") return [];

  const query = rawQuery.trim().replace(/[%_]/g, "");
  if (query.length < 2) return [];

  const supabase = await createClient();
  const pattern = `%${query}%`;

  if (subjectType === "task") {
    const { data, error } = await supabase
      .from("tasks")
      .select("id, title, project:projects(name)")
      .ilike("title", pattern)
      .order("updated_at", { ascending: false })
      .limit(8);

    if (error) {
      console.error("searchApprovalSubjects task: failed", error.message);
      return [];
    }

    return ((data ?? []) as unknown as {
      id: string;
      title: string;
      project: { name: string } | { name: string }[] | null;
    }[]).map((row) => ({
      type: "task",
      id: row.id,
      label: row.title,
      detail: joined(row.project)?.name ?? null,
    }));
  }

  if (subjectType === "project") {
    const { data, error } = await supabase
      .from("projects")
      .select("id, name, code")
      .ilike("name", pattern)
      .order("updated_at", { ascending: false })
      .limit(8);

    if (error) {
      console.error("searchApprovalSubjects project: failed", error.message);
      return [];
    }

    return (data ?? []).map((row) => ({
      type: "project" as const,
      id: row.id,
      label: row.name,
      detail: row.code,
    }));
  }

  const { data, error } = await supabase
    .from("documents")
    .select(
      `id, title,
       current_version:document_versions!documents_current_version_fkey(id, version_number)`,
    )
    .is("deleted_at", null)
    .ilike("title", pattern)
    .order("updated_at", { ascending: false })
    .limit(8);

  if (error) {
    console.error("searchApprovalSubjects document: failed", error.message);
    return [];
  }

  return ((data ?? []) as unknown as {
    id: string;
    title: string;
    current_version:
      | { id: string; version_number: number }
      | { id: string; version_number: number }[]
      | null;
  }[]).map((row) => {
    const current = joined(row.current_version);

    return {
      type: "document" as const,
      id: row.id,
      label: row.title,
      detail: current?.version_number ? `Versi ${current.version_number}` : null,
      version_id: current?.id ?? null,
    };
  });
}

// ---------------------------------------------------------------------------
// Detail
// ---------------------------------------------------------------------------

type DetailStepRow = {
  id: string;
  step_order: number;
  name: string;
  approver_type: Database["public"]["Enums"]["approval_approver_type"];
  approver_id: string;
  approver_position: string | null;
  approver_unit_name: string | null;
  status: Database["public"]["Enums"]["approval_step_status"];
  activated_at: string | null;
  decided_at: string | null;
  note: string | null;
  approver: { id: string; full_name: string } | { id: string; full_name: string }[] | null;
};

type DetailActionRow = {
  id: number;
  step_order: number | null;
  action: Database["public"]["Enums"]["approval_action_kind"];
  note: string | null;
  created_at: string;
  actor_id: string | null;
  actor: { id: string; full_name: string } | { id: string; full_name: string }[] | null;
};

type DetailAttachmentRow = {
  id: string;
  file_name: string;
  file_path: string;
  mime_type: string;
  size: number;
  created_at: string;
  uploaded_by: string;
  uploader: { id: string; full_name: string } | { id: string; full_name: string }[] | null;
};

type DetailRow = {
  id: string;
  code: string;
  title: string;
  description: string | null;
  status: Database["public"]["Enums"]["approval_status"];
  flow_id: string;
  flow_name: string;
  subject_type: string;
  subject_id: string | null;
  subject_version_id: string | null;
  subject_label: string | null;
  requester_id: string;
  unit_id: string;
  created_at: string;
  submitted_at: string | null;
  completed_at: string | null;
  current_step_order: number | null;
  requester:
    | { id: string; full_name: string; role: Database["public"]["Enums"]["app_role"] }
    | { id: string; full_name: string; role: Database["public"]["Enums"]["app_role"] }[]
    | null;
  unit: { name: string } | { name: string }[] | null;
  subject_version:
    | { version_number: number }
    | { version_number: number }[]
    | null;
  steps: DetailStepRow[];
  actions: DetailActionRow[];
  attachments: DetailAttachmentRow[];
};

export type ApprovalDetailResult = {
  detail: ApprovalDetailData;
  permissions: ApprovalDetailPermissions;
};

export async function loadApprovalDetail(
  requestId: string,
): Promise<ApprovalDetailResult | null> {
  const profile = await requireProfile();
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("approval_requests")
    .select(
      `*,
       requester:profiles!approval_requests_requester_id_fkey(id, full_name, role),
       unit:units!approval_requests_unit_id_fkey(name),
       subject_version:document_versions!approval_requests_subject_version_id_fkey(version_number),
       steps:approval_request_steps(
         *,
         approver:profiles!approval_request_steps_approver_id_fkey(id, full_name)
       ),
       actions:approval_actions(
         *,
         actor:profiles!approval_actions_actor_id_fkey(id, full_name)
       ),
       attachments:approval_attachments(
         *,
         uploader:profiles!approval_attachments_uploaded_by_fkey(id, full_name)
       )`,
    )
    .eq("id", requestId)
    .order("step_order", { referencedTable: "steps", ascending: true })
    .order("created_at", { referencedTable: "actions", ascending: true })
    .order("id", { referencedTable: "actions", ascending: true })
    .order("created_at", { referencedTable: "attachments", ascending: true })
    .maybeSingle();

  if (error) {
    console.error("loadApprovalDetail: failed", error.message);
    return null;
  }

  if (!data) return null;

  const row = data as unknown as DetailRow;
  const requester = joined(row.requester);
  const unit = joined(row.unit);

  const steps = [...(row.steps ?? [])]
    .sort((left, right) => left.step_order - right.step_order)
    .map((step): ApprovalDetailData["steps"][number] => ({
      id: step.id,
      step_order: step.step_order,
      name: step.name,
      approver_type: step.approver_type,
      approver_id: step.approver_id,
      approver_name: joined(step.approver)?.full_name ?? null,
      approver_position: step.approver_position,
      approver_unit_name: step.approver_unit_name,
      status: step.status,
      activated_at: step.activated_at,
      decided_at: step.decided_at,
      note: step.note,
    }));

  const actions = [...(row.actions ?? [])]
    .sort((left, right) =>
      left.created_at === right.created_at
        ? left.id - right.id
        : left.created_at.localeCompare(right.created_at),
    )
    .map((action): ApprovalDetailData["actions"][number] => {
      const actor = joined(action.actor);
      const step = steps.find((entry) => entry.step_order === action.step_order);

      return {
        id: action.id,
        step_order: action.step_order,
        action: action.action,
        note: action.note,
        created_at: action.created_at,
        actor_id: action.actor_id,
        actor_name: actor?.full_name ?? null,
        step_name: step?.name ?? null,
      };
    });

  const attachments = await Promise.all(
    [...(row.attachments ?? [])]
      .sort((left, right) => left.created_at.localeCompare(right.created_at))
      .map(async (attachment): Promise<ApprovalAttachmentItem> => {
        const { data: signed } = await supabase.storage
          .from(APPROVAL_ATTACHMENT_BUCKET)
          .createSignedUrl(attachment.file_path, 300);

        if (signed?.signedUrl) {
          const { error: logError } = await supabase.rpc("log_event", {
            p_action: "file_access",
            p_entity_type: "approval_request",
            p_entity_id: row.id,
            p_unit_id: row.unit_id,
            p_changed_fields: ["file_access"],
            p_new_values: {
              attachment_id: attachment.id,
              file_name: attachment.file_name,
            },
          });

          if (logError) {
            console.error(
              "loadApprovalDetail: failed to log attachment access",
              logError.message,
            );
          }
        }

        return {
          id: attachment.id,
          file_name: attachment.file_name,
          mime_type: attachment.mime_type,
          size: attachment.size,
          created_at: attachment.created_at,
          uploaded_by: attachment.uploaded_by,
          uploader_name: joined(attachment.uploader)?.full_name ?? null,
          url: signed?.signedUrl ?? null,
        };
      }),
  );

  const myPendingStep = steps.find(
    (step) => step.status === "pending" && step.approver_id === profile.id,
  );

  const isAdmin = profile.role === "kepala_kantor";
  const editable =
    row.requester_id === profile.id &&
    (row.status === "draft" || row.status === "revision");

  return {
    detail: {
      id: row.id,
      code: row.code,
      title: row.title,
      description: row.description,
      status: row.status,
      flow_id: row.flow_id,
      flow_name: row.flow_name,
      subject_type: row.subject_type,
      subject_id: row.subject_id,
      subject_version_id: row.subject_version_id,
      subject_version_number: joined(row.subject_version)?.version_number ?? null,
      subject_label: row.subject_label,
      requester_id: row.requester_id,
      requester_name: requester?.full_name ?? null,
      requester_role: requester?.role ?? null,
      unit_name: unit?.name ?? null,
      created_at: row.created_at,
      submitted_at: row.submitted_at,
      completed_at: row.completed_at,
      current_step_order: row.current_step_order,
      steps,
      actions,
      attachments,
    },
    permissions: {
      can_edit: editable,
      can_submit: editable,
      can_cancel:
        (row.requester_id === profile.id || isAdmin) &&
        (row.status === "draft" ||
          row.status === "pending" ||
          row.status === "revision"),
      can_decide: row.status === "pending" && myPendingStep !== undefined,
      is_admin: isAdmin,
      my_pending_step_order: myPendingStep?.step_order ?? null,
      my_pending_step_name: myPendingStep?.name ?? null,
    },
  };
}

// ---------------------------------------------------------------------------
// Admin alur
// ---------------------------------------------------------------------------

export type AdminApprovalFlowsData = {
  flows: ApprovalAdminFlow[];
  people: ApprovalPersonOption[];
  positions: ApprovalPositionOption[];
  units: ApprovalUnitOption[];
};

type AdminFlowRow = FlowRow & {
  unit: { name: string } | { name: string }[] | null;
};

export async function loadAdminApprovalFlows(): Promise<AdminApprovalFlowsData | null> {
  const profile = await requireProfile();
  if (profile.role !== "kepala_kantor") return null;

  const supabase = await createClient();

  const [flowsResult, usedResult, unitsResult, formData] = await Promise.all([
    supabase
      .from("approval_flows")
      .select(
        `id, name, description, subject_type, unit_id, is_active,
         unit:units(name),
         steps:approval_flow_steps(id, step_order, name, approver_type, specific_user_id, position_id)`,
      )
      .order("name")
      .order("step_order", { referencedTable: "steps", ascending: true }),
    supabase.from("approval_requests").select("flow_id"),
    supabase.from("units").select("id, name").order("name"),
    loadApprovalFormData(),
  ]);

  if (flowsResult.error || usedResult.error || unitsResult.error || !formData) {
    console.error(
      "loadAdminApprovalFlows: failed",
      flowsResult.error?.message ??
        usedResult.error?.message ??
        unitsResult.error?.message ??
        "form data unavailable",
    );
    return null;
  }

  const usedIds = new Set((usedResult.data ?? []).map((row) => row.flow_id));
  const usageCounts = new Map<string, number>();

  for (const row of usedResult.data ?? []) {
    usageCounts.set(row.flow_id, (usageCounts.get(row.flow_id) ?? 0) + 1);
  }

  return {
    flows: ((flowsResult.data ?? []) as unknown as AdminFlowRow[]).map(
      (row) => ({
        ...mapFlow(row),
        unit_name: joined(row.unit)?.name ?? null,
        used: usedIds.has(row.id),
        usage_count: usageCounts.get(row.id) ?? 0,
      }),
    ),
    people: formData.people,
    positions: formData.positions,
    units: (unitsResult.data ?? []) as ApprovalUnitOption[],
  };
}
