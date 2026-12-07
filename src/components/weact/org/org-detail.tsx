"use client";

import {
  ArrowLeft,
  CalendarX2,
  GraduationCap,
  Plus,
  ShieldCheck,
  Star,
  Trash2,
  UsersRound,
} from "lucide-react";
import {
  findActiveLeader,
  isMemberActive,
  positionsForScope,
  type MembershipNode,
  type OrgMember,
  type OrgPosition,
  type OrgTeam,
  type OrgTree,
  type OrgUnit,
  type TeamNode,
  type UnitTreeNode,
} from "@/lib/org";
import { formatShortDate } from "@/lib/format";
import { InitialAvatar } from "@/components/weact/initial-avatar";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import type { OrgSelection } from "@/components/weact/org/org-tree";

type OrgDetailProps = {
  selection: OrgSelection;
  tree: OrgTree;
  positions: OrgPosition[];
  members: OrgMember[];
  canEdit: boolean;
  onBack?: () => void;
  onAddUnit: (parentId: string | null) => void;
  onEditUnit: (unit: OrgUnit) => void;
  onDeleteUnit: (unit: OrgUnit) => void;
  onAddTeam: (unit: OrgUnit) => void;
  onEditTeam: (team: OrgTeam) => void;
  onDeleteTeam: (team: OrgTeam) => void;
  onAddMember: (node: MembershipNode, defaultPositionId?: string) => void;
  onEndMember: (member: OrgMember) => void;
};

function findUnit(tree: OrgTree, unitId: string): UnitTreeNode | null {
  const search = (units: UnitTreeNode[]): UnitTreeNode | null => {
    for (const unit of units) {
      if (unit.id === unitId) return unit;
      const child = search(unit.children);
      if (child) return child;
    }
    return null;
  };

  return search(tree.units);
}

function findTeam(
  tree: OrgTree,
  teamId: string,
): { team: TeamNode; unit: UnitTreeNode } | null {
  const search = (
    units: UnitTreeNode[],
  ): { team: TeamNode; unit: UnitTreeNode } | null => {
    for (const unit of units) {
      const team = unit.teams.find((item) => item.id === teamId);
      if (team) return { team, unit };
      const child = search(unit.children);
      if (child) return child;
    }
    return null;
  };

  return search(tree.units);
}

function sortMembers(members: OrgMember[]) {
  return [...members].sort(
    (a, b) =>
      Number(b.position.is_leader) - Number(a.position.is_leader) ||
      Number(b.membership.is_primary) - Number(a.membership.is_primary) ||
      a.person.full_name.localeCompare(b.person.full_name, "id", {
        sensitivity: "base",
      }),
  );
}

function MemberRow({
  member,
  showTeam,
  showUnit,
  canEdit,
  onEnd,
}: {
  member: OrgMember;
  showTeam: boolean;
  showUnit: boolean;
  canEdit: boolean;
  onEnd: (member: OrgMember) => void;
}) {
  const magang =
    member.position.code === "MAGANG" && Boolean(member.membership.end_date);
  const context = showTeam
    ? member.team?.name
    : showUnit
      ? (member.team?.name ?? member.unit?.name)
      : null;

  return (
    <li className="flex items-start gap-3 px-4 py-3">
      <InitialAvatar name={member.person.full_name} className="mt-0.5 size-8" />

      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="text-sm font-medium break-words text-foreground">
            {member.person.full_name}
          </span>
          {member.position.is_leader ? (
            <Badge
              variant="outline"
              className="gap-1 text-[11px] font-normal"
            >
              <ShieldCheck aria-hidden="true" />
              Pemimpin
            </Badge>
          ) : null}
          {member.membership.is_primary ? (
            <Badge variant="secondary" className="gap-1 text-[11px] font-normal">
              <Star aria-hidden="true" />
              Utama
            </Badge>
          ) : null}
        </div>

        <p className="mt-0.5 text-xs break-words text-muted-foreground">
          {member.position.title}
          {context ? ` · ${context}` : ""}
        </p>

        <p className="mt-0.5 text-xs text-muted-foreground tnum">
          {formatShortDate(member.membership.start_date)} –{" "}
          {member.membership.end_date
            ? formatShortDate(member.membership.end_date)
            : "sekarang"}
        </p>

        {member.membership.note ? (
          <p className="mt-1 text-xs break-words text-muted-foreground">
            {member.membership.note}
          </p>
        ) : null}

        {magang ? (
          <p className="mt-1 inline-flex items-center gap-1 rounded-[3px] bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground">
            <GraduationCap className="size-3" aria-hidden="true" />
            Masa magang berakhir {formatShortDate(member.membership.end_date)}
          </p>
        ) : null}
      </div>

      {canEdit ? (
        <Button
          type="button"
          variant="ghost"
          className="h-11 shrink-0 px-2 text-xs text-muted-foreground md:h-8"
          onClick={() => onEnd(member)}
        >
          <CalendarX2 aria-hidden="true" />
          Akhiri
        </Button>
      ) : null}
    </li>
  );
}

