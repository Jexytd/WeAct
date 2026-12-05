"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, ChevronDown, RotateCcw, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  AUDIT_ACTIONS,
  AUDIT_ACTION_LABELS,
  AUDIT_ENTITY_GROUPS,
  AUDIT_ENTITY_LABELS,
  auditFilterHref,
  type AuditAction,
  type AuditFilters,
  type AuditRange,
} from "@/lib/audit";

type Option = { value: string; label: string };
type OptionGroup = { label: string; options: Option[] };

const RANGE_OPTIONS: { value: string; label: string }[] = [
  { value: "7", label: "7 hari terakhir" },
  { value: "30", label: "30 hari terakhir" },
  { value: "90", label: "90 hari terakhir" },
  { value: "all", label: "Semua waktu" },
];

function toggle(list: string[], value: string) {
  return list.includes(value)
    ? list.filter((item) => item !== value)
    : [...list, value];
}

function MultiSelect({
  label,
  selected,
  groups,
  onChange,
}: {
  label: string;
  selected: string[];
  groups: OptionGroup[];
  onChange: (values: string[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");

  const needle = query.trim().toLowerCase();
  const filtered = groups
    .map((group) => ({
      ...group,
      options: group.options.filter((option) =>
        option.label.toLowerCase().includes(needle),
      ),
    }))
    .filter((group) => group.options.length > 0);

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setQuery("");
      }}
    >
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          className="h-11 justify-between gap-2 font-normal md:h-9"
        >
          <span className="truncate">
            {selected.length === 0
              ? label
              : `${label} · ${selected.length}`}
          </span>
          <ChevronDown
            className="size-4 shrink-0 text-muted-foreground"
            aria-hidden="true"
          />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-72 gap-0 p-0">
        <div className="border-b border-border p-2">
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Cari…"
            aria-label={`Cari ${label.toLowerCase()}`}
            className="h-9"
          />
        </div>
        <div className="max-h-80 overflow-y-auto p-1.5">
          {filtered.length === 0 ? (
            <p className="px-2 py-4 text-center text-xs text-muted-foreground">
              Tidak ada pilihan.
            </p>
          ) : (
            filtered.map((group) => (
              <div key={group.label} className="pb-1">
                <p className="px-1.5 pt-2 pb-1 text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
                  {group.label}
                </p>
                {group.options.map((option) => {
                  const checked = selected.includes(option.value);
                  return (
                    <label
                      key={option.value}
                      className="flex cursor-pointer items-center gap-2 rounded-md px-1.5 py-1.5 text-sm hover:bg-muted"
                    >
                      <Checkbox
                        checked={checked}
                        onCheckedChange={() =>
                          onChange(toggle(selected, option.value))
                        }
                      />
                      <span className="min-w-0 flex-1 truncate">
                        {option.label}
                      </span>
                      {checked ? (
                        <Check
                          className="size-4 shrink-0 text-primary"
                          aria-hidden="true"
                        />
                      ) : null}
                    </label>
                  );
                })}
              </div>
            ))
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}

export function AuditFilters({
  filters,
  actors,
  units,
}: {
  filters: AuditFilters;
  actors: { id: string; full_name: string }[];
  units: { id: string; name: string }[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  function update(overrides: Partial<AuditFilters>) {
    const href = auditFilterHref({ ...filters, ...overrides, cursor: null });
    startTransition(() => router.replace(href, { scroll: false }));
  }

  const actionGroups: OptionGroup[] = [
    {
      label: "Aksi",
      options: AUDIT_ACTIONS.map((action) => ({
        value: action,
        label: AUDIT_ACTION_LABELS[action],
      })),
    },
  ];

  const entityGroups: OptionGroup[] = AUDIT_ENTITY_GROUPS.map((group) => ({
    label: group.label,
    options: group.types.map((type) => ({
      value: type,
      label: AUDIT_ENTITY_LABELS[type] ?? type,
    })),
  }));

  return (
    <div
      className="flex flex-wrap items-center gap-2"
      aria-busy={pending}
      data-pending={pending ? "true" : undefined}
    >
      <Select
        value={String(filters.days)}
        onValueChange={(value) =>
          update({ days: (value === "all" ? "all" : Number(value)) as AuditRange })
        }
      >
        <SelectTrigger aria-label="Rentang waktu" className="min-w-40">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {RANGE_OPTIONS.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      <Select
        value={filters.actor ?? "all"}
        onValueChange={(value) =>
          update({ actor: value === "all" ? null : value })
        }
      >
        <SelectTrigger aria-label="Pelaku" className="min-w-40">
          <SelectValue placeholder="Semua pelaku" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">Semua pelaku</SelectItem>
          {actors.map((actor) => (
            <SelectItem key={actor.id} value={actor.id}>
              {actor.full_name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      <MultiSelect
        label="Aksi"
        selected={filters.actions}
        groups={actionGroups}
        onChange={(values) =>
          update({ actions: values as AuditAction[] })
        }
      />

      <MultiSelect
        label="Jenis data"
        selected={filters.entities}
        groups={entityGroups}
        onChange={(values) => update({ entities: values })}
      />

      <Select
        value={filters.unit ?? "all"}
        onValueChange={(value) =>
          update({ unit: value === "all" ? null : value })
        }
      >
        <SelectTrigger aria-label="Unit" className="min-w-40">
          <SelectValue placeholder="Semua unit" />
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

      <form
        className="flex min-w-56 flex-1 items-center gap-2 sm:flex-none"
        onSubmit={(event) => {
          event.preventDefault();
          const value = new FormData(event.currentTarget).get("entity_id");
          update({ entityId: typeof value === "string" ? value.trim() : "" });
        }}
      >
        <Input
          name="entity_id"
          defaultValue={filters.entityId}
          key={filters.entityId}
          placeholder="Cari ID data…"
          aria-label="Cari ID data"
          className="h-11 md:h-9"
        />
        <Button
          type="submit"
          variant="outline"
          size="icon"
          className="size-11 shrink-0 md:size-9"
          aria-label="Cari ID data"
        >
          <Search className="size-4" aria-hidden="true" />
        </Button>
      </form>

      <Button
        asChild
        variant="ghost"
        className="h-11 gap-1.5 text-muted-foreground md:h-9"
      >
        <a href="/admin/audit">
          <RotateCcw className="size-4" aria-hidden="true" />
          Reset filter
        </a>
      </Button>
    </div>
  );
}
