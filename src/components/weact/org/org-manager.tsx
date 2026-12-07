"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Network, Plus } from "lucide-react";
import { toast } from "sonner";
import {
  buildOrgTree,
  isMemberActive,
  type MembershipNode,
  type OrgMember,
  type OrgPerson,
  type OrgPosition,
  type OrgTeam,
  type OrgUnit,
} from "@/lib/org";
import type { OrgRole } from "@/lib/roles";
import {
  deleteTeam,
  deleteUnit,
} from "@/app/(_authenticated)/organisasi/actions";
import { Button } from "@/components/ui/button";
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
import { OrgTreeView, type OrgSelection } from "@/components/weact/org/org-tree";
import { OrgDetail } from "@/components/weact/org/org-detail";
import { OrgPositionManager } from "@/components/weact/org/org-position-manager";
import { OrgRoleManager } from "@/components/weact/org/org-role-manager";
import { UnitFormDialog } from "@/components/weact/org/unit-form-dialog";
import { TeamFormDialog } from "@/components/weact/org/team-form-dialog";
import { MembershipFormDialog } from "@/components/weact/org/membership-form-dialog";
import { EndMembershipDialog } from "@/components/weact/org/end-membership-dialog";
import { cn } from "@/lib/utils";

type OrgManagerProps = {
  units: OrgUnit[];
  teams: OrgTeam[];
  positions: OrgPosition[];
  members: OrgMember[];
  people: OrgPerson[];
  roles: OrgRole[];
  roleUsage: Map<string, number>;
  canEdit: boolean;
  canManageRoles: boolean;
};

type UnitDialogState = { unit?: OrgUnit; parentId: string | null };
type TeamDialogState = { team?: OrgTeam; unitId: string | null };
type MembershipDialogState = {
  node: MembershipNode;
  nodeLabel: string;
  defaultPositionId?: string;
};

type DeleteTarget =
  | { kind: "unit"; id: string; name: string }
  | { kind: "team"; id: string; name: string };