export function OrgDetail({
  selection,
  tree,
  positions,
  members,
  canEdit,
  onBack,
  onAddUnit,
  onEditUnit,
  onDeleteUnit,
  onAddTeam,
  onEditTeam,
  onDeleteTeam,
  onAddMember,
  onEndMember,
}: OrgDetailProps) {
  const activeMembers = members.filter((member) => isMemberActive(member));

  let title = "BPS Kabupaten Bangka";
  let description =
    "Struktur organisasi kantor beserta unit, tim, dan keanggotaan aktif.";
  let code = "";
  let node: MembershipNode = { kind: "organization" };
  let listed: OrgMember[] = [];
  let emptyMessage = "Belum ada pimpinan organisasi aktif.";
  let scopeLabel = "Pimpinan organisasi";
  let unit: UnitTreeNode | null = null;
  let team: TeamNode | null = null;

  if (selection.kind === "root") {
    listed = activeMembers.filter(
      (member) => member.position.scope === "organization",
    );
  }

  if (selection.kind === "unit") {
    unit = findUnit(tree, selection.id);

    if (unit) {
      title = unit.name;
      code = unit.code;
      description = unit.code === "PIMPINAN"
        ? "Jabatan pimpinan tingkat organisasi."
        : "Unit kerja beserta anggota dan tim yang bernaung di dalamnya.";

      if (unit.code === "PIMPINAN") {
        node = { kind: "organization" };
        listed = activeMembers.filter(
          (member) => member.position.scope === "organization",
        );
        emptyMessage = "Belum ada pimpinan organisasi aktif.";
        scopeLabel = "Pimpinan organisasi";
      } else {
        node = { kind: "unit", unitId: unit.id };
        listed = activeMembers.filter(
          (member) => member.membership.unit_id === unit?.id,
        );
        emptyMessage = "Unit ini belum memiliki anggota aktif.";
        scopeLabel = "Pemimpin unit";
      }
    }
  }

  if (selection.kind === "team") {
    const found = findTeam(tree, selection.id);

    if (found) {
      team = found.team;
      unit = found.unit;
      title = team.name;
      code = team.code;
      description = `Tim kerja di ${found.unit.name}.`;
      node = { kind: "team", unitId: found.unit.id, teamId: team.id };
      listed = activeMembers.filter(
        (member) => member.membership.team_id === team?.id,
      );
      emptyMessage = "Tim ini belum memiliki anggota.";
      scopeLabel = "Ketua tim";
    }
  }

  const isOrganizationNode = node.kind === "organization";
  const leader = findActiveLeader(members, node);
  const leaderPosition = positionsForScope(positions, node.kind === "organization" ? "organization" : node.kind).find(
    (position) => position.is_leader,
  );
  const unitScope = unit ? unit : null;
  const leaderHistory = isOrganizationNode
    ? members
        .filter(
          (member) =>
            member.position.scope === "organization" &&
            member.membership.end_date !== null &&
            !isMemberActive(member),
        )
        .sort((left, right) =>
          right.membership.start_date.localeCompare(left.membership.start_date),
        )
    : [];

  const leaderEmptyText = isOrganizationNode
    ? "Belum ada pimpinan organisasi aktif."
    : "Belum ada ketua.";
  const leaderActionText = isOrganizationNode
    ? "Tetapkan pimpinan"
    : "Tetapkan ketua";

  const stats = (() => {
    if (selection.kind === "root") {
      return `${tree.units.length} unit · ${tree.teams.length} tim · ${activeMembers.length} anggota aktif`;
    }

    if (team) {
      return `${listed.length} anggota aktif`;
    }

    if (unit) {
      const teams = unit.code === "TEKNIS" ? unit.teams.length : 0;
      return `${listed.length} anggota aktif${teams > 0 ? ` · ${teams} tim` : ""}`;
    }

    return `${activeMembers.length} anggota aktif`;
  })();

  return (
    <section
      aria-labelledby="org-detail-title"
      className="min-w-0 overflow-hidden rounded-lg border border-border bg-card"
    >
      <header className="border-b border-border px-4 py-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            {onBack ? (
              <Button
                type="button"
                variant="ghost"
                className="mb-2 -ml-2 h-11 px-2 text-muted-foreground lg:hidden"
                onClick={onBack}
              >
                <ArrowLeft aria-hidden="true" />
                Kembali
              </Button>
            ) : null}

            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <h2
                id="org-detail-title"
                className="font-heading text-xl leading-snug font-semibold break-words"
              >
                {title}
              </h2>
              {code ? (
                <span className="rounded-[3px] border border-border px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground">
                  {code}
                </span>
              ) : null}
              {unit && !unit.is_active ? (
                <Badge variant="outline" className="text-[11px] font-normal">
                  Nonaktif
                </Badge>
              ) : null}
              {team && !team.is_active ? (
                <Badge variant="outline" className="text-[11px] font-normal">
                  Nonaktif
                </Badge>
              ) : null}
            </div>

            <p className="mt-1 text-sm text-muted-foreground">{description}</p>
            <p className="mt-1 text-xs text-muted-foreground tnum">{stats}</p>

            {team && unit ? (
              <p className="mt-1 text-xs text-muted-foreground">
                Unit: {unit.name}
              </p>
            ) : null}
            {unit && unit.parent_id && selection.kind === "unit" ? (
              <p className="mt-1 text-xs text-muted-foreground">
                Induk: {findUnit(tree, unit.parent_id)?.name ?? "BPS Kabupaten Bangka"}
              </p>
            ) : null}
          </div>

          {canEdit ? (
            <div className="flex flex-wrap items-center gap-2">
              {selection.kind === "root" ? (
                <Button
                  type="button"
                  variant="outline"
                  className="h-11 md:h-8"
                  onClick={() => onAddUnit(null)}
                >
                  <Plus aria-hidden="true" />
                  Tambah unit
                </Button>
              ) : null}

              {unit && selection.kind === "unit" ? (
                <>
                  <Button
                    type="button"
                    variant="outline"
                    className="h-11 md:h-8"
                    onClick={() => onAddUnit(unit.id)}
                  >
                    <Plus aria-hidden="true" />
                    Tambah sub-unit
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    className="h-11 md:h-8"
                    onClick={() => onEditUnit(unitScope as OrgUnit)}
                  >
                    Ubah unit
                  </Button>
                  {unit.code === "TEKNIS" ? (
                    <Button
                      type="button"
                      variant="outline"
                      className="h-11 md:h-8"
                      onClick={() => onAddTeam(unitScope as OrgUnit)}
                    >
                      <Plus aria-hidden="true" />
                      Tambah tim
                    </Button>
                  ) : null}
                  <Button
                    type="button"
                    variant="ghost"
                    className="h-11 px-2 text-destructive hover:text-destructive md:h-8"
                    onClick={() => onDeleteUnit(unitScope as OrgUnit)}
                  >
                    <Trash2 aria-hidden="true" />
                    Hapus
                  </Button>
                </>
              ) : null}

              {team && unit ? (
                <>
                  <Button
                    type="button"
                    variant="outline"
                    className="h-11 md:h-8"
                    onClick={() => onEditTeam(team as OrgTeam)}
                  >
                    Ubah tim
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    className="h-11 px-2 text-destructive hover:text-destructive md:h-8"
                    onClick={() => onDeleteTeam(team as OrgTeam)}
                  >
                    <Trash2 aria-hidden="true" />
                    Hapus
                  </Button>
                </>
              ) : null}

              <Button
                type="button"
                className="h-11 md:h-8"
                onClick={() =>
                  onAddMember(node, leaderPosition?.id)
                }
              >
                <Plus aria-hidden="true" />
                {isOrganizationNode
                  ? "Tambah pimpinan"
                  : team
                    ? "Tambah anggota"
                    : "Tambah anggota"}
              </Button>
            </div>
          ) : null}
        </div>
      </header>

      <div className="border-b border-border/70 px-4 py-3">
        <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
          {scopeLabel}
        </p>

        {leader ? (
          <div className="mt-2 flex flex-wrap items-start gap-3">
            <InitialAvatar
              name={leader.person.full_name}
              className="size-9 text-xs"
            />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="text-sm font-medium text-foreground">
                  {leader.person.full_name}
                </span>
                {leader.position.is_acting ? (
                  <Badge variant="outline" className="text-[11px] font-normal">
                    Plt.
                  </Badge>
                ) : null}
              </div>
              <p className="text-xs text-muted-foreground">
                {leader.position.title}
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground tnum">
                {formatShortDate(leader.membership.start_date)} –{" "}
                {leader.membership.end_date
                  ? formatShortDate(leader.membership.end_date)
                  : "sekarang"}
              </p>
            </div>
          </div>
        ) : (
          <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-muted-foreground">{leaderEmptyText}</p>
            {canEdit ? (
              <Button
                type="button"
                variant="outline"
                className="h-11 md:h-8"
                onClick={() => onAddMember(node, leaderPosition?.id)}
              >
                <Plus aria-hidden="true" />
                {leaderActionText}
              </Button>
            ) : null}
          </div>
        )}
      </div>

      {isOrganizationNode && leaderHistory.length > 0 ? (
        <div className="border-b border-border/70 px-4 py-3">
          <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
            Riwayat pimpinan
          </p>
          <ul className="mt-2 space-y-2">
            {leaderHistory.map((member) => (
              <li
                key={member.membership.id}
                className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-sm"
              >
                <span className="font-medium text-foreground">
                  {member.person.full_name}
                </span>
                {member.position.is_acting ? (
                  <Badge variant="outline" className="text-[11px] font-normal">
                    Plt.
                  </Badge>
                ) : null}
                <span className="text-xs text-muted-foreground">
                  {member.position.title}
                </span>
                <span className="text-xs text-muted-foreground tnum">
                  {formatShortDate(member.membership.start_date)} –{" "}
                  {formatShortDate(member.membership.end_date)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <div>
        <header className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-foreground">
            <UsersRound
              className="size-4 text-muted-foreground"
              aria-hidden="true"
            />
            Anggota aktif
            <span className="font-normal text-muted-foreground tnum">
              {listed.length}
            </span>
          </h3>
          {canEdit && listed.length > 0 ? (
            <Button
              type="button"
              variant="ghost"
              className="h-11 px-2 text-xs md:h-8"
              onClick={() => onAddMember(node)}
            >
              <Plus aria-hidden="true" />
              Tambah
            </Button>
          ) : null}
        </header>

        {listed.length > 0 ? (
          <ul className="divide-y divide-border/70 border-t border-border/70">
            {sortMembers(listed).map((member) => (
              <MemberRow
                key={member.membership.id}
                member={member}
                showTeam={selection.kind === "unit" && !team}
                showUnit={selection.kind === "team"}
                canEdit={canEdit}
                onEnd={onEndMember}
              />
            ))}
          </ul>
        ) : (
          <p className="border-t border-border/70 px-4 py-6 text-sm text-muted-foreground">
            {emptyMessage}
          </p>
        )}
      </div>
    </section>
  );
}
