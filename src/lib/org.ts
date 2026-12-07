import { z } from "zod";
import type { AppRole } from "@/lib/roles";

export type PositionScope = "organization" | "unit" | "team";

export type OrgUnit = {
  id: string;
  code: string;
  name: string;
  short_name: string | null;
  parent_id: string | null;
  sort_order: number;
  is_active: boolean;
};

export type OrgTeam = {
  id: string;
  unit_id: string;
  code: string;
  name: string;
  short_name: string | null;
  sort_order: number;
  is_active: boolean;
};

export type OrgPosition = {
  id: string;
  code: string;
  title: string;
  scope: PositionScope;
  is_leader: boolean;
  is_acting: boolean;
  default_role: AppRole | null;
  sort_order: number;
  is_active: boolean;
};

export type OrgPerson = {
  id: string;
  full_name: string;
  role: AppRole;
  role_id: string | null;
  is_active: boolean;
};

export type OrgMembership = {
  id: string;
  user_id: string;
  unit_id: string | null;
  team_id: string | null;
  position_id: string;
  is_primary: boolean;
  start_date: string;
  end_date: string | null;
  note: string | null;
};

export type OrgMember = {
  membership: OrgMembership;
  person: OrgPerson;
  position: OrgPosition;
  unit: OrgUnit | null;
  team: OrgTeam | null;
};

export type OrgRoleOption = {
  id: string;
  name: string;
  base_role: AppRole;
  is_system: boolean;
};

export const POSITION_SCOPES: PositionScope[] = [
  "organization",
  "unit",
  "team",
];

export const SCOPE_LABELS: Record<PositionScope, string> = {
  organization: "Pimpinan organisasi",
  unit: "Unit",
  team: "Tim",
};

const codeSchema = z
  .string()
  .trim()
  .min(1, "Kode wajib diisi.")
  .max(50, "Kode maksimal 50 karakter.")
  .regex(
    /^[a-zA-Z0-9][a-zA-Z0-9-]*$/,
    "Kode hanya boleh berisi huruf, angka, dan tanda hubung.",
  )
  .transform((value) => value.toUpperCase());

const sortOrderSchema = z
  .number({ error: "Urutan harus berupa angka." })
  .int("Urutan harus bilangan bulat.")
  .min(0, "Urutan tidak boleh negatif.")
  .max(9999, "Urutan maksimal 9999.");

const unitShape = {
  code: codeSchema,
  name: z
    .string()
    .trim()
    .min(1, "Nama unit wajib diisi.")
    .max(120, "Nama unit maksimal 120 karakter."),
  short_name: z
    .string()
    .trim()
    .max(40, "Nama singkat maksimal 40 karakter."),
  parent_id: z.uuid("Induk unit tidak valid.").nullable(),
  sort_order: sortOrderSchema,
  is_active: z.boolean(),
};

const teamShape = {
  unit_id: z.uuid("Unit tim tidak valid."),
  code: codeSchema,
  name: z
    .string()
    .trim()
    .min(1, "Nama tim wajib diisi.")
    .max(120, "Nama tim maksimal 120 karakter."),
  short_name: z
    .string()
    .trim()
    .max(40, "Nama singkat maksimal 40 karakter."),
  sort_order: sortOrderSchema,
  is_active: z.boolean(),
};

const positionShape = {
  code: codeSchema,
  title: z
    .string()
    .trim()
    .min(1, "Nama jabatan wajib diisi.")
    .max(120, "Nama jabatan maksimal 120 karakter."),
  scope: z.enum(POSITION_SCOPES as [PositionScope, ...PositionScope[]], {
    error: "Pilih lingkup jabatan.",
  }),
  is_leader: z.boolean(),
  is_acting: z.boolean(),
  default_role: z
    .enum([
      "kepala_kantor",
      "wakil_kepala",
      "kepala_bagian",
      "kepala_subbagian",
      "ketua_tim",
      "staf",
    ] as [AppRole, ...AppRole[]])
    .nullable(),
  sort_order: sortOrderSchema,
  is_active: z.boolean(),
};

export const unitDraftSchema = z.object(unitShape);
export const teamDraftSchema = z.object(teamShape);
export const positionDraftSchema = z
  .object(positionShape)
  .refine((data) => !data.is_acting || data.scope === "organization", {
    path: ["is_acting"],
    message: "Pelaksana tugas (Plt.) hanya berlaku untuk jabatan pimpinan.",
  });