export function OrgManager({
  units,
  teams,
  positions,
  members,
  people,
  roles,
  roleUsage,
  canEdit,
  canManageRoles,
}: OrgManagerProps) {
  const router = useRouter();

  const [selection, setSelection] = useState<OrgSelection>({ kind: "root" });
  const [mobileDetail, setMobileDetail] = useState(false);

  const [unitDialog, setUnitDialog] = useState<UnitDialogState | null>(null);
  const [teamDialog, setTeamDialog] = useState<TeamDialogState | null>(null);
  const [membershipDialog, setMembershipDialog] =
    useState<MembershipDialogState | null>(null);
  const [endTarget, setEndTarget] = useState<OrgMember | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  const activeUnits = useMemo(
    () => units.filter((unit) => unit.is_active),
    [units],
  );
  const activeTeams = useMemo(
    () => teams.filter((team) => team.is_active),
    [teams],
  );

  const tree = useMemo(
    () =>
      buildOrgTree(
        activeUnits,
        activeTeams,
        members.filter((member) => isMemberActive(member)).map((member) => ({
          ...member.membership,
          position: member.position,
        })),
      ),
    [activeUnits, activeTeams, members],
  );

  function selectNode(next: OrgSelection) {
    setSelection(next);
    setMobileDetail(true);
  }

  function nodeLabel(node: MembershipNode) {
    if (node.kind === "organization") return "pimpinan organisasi";
    if (node.kind === "unit") {
      return `unit ${units.find((unit) => unit.id === node.unitId)?.name ?? "ini"}`;
    }
    return `tim ${teams.find((team) => team.id === node.teamId)?.name ?? "ini"}`;
  }

  function openMemberDialog(
    node: MembershipNode,
    defaultPositionId?: string,
  ) {
    setMembershipDialog({
      node,
      nodeLabel: nodeLabel(node),
      defaultPositionId,
    });
  }

  function askDeleteUnit(unit: OrgUnit) {
    setDeleteError(null);
    setDeleteTarget({ kind: "unit", id: unit.id, name: unit.name });
  }

  function askDeleteTeam(team: OrgTeam) {
    setDeleteError(null);
    setDeleteTarget({ kind: "team", id: team.id, name: team.name });
  }

  async function confirmDelete() {
    if (!deleteTarget) return;

    setDeleting(true);
    setDeleteError(null);

    const result =
      deleteTarget.kind === "unit"
        ? await deleteUnit(deleteTarget.id)
        : await deleteTeam(deleteTarget.id);

    setDeleting(false);

    if (!result.ok) {
      setDeleteError(result.error);
      return;
    }

    toast.success(
      deleteTarget.kind === "unit" ? "Unit dihapus." : "Tim dihapus.",
    );
    setDeleteTarget(null);
    setSelection({ kind: "root" });
    router.refresh();
  }

  return (
    <div className="mt-6 grid items-start gap-4 lg:grid-cols-[minmax(0,19rem)_minmax(0,1fr)]">
      <section
        aria-label="Pohon organisasi"
        className={cn(
          "min-w-0 overflow-hidden rounded-lg border border-border bg-card",
          mobileDetail && "hidden lg:block",
        )}
      >
        <header className="border-b border-border px-3 py-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-heading text-base leading-snug font-semibold">
              Struktur
            </h2>
            <span className="text-[11px] text-muted-foreground tnum">
              {tree.units.length} unit · {tree.teams.length} tim
            </span>
          </div>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Pilih unit atau tim untuk melihat rincian.
          </p>
        </header>

        {tree.units.length > 0 ? (
          <OrgTreeView
            tree={tree}
            selection={selection}
            onSelect={selectNode}
          />
        ) : (
          <EmptyState
            className="rounded-none border-0 bg-transparent px-4 py-10"
            icon={<Network className="size-5" aria-hidden="true" />}
            title="Belum ada unit"
            description="Mulai dari unit teratas, lalu tambahkan sub-unit di bawahnya."
            action={
              canEdit ? (
                <Button
                  type="button"
                  className="h-11 md:h-9"
                  onClick={() => setUnitDialog({ parentId: null })}
                >
                  <Plus aria-hidden="true" />
                  Tambah unit
                </Button>
              ) : undefined
            }
          />
        )}
      </section>

      <div
        className={cn(
          "min-w-0 space-y-4",
          !mobileDetail && "hidden lg:block",
        )}
      >
        <OrgDetail
          selection={selection}
          tree={tree}
          positions={positions}
          members={members}
          canEdit={canEdit}
          onBack={() => setMobileDetail(false)}
          onAddUnit={(parentId) => setUnitDialog({ parentId })}
          onEditUnit={(unit) => setUnitDialog({ unit, parentId: unit.parent_id })}
          onDeleteUnit={askDeleteUnit}
          onAddTeam={(unit) => setTeamDialog({ unitId: unit.id })}
          onEditTeam={(team) => setTeamDialog({ team, unitId: team.unit_id })}
          onDeleteTeam={askDeleteTeam}
          onAddMember={openMemberDialog}
          onEndMember={setEndTarget}
        />

        {selection.kind === "root" ? (
          <>
            <OrgPositionManager positions={positions} canEdit={canEdit} />
            <OrgRoleManager
              roles={roles}
              roleUsage={roleUsage}
              canManageRoles={canManageRoles}
            />
          </>
        ) : null}
      </div>

      <UnitFormDialog
        open={unitDialog !== null}
        onOpenChange={(open) => {
          if (!open) setUnitDialog(null);
        }}
        units={activeUnits}
        unit={unitDialog?.unit}
        defaultParentId={unitDialog?.parentId ?? null}
      />

      <TeamFormDialog
        open={teamDialog !== null}
        onOpenChange={(open) => {
          if (!open) setTeamDialog(null);
        }}
        units={activeUnits}
        team={teamDialog?.team}
        defaultUnitId={teamDialog?.unitId ?? null}
      />

      {membershipDialog ? (
        <MembershipFormDialog
          open
          onOpenChange={(open) => {
            if (!open) setMembershipDialog(null);
          }}
          node={membershipDialog.node}
          nodeLabel={membershipDialog.nodeLabel}
          people={people}
          positions={positions}
          members={members}
          defaultPositionId={membershipDialog.defaultPositionId}
          canManageRoles={canManageRoles}
        />
      ) : null}

      <EndMembershipDialog
        key={endTarget?.membership.id ?? "closed"}
        open={endTarget !== null}
        onOpenChange={(open) => {
          if (!open) setEndTarget(null);
        }}
        member={endTarget}
      />

      <AlertDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (open) return;
          setDeleteTarget(null);
          setDeleteError(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="font-heading text-lg">
              Hapus {deleteTarget?.kind === "unit" ? "unit" : "tim"}{" "}
              &ldquo;{deleteTarget?.name}&rdquo;?
            </AlertDialogTitle>
            <AlertDialogDescription>
              {deleteTarget?.kind === "unit"
                ? "Unit hanya dapat dihapus bila tidak memiliki sub-unit, tim, keanggotaan, tugas, atau jabatan lama."
                : "Tim hanya dapat dihapus bila tidak memiliki keanggotaan atau tugas."}
            </AlertDialogDescription>
          </AlertDialogHeader>

          {deleteError ? (
            <p
              role="alert"
              className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive"
            >
              {deleteError}
            </p>
          ) : null}

          <AlertDialogFooter>
            <AlertDialogCancel className="h-11 md:h-9" disabled={deleting}>
              Batal
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              className="h-11 md:h-9"
              disabled={deleting}
              onClick={(event) => {
                event.preventDefault();
                void confirmDelete();
              }}
            >
              {deleting ? "Menghapus…" : "Hapus"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
