"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Search } from "lucide-react";
import { toast } from "sonner";
import {
  type DispositionActionPosition,
  type DispositionInstruction,
  type LetterPersonOption,
} from "@/lib/dispositions";
import { createDisposition } from "@/app/(_authenticated)/dispositions/actions";
import { formatShortDate } from "@/lib/format";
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
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Textarea } from "@/components/ui/textarea";

type DispositionFormDialogProps = {
  letterId: string;
  letterLabel: string;
  positions: DispositionActionPosition[];
  instructions: DispositionInstruction[];
  people: LetterPersonOption[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

function defaultDueDate(max: string | null) {
  if (max) return max;

  const now = new Date();
  const target = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() + 7,
  );

  const month = String(target.getMonth() + 1).padStart(2, "0");
  const day = String(target.getDate()).padStart(2, "0");
  return `${target.getFullYear()}-${month}-${day}`;
}

export function DispositionFormDialog({
  letterId,
  letterLabel,
  positions,
  instructions,
  people,
  open,
  onOpenChange,
}: DispositionFormDialogProps) {
  const router = useRouter();
  const [note, setNote] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [positionKey, setPositionKey] = useState("");
  const [query, setQuery] = useState("");
  const [instructionIds, setInstructionIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [recipientIds, setRecipientIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [activeKey, setActiveKey] = useState<string | null>(null);

  const formKey = open ? "open" : null;

  if (formKey !== activeKey) {
    setActiveKey(formKey);

    if (formKey !== null) {
      const initial = positions.length === 1 ? positions[0] : null;

      setPositionKey(initial?.key ?? "");
      setNote("");
      setDueDate(defaultDueDate(initial?.parent_due_date ?? null));
      setQuery("");
      setInstructionIds(new Set());
      setRecipientIds(new Set());
      setError(null);
      setBusy(false);
    }
  }

  const selectedPosition =
    positions.find((position) => position.key === positionKey) ?? null;
  const singlePosition = positions.length === 1 ? positions[0] : null;

  function choosePosition(key: string) {
    const position = positions.find((entry) => entry.key === key) ?? null;

    setPositionKey(key);
    setDueDate(defaultDueDate(position?.parent_due_date ?? null));
    setError(null);
  }

  const filteredPeople = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return people;

    return people.filter((person) =>
      [person.full_name, person.unit_name ?? ""]
        .join(" ")
        .toLowerCase()
        .includes(needle),
    );
  }, [people, query]);

  function toggleInstruction(id: string) {
    setInstructionIds((current) => {
      const next = new Set(current);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
    setError(null);
  }

  function toggleRecipient(id: string) {
    setRecipientIds((current) => {
      const next = new Set(current);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
    setError(null);
  }

  async function handleSubmit() {
    if (positions.length === 0) {
      setError("Tidak ada posisi disposisi yang tersedia.");
      return;
    }

    if (!selectedPosition) {
      setError("Pilih posisi Anda sebelum mendisposisikan.");
      return;
    }

    if (note.trim().length === 0) {
      setError("Arahan disposisi wajib diisi.");
      return;
    }

    if (instructionIds.size === 0) {
      setError("Pilih minimal satu instruksi disposisi.");
      return;
    }

    if (recipientIds.size === 0) {
      setError("Pilih minimal satu penerima disposisi.");
      return;
    }

    if (!dueDate) {
      setError("Batas waktu disposisi wajib diisi.");
      return;
    }

    if (
      selectedPosition.parent_due_date &&
      dueDate > selectedPosition.parent_due_date
    ) {
      setError("Batas waktu turunan tidak boleh melebihi disposisi induk.");
      return;
    }

    setBusy(true);
    setError(null);

    try {
      const result = await createDisposition({
        letter_id: letterId,
        parent_recipient_id: selectedPosition.parent_recipient_id,
        note: note.trim(),
        due_date: dueDate,
        instruction_ids: [...instructionIds],
        recipient_ids: [...recipientIds],
      });

      if (!result.ok) {
        setError(result.error);
        return;
      }

      toast.success("Disposisi berhasil dibuat.");
      onOpenChange(false);
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (busy) return;
        onOpenChange(next);
      }}
    >
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-xl max-sm:top-auto max-sm:bottom-0 max-sm:max-h-[92dvh] max-sm:max-w-none max-sm:translate-y-0 max-sm:rounded-b-none max-sm:pb-[calc(1rem+env(safe-area-inset-bottom))]">
        <DialogHeader>
          <DialogTitle className="font-heading text-lg">
            Disposisikan surat
          </DialogTitle>
          <DialogDescription>
            {singlePosition?.kind === "recipient" &&
            singlePosition.giver_name
              ? `Meneruskan disposisi dari ${singlePosition.giver_name}. `
              : ""}
            {letterLabel}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-5">
          {positions.length > 1 ? (
            <fieldset className="space-y-2">
              <legend className="text-sm font-medium">
                Bertindak sebagai{" "}
                <span className="font-normal text-muted-foreground">
                  (wajib dipilih)
                </span>
              </legend>
              <RadioGroup
                value={positionKey}
                onValueChange={choosePosition}
                className="gap-1.5"
              >
                {positions.map((position) => (
                  <label
                    key={position.key}
                    htmlFor={`disposition-position-${position.key}`}
                    className="flex min-h-11 cursor-pointer items-center gap-2 rounded-md border border-border px-3 py-2 text-sm hover:bg-muted/50"
                  >
                    <RadioGroupItem
                      id={`disposition-position-${position.key}`}
                      value={position.key}
                    />
                    <span className="min-w-0">
                      <span className="block font-medium">
                        {position.label}
                      </span>
                      {position.parent_due_date ? (
                        <span className="block text-xs text-muted-foreground">
                          Batas waktu induk{" "}
                          {formatShortDate(position.parent_due_date)}
                        </span>
                      ) : null}
                    </span>
                  </label>
                ))}
              </RadioGroup>
            </fieldset>
          ) : null}

          {selectedPosition?.parent_due_date ? (
            <div className="rounded-md border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
              Batas waktu induk{" "}
              {formatShortDate(selectedPosition.parent_due_date)}. Batas waktu
              disposisi baru tidak boleh melebihi tanggal tersebut.
            </div>
          ) : null}

          <fieldset className="space-y-2">
            <legend className="text-sm font-medium">
              Instruksi{" "}
              <span className="font-normal text-muted-foreground">
                (pilih minimal satu)
              </span>
            </legend>
            <div className="grid gap-1.5 sm:grid-cols-2">
              {instructions.map((instruction) => (
                <label
                  key={instruction.id}
                  className="flex min-h-10 cursor-pointer items-center gap-2 rounded-md border border-border px-2.5 py-1.5 text-sm hover:bg-muted/50"
                >
                  <Checkbox
                    checked={instructionIds.has(instruction.id)}
                    onCheckedChange={() => toggleInstruction(instruction.id)}
                  />
                  <span>{instruction.name}</span>
                </label>
              ))}
            </div>
          </fieldset>

          <fieldset className="space-y-2">
            <legend className="text-sm font-medium">
              Penerima{" "}
              <span className="font-normal text-muted-foreground">
                (pilih minimal satu, di luar diri sendiri)
              </span>
            </legend>

            <div className="relative">
              <Search
                className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Cari nama atau unit"
                aria-label="Cari penerima disposisi"
                className="pl-8"
              />
            </div>

            <div className="max-h-52 overflow-y-auto rounded-md border border-border">
              {filteredPeople.length === 0 ? (
                <p className="px-3 py-4 text-sm text-muted-foreground">
                  {people.length === 0
                    ? "Tidak ada penerima dalam unit Anda."
                    : "Tidak ada penerima yang cocok."}
                </p>
              ) : (
                <ul className="divide-y divide-border/70">
                  {filteredPeople.map((person) => (
                    <li key={person.id}>
                      <label className="flex min-h-11 cursor-pointer items-center gap-2 px-3 py-2 text-sm hover:bg-muted/50">
                        <Checkbox
                          checked={recipientIds.has(person.id)}
                          onCheckedChange={() => toggleRecipient(person.id)}
                        />
                        <span className="min-w-0">
                          <span className="block truncate font-medium">
                            {person.full_name}
                          </span>
                          <span className="block truncate text-xs text-muted-foreground">
                            {person.unit_name ?? "Tanpa unit"}
                          </span>
                        </span>
                      </label>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </fieldset>

          <div className="space-y-1.5">
            <Label htmlFor="disposition-note">Arahan disposisi</Label>
            <Textarea
              id="disposition-note"
              value={note}
              onChange={(event) => {
                setNote(event.target.value);
                setError(null);
              }}
              rows={3}
              maxLength={5000}
              placeholder="Tuliskan arahan yang harus dilakukan penerima."
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="disposition-due">Batas waktu</Label>
            <Input
              id="disposition-due"
              type="date"
              value={dueDate}
              max={selectedPosition?.parent_due_date ?? undefined}
              onChange={(event) => {
                setDueDate(event.target.value);
                setError(null);
              }}
              className="w-full sm:w-56"
            />
          </div>

          {error ? (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          ) : null}
        </div>

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            className="h-11 md:h-8"
            disabled={busy}
            onClick={() => onOpenChange(false)}
          >
            Batal
          </Button>
          <Button
            type="button"
            className="h-11 md:h-8"
            disabled={busy}
            onClick={() => void handleSubmit()}
          >
            {busy ? (
              <Loader2 className="animate-spin" aria-hidden="true" />
            ) : null}
            {busy ? "Menyimpan…" : "Disposisikan"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
