"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, X } from "lucide-react";
import { toast } from "sonner";
import { ROLE_LABELS, type AppRole } from "@/lib/roles";
import type { TaskPersonOption } from "@/lib/task";
import {
  addCollaborator,
  removeCollaborator,
} from "@/app/(_authenticated)/tugas/actions";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { InitialAvatar } from "@/components/weact/initial-avatar";

export type TaskCollaborator = {
  profile_id: string;
  full_name: string;
  role: AppRole;
};

type TaskCollaboratorsProps = {
  taskId: string;
  collaborators: TaskCollaborator[];
  candidates: TaskPersonOption[];
  canManage: boolean;
};

export function TaskCollaborators({
  taskId,
  collaborators,
  candidates,
  canManage,
}: TaskCollaboratorsProps) {
  const router = useRouter();
  const [selected, setSelected] = useState("none");
  const [adding, setAdding] = useState(false);
  const [removingId, setRemovingId] = useState<string | null>(null);

  async function add() {
    if (selected === "none") return;

    setAdding(true);
    const result = await addCollaborator(taskId, selected);
    setAdding(false);

    if (!result.ok) {
      toast.error(result.error);
      return;
    }

    setSelected("none");
    toast.success("Kolaborator ditambahkan.");
    router.refresh();
  }

  async function remove(profileId: string, name: string) {
    setRemovingId(profileId);
    const result = await removeCollaborator(taskId, profileId);
    setRemovingId(null);

    if (!result.ok) {
      toast.error(result.error);
      return;
    }

    toast.success(`${name} dikeluarkan dari kolaborator.`);
    router.refresh();
  }

  return (
    <section className="rounded-lg border border-border bg-card">
      <header className="border-b border-border px-4 py-3">
        <h2 className="font-heading text-base font-semibold">Kolaborator</h2>
        <p className="mt-0.5 text-xs text-muted-foreground">
          Ikut mengerjakan dan dapat memperbarui status serta progres.
        </p>
      </header>

      {collaborators.length > 0 ? (
        <ul className="divide-y divide-border/70">
          {collaborators.map((person) => (
            <li
              key={person.profile_id}
              className="flex items-center gap-2.5 px-4 py-2.5"
            >
              <InitialAvatar name={person.full_name} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">
                  {person.full_name}
                </span>
                <span className="block truncate text-xs text-muted-foreground">
                  {ROLE_LABELS[person.role]}
                </span>
              </span>
              {canManage ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-11 shrink-0 text-muted-foreground hover:text-destructive md:size-8"
                  aria-label={`Keluarkan ${person.full_name} dari kolaborator`}
                  disabled={removingId === person.profile_id}
                  onClick={() => void remove(person.profile_id, person.full_name)}
                >
                  <X aria-hidden="true" />
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <p className="px-4 py-4 text-sm text-muted-foreground">
          Belum ada kolaborator.
        </p>
      )}

      {canManage ? (
        <div className="border-t border-border/70 px-4 py-3">
          {candidates.length > 0 ? (
            <div className="flex flex-wrap items-center gap-2">
              <Select value={selected} onValueChange={setSelected}>
                <SelectTrigger
                  aria-label="Pilih kolaborator"
                  className="h-11 min-w-0 flex-1 md:h-8"
                >
                  <SelectValue placeholder="Pilih orang" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Pilih orang</SelectItem>
                  {candidates.map((person) => (
                    <SelectItem key={person.id} value={person.id}>
                      {person.full_name} · {ROLE_LABELS[person.role]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button
                type="button"
                variant="outline"
                className="h-11 md:h-8"
                disabled={selected === "none" || adding}
                onClick={() => void add()}
              >
                <Plus aria-hidden="true" />
                {adding ? "Menambah…" : "Tambah"}
              </Button>
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">
              Semua orang yang dapat dijangkau sudah menjadi kolaborator.
            </p>
          )}
        </div>
      ) : null}
    </section>
  );
}
