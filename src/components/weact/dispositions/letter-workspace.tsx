"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Archive,
  Check,
  ClipboardList,
  Loader2,
  Printer,
  RotateCcw,
  Send,
} from "lucide-react";
import { toast } from "sonner";
import {
  letterPrintHref,
  type DispositionNode,
  type LetterDetail,
} from "@/lib/dispositions";
import {
  archiveLetter,
  completeDispositionRecipient,
  convertDispositionToTask,
  markDispositionRead,
  reopenDisposition,
} from "@/app/(_authenticated)/dispositions/actions";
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
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { EmptyState } from "@/components/weact/empty-state";
import { DispositionFormDialog } from "@/components/weact/dispositions/disposition-form-dialog";
import { DispositionTimeline } from "@/components/weact/dispositions/disposition-timeline";
import { DispositionTree } from "@/components/weact/dispositions/disposition-tree";
import { NoteActionDialog } from "@/components/weact/dispositions/note-action-dialog";

function flattenAll(nodes: DispositionNode[]): DispositionNode[] {
  const result: DispositionNode[] = [];

  function visit(list: DispositionNode[]) {
    for (const node of list) {
      result.push(node);
      visit(node.children);
    }
  }

  visit(nodes);
  return result;
}

export function LetterWorkspace({
  detail,
  children,
}: {
  detail: LetterDetail;
  children?: React.ReactNode;
}) {
  const router = useRouter();
  const { permissions, tree, instructions, people } = detail;
  const [formParent, setFormParent] = useState<
    DispositionNode | null | undefined
  >(undefined);
  const [reopenTarget, setReopenTarget] = useState<DispositionNode | null>(
    null,
  );
  const [completeOpen, setCompleteOpen] = useState(false);
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [actionsOpen, setActionsOpen] = useState(false);
  const [busy, setBusy] = useState<"task" | "archive" | null>(null);
  const [archiveError, setArchiveError] = useState<string | null>(null);
  const markedRead = useRef(false);

  const flatNodes = useMemo(() => flattenAll(tree), [tree]);
  const forwardableSet = useMemo(
    () => new Set(permissions.forwardable_node_ids),
    [permissions.forwardable_node_ids],
  );
  const reopenableSet = useMemo(
    () => new Set(permissions.reopenable_node_ids),
    [permissions.reopenable_node_ids],
  );
  const forwardNodes = flatNodes.filter((node) => forwardableSet.has(node.id));
  const reopenNodes = flatNodes.filter((node) => reopenableSet.has(node.id));
  const hasActions =
    permissions.can_create_root ||
    forwardNodes.length > 0 ||
    permissions.can_convert_task ||
    permissions.can_complete ||
    reopenNodes.length > 0 ||
    permissions.can_archive;

  useEffect(() => {
    if (markedRead.current) return;
    if (!permissions.my_recipient_id) return;
    if (permissions.my_recipient_status !== "unread") return;

    markedRead.current = true;

    void markDispositionRead(permissions.my_recipient_id).then((result) => {
      if (!result.ok) {
        markedRead.current = false;
        console.error("markDispositionRead", result.error);
        return;
      }
      router.refresh();
    });
  }, [
    permissions.my_recipient_id,
    permissions.my_recipient_status,
    router,
  ]);

  async function handleConvert() {
    if (!permissions.my_recipient_id) return;

    setBusy("task");

    try {
      const result = await convertDispositionToTask(
        permissions.my_recipient_id,
      );

      if (!result.ok) {
        toast.error(result.error);
        return;
      }

      toast.success("Tugas berhasil dibuat dari disposisi ini.");
      router.refresh();
    } finally {
      setBusy(null);
    }
  }

  async function handleArchive() {
    setBusy("archive");
    setArchiveError(null);

    try {
      const result = await archiveLetter(detail.id);

      if (!result.ok) {
        setArchiveError(result.error);
        return;
      }

      toast.success("Surat berhasil diarsipkan.");
      setArchiveOpen(false);
      router.refresh();
    } finally {
      setBusy(null);
    }
  }

  function openRootForm() {
    setActionsOpen(false);
    setFormParent(null);
  }

  function openForwardForm(node: DispositionNode) {
    setActionsOpen(false);
    setFormParent(node);
  }

  function openReopen(node: DispositionNode) {
    setActionsOpen(false);
    setReopenTarget(node);
  }

  const letterLabel = [
    detail.agenda_number,
    detail.subject ?? "Isi surat dibatasi",
  ].join(" · ");

  const actionButtons = (inSheet: boolean) => {
    const run = (action: () => void) => () => {
      if (inSheet) setActionsOpen(false);
      action();
    };

    return (
      <>
        {permissions.can_create_root ? (
          <Button
            type="button"
            className="h-11 w-full"
            onClick={run(openRootForm)}
          >
            <Send aria-hidden="true" />
            Disposisikan
          </Button>
        ) : null}

        {forwardNodes.map((node) => (
          <Button
            key={node.id}
            type="button"
            variant="outline"
            className="h-11 w-full justify-start"
            onClick={run(() => openForwardForm(node))}
          >
            <Send aria-hidden="true" />
            <span className="truncate">
              Teruskan disposisi dari {node.giver_name}
            </span>
          </Button>
        ))}

        {permissions.can_convert_task ? (
          <Button
            type="button"
            variant="outline"
            className="h-11 w-full"
            disabled={busy !== null}
            onClick={run(() => void handleConvert())}
          >
            {busy === "task" ? (
              <Loader2 className="animate-spin" aria-hidden="true" />
            ) : (
              <ClipboardList aria-hidden="true" />
            )}
            Jadikan tugas
          </Button>
        ) : null}

        {permissions.can_complete ? (
          <Button
            type="button"
            variant="outline"
            className="h-11 w-full"
            onClick={run(() => setCompleteOpen(true))}
          >
            <Check aria-hidden="true" />
            Tandai selesai
          </Button>
        ) : permissions.blocked_by_children ? (
          <div className="space-y-1">
            <Button
              type="button"
              variant="outline"
              className="h-11 w-full"
              disabled
            >
              <Check aria-hidden="true" />
              Tandai selesai
            </Button>
            <p className="text-xs text-muted-foreground">
              Selesaikan disposisi turunan terlebih dahulu.
            </p>
          </div>
        ) : null}

        {reopenNodes.map((node) => (
          <Button
            key={node.id}
            type="button"
            variant="ghost"
            className="h-11 w-full justify-start"
            onClick={run(() => openReopen(node))}
          >
            <RotateCcw aria-hidden="true" />
            <span className="truncate">
              Buka kembali disposisi {node.giver_name}
            </span>
          </Button>
        ))}

        {permissions.can_archive ? (
          <Button
            type="button"
            variant="outline"
            className="h-11 w-full text-destructive hover:text-destructive"
            onClick={run(() => setArchiveOpen(true))}
          >
            <Archive aria-hidden="true" />
            Arsipkan surat
          </Button>
        ) : null}

        {permissions.can_print ? (
          <Button asChild variant="outline" className="h-11 w-full">
            <Link
              href={letterPrintHref(detail.id)}
              target="_blank"
              rel="noopener noreferrer"
            >
              <Printer aria-hidden="true" />
              Cetak lembar disposisi
            </Link>
          </Button>
        ) : null}

        {!hasActions ? (
          <p className="text-sm text-muted-foreground">
            Tidak ada tindakan yang tersedia untuk peran Anda saat ini.
          </p>
        ) : null}
      </>
    );
  };

  const primaryAction = permissions.can_create_root
    ? { label: "Disposisikan", run: openRootForm }
    : forwardNodes.length === 1
      ? {
          label: "Teruskan",
          run: () => openForwardForm(forwardNodes[0]),
        }
      : permissions.can_complete
        ? { label: "Tandai selesai", run: () => setCompleteOpen(true) }
        : null;

  return (
    <>
      <div className="mt-6 grid gap-6 pb-24 md:pb-0 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start">
        <div className="min-w-0 space-y-6">
          {children}
          <section className="rounded-lg border border-border bg-card">
            <header className="flex flex-wrap items-center gap-x-2 gap-y-1 border-b border-border px-4 py-3">
              <h2 className="font-heading text-base leading-snug font-semibold">
                Disposisi
              </h2>
              <span className="text-xs text-muted-foreground tnum">
                {flatNodes.length} disposisi
              </span>
            </header>
            <div className="px-3 py-3 sm:px-4">
              {tree.length === 0 ? (
                <EmptyState
                  className="border-0 bg-transparent py-8"
                  icon={<Send className="size-5" aria-hidden="true" />}
                  title="Belum ada disposisi"
                  description="Disposisikan surat ini kepada penerima yang berwenang untuk memulai tindak lanjut."
                />
              ) : (
                <DispositionTree
                  tree={tree}
                  currentUserId={detail.current_user_id}
                  forwardableNodeIds={permissions.forwardable_node_ids}
                  reopenableNodeIds={permissions.reopenable_node_ids}
                  onForward={openForwardForm}
                  onReopen={openReopen}
                />
              )}
            </div>
          </section>

          <DispositionTimeline events={detail.events} />
        </div>

        <aside className="hidden md:block lg:sticky lg:top-6">
          <section className="rounded-lg border border-border bg-card">
            <header className="border-b border-border px-4 py-3">
              <h2 className="font-heading text-lg leading-snug font-semibold">
                Tindakan
              </h2>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {detail.status === "completed" || detail.status === "archived"
                  ? "Surat ini sudah selesai diproses."
                  : "Pilihan yang tersedia sesuai peran Anda."}
              </p>
            </header>
            <div className="space-y-2 px-4 py-4">{actionButtons(false)}</div>
          </section>
        </aside>
      </div>

      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-background px-3 pt-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))] md:hidden print:hidden">
        <div className="mx-auto flex max-w-lg gap-2">
          {primaryAction ? (
            <Button
              type="button"
              className="h-11 flex-1"
              onClick={() => {
                setActionsOpen(false);
                primaryAction.run();
              }}
            >
              {primaryAction.label}
            </Button>
          ) : null}
          <Button
            type="button"
            variant={primaryAction ? "outline" : "default"}
            className={primaryAction ? "h-11" : "h-11 flex-1"}
            onClick={() => setActionsOpen(true)}
          >
            Tindakan
          </Button>
        </div>
      </div>

      <Sheet open={actionsOpen} onOpenChange={setActionsOpen}>
        <SheetContent
          side="bottom"
          className="pb-[calc(1rem+env(safe-area-inset-bottom))]"
        >
          <SheetHeader>
            <SheetTitle className="font-heading text-lg">Tindakan</SheetTitle>
            <SheetDescription>
              Pilih tindakan yang ingin dilakukan pada surat ini.
            </SheetDescription>
          </SheetHeader>
          <div className="space-y-2 overflow-y-auto px-4">
            {actionButtons(true)}
          </div>
          <SheetFooter>
            <Button
              type="button"
              variant="outline"
              className="h-11 w-full"
              onClick={() => setActionsOpen(false)}
            >
              Tutup
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>

      <DispositionFormDialog
        letterId={detail.id}
        letterLabel={letterLabel}
        parent={formParent ?? null}
        instructions={instructions}
        people={people}
        open={formParent !== undefined}
        onOpenChange={(open) => {
          if (!open) setFormParent(undefined);
        }}
      />

      <NoteActionDialog
        open={completeOpen}
        onOpenChange={setCompleteOpen}
        title="Tandai disposisi selesai"
        description={
          detail.subject
            ? `Selesaikan disposisi untuk ${detail.subject}.`
            : "Selesaikan disposisi untuk surat ini."
        }
        label="Catatan penyelesaian"
        placeholder="Tuliskan hasil atau tindak lanjut yang sudah dilakukan."
        confirmLabel="Tandai selesai"
        busyLabel="Menyelesaikan…"
        successMessage="Disposisi ditandai selesai."
        onConfirm={async (note) => {
          if (!permissions.my_recipient_id) {
            return {
              ok: false as const,
              error: "Tidak ada disposisi aktif untuk Anda.",
            };
          }
          return completeDispositionRecipient(
            permissions.my_recipient_id,
            note,
          );
        }}
      />

      <NoteActionDialog
        open={reopenTarget !== null}
        onOpenChange={(open) => {
          if (!open) setReopenTarget(null);
        }}
        title="Buka kembali disposisi"
        description={
          reopenTarget
            ? `Disposisi dari ${reopenTarget.giver_name} akan aktif kembali dan penerimanya dapat melanjutkan tindakan.`
            : ""
        }
        label="Alasan membuka kembali"
        placeholder="Tuliskan alasan disposisi perlu dibuka kembali."
        confirmLabel="Buka kembali"
        busyLabel="Membuka…"
        successMessage="Disposisi dibuka kembali."
        onConfirm={async (note) => {
          if (!reopenTarget) {
            return { ok: false as const, error: "Disposisi tidak ditemukan." };
          }
          return reopenDisposition(reopenTarget.id, note);
        }}
      />

      <AlertDialog open={archiveOpen} onOpenChange={setArchiveOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="font-heading text-lg">
              Arsipkan surat?
            </AlertDialogTitle>
            <AlertDialogDescription>
              Surat {detail.agenda_number} akan dipindahkan ke arsip. Riwayat
              disposisi tetap tersimpan.
            </AlertDialogDescription>
          </AlertDialogHeader>

          {archiveError ? (
            <p role="alert" className="text-sm text-destructive">
              {archiveError}
            </p>
          ) : null}

          <AlertDialogFooter>
            <AlertDialogCancel
              className="h-11 md:h-9"
              disabled={busy === "archive"}
            >
              Batal
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              className="h-11 md:h-9"
              disabled={busy === "archive"}
              onClick={(event) => {
                event.preventDefault();
                void handleArchive();
              }}
            >
              {busy === "archive" ? (
                <Loader2 className="animate-spin" aria-hidden="true" />
              ) : (
                <Archive aria-hidden="true" />
              )}
              {busy === "archive" ? "Mengarsipkan…" : "Arsipkan"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
