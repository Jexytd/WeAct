"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Link2,
  Loader2,
  Lock,
  RotateCcw,
  Share2,
  Trash2,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  loadDriveShareData,
  revokeDrivePermission,
  setDriveInheritance,
  shareDriveTarget,
} from "@/app/(_authenticated)/drive/actions";
import {
  DRIVE_PRINCIPAL_LABELS,
  DRIVE_ROLE_DESCRIPTIONS,
  DRIVE_ROLE_LABELS,
  type DrivePermissionItem,
  type DrivePrincipalType,
  type DriveRole,
  type DriveShareTargetData,
} from "@/lib/drive";
import { formatShortDate } from "@/lib/format";

const PRINCIPAL_TYPES: DrivePrincipalType[] = [
  "user",
  "team",
  "unit",
  "organization",
];

export function DriveShareDialog({
  open,
  onOpenChange,
  targetType,
  targetId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  targetType: "folder" | "file";
  targetId: string;
}) {
  const [data, setData] = useState<DriveShareTargetData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [principalType, setPrincipalType] =
    useState<DrivePrincipalType>("user");
  const [principalId, setPrincipalId] = useState<string>("");
  const [role, setRole] = useState<DriveRole>("viewer");
  const [pending, setPending] = useState(false);
  const [inheritancePending, setInheritancePending] = useState(false);

  useEffect(() => {
    if (!open) return;

    let cancelled = false;

    loadDriveShareData(targetType, targetId)
      .then((result) => {
        if (cancelled) return;

        if (!result.ok) {
          setError(result.error);
          setData(null);
        } else {
          setData(result.data);
          setRole("viewer");
        }
        setLoading(false);
      })
      .catch(() => {
        if (cancelled) return;
        setError("Izin belum dapat dimuat. Coba lagi.");
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, targetType, targetId, reloadKey]);

  const candidates = useMemo(() => {
    if (!data) return [];
    return data.candidates.filter(
      (candidate) =>
        candidate.type === principalType &&
        (candidate.type === "organization" || candidate.id !== null),
    );
  }, [data, principalType]);

  const activePrincipalId =
    principalType === "organization"
      ? ""
      : candidates.some((candidate) => candidate.id === principalId)
        ? principalId
        : (candidates[0]?.id ?? "");

  function reload() {
    setLoading(true);
    setReloadKey((value) => value + 1);
  }

  async function submitShare() {
    if (!data || pending) return;

    if (principalType !== "organization" && !activePrincipalId) {
      toast.error("Pilih penerima izin terlebih dahulu.");
      return;
    }

    setPending(true);

    const result = await shareDriveTarget({
      target_type: data.target_type,
      target_id: data.target_id,
      principal_type: principalType,
      principal_id:
        principalType === "organization" ? null : activePrincipalId || null,
      role,
    });

    setPending(false);

    if (!result.ok) {
      toast.error(result.error);
      return;
    }

    toast.success("Izin berhasil dibagikan");
    reload();
  }

  async function revoke(permission: DrivePermissionItem) {
    const result = await revokeDrivePermission({ permission_id: permission.id });

    if (!result.ok) {
      toast.error(result.error);
      return;
    }

    toast.success(`Izin ${permission.principal_name} dicabut`);
    reload();
  }

  async function toggleInheritance() {
    if (!data || data.target_type !== "folder" || inheritancePending) return;

    setInheritancePending(true);

    const result = await setDriveInheritance({
      folder_id: data.target_id,
      restrict: data.inherits_permissions === true,
    });

    setInheritancePending(false);

    if (!result.ok) {
      toast.error(result.error);
      return;
    }

    toast.success(
      data.inherits_permissions
        ? "Pewarisan izin dibatasi"
        : "Pewarisan izin dikembalikan",
    );
    reload();
  }

  const directPermissions = (data?.permissions ?? []).filter(
    (permission) => !permission.inherited,
  );
  const inheritedPermissions = (data?.permissions ?? []).filter(
    (permission) => permission.inherited,
  );
  const canManage = data?.role === "owner" || data?.role === "editor";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Share2 className="size-4" aria-hidden="true" />
            Bagikan {data?.target_name ?? "item"}
          </DialogTitle>
          <DialogDescription>
            Atur siapa yang dapat melihat dan mengubah{" "}
            {targetType === "folder" ? "folder" : "berkas"} ini.
          </DialogDescription>
        </DialogHeader>

        {loading ? (
          <div
            className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground"
            role="status"
          >
            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            Memuat izin…
          </div>
        ) : error ? (
          <div className="space-y-3 py-6 text-center" role="alert">
            <p className="text-sm text-destructive">{error}</p>
            <Button type="button" variant="outline" onClick={reload}>
              Coba lagi
            </Button>
          </div>
        ) : data ? (
          <div className="space-y-5">
            {data.owner ? (
              <div className="rounded-lg border border-border bg-muted/40 px-3 py-2.5">
                <p className="text-xs font-medium text-foreground">
                  Kepemilikan ruang kerja
                </p>
                <p className="mt-0.5 text-[11px] text-muted-foreground">
                  {data.owner.source === "admin_fallback"
                    ? `Owner: Admin (posisi ${
                        data.owner.position_title ?? "pemimpin"
                      } belum terisi)`
                    : `Owner: ${data.owner.owner_name ?? "-"}${
                        data.owner.position_title
                          ? ` (${data.owner.position_title})`
                          : ""
                      }`}
                </p>
              </div>
            ) : null}

            {data.target_type === "folder" ? (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-muted/40 px-3 py-2.5">
                <div className="min-w-0">
                  <p className="text-xs font-medium text-foreground">
                    {data.inherits_permissions
                      ? "Mewarisi izin folder induk"
                      : "Pewarisan izin dibatasi"}
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    {data.inherits_permissions
                      ? "Izin dari folder di atasnya ikut berlaku di folder ini."
                      : "Hanya izin di bawah ini yang berlaku untuk isi folder."}
                  </p>
                </div>
                {canManage ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={inheritancePending}
                    onClick={() => void toggleInheritance()}
                  >
                    {data.inherits_permissions ? (
                      <Lock aria-hidden="true" />
                    ) : (
                      <RotateCcw aria-hidden="true" />
                    )}
                    {data.inherits_permissions
                      ? "Batasi akses"
                      : "Kembalikan pewarisan"}
                  </Button>
                ) : null}
              </div>
            ) : null}

            {canManage ? (
              <div className="space-y-2 rounded-lg border border-border p-3">
                <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                  Tambah izin
                </p>
                <div className="grid gap-2 sm:grid-cols-[9rem_1fr]">
                  <Select
                    value={principalType}
                    onValueChange={(value) =>
                      setPrincipalType(value as DrivePrincipalType)
                    }
                    disabled={pending}
                  >
                    <SelectTrigger aria-label="Jenis penerima">
                      <SelectValue>
                        {DRIVE_PRINCIPAL_LABELS[principalType]}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      {PRINCIPAL_TYPES.map((type) => (
                        <SelectItem key={type} value={type}>
                          {DRIVE_PRINCIPAL_LABELS[type]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>

                  {principalType === "organization" ? (
                    <p className="flex items-center rounded-md border border-dashed border-border px-3 text-xs text-muted-foreground">
                      Semua pengguna aktif di organisasi.
                    </p>
                  ) : (
                    <Select
                      value={activePrincipalId}
                      onValueChange={setPrincipalId}
                      disabled={pending}
                    >
                      <SelectTrigger aria-label="Penerima izin">
                        <SelectValue placeholder="Pilih penerima">
                          {candidates.find(
                            (candidate) => candidate.id === activePrincipalId,
                          )?.name ?? "Pilih penerima"}
                        </SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        {candidates.length === 0 ? (
                          <SelectItem value="__empty" disabled>
                            Tidak ada pilihan
                          </SelectItem>
                        ) : (
                          candidates.map((candidate) => (
                            <SelectItem
                              key={`${candidate.type}:${candidate.id}`}
                              value={candidate.id ?? ""}
                            >
                              {candidate.name}
                            </SelectItem>
                          ))
                        )}
                      </SelectContent>
                    </Select>
                  )}
                </div>

                <div className="grid gap-2 sm:grid-cols-[1fr_auto]">
                  <Select
                    value={role}
                    onValueChange={(value) => setRole(value as DriveRole)}
                    disabled={pending}
                  >
                    <SelectTrigger aria-label="Peran">
                      <SelectValue>{DRIVE_ROLE_LABELS[role]}</SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      {(
                        [
                          "viewer",
                          "contributor",
                          "editor",
                          ...(data.role === "owner" ? (["owner"] as const) : []),
                        ] as DriveRole[]
                      ).map((option) => (
                        <SelectItem key={option} value={option}>
                          {DRIVE_ROLE_LABELS[option]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Button
                    type="button"
                    disabled={pending}
                    onClick={() => void submitShare()}
                  >
                    {pending ? "Membagikan…" : "Bagikan"}
                  </Button>
                </div>
                <p className="text-[11px] text-muted-foreground">
                  {DRIVE_ROLE_DESCRIPTIONS[role]}
                </p>
              </div>
            ) : (
              <p className="rounded-lg border border-dashed border-border px-3 py-2 text-xs text-muted-foreground">
                Hanya pemilik dan editor yang dapat mengubah izin.
              </p>
            )}

            <div className="space-y-3">
              <div>
                <p className="mb-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                  Izin langsung
                </p>
                {directPermissions.length === 0 ? (
                  <p className="text-xs text-muted-foreground">
                    Belum ada izin langsung. Akses mengikuti folder induk dan
                    keanggotaan ruang kerja.
                  </p>
                ) : (
                  <ul className="divide-y divide-border rounded-lg border border-border">
                    {directPermissions.map((permission) => (
                      <li
                        key={permission.id}
                        className="flex items-center gap-2 px-3 py-2"
                      >
                        <PermissionIdentity permission={permission} />
                        <Badge variant="secondary" className="ml-auto">
                          {DRIVE_ROLE_LABELS[permission.role]}
                        </Badge>
                        {canManage ? (
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-sm"
                            className="text-muted-foreground hover:text-destructive"
                            aria-label={`Cabut izin ${permission.principal_name}`}
                            onClick={() => void revoke(permission)}
                          >
                            <Trash2 className="size-3.5" aria-hidden="true" />
                          </Button>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {inheritedPermissions.length > 0 ? (
                <div>
                  <p className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                    <Link2 className="size-3.5" aria-hidden="true" />
                    Diwarisi dari folder induk
                  </p>
                  <ul className="divide-y divide-border rounded-lg border border-dashed border-border">
                    {inheritedPermissions.map((permission) => (
                      <li
                        key={permission.id}
                        className="flex items-center gap-2 px-3 py-2"
                      >
                        <PermissionIdentity permission={permission} />
                        <Badge variant="outline" className="ml-auto">
                          {DRIVE_ROLE_LABELS[permission.role]}
                        </Badge>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </div>

            <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
              <Users className="size-3.5" aria-hidden="true" />
              Anggota tim dan unit otomatis mendapat akses sesuai keanggotaan.
              Pemimpin aktif selalu menjadi pemilik.
            </p>
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function PermissionIdentity({
  permission,
}: {
  permission: DrivePermissionItem;
}) {
  return (
    <span className="min-w-0">
      <span className="block truncate text-sm text-foreground">
        {permission.principal_name}
      </span>
      <span className="block text-[11px] text-muted-foreground">
        {DRIVE_PRINCIPAL_LABELS[permission.principal_type]}
        {permission.granter_name
          ? ` · dibagikan ${permission.granter_name}, ${formatShortDate(permission.created_at)}`
          : ""}
      </span>
    </span>
  );
}