export const membershipDraftSchema = z
  .object({
    user_id: z.uuid("Pegawai tidak valid."),
    position_id: z.uuid("Jabatan tidak valid."),
    unit_id: z.uuid("Unit tidak valid.").nullable(),
    team_id: z.uuid("Tim tidak valid.").nullable(),
    is_primary: z.boolean(),
    start_date: z.iso.date("Tanggal mulai tidak valid."),
    end_date: z.iso.date("Tanggal selesai tidak valid.").nullable(),
    note: z.string().trim().max(1000, "Catatan maksimal 1000 karakter."),
  })
  .refine(
    (data) => !data.end_date || data.end_date >= data.start_date,
    {
      path: ["end_date"],
      message: "Tanggal selesai tidak boleh sebelum tanggal mulai.",
    },
  );

export type UnitDraft = z.infer<typeof unitDraftSchema>;
export type TeamDraft = z.infer<typeof teamDraftSchema>;
export type PositionDraft = z.infer<typeof positionDraftSchema>;
export type MembershipDraft = z.infer<typeof membershipDraftSchema>;

export type OrgResult = { ok: true } | { ok: false; error: string };

export const EMPTY_UNIT_DRAFT: UnitDraft = {
  code: "",
  name: "",
  short_name: "",
  parent_id: null,
  sort_order: 0,
  is_active: true,
};

export const EMPTY_TEAM_DRAFT: TeamDraft = {
  unit_id: "",
  code: "",
  name: "",
  short_name: "",
  sort_order: 0,
  is_active: true,
};

export const EMPTY_POSITION_DRAFT: PositionDraft = {
  code: "",
  title: "",
  scope: "unit",
  is_leader: false,
  is_acting: false,
  default_role: null,
  sort_order: 0,
  is_active: true,
};

export const EMPTY_MEMBERSHIP_DRAFT: MembershipDraft = {
  user_id: "",
  position_id: "",
  unit_id: null,
  team_id: null,
  is_primary: false,
  start_date: "",
  end_date: null,
  note: "",
};

function byLabel<T extends { sort_order: number }>(
  a: T,
  b: T,
  getName: (item: T) => string,
) {
  return (
    a.sort_order - b.sort_order ||
    getName(a).localeCompare(getName(b), "id", { sensitivity: "base" })
  );
}

export type UnitLike = Pick<
  OrgUnit,
  "id" | "name" | "short_name" | "parent_id" | "sort_order"
>;

export type UnitNode<T extends UnitLike = OrgUnit> = T & {
  children: UnitNode<T>[];
};

export function buildUnitTree<T extends UnitLike>(
  units: T[],
): UnitNode<T>[] {
  const nodes = new Map<string, UnitNode<T>>(
    units.map((unit) => [unit.id, { ...unit, children: [] }]),
  );
  const roots: UnitNode<T>[] = [];

  for (const node of nodes.values()) {
    const parent = node.parent_id ? nodes.get(node.parent_id) : undefined;
    if (parent) {
      parent.children.push(node);
    } else {
      roots.push(node);
    }
  }

  const sortBranch = (items: UnitNode<T>[]) => {
    items.sort((a, b) => byLabel(a, b, (unit) => unit.name));
    for (const item of items) sortBranch(item.children);
  };

  sortBranch(roots);
  return roots;
}

export type TeamNode = OrgTeam & { memberCount: number };

export type UnitTreeNode = OrgUnit & {
  children: UnitTreeNode[];
  teams: TeamNode[];
  memberCount: number;
};

export type OrgTree = {
  units: UnitTreeNode[];
  teams: TeamNode[];
  memberCount: number;
};

type CountableMembership = Pick<OrgMembership, "unit_id" | "team_id"> & {
  position: Pick<OrgPosition, "scope">;
};

