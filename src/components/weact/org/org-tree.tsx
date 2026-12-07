"use client";

import { useMemo, useRef, useState } from "react";
import {
  Building2,
  ChevronRight,
  Network,
  UsersRound,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { OrgTree, UnitTreeNode } from "@/lib/org";

export type OrgSelection =
  | { kind: "root" }
  | { kind: "unit"; id: string }
  | { kind: "team"; id: string };

export function selectionKey(selection: OrgSelection) {
  return selection.kind === "root"
    ? "root"
    : `${selection.kind}:${selection.id}`;
}

type TreeRow = {
  key: string;
  selection: OrgSelection;
  label: string;
  code: string;
  level: number;
  parentKey: string | null;
  hasChildren: boolean;
  kind: "root" | "unit" | "team";
  count: number;
};

function buildRows(tree: OrgTree): TreeRow[] {
  const rows: TreeRow[] = [
    {
      key: "root",
      selection: { kind: "root" },
      label: "BPS Kabupaten Bangka",
      code: "",
      level: 0,
      parentKey: null,
      hasChildren: tree.units.length > 0,
      kind: "root",
      count: tree.memberCount,
    },
  ];

  const walkUnit = (
    unit: UnitTreeNode,
    level: number,
    parentKey: string,
  ) => {
    const key = `unit:${unit.id}`;

    rows.push({
      key,
      selection: { kind: "unit", id: unit.id },
      label: unit.name,
      code: unit.code,
      level,
      parentKey,
      hasChildren: unit.children.length > 0 || unit.teams.length > 0,
      kind: "unit",
      count: unit.memberCount,
    });

    for (const child of unit.children) {
      walkUnit(child, level + 1, key);
    }

    for (const team of unit.teams) {
      rows.push({
        key: `team:${team.id}`,
        selection: { kind: "team", id: team.id },
        label: team.name,
        code: team.code,
        level: level + 1,
        parentKey: key,
        hasChildren: false,
        kind: "team",
        count: team.memberCount,
      });
    }
  };

  for (const unit of tree.units) {
    walkUnit(unit, 1, "root");
  }

  return rows;
}

function visibleRows(rows: TreeRow[], collapsed: Set<string>) {
  const byKey = new Map(rows.map((row) => [row.key, row]));

  return rows.filter((row) => {
    let parent = row.parentKey;

    while (parent) {
      if (collapsed.has(parent)) return false;
      parent = byKey.get(parent)?.parentKey ?? null;
    }

    return true;
  });
}

const KIND_ICONS = {
  root: Network,
  unit: Building2,
  team: UsersRound,
} as const;

export function OrgTreeView({
  tree,
  selection,
  onSelect,
  className,
}: {
  tree: OrgTree;
  selection: OrgSelection;
  onSelect: (selection: OrgSelection) => void;
  className?: string;
}) {
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set());
  const [focusedKey, setFocusedKey] = useState(() =>
    selectionKey(selection),
  );
  const itemRefs = useRef(new Map<string, HTMLButtonElement>());

  const rows = useMemo(() => buildRows(tree), [tree]);
  const visible = useMemo(
    () => visibleRows(rows, collapsed),
    [rows, collapsed],
  );
  const activeKey = selectionKey(selection);

  function focusRow(key: string) {
    setFocusedKey(key);
    itemRefs.current.get(key)?.focus();
  }

  function toggleRow(key: string) {
    setCollapsed((current) => {
      const next = new Set(current);
      if (next.has(key)) {
        next.delete(key);
      } else {
        next.add(key);
      }
      return next;
    });
  }

  function selectRow(row: TreeRow) {
    onSelect(row.selection);
    setFocusedKey(row.key);

    if (!row.hasChildren) return;

    if (activeKey === row.key && !collapsed.has(row.key)) {
      toggleRow(row.key);
    } else if (collapsed.has(row.key)) {
      toggleRow(row.key);
    }
  }

  function handleKeyDown(
    event: React.KeyboardEvent<HTMLButtonElement>,
    row: TreeRow,
  ) {
    const index = visible.findIndex((item) => item.key === row.key);

    switch (event.key) {
      case "ArrowDown": {
        event.preventDefault();
        const next = visible[Math.min(index + 1, visible.length - 1)];
        if (next) focusRow(next.key);
        break;
      }
      case "ArrowUp": {
        event.preventDefault();
        const previous = visible[Math.max(index - 1, 0)];
        if (previous) focusRow(previous.key);
        break;
      }
      case "ArrowRight": {
        event.preventDefault();
        if (!row.hasChildren) break;
        if (collapsed.has(row.key)) {
          toggleRow(row.key);
        } else {
          const next = visible[index + 1];
          if (next && next.parentKey === row.key) focusRow(next.key);
        }
        break;
      }
      case "ArrowLeft": {
        event.preventDefault();
        if (row.hasChildren && !collapsed.has(row.key)) {
          toggleRow(row.key);
        } else if (row.parentKey) {
          focusRow(row.parentKey);
        }
        break;
      }
      case "Home": {
        event.preventDefault();
        const first = visible[0];
        if (first) focusRow(first.key);
        break;
      }
      case "End": {
        event.preventDefault();
        const last = visible[visible.length - 1];
        if (last) focusRow(last.key);
        break;
      }
      case "Enter":
      case " ": {
        event.preventDefault();
        selectRow(row);
        break;
      }
      default:
        break;
    }
  }

  return (
    <div
      role="tree"
      aria-label="Struktur organisasi"
      className={cn("py-1", className)}
    >
      {visible.map((row) => {
        const Icon = KIND_ICONS[row.kind];
        const expanded = row.hasChildren && !collapsed.has(row.key);
        const active = activeKey === row.key;

        return (
          <button
            key={row.key}
            ref={(node) => {
              if (node) {
                itemRefs.current.set(row.key, node);
              } else {
                itemRefs.current.delete(row.key);
              }
            }}
            type="button"
            role="treeitem"
            aria-level={row.level + 1}
            aria-expanded={row.hasChildren ? expanded : undefined}
            aria-selected={active}
            tabIndex={focusedKey === row.key ? 0 : -1}
            onClick={() => selectRow(row)}
            onFocus={() => setFocusedKey(row.key)}
            onKeyDown={(event) => handleKeyDown(event, row)}
            className={cn(
              "flex min-h-11 w-full items-center gap-2 rounded-md py-1.5 pr-2 text-left transition-colors outline-none",
              "hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/50",
              active && "bg-muted text-foreground",
              !active && "text-foreground/90",
            )}
            style={{ paddingLeft: `${0.5 + row.level * 1.125}rem` }}
          >
            <ChevronRight
              aria-hidden="true"
              className={cn(
                "size-4 shrink-0 text-muted-foreground transition-transform",
                !row.hasChildren && "invisible",
                expanded && "rotate-90",
              )}
            />
            <Icon
              aria-hidden="true"
              className={cn(
                "size-4 shrink-0",
                row.kind === "root" ? "text-foreground" : "text-muted-foreground",
              )}
            />
            <span className="min-w-0 flex-1 truncate text-sm font-medium">
              {row.label}
            </span>
            {row.code ? (
              <span className="hidden shrink-0 font-mono text-[11px] text-muted-foreground sm:inline">
                {row.code}
              </span>
            ) : null}
            <span
              aria-hidden="true"
              className="shrink-0 rounded-[3px] bg-background px-1.5 py-0.5 text-[11px] text-muted-foreground tnum"
            >
              {row.count}
            </span>
            <span className="sr-only">{row.count} anggota aktif</span>
          </button>
        );
      })}
    </div>
  );
}
