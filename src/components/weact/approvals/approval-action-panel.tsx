"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Check,
  Loader2,
  Pencil,
  RotateCcw,
  Send,
  X,
} from "lucide-react";
import { toast } from "sonner";
import type { ApprovalStatus } from "@/lib/approvals";
import {
  approveApprovalStep,
  cancelApprovalRequest,
  rejectApprovalStep,
  returnApprovalStep,
  submitApprovalRequest,
} from "@/app/(_authenticated)/approvals/actions";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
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

type ActionPanelProps = {
  requestId: string;
  status: ApprovalStatus;
  stepOrder: number | null;
  stepName: string | null;
  canEdit: boolean;
  canSubmit: boolean;
  canCancel: boolean;
  canDecide: boolean;
};

type BusyAction = "submit" | "approve" | "reject" | "return" | "cancel" | null;

type DecisionKind = "approve" | "reject" | "return";

export function ApprovalActionPanel({
  requestId,
  status,
  stepOrder,
  stepName,
  canEdit,
  canSubmit,
  canCancel,
  canDecide,
}: ActionPanelProps) {
  const router = useRouter();
  const [note, setNote] = useState("");
  const [cancelNote, setCancelNote] = useState("");
  const [busy, setBusy] = useState<BusyAction>(null);
  const [error, setError] = useState<string | null>(null);
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [confirmSubmitOpen, setConfirmSubmitOpen] = useState(false);
  const [confirmCancelOpen, setConfirmCancelOpen] = useState(false);
  const [mobileAction, setMobileAction] = useState<DecisionKind | null>(null);

  const isRevision = status === "revision";
  const nothingToDo = !canEdit && !canSubmit && !canCancel && !canDecide;
  const settled =
    status === "approved" || status === "rejected" || status === "cancelled";

  async function handleSubmit() {
    setBusy("submit");
    setError(null);

    try {
      const result = await submitApprovalRequest(requestId);

      if (!result.ok) {
        setError(result.error);
        return;
      }

      setConfirmSubmitOpen(false);
      toast.success(
        isRevision ? "Pengajuan dikirim ulang." : "Pengajuan berhasil dikirim.",
      );
      router.refresh();
    } finally {
      setBusy(null);
    }
  }

  async function handleDecision(kind: DecisionKind) {
    if (stepOrder === null) return;

    const trimmed = note.trim();

    if (kind === "reject" && trimmed.length < 10) {
      setError("Catatan penolakan minimal 10 karakter.");
      return;
    }

    if (kind === "return" && trimmed.length === 0) {
      setError("Catatan pengembalian wajib diisi.");
      return;
    }

    setBusy(kind);
    setError(null);

    try {
      const result =
        kind === "approve"
          ? await approveApprovalStep(requestId, stepOrder, trimmed)
          : kind === "reject"
            ? await rejectApprovalStep(requestId, stepOrder, trimmed)
            : await returnApprovalStep(requestId, stepOrder, trimmed);

      if (!result.ok) {
        setError(result.error);
        return;
      }

      setNote("");
      setMobileAction(null);
      toast.success(
        kind === "approve"
          ? "Pengajuan disetujui."
          : kind === "reject"
            ? "Pengajuan ditolak."
            : "Pengajuan dikembalikan untuk revisi.",
      );
      router.refresh();
    } finally {
      setBusy(null);
    }
  }

  function openMobileAction(kind: DecisionKind) {
    setError(null);
    setMobileAction(kind);
  }

  async function handleCancel() {
    setBusy("cancel");
    setCancelError(null);

    try {
      const result = await cancelApprovalRequest(
        requestId,
        cancelNote.trim() || undefined,
      );

      if (!result.ok) {
        setCancelError(result.error);
        return;
      }

      setConfirmCancelOpen(false);
      toast.success("Pengajuan dibatalkan.");
      router.refresh();
    } finally {
      setBusy(null);
    }
  }

  return (
    <>
      <section className="rounded-lg border border-border bg-card">
        <header className="border-b border-border px-4 py-3">
          <h2 className="font-heading text-lg leading-snug font-semibold">
            Tindakan
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {canDecide
              ? `Giliran Anda pada tahap ${stepOrder}: ${stepName ?? ""}`
              : settled
                ? "Pengajuan ini sudah selesai."
                : "Pilihan yang tersedia sesuai peran Anda."}
          </p>
        </header>

        <div className="space-y-3 px-4 py-4">
          {canDecide && stepOrder !== null ? (
            <div className="hidden space-y-3 md:block">
              <div className="space-y-1.5">
                <Label htmlFor="approval-decision-note">
                  Catatan{" "}
                  <span className="font-normal text-muted-foreground">
                    (wajib untuk tolak atau minta revisi)
                  </span>
                </Label>
                <Textarea
                  id="approval-decision-note"
                  value={note}
                  onChange={(event) => {
                    setNote(event.target.value);
                    setError(null);
                  }}
                  rows={3}
                  maxLength={2000}
                  placeholder="Tuliskan pertimbangan atau hal yang perlu diperbaiki."
                  aria-describedby="approval-decision-help"
                />
                <p
                  id="approval-decision-help"
                  className="text-xs text-muted-foreground"
                >
                  Penolakan memerlukan catatan minimal 10 karakter. Catatan
                  akan terlihat oleh pengaju dan penyetuju lain.
                </p>
              </div>

              <div className="flex flex-col gap-2">
                <Button
                  type="button"
                  className="h-11 w-full"
                  disabled={busy !== null}
                  onClick={() => void handleDecision("approve")}
                >
                  {busy === "approve" ? (
                    <Loader2 className="animate-spin" aria-hidden="true" />
                  ) : (
                    <Check aria-hidden="true" />
                  )}
                  Setujui
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  className="h-11 w-full"
                  disabled={busy !== null}
                  onClick={() => void handleDecision("return")}
                >
                  {busy === "return" ? (
                    <Loader2 className="animate-spin" aria-hidden="true" />
                  ) : (
                    <RotateCcw aria-hidden="true" />
                  )}
                  Minta revisi
                </Button>
                <Button
                  type="button"
                  variant="destructive"
                  className="h-11 w-full"
                  disabled={busy !== null}
                  onClick={() => void handleDecision("reject")}
                >
                  {busy === "reject" ? (
                    <Loader2 className="animate-spin" aria-hidden="true" />
                  ) : (
                    <X aria-hidden="true" />
                  )}
                  Tolak
                </Button>
              </div>
            </div>
          ) : null}

          {canEdit ? (
            <Button
              asChild
              variant={canDecide ? "outline" : "default"}
              className="h-11 w-full"
            >
              <Link href={`/approvals/${requestId}/edit`}>
                <Pencil aria-hidden="true" />
                {status === "draft" ? "Ubah draf" : "Perbaiki pengajuan"}
              </Link>
            </Button>
          ) : null}

          {canSubmit ? (
            <Button
              type="button"
              className="h-11 w-full"
              disabled={busy !== null}
              onClick={() => setConfirmSubmitOpen(true)}
            >
              {busy === "submit" ? (
                <Loader2 className="animate-spin" aria-hidden="true" />
              ) : (
                <Send aria-hidden="true" />
              )}
              {isRevision ? "Kirim ulang pengajuan" : "Kirim pengajuan"}
            </Button>
          ) : null}

          {canCancel ? (
            <Button
              type="button"
              variant="outline"
              className="h-11 w-full text-destructive hover:text-destructive"
              disabled={busy !== null}
              onClick={() => setConfirmCancelOpen(true)}
            >
              Batalkan pengajuan
            </Button>
          ) : null}

          {nothingToDo ? (
            <p className="text-sm text-muted-foreground">
              Anda hanya dapat melihat pengajuan ini. Tidak ada tindakan yang
              tersedia untuk peran Anda saat ini.
            </p>
          ) : null}

          {error ? (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          ) : null}
        </div>
      </section>

      {canDecide && stepOrder !== null ? (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-background px-3 pt-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))] md:hidden">
          <div className="mx-auto grid max-w-lg grid-cols-3 gap-2">
            <Button
              type="button"
              className="h-11 px-2"
              disabled={busy !== null}
              onClick={() => openMobileAction("approve")}
            >
              Setujui
            </Button>
            <Button
              type="button"
              variant="outline"
              className="h-11 px-2"
              disabled={busy !== null}
              onClick={() => openMobileAction("return")}
            >
              Kembalikan
            </Button>
            <Button
              type="button"
              variant="destructive"
              className="h-11 px-2"
              disabled={busy !== null}
              onClick={() => openMobileAction("reject")}
            >
              Tolak
            </Button>
          </div>
        </div>
      ) : null}

      <Sheet
        open={mobileAction !== null}
        onOpenChange={(open) => {
          if (!open) {
            setMobileAction(null);
            setError(null);
          }
        }}
      >
        <SheetContent
          side="bottom"
          className="pb-[calc(1rem+env(safe-area-inset-bottom))]"
        >
          <SheetHeader>
            <SheetTitle className="font-heading text-lg">
              {mobileAction === "approve"
                ? "Setujui pengajuan"
                : mobileAction === "return"
                  ? "Kembalikan untuk revisi"
                  : "Tolak pengajuan"}
            </SheetTitle>
            <SheetDescription>
              {mobileAction === "approve"
                ? "Pengajuan akan diteruskan ke penyetuju berikutnya."
                : mobileAction === "return"
                  ? "Pengajuan dikembalikan ke pengaju untuk diperbaiki."
                  : "Pengajuan yang ditolak tidak dapat dikirim ulang."}
            </SheetDescription>
          </SheetHeader>

          <div className="space-y-1.5 px-4">
            <Label htmlFor="approval-mobile-note">
              Catatan{" "}
              <span className="font-normal text-muted-foreground">
                {mobileAction === "approve" ? "(opsional)" : "(wajib)"}
              </span>
            </Label>
            <Textarea
              id="approval-mobile-note"
              value={note}
              onChange={(event) => {
                setNote(event.target.value);
                setError(null);
              }}
              rows={4}
              maxLength={2000}
              placeholder={
                mobileAction === "approve"
                  ? "Tambahkan catatan bila perlu."
                  : "Tuliskan pertimbangan atau hal yang perlu diperbaiki."
              }
              aria-describedby="approval-mobile-help"
            />
            <p
              id="approval-mobile-help"
              className="text-xs text-muted-foreground"
            >
              {mobileAction === "reject"
                ? "Penolakan memerlukan catatan minimal 10 karakter."
                : mobileAction === "return"
                  ? "Catatan pengembalian wajib diisi."
                  : "Catatan akan terlihat oleh pengaju dan penyetuju lain."}
            </p>
          </div>

          {error ? (
            <p role="alert" className="px-4 text-sm text-destructive">
              {error}
            </p>
          ) : null}

          <SheetFooter>
            <Button
              type="button"
              variant={
                mobileAction === "reject"
                  ? "destructive"
                  : mobileAction === "return"
                    ? "outline"
                    : "default"
              }
              className="h-11 w-full"
              disabled={busy !== null}
              onClick={() => {
                if (mobileAction) void handleDecision(mobileAction);
              }}
            >
              {busy === "approve" ||
              busy === "return" ||
              busy === "reject" ? (
                <Loader2 className="animate-spin" aria-hidden="true" />
              ) : mobileAction === "approve" ? (
                <Check aria-hidden="true" />
              ) : mobileAction === "return" ? (
                <RotateCcw aria-hidden="true" />
              ) : (
                <X aria-hidden="true" />
              )}
              {busy === "approve" || busy === "return" || busy === "reject"
                ? "Memproses…"
                : mobileAction === "approve"
                  ? "Setujui"
                  : mobileAction === "return"
                    ? "Kembalikan"
                    : "Tolak"}
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>

      <AlertDialog
        open={confirmSubmitOpen}
        onOpenChange={(open) => {
          if (!open && busy === "submit") return;
          setConfirmSubmitOpen(open);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="font-heading text-lg">
              {isRevision ? "Kirim ulang pengajuan?" : "Kirim pengajuan?"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {isRevision
                ? "Pengajuan akan dimulai lagi dari tahap pertama dengan penyetuju yang ditentukan ulang saat ini."
                : "Pengajuan akan diteruskan ke penyetuju sesuai alur."}{" "}
              Setelah dikirim, isi pengajuan tidak dapat diubah.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel
              className="h-11 md:h-9"
              disabled={busy === "submit"}
            >
              Batal
            </AlertDialogCancel>
            <AlertDialogAction
              className="h-11 md:h-9"
              disabled={busy === "submit"}
              onClick={(event) => {
                event.preventDefault();
                void handleSubmit();
              }}
            >
              {busy === "submit" ? (
                <Loader2 className="animate-spin" aria-hidden="true" />
              ) : (
                <Send aria-hidden="true" />
              )}
              {busy === "submit" ? "Mengirim…" : "Kirim pengajuan"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={confirmCancelOpen}
        onOpenChange={(open) => {
          if (!open && busy === "cancel") return;
          setConfirmCancelOpen(open);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="font-heading text-lg">
              Batalkan pengajuan?
            </AlertDialogTitle>
            <AlertDialogDescription>
              Pengajuan akan dihentikan dan penyetuju tidak perlu mengambil
              tindakan. Tindakan ini tidak dapat dibatalkan.
            </AlertDialogDescription>
          </AlertDialogHeader>

          <div className="space-y-1.5">
            <Label htmlFor="approval-cancel-note">
              Alasan pembatalan{" "}
              <span className="font-normal text-muted-foreground">
                (opsional)
              </span>
            </Label>
            <Textarea
              id="approval-cancel-note"
              value={cancelNote}
              onChange={(event) => setCancelNote(event.target.value)}
              rows={3}
              maxLength={2000}
              placeholder="Contoh: Pengajuan dibuat dua kali."
            />
          </div>

          {cancelError ? (
            <p role="alert" className="text-sm text-destructive">
              {cancelError}
            </p>
          ) : null}

          <AlertDialogFooter>
            <AlertDialogCancel
              className="h-11 md:h-9"
              disabled={busy === "cancel"}
            >
              Kembali
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              className="h-11 md:h-9"
              disabled={busy === "cancel"}
              onClick={(event) => {
                event.preventDefault();
                void handleCancel();
              }}
            >
              {busy === "cancel" ? (
                <Loader2 className="animate-spin" aria-hidden="true" />
              ) : null}
              {busy === "cancel" ? "Membatalkan…" : "Batalkan pengajuan"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
