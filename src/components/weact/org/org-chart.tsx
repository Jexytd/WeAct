import Link from "next/link";
import { Briefcase } from "lucide-react";
import { ROLE_LABELS, type OrgRole } from "@/lib/roles";
import {
  buildPositionTree,
  type OrgPerson,
  type OrgPosition,
  type OrgUnit,
} from "@/lib/org";
import { EmptyState } from "@/components/weact/empty-state";
import { Button } from "@/components/ui/button";

type OrgChartProps = {
  units: OrgUnit[];
  positions: OrgPosition[];
  people: OrgPerson[];
  roles: OrgRole[];
};

export function OrgChart({ units, positions, people, roles }: OrgChartProps) {
  const tree = buildPositionTree(positions);
  const unitNames = new Map(units.map((unit) => [unit.id, unit.name]));
  const roleNames = new Map(roles.map((role) => [role.id, role.name]));
  const holders = new Map<string, OrgPerson[]>();

  for (const person of people) {
    if (!person.position_id) continue;
    const list = holders.get(person.position_id) ?? [];
    list.push(person);
    holders.set(person.position_id, list);
  }

  return (
    <section className="mt-6 overflow-hidden rounded-lg border border-border bg-card">
      <header className="flex flex-wrap items-start justify-between gap-3 border-b border-border px-4 py-3.5">
        <div>
          <h2 className="font-heading text-lg leading-snug font-semibold">
            Bagan jabatan
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Atasan langsung dan pegawai yang mengisi setiap jabatan.
          </p>
        </div>
        <span className="text-xs text-muted-foreground tnum">
          {positions.length} jabatan
        </span>
      </header>

      {tree.length > 0 ? (
        <div className="overflow-x-auto px-4 py-5">
          <ul className="min-w-0 space-y-3">
            {tree.map((node) => (
              <ChartBranch
                key={node.id}
                node={node}
                depth={0}
                unitNames={unitNames}
                roleNames={roleNames}
                holders={holders}
              />
            ))}
          </ul>
        </div>
      ) : (
        <EmptyState
          className="rounded-none border-0 bg-transparent py-10"
          icon={<Briefcase className="size-5" aria-hidden="true" />}
          title="Bagan belum tersusun"
          description="Tambahkan jabatan teratas terlebih dahulu, lalu susun bawahannya."
          action={
            <Button asChild className="h-11 md:h-9">
              <Link href="/organisasi">Susun jabatan</Link>
            </Button>
          }
        />
      )}
    </section>
  );
}

function ChartBranch({
  node,
  depth,
  unitNames,
  roleNames,
  holders,
}: {
  node: ReturnType<typeof buildPositionTree>[number];
  depth: number;
  unitNames: Map<string, string>;
  roleNames: Map<string, string>;
  holders: Map<string, OrgPerson[]>;
}) {
  const people = holders.get(node.id) ?? [];
  const unitName = node.unit_id ? unitNames.get(node.unit_id) : null;

  return (
    <li className={depth > 0 ? "relative pl-4" : undefined}>
      {depth > 0 ? (
        <span
          aria-hidden="true"
          className="absolute top-[1.4rem] left-0 h-px w-4 bg-border"
        />
      ) : null}

      <article className="rounded-md border border-border bg-background px-3 py-2.5">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
          <h3 className="text-sm font-semibold break-words text-foreground">
            {node.title}
          </h3>
          <span className="text-xs text-muted-foreground">
            {unitName ?? "Tanpa unit"}
          </span>
        </div>

        {people.length > 0 ? (
          <ul className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1">
            {people.map((person) => (
              <li key={person.id} className="text-xs">
                <span className="font-medium text-foreground">
                  {person.full_name}
                </span>
                <span className="text-muted-foreground">
                  {" "}
                  ·{" "}
                  {(person.role_id
                    ? roleNames.get(person.role_id)
                    : undefined) ?? ROLE_LABELS[person.role]}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-1.5 text-xs text-muted-foreground">Belum diisi</p>
        )}
      </article>

      {node.children.length > 0 ? (
        <ul className="mt-2 ml-3 space-y-2 border-l border-border/80 pl-4">
          {node.children.map((child) => (
            <ChartBranch
              key={child.id}
              node={child}
              depth={depth + 1}
              unitNames={unitNames}
              roleNames={roleNames}
              holders={holders}
            />
          ))}
        </ul>
      ) : null}
    </li>
  );
}
