"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Controller, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { AlertCircle, CheckCircle2 } from "lucide-react";
import { toast } from "sonner";
import {
  EMPTY_MEMBERSHIP_DRAFT,
  dayBefore,
  findActiveLeader,
  isMemberActive,
  membershipDraftSchema,
  nodeScope,
  positionsForScope,
  type MembershipDraft,
  type MembershipNode,
  type OrgMember,
  type OrgPerson,
  type OrgPosition,
} from "@/lib/org";
import type { AppRole } from "@/lib/roles";
import { ROLE_LABELS } from "@/lib/roles";
import { formatLongDate, todayInputValue } from "@/lib/format";
import {
  applyMembershipRoleSuggestion,
  saveMembership,
} from "@/app/(_authenticated)/organisasi/actions";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

type MembershipFormDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  node: MembershipNode;
  nodeLabel: string;
  people: OrgPerson[];
  positions: OrgPosition[];
  members: OrgMember[];
  defaultPositionId?: string;
  canManageRoles: boolean;
};

type RoleSuggestion = {
  userId: string;
  userName: string;
  currentRole: AppRole;
  role: AppRole;
};

export function MembershipFormDialog({
  open,
  onOpenChange,
  node,
  nodeLabel,
  people,
  positions,
  members,
  defaultPositionId,
  canManageRoles,
}: MembershipFormDialogProps) {
  const router = useRouter();
  const [serverError, setServerError] = useState<string | null>(null);
  const [confirmReplaceFor, setConfirmReplaceFor] = useState<string | null>(
    null,
  );
  const [suggestion, setSuggestion] = useState<RoleSuggestion | null>(null);
  const [applyingRole, setApplyingRole] = useState(false);

  const scope = nodeScope(node);
  const positionOptions = useMemo(
    () => positionsForScope(positions, scope),
    [positions, scope],
  );
  const peopleOptions = useMemo(
    () =>
      [...people]
        .filter((person) => person.is_active)
        .sort((a, b) =>
          a.full_name.localeCompare(b.full_name, "id", {
            sensitivity: "base",
          }),
        ),
    [people],
  );

  const form = useForm<MembershipDraft>({
    resolver: zodResolver(membershipDraftSchema),
    defaultValues: {
      ...EMPTY_MEMBERSHIP_DRAFT,
      position_id: defaultPositionId ?? "",
      unit_id: node.kind === "unit" ? node.unitId : null,
      team_id: node.kind === "team" ? node.teamId : null,
      is_primary: true,
      start_date: todayInputValue(),
    },
  });

  const {
    register,
    control,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = form;

  const positionId = useWatch({ control, name: "position_id" });
  const userId = useWatch({ control, name: "user_id" });
  const startDate = useWatch({ control, name: "start_date" });
  const endDate = useWatch({ control, name: "end_date" });
  const isPrimary = useWatch({ control, name: "is_primary" });

  const selectedPosition = positions.find(
    (position) => position.id === positionId,
  );
  const currentLeader = findActiveLeader(members, node);
  const organizationLeader = findActiveLeader(members, {
    kind: "organization",
  });

  const replacingLeader = Boolean(
    selectedPosition?.is_leader &&
      currentLeader &&
      currentLeader.person.id !== userId,
  );
  const actingBlocked = Boolean(
    selectedPosition?.is_acting &&
      organizationLeader &&
      organizationLeader.person.id !== userId &&
      !organizationLeader.position.is_acting,
  );
  const endDateRequired = Boolean(
    selectedPosition?.is_acting || selectedPosition?.code === "MAGANG",
  );
  const missingEndDate = endDateRequired && !endDate;
  const hasActivePrimary = Boolean(
    members.find(
      (member) =>
        member.person.id === userId &&
        member.membership.is_primary &&
        isMemberActive(member),
    ),
  );
  const replaceKey = `${userId}:${positionId}`;
  const confirmReplace = confirmReplaceFor === replaceKey;

  function closeDialog() {
    if (isSubmitting || applyingRole) return;
    setServerError(null);
    setSuggestion(null);
    onOpenChange(false);
  }

  async function applySuggestion() {
    if (!suggestion) return;

    setApplyingRole(true);
    const result = await applyMembershipRoleSuggestion(
      suggestion.userId,
      suggestion.role,
    );
    setApplyingRole(false);

    if (!result.ok) {
      setServerError(result.error);
      return;
    }

    toast.success("Peran akses pengguna diperbarui.");
    closeDialog();
    router.refresh();
  }

  async function onSubmit(values: MembershipDraft) {
    setServerError(null);

    if (endDateRequired && !values.end_date) {
      setServerError(
        selectedPosition?.is_acting
          ? "Jabatan pelaksana tugas (Plt.) wajib memiliki tanggal selesai."
          : "Keanggotaan mahasiswa magang wajib memiliki tanggal selesai.",
      );
      return;
    }

    if (actingBlocked) {
      setServerError(
        "Kepala Kantor definitif masih aktif. Akhiri keanggotaannya terlebih dahulu sebelum menetapkan Plt.",
      );
      return;
    }

    const result = await saveMembership(
      values,
      replacingLeader && confirmReplace,
    );

    if (!result.ok) {
      setServerError(result.error);
      return;
    }

    const selectedPerson = people.find((person) => person.id === values.user_id);

    if (result.suggestedRole && canManageRoles && selectedPerson) {
      setSuggestion({
        userId: values.user_id,
        userName: selectedPerson.full_name,
        currentRole: selectedPerson.role,
        role: result.suggestedRole,
      });
      return;
    }

    toast.success("Keanggotaan disimpan.");
    closeDialog();
    router.refresh();
  }

  const canSubmit =
    positionOptions.length > 0 &&
    !actingBlocked &&
    !missingEndDate &&
    (!replacingLeader || confirmReplace);

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (isSubmitting || applyingRole) return;
        if (!next) {
          setServerError(null);
          setSuggestion(null);
        }
        onOpenChange(next);
      }}
    >
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="font-heading text-xl">
            {suggestion ? "Keanggotaan tersimpan" : "Tambah anggota"}
          </DialogTitle>
          <DialogDescription>
            {suggestion
              ? "Periksa saran peran akses sebelum menutup dialog."
              : `Tambahkan pegawai ke ${nodeLabel}.`}
          </DialogDescription>
        </DialogHeader>

        {suggestion ? (
          <div className="space-y-4">
            <div
              role="status"
              className="flex items-start gap-2.5 rounded-md border border-status-completed-foreground/20 bg-status-completed px-3 py-2.5 text-sm text-status-completed-foreground"
            >
              <CheckCircle2
                className="mt-0.5 size-4 shrink-0"
                aria-hidden="true"
              />
              <p>
                Keanggotaan {suggestion.userName} tersimpan sebagai{" "}
                {formatLongDate(todayInputValue())}.
              </p>
            </div>

            <div className="rounded-md border border-border bg-muted/30 px-3.5 py-3">
              <p className="text-sm text-foreground">
                Peran akses {suggestion.userName} saat ini{" "}
                <span className="font-medium">
                  {ROLE_LABELS[suggestion.currentRole]}
                </span>
                . Jabatan ini menyarankan peran{" "}
                <span className="font-medium">
                  {ROLE_LABELS[suggestion.role]}
                </span>
                .
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                Perubahan peran tidak dilakukan otomatis. Terapkan hanya bila
                memang sesuai.
              </p>
            </div>

            {serverError ? (
              <p
                role="alert"
                className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive"
              >
                {serverError}
              </p>
            ) : null}

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                className="h-11 md:h-9"
                onClick={closeDialog}
                disabled={applyingRole}
              >
                Nanti saja
              </Button>
              <Button
                type="button"
                className="h-11 md:h-9"
                onClick={applySuggestion}
                disabled={applyingRole}
              >
                {applyingRole
                  ? "Menerapkan…"
                  : `Ubah peran menjadi ${ROLE_LABELS[suggestion.role]}`}
              </Button>
            </DialogFooter>
          </div>
        ) : (
          <form
            noValidate
            onSubmit={handleSubmit(onSubmit)}
            className="space-y-4"
          >
            {serverError ? (
              <p
                role="alert"
                className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive"
              >
                {serverError}
              </p>
            ) : null}

            <div className="space-y-1.5">
              <Label htmlFor="membership-user">Pegawai</Label>
              <Controller
                control={control}
                name="user_id"
                render={({ field }) => (
                  <Select
                    value={field.value || "none"}
                    onValueChange={(value) =>
                      field.onChange(value === "none" ? "" : value)
                    }
                  >
                    <SelectTrigger
                      id="membership-user"
                      className="h-11 w-full md:h-8"
                      aria-invalid={Boolean(errors.user_id)}
                    >
                      <SelectValue placeholder="Pilih pegawai" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none" disabled>
                        Pilih pegawai
                      </SelectItem>
                      {peopleOptions.map((person) => (
                        <SelectItem key={person.id} value={person.id}>
                          {person.full_name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
              {errors.user_id ? (
                <p className="text-xs text-destructive">
                  {errors.user_id.message}
                </p>
              ) : null}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="membership-position">Jabatan</Label>
              <Controller
                control={control}
                name="position_id"
                render={({ field }) => (
                  <Select
                    value={field.value || "none"}
                    onValueChange={(value) =>
                      field.onChange(value === "none" ? "" : value)
                    }
                  >
                    <SelectTrigger
                      id="membership-position"
                      className="h-11 w-full md:h-8"
                      aria-invalid={Boolean(errors.position_id)}
                    >
                      <SelectValue placeholder="Pilih jabatan" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none" disabled>
                        Pilih jabatan
                      </SelectItem>
                      {positionOptions.map((position) => (
                        <SelectItem key={position.id} value={position.id}>
                          {position.title}
                          {position.is_leader ? " · Pemimpin" : ""}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
              {errors.position_id ? (
                <p className="text-xs text-destructive">
                  {errors.position_id.message}
                </p>
              ) : positionOptions.length === 0 ? (
                <p className="text-xs text-destructive">
                  Belum ada jabatan aktif untuk lingkup ini. Tambahkan jabatan
                  terlebih dahulu.
                </p>
              ) : (
                <p className="text-xs text-muted-foreground">
                  Pilihan jabatan mengikuti lingkup {nodeLabel}.
                </p>
              )}
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="membership-start">Tanggal mulai</Label>
                <Input
                  id="membership-start"
                  type="date"
                  aria-invalid={Boolean(errors.start_date)}
                  className="h-11 md:h-8"
                  {...register("start_date")}
                />
                {errors.start_date ? (
                  <p className="text-xs text-destructive">
                    {errors.start_date.message}
                  </p>
                ) : null}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="membership-end">
                  Tanggal selesai
                  {endDateRequired ? " (wajib)" : ""}
                </Label>
                <Input
                  id="membership-end"
                  type="date"
                  min={startDate || undefined}
                  aria-invalid={Boolean(errors.end_date) || missingEndDate}
                  aria-describedby={
                    endDateRequired ? "membership-end-hint" : undefined
                  }
                  className="h-11 md:h-8"
                  {...register("end_date")}
                />
                {errors.end_date ? (
                  <p className="text-xs text-destructive">
                    {errors.end_date.message}
                  </p>
                ) : endDateRequired ? (
                  <p
                    id="membership-end-hint"
                    className="text-xs text-muted-foreground"
                  >
                    Wajib untuk Plt. dan mahasiswa magang.
                  </p>
                ) : null}
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-start gap-2.5">
                <Controller
                  control={control}
                  name="is_primary"
                  render={({ field }) => (
                    <Checkbox
                      id="membership-primary"
                      checked={field.value}
                      onCheckedChange={(value) => field.onChange(value === true)}
                    />
                  )}
                />
                <div>
                  <Label
                    htmlFor="membership-primary"
                    className="text-sm font-medium"
                  >
                    Jadikan keanggotaan utama
                  </Label>
                  <p className="text-xs text-muted-foreground">
                    Unit dan jabatan pada profil mengikuti keanggotaan utama
                    yang aktif.
                  </p>
                  {isPrimary && hasActivePrimary ? (
                    <p className="mt-1 text-xs text-muted-foreground">
                      Pegawai sudah memiliki keanggotaan utama aktif. Status
                      utama lama akan diturunkan.
                    </p>
                  ) : null}
                </div>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="membership-note">Catatan</Label>
              <Input
                id="membership-note"
                autoComplete="off"
                placeholder="Boleh dikosongkan"
                aria-invalid={Boolean(errors.note)}
                className="h-11 md:h-8"
                {...register("note")}
              />
              {errors.note ? (
                <p className="text-xs text-destructive">{errors.note.message}</p>
              ) : null}
            </div>

            {actingBlocked ? (
              <p
                role="alert"
                className="flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive"
              >
                <AlertCircle
                  className="mt-0.5 size-4 shrink-0"
                  aria-hidden="true"
                />
                Kepala Kantor definitif masih aktif (
                {organizationLeader?.person.full_name}). Akhiri keanggotaannya
                terlebih dahulu sebelum menetapkan Plt.
              </p>
            ) : null}

            {replacingLeader && startDate ? (
              <div className="space-y-2 rounded-md border border-border bg-muted/30 px-3 py-2.5">
                <p className="text-sm text-foreground">
                  {node.kind === "team"
                    ? "Ketua"
                    : node.kind === "unit"
                      ? "Pemimpin unit"
                      : "Pimpinan organisasi"}{" "}
                  saat ini ({currentLeader?.person.full_name}) akan diakhiri per{" "}
                  {formatLongDate(dayBefore(startDate))}.
                </p>
                <div className="flex items-start gap-2.5">
                  <Checkbox
                    id="membership-replace-leader"
                    checked={confirmReplace}
                    onCheckedChange={(value) =>
                      setConfirmReplaceFor(value === true ? replaceKey : null)
                    }
                  />
                  <Label
                    htmlFor="membership-replace-leader"
                    className="text-sm font-normal"
                  >
                    Saya memahami pergantian pemimpin ini.
                  </Label>
                </div>
              </div>
            ) : null}

            {missingEndDate ? (
              <p className="text-xs text-destructive">
                Lengkapi tanggal selesai sebelum menyimpan.
              </p>
            ) : null}

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                className="h-11 md:h-9"
                onClick={closeDialog}
                disabled={isSubmitting}
              >
                Batal
              </Button>
              <Button
                type="submit"
                className="h-11 md:h-9"
                disabled={isSubmitting || !canSubmit}
              >
                {isSubmitting
                  ? "Menyimpan…"
                  : replacingLeader
                    ? "Simpan & ganti pemimpin"
                    : "Simpan anggota"}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
