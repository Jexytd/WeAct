"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

type NoteActionDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  label: string;
  placeholder: string;
  confirmLabel: string;
  busyLabel: string;
  successMessage: string;
  minLength?: number;
  initialNote?: string;
  onConfirm: (
    note: string,
  ) => Promise<{ ok: true } | { ok: false; error: string }>;
};

export function NoteActionDialog({
  open,
  onOpenChange,
  title,
  description,
  label,
  placeholder,
  confirmLabel,
  busyLabel,
  successMessage,
  minLength = 10,
  initialNote = "",
  onConfirm,
}: NoteActionDialogProps) {
  const router = useRouter();
  const [note, setNote] = useState(initialNote);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [wasOpen, setWasOpen] = useState(false);

  if (open !== wasOpen) {
    setWasOpen(open);

    if (open) {
      setNote(initialNote);
      setError(null);
      setBusy(false);
    }
  }

  async function handleSubmit() {
    const trimmed = note.trim();

    if (trimmed.length < minLength) {
      setError(`Catatan minimal ${minLength} karakter.`);
      return;
    }

    setBusy(true);
    setError(null);

    try {
      const result = await onConfirm(trimmed);

      if (!result.ok) {
        setError(result.error);
        return;
      }

      toast.success(successMessage);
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
      <DialogContent className="sm:max-w-md max-sm:top-auto max-sm:bottom-0 max-sm:max-w-none max-sm:translate-y-0 max-sm:rounded-b-none max-sm:pb-[calc(1rem+env(safe-area-inset-bottom))]">
        <DialogHeader>
          <DialogTitle className="font-heading text-lg">{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>

        <div className="space-y-1.5">
          <Label htmlFor="note-action-text">{label}</Label>
          <Textarea
            id="note-action-text"
            value={note}
            onChange={(event) => {
              setNote(event.target.value);
              setError(null);
            }}
            rows={4}
            maxLength={2000}
            placeholder={placeholder}
            aria-describedby="note-action-help"
          />
          <p id="note-action-help" className="text-xs text-muted-foreground">
            Minimal {minLength} karakter. Catatan tercatat pada riwayat surat.
          </p>
        </div>

        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}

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
            {busy ? busyLabel : confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
