import { z } from "zod";
import type { AppRole } from "@/lib/roles";
import { subtreeIds } from "@/lib/tree";

export type OrgUnit = {
  id: string;
  name: string;
  short_name: string | null;
  parent_id: string | null;
  sort_order: number;
};

export type OrgPosition = {
  id: string;
  title: string;
  unit_id: string | null;
  parent_id: string | null;
  sort_order: number;
};

export type OrgPerson = {
  id: string;
  full_name: string;
  role: AppRole;
  role_id: string | null;
  unit_id: string | null;
  position_id: string | null;
};

const unitShape = {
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
  sort_order: z
    .number({ error: "Urutan harus berupa angka." })
    .int("Urutan harus bilangan bulat.")
    .min(0, "Urutan tidak boleh negatif.")
    .max(9999, "Urutan maksimal 9999."),
};

const positionShape = {
  title: z
    .string()
    .trim()
    .min(1, "Nama jabatan wajib diisi.")
    .max(120, "Nama jabatan maksimal 120 karakter."),
  unit_id: z.uuid("Unit tidak valid.").nullable(),
  parent_id: z.uuid("Atasan tidak valid.").nullable(),
  sort_order: z
    .number({ error: "Urutan harus berupa angka." })
    .int("Urutan harus bilangan bulat.")
    .min(0, "Urutan tidak boleh negatif.")
    .max(9999, "Urutan maksimal 9999."),
};

export const unitDraftSchema = z.object(unitShape);
export const positionDraftSchema = z.object(positionShape);

export type UnitDraft = z.infer<typeof unitDraftSchema>;
export type PositionDraft = z.infer<typeof positionDraftSchema>;

export type OrgResult = { ok: true } | { ok: false; error: string };

export const EMPTY_UNIT_DRAFT: UnitDraft = {
  name: "",
  short_name: "",
  parent_id: null,
  sort_order: 0,
};

export const EMPTY_POSITION_DRAFT: PositionDraft = {
  title: "",
  unit_id: null,
  parent_id: null,
  sort_order: 0,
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

export type UnitNode = OrgUnit & { children: UnitNode[] };
export type PositionNode = OrgPosition & { children: PositionNode[] };

export function buildUnitTree(units: OrgUnit[]): UnitNode[] {
  const nodes = new Map<string, UnitNode>(
    units.map((unit) => [unit.id, { ...unit, children: [] }]),
  );
  const roots: UnitNode[] = [];

  for (const node of nodes.values()) {
    const parent = node.parent_id ? nodes.get(node.parent_id) : undefined;
    if (parent) {
      parent.children.push(node);
    } else {
      roots.push(node);
    }
  }

  const sortBranch = (items: UnitNode[]) => {
    items.sort((a, b) => byLabel(a, b, (unit) => unit.name));
    for (const item of items) sortBranch(item.children);
  };

  sortBranch(roots);
  return roots;
}

export function buildPositionTree(positions: OrgPosition[]): PositionNode[] {
  const nodes = new Map<string, PositionNode>(
    positions.map((position) => [
      position.id,
      { ...position, children: [] },
    ]),
  );
  const roots: PositionNode[] = [];

  for (const node of nodes.values()) {
    const parent = node.parent_id ? nodes.get(node.parent_id) : undefined;
    if (parent) {
      parent.children.push(node);
    } else {
      roots.push(node);
    }
  }

  const sortBranch = (items: PositionNode[]) => {
    items.sort((a, b) => byLabel(a, b, (position) => position.title));
    for (const item of items) sortBranch(item.children);
  };

  sortBranch(roots);
  return roots;
}

/** The unit itself plus every unit below it. */
export function unitSubtree(units: OrgUnit[], rootId: string) {
  return subtreeIds(units, rootId);
}

/** The position itself plus every position below it. */
export function positionSubtree(positions: OrgPosition[], rootId: string) {
  return subtreeIds(positions, rootId);
}

export type FlatUnit = { unit: OrgUnit; depth: number };

export function flattenUnits(units: OrgUnit[]): FlatUnit[] {
  const result: FlatUnit[] = [];

  const walk = (nodes: UnitNode[], depth: number) => {
    for (const node of nodes) {
      result.push({ unit: node, depth });
      walk(node.children, depth + 1);
    }
  };

  walk(buildUnitTree(units), 0);
  return result;
}

export type FlatPosition = { position: OrgPosition; depth: number };

export function flattenPositions(positions: OrgPosition[]): FlatPosition[] {
  const result: FlatPosition[] = [];

  const walk = (nodes: PositionNode[], depth: number) => {
    for (const node of nodes) {
      result.push({ position: node, depth });
      walk(node.children, depth + 1);
    }
  };

  walk(buildPositionTree(positions), 0);
  return result;
}
