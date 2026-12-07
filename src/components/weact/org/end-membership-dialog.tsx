"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { formatLongDate, todayInputValue } from "@/lib/format";
import type { OrgMember } from "@/lib/org";
import { endMembership } from "@/app/(_authenticated)/organisasi/actions";
import { Button } from "@/components/ui/button";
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

type EndMembershipDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  member: OrgMember | null;
};

export function EndMembershipDialog({
  open,
  onOpenChange,
  member,
}: EndMembershipDialogProps) {
  const router = useRouter();
  const [endDate, setEndDate] = useState(todayInputValue());
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function submit() {
    if (!member) return;

    if (endDate < member.membership.start_date) {
      setError("Tanggal selesai tidak boleh sebelum tanggal mulai.");
      return;
    }

    setSubmitting(true);
    setError(null);
    const result = await endMembership(member.membership.id, endDate);
    setSubmitting(false);

    if (!result.ok) {
      setError(result.error);
      return;
    }

    toast.success("Keanggotaan diakhiri.");
    onOpenChange(false);
    router.refresh();
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (submitting) return;
        if (!next) setError(null);
        onOpenChange(next);
      }}
    >
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="font-heading text-xl">
            Akhiri keanggotaan
          </DialogTitle>
          <DialogDescription>
            {member
              ? `${member.person.full_name} sebagai ${member.position.title}. Riwayat keanggotaan tetap tersimpan.`
              : "Riwayat keanggotaan tetap tersimpan."}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {error ? (
            <p
              role="alert"
              className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive"
            >
              {error}
            </p>
          ) : null}

          <div className="space-y-1.5">
            <Label htmlFor="end-membership-date">Tanggal selesai</Label>
            <Input
              id="end-membership-date"
              type="date"
              value={endDate}
              min={member?.membership.start_date}
              onChange={(event) => {
                setEndDate(event.target.value);
                setError(null);
              }}
              className="h-11 md:h-8"
            />
            {member ? (
              <p className="text-xs text-muted-foreground">
                Mulai {formatLongDate(member.membership.start_date)}.
              </p>
            ) : null}
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              className="h-11 md:h-9"
              onClick={() => onOpenChange(false)}
              disabled={submitting}
            >
              Batal
            </Button>
            <Button
              type="button"
              variant="destructive"
              className="h-11 md:h-9"
              onClick={submit}
              disabled={submitting || !endDate}
            >
              {submitting ? "Mengakhiri…" : "Akhiri keanggotaan"}
            </Button>
          </DialogFooter>
        </div>
      </DialogContent>
    </Dialog>
  );
}
