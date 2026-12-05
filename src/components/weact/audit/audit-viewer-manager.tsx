"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ShieldPlus, Trash2 } from "lucide-react";
import { toast } from "sonner";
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  addAuditViewer,
  removeAuditViewer,
} from "@/app/(_authenticated)/admin/audit/actions";
import { ROLE_LABELS, type AppRole } from "@/lib/roles";
import { formatShortDate } from "@/lib/format";

type Viewer = {
  user_id: string;
  scope_unit_id: string | null;
  user_name: string;
  unit_name: string | null;
  created_at: string;
};

export function AuditViewerManager({
  viewers,
  people,
  units,
}: {
  viewers: Viewer[];
  people: { id: string; full_name: string; role: AppRole }[];
  units: { id: string; name: string }[];
}) {
  const router = useRouter();
  const [userId, setUserId] = useState("");
  const [scopeUnitId, setScopeUnitId] = useState("all");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [pendingRemove, setPendingRemove] = useState<Viewer | null>(null);

  function add() {
    if (!userId || pending) return;

    setError(null);
    startTransition(async () => {
      const result = await addAuditViewer({
        userId,
        scopeUnitId: scopeUnitId === "all" ? null : scopeUnitId,
      });

      if (!result.ok) {
        setError(result.error);
        return;
      }

      setUserId("");
      setScopeUnitId("all");
      toast.success("Auditor ditambahkan.");
      router.refresh();
    });
  }

  function remove(viewer: Viewer) {
    setError(null);
    startTransition(async () => {
      const result = await removeAuditViewer({
        userId: viewer.user_id,
        scopeUnitId: viewer.scope_unit_id,
      });

      if (!result.ok) {
        setError(result.error);
        return;
      }

      setPendingRemove(null);
      toast.success("Akses auditor dihapus.");
      router.refresh();
    });
  }

  return (
    <section className="rounded-lg border border-border bg-card">
      <header className="border-b border-border px-4 py-3">
        <h2 className="font-heading text-base font-semibold">Akses auditor</h2>
        <p className="mt-0.5 text-xs text-muted-foreground">
          Auditor dapat membuka halaman ini sesuai cakupan unitnya. Data
          sensitif hanya terlihat oleh auditor seluruh kantor.
        </p>
      </header>

      <div className="flex flex-wrap items-end gap-2 border-b border-border px-4 py-3">
        <div className="min-w-48 flex-1">
          <label
            htmlFor="audit-viewer-user"
            className="mb-1 block text-xs text-muted-foreground"
          >
            Pengguna
          </label>
          <Select value={userId} onValueChange={setUserId}>
            <SelectTrigger id="audit-viewer-user" className="w-full">
              <SelectValue placeholder="Pilih pengguna" />
            </SelectTrigger>
            <SelectContent>
              {people.map((person) => (
                <SelectItem key={person.id} value={person.id}>
                  {person.full_name} · {ROLE_LABELS[person.role]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="min-w-44 flex-1">
          <label
            htmlFor="audit-viewer-scope"
            className="mb-1 block text-xs text-muted-foreground"
          >
            Cakupan
          </label>
          <Select value={scopeUnitId} onValueChange={setScopeUnitId}>
            <SelectTrigger id="audit-viewer-scope" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Seluruh kantor</SelectItem>
              {units.map((unit) => (
                <SelectItem key={unit.id} value={unit.id}>
                  {unit.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <Button
          type="button"
          className="h-11 gap-1.5 md:h-9"
          disabled={!userId || pending}
          onClick={add}
        >
          <ShieldPlus className="size-4" aria-hidden="true" />
          Tambah auditor
        </Button>
      </div>

      {error ? (
        <p className="px-4 pt-3 text-xs text-destructive" role="alert">
          {error}
        </p>
      ) : null}

      {viewers.length === 0 ? (
        <p className="px-4 py-4 text-sm text-muted-foreground">
          Belum ada auditor. Administrator tetap dapat membuka halaman ini.
        </p>
      ) : (
        <ul className="divide-y divide-border/70">
          {viewers.map((viewer) => (
            <li
              key={`${viewer.user_id}:${viewer.scope_unit_id ?? "*"}`}
              className="flex flex-wrap items-center justify-between gap-2 px-4 py-3"
            >
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">
                  {viewer.user_name}
                </p>
                <p className="text-xs text-muted-foreground">
                  {viewer.unit_name ?? "Seluruh kantor"} · ditambahkan{" "}
                  {formatShortDate(viewer.created_at)}
                </p>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                className="size-11 text-muted-foreground hover:text-destructive md:size-8"
                aria-label={`Hapus akses auditor ${viewer.user_name}`}
                disabled={pending}
                onClick={() => setPendingRemove(viewer)}
              >
                <Trash2 className="size-4" aria-hidden="true" />
              </Button>
            </li>
          ))}
        </ul>
      )}

      <AlertDialog
        open={pendingRemove !== null}
        onOpenChange={(open) => {
          if (!open) setPendingRemove(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Hapus akses auditor</AlertDialogTitle>
            <AlertDialogDescription>
              Hapus akses auditor untuk{" "}
              {pendingRemove?.user_name ?? "pengguna ini"}? Pengguna tidak akan
              bisa membuka halaman audit lagi.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>Batal</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={pending}
              onClick={(event) => {
                event.preventDefault();
                if (pendingRemove) remove(pendingRemove);
              }}
            >
              {pending ? "Menghapus…" : "Hapus"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