function countBy<T>(items: T[], getKey: (item: T) => string | null) {
  const counts = new Map<string, number>();
  for (const item of items) {
    const key = getKey(item);
    if (!key) continue;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return counts;
}

/**
 * Pohon unit beserta tim. Tim hanya ditampilkan pada unit TEKNIS agar sesuai
 * struktur yang disepakati; relasi lain tetap disimpan di database.
 */
export function buildOrgTree(
  units: OrgUnit[],
  teams: OrgTeam[],
  memberships: CountableMembership[],
): OrgTree {
  const unitCounts = countBy(memberships, (row) => row.unit_id);
  const teamCounts = countBy(memberships, (row) => row.team_id);
  const orgCount = memberships.filter(
    (row) => row.position.scope === "organization",
  ).length;

  const nodes = new Map<string, UnitTreeNode>(
    units.map((unit) => [
      unit.id,
      {
        ...unit,
        children: [],
        teams: [],
        memberCount:
          unit.code === "PIMPINAN" ? orgCount : (unitCounts.get(unit.id) ?? 0),
      },
    ]),
  );
  const roots: UnitTreeNode[] = [];

  for (const node of nodes.values()) {
    const parent = node.parent_id ? nodes.get(node.parent_id) : undefined;
    if (parent) {
      parent.children.push(node);
    } else {
      roots.push(node);
    }
  }

  const teamNodes: TeamNode[] = [];
  for (const team of teams) {
    const node = nodes.get(team.unit_id);
    if (!node || node.code !== "TEKNIS") continue;
    const teamNode: TeamNode = {
      ...team,
      memberCount: teamCounts.get(team.id) ?? 0,
    };
    node.teams.push(teamNode);
    teamNodes.push(teamNode);
  }

  const sortBranch = (items: UnitTreeNode[]) => {
    items.sort((a, b) => byLabel(a, b, (unit) => unit.name));
    for (const item of items) {
      item.teams.sort((a, b) => byLabel(a, b, (team) => team.name));
      sortBranch(item.children);
    }
  };

  sortBranch(roots);

  return {
    units: roots,
    teams: teamNodes,
    memberCount: memberships.length,
  };
}

export function flattenUnits<T extends UnitLike>(
  units: T[],
): { unit: T; depth: number }[] {
  const result: { unit: T; depth: number }[] = [];

  const walk = (nodes: UnitNode<T>[], depth: number) => {
    for (const node of nodes) {
      const { children, ...unit } = node;
      result.push({ unit: unit as unknown as T, depth });
      walk(children, depth + 1);
    }
  };

  walk(buildUnitTree(units), 0);
  return result;
}

export function positionsForScope(
  positions: OrgPosition[],
  scope: PositionScope,
  options: { activeOnly?: boolean } = {},
) {
  const activeOnly = options.activeOnly ?? true;
  return positions
    .filter(
      (position) =>
        position.scope === scope && (!activeOnly || position.is_active),
    )
    .sort((a, b) => byLabel(a, b, (position) => position.title));
}

const jakartaDateFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Jakarta",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** Tanggal kalender Asia/Jakarta dalam format yyyy-MM-dd. */
export function jakartaToday() {
  return jakartaDateFormatter.format(new Date());
}

export function isActivePeriod(
  startDate: string,
  endDate: string | null,
  today = jakartaToday(),
) {
  return startDate <= today && (!endDate || endDate >= today);
}

export function isMemberActive(member: OrgMember, today = jakartaToday()) {
  return isActivePeriod(
    member.membership.start_date,
    member.membership.end_date,
    today,
  );
}

export function dayBefore(date: string) {
  const parsed = new Date(`${date}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return date;
  parsed.setUTCDate(parsed.getUTCDate() - 1);
  return parsed.toISOString().slice(0, 10);
}

export type MembershipNode =
  | { kind: "organization" }
  | { kind: "unit"; unitId: string }
  | { kind: "team"; unitId: string; teamId: string };

export function nodeScope(node: MembershipNode): PositionScope {
  return node.kind === "organization" ? "organization" : node.kind;
}

/**
 * Pemimpin aktif pada node yang sama. Dipakai untuk menampilkan konfirmasi
 * pergantian pemimpin sebelum server memprosesnya dalam satu transaksi.
 */
export function findActiveLeader(
  members: OrgMember[],
  node: MembershipNode,
  today = jakartaToday(),
) {
  return (
    members.find((member) => {
      if (!member.position.is_leader || !isMemberActive(member, today)) {
        return false;
      }

      if (node.kind === "organization") {
        return (
          member.position.scope === "organization" &&
          member.membership.unit_id === null &&
          member.membership.team_id === null
        );
      }

      if (node.kind === "unit") {
        return (
          member.position.scope === "unit" &&
          member.membership.unit_id === node.unitId
        );
      }

      return (
        member.position.scope === "team" &&
        member.membership.team_id === node.teamId
      );
    }) ?? null
  );
}

export function normalizeMembershipNode(
  position: OrgPosition,
  unitId: string | null,
  teamId: string | null,
): { unitId: string | null; teamId: string | null } {
  if (position.scope === "organization") {
    return { unitId: null, teamId: null };
  }

  if (position.scope === "unit") {
    return { unitId, teamId: null };
  }

  return { unitId, teamId };
}
