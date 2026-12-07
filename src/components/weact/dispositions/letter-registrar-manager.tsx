"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Plus, Trash2, UserRound } from "lucide-react";
import { toast } from "sonner";
import {
  assignLetterRegistrar,
  removeLetterRegistrar,
} from "@/app/(_authenticated)/dispositions/actions";
import { ROLE_LABELS, type AppRole } from "@/lib/roles";
import { InitialAvatar } from "@/components/weact/initial-avatar";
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

type RegistrarAdminData = {
  units: { id: string; name: string; parent_id: string | null }[];
  people: {
    id: string;
    full_name: string;
    role: AppRole;
    unit_id: string | null;
    unit_name: string | null;
    umum_member: boolean;
  }[];
  registrars: { unit_id: string; profile_id: string; created_at: string }[];
};

type RemoveTarget = {
  unit_id: string;
  profile_id: string;
  full_name: string;
};

export function LetterRegistrarManager({
  data,
}: {
  data: RegistrarAdminData;
}) {
  const router = useRouter();
  const [openUnitId, setOpenUnitId] = useState<string | null>(null);
  const [selectedPerson, setSelectedPerson] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [removeTarget, setRemoveTarget] = useState<RemoveTarget | null>(null);
  const [removing, setRemoving] = useState(false);

  const peopleById = useMemo(
    () => new Map(data.people.map((person) => [person.id, person])),
    [data.people],
  );

  const byUnit = useMemo(() => {
    const map = new Map<string, RegistrarAdminData["registrars"]>();

    for (const assignment of data.registrars) {
      const list = map.get(assignment.unit_id) ?? [];
      list.push(assignment);
      map.set(assignment.unit_id, list);
    }

    return map;
  }, [data.registrars]);

  const openUnit = data.units.find((unit) => unit.id === openUnitId) ?? null;
  const assignedIds = new Set(
    (openUnitId ? byUnit.get(openUnitId) : undefined)?.map(
      (assignment) => assignment.profile_id,
    ) ?? [],
  );
  const availablePeople = data.people.filter(
    (person) => !assignedIds.has(person.id),
  );
  const availableUmum = availablePeople.filter((person) => person.umum_member);
  const availableOthers = availablePeople.filter(
    (person) => !person.umum_member,
  );

  function defaultRegistrarId(unitId: string) {
    const assigned = new Set(
      data.registrars
        .filter((assignment) => assignment.unit_id === unitId)
        .map((assignment) => assignment.profile_id),
    );
    return (
      data.people.find(
        (person) => person.umum_member && !assigned.has(person.id),
      )?.id ?? ""
    );
  }

  function openAdd(unitId: string) {
    setOpenUnitId(unitId);
    setSelectedPerson(defaultRegistrarId(unitId));
    setError(null);
    setBusy(false);
  }

  function closeAdd() {
    if (busy) return;
    setOpenUnitId(null);
    setSelectedPerson("");
    setError(null);
  }

  async function handleAssign() {
    if (!openUnitId || !selectedPerson) {
      setError("Pilih pegawai yang akan menjadi registrar.");
      return;
    }

    setBusy(true);
    setError(null);

    try {
      const result = await assignLetterRegistrar({
        unit_id: openUnitId,
        profile_id: selectedPerson,
      });

      if (!result.ok) {
        setError(result.error);
        return;
      }

      toast.success("Registrar ditambahkan.");
      setOpenUnitId(null);
      setSelectedPerson("");
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleRemove() {
    if (!removeTarget) return;

    setRemoving(true);

    try {
      const result = await removeLetterRegistrar({
        unit_id: removeTarget.unit_id,
        profile_id: removeTarget.profile_id,
      });

      if (!result.ok) {
        toast.error(result.error);
        return;
      }

      toast.success("Registrar dihapus.");
      setRemoveTarget(null);
      router.refresh();
    } finally {
      setRemoving(false);
    }
  }

  return (
    <>
      <div className="grid gap-4 lg:grid-cols-2">
        {data.units.map((unit) => {
          const assigned = (byUnit.get(unit.id) ?? [])
            .map((assignment) => peopleById.get(assignment.profile_id))
            .filter((person): person is RegistrarAdminData["people"][number] =>
              Boolean(person),
            );

          return (
            <section
              key={unit.id}
              className="rounded-lg border border-border bg-card"
              aria-labelledby={`unit-${unit.id}`}
            >
              <header className="flex items-start justify-between gap-3 border-b border-border/70 px-4 py-3">
                <div className="min-w-0">
                  <h2
                    id={`unit-${unit.id}`}
                    className="truncate text-sm font-semibold text-foreground"
                  >
                    {unit.name}
                  </h2>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {assigned.length === 0
                      ? "Belum ada registrar"
                      : `${assigned.length} registrar`}
                  </p>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  className="h-9 shrink-0"
                  onClick={() => openAdd(unit.id)}
                >
                  <Plus className="size-4" aria-hidden="true" />
                  Tambah
                </Button>
              </header>

              {assigned.length === 0 ? (
                <div className="px-4 py-6 text-center">
                  <div className="mx-auto flex size-9 items-center justify-center rounded-md bg-muted text-muted-foreground">
                    <UserRound className="size-4" aria-hidden="true" />
                  </div>
                  <p className="mt-2 text-sm text-muted-foreground">
                    Tambahkan pegawai agar unit ini dapat mencatat surat masuk.
                  </p>
                </div>
              ) : (
                <ul className="divide-y divide-border/70">
                  {assigned.map((person) => (
                    <li
                      key={person.id}
                      className="flex items-center gap-3 px-4 py-3"
                    >
                      <InitialAvatar name={person.full_name} />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-foreground">
                          {person.full_name}
                        </p>
                        <p className="truncate text-xs text-muted-foreground">
                          {ROLE_LABELS[person.role]}
                          {person.unit_name ? ` · ${person.unit_name}` : ""}
                        </p>
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="size-9 text-muted-foreground hover:text-destructive"
                        aria-label={`Hapus ${person.full_name} sebagai registrar ${unit.name}`}
                        onClick={() =>
                          setRemoveTarget({
                            unit_id: unit.id,
                            profile_id: person.id,
                            full_name: person.full_name,
                          })
                        }
                      >
                        <Trash2 className="size-4" aria-hidden="true" />
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          );
        })}
      </div>

      <Dialog
        open={openUnit !== null}
        onOpenChange={(open) => {
          if (!open) closeAdd();
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="font-heading text-lg">
              Tambah registrar
            </DialogTitle>
            <DialogDescription>
              {openUnit
                ? `Pilih pegawai yang boleh mencatat surat masuk untuk ${openUnit.name}.`
                : ""}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-2">
            <Label htmlFor="registrar-person">Pegawai</Label>
            <p className="text-xs text-muted-foreground">
              Default anggota aktif Umum/TU. Pegawai lain tetap dapat dipilih.
            </p>
            {availablePeople.length === 0 ? (
              <p className="rounded-md border border-dashed border-border bg-muted/40 px-3 py-2 text-sm text-muted-foreground">
                Semua pegawai aktif sudah menjadi registrar unit ini.
              </p>
            ) : (
              <Select
                value={selectedPerson || undefined}
                onValueChange={(value) => {
                  setSelectedPerson(value);
                  setError(null);
                }}
              >
                <SelectTrigger id="registrar-person" className="h-11 w-full">
                  <SelectValue placeholder="Pilih pegawai" />
                </SelectTrigger>
                <SelectContent>
                  {[...availableUmum, ...availableOthers].map((person) => (
                    <SelectItem key={person.id} value={person.id}>
                      {person.full_name}
                      {person.umum_member
                        ? " — Umum/TU"
                        : person.unit_name
                          ? ` — ${person.unit_name}`
                          : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
            {error ? (
              <p className="text-sm text-destructive" role="alert">
                {error}
              </p>
            ) : null}
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              className="h-11 md:h-9"
              onClick={closeAdd}
              disabled={busy}
            >
              Batal
            </Button>
            <Button
              type="button"
              className="h-11 md:h-9"
              onClick={() => void handleAssign()}
              disabled={busy || availablePeople.length === 0}
            >
              {busy ? (
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              ) : null}
              Simpan
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={removeTarget !== null}
        onOpenChange={(open) => {
          if (!open && !removing) setRemoveTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Hapus registrar?</AlertDialogTitle>
            <AlertDialogDescription>
              {removeTarget
                ? `${removeTarget.full_name} tidak lagi dapat mencatat surat masuk untuk unit ini.`
                : ""}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={removing}>Batal</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={removing}
              onClick={(event) => {
                event.preventDefault();
                void handleRemove();
              }}
            >
              {removing ? (
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              ) : null}
              Hapus
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
