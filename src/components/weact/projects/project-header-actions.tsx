"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArchiveRestore,
  Archive,
  ClipboardCheck,
  Pencil,
} from "lucide-react";
import { toast } from "sonner";
import type { ProjectDetailData } from "@/lib/projects";
import { setProjectArchived } from "@/app/(_authenticated)/projects/actions";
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
import { ProjectFormDialog } from "@/components/weact/projects/project-form-dialog";

export function ProjectHeaderActions({
  project,
}: {
  project: ProjectDetailData;
}) {
  const router = useRouter();
  const [editOpen, setEditOpen] = useState(false);
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const archived = project.archived_at !== null;

  const approvalButton = (
    <Button asChild variant="outline" className="h-11 md:h-9">
      <Link href={`/approvals/new?projectId=${project.id}`}>
        <ClipboardCheck aria-hidden="true" />
        Ajukan persetujuan
      </Link>
    </Button>
  );

  if (!project.can_manage) return approvalButton;

  async function toggleArchive() {
    setBusy(true);
    setError(null);

    const result = await setProjectArchived(project.id, !archived);
    setBusy(false);

    if (!result.ok) {
      setError(result.error);
      return;
    }

    toast.success(archived ? "Proyek dibuka dari arsip." : "Proyek diarsipkan.");
    setArchiveOpen(false);
    router.refresh();
  }

  return (
    <>
      {approvalButton}
      <Button
        type="button"
        variant="outline"
        className="h-11 md:h-9"
        onClick={() => setArchiveOpen(true)}
      >
        {archived ? (
          <ArchiveRestore aria-hidden="true" />
        ) : (
          <Archive aria-hidden="true" />
        )}
        {archived ? "Buka arsip" : "Arsipkan"}
      </Button>
      <Button
        type="button"
        className="h-11 md:h-9"
        onClick={() => setEditOpen(true)}
      >
        <Pencil aria-hidden="true" />
        Ubah proyek
      </Button>

      <ProjectFormDialog
        open={editOpen}
        onOpenChange={setEditOpen}
        project={{
          id: project.id,
          name: project.name,
          code: project.code,
          description: project.description ?? "",
          unit_id: project.unit_id,
          lead_id: project.lead_id,
          status: project.status,
          start_date: project.start_date,
          due_date: project.due_date,
          member_ids: [],
        }}
        units={project.units}
        people={project.people}
        defaultUnitId={project.unit_id}
        currentUserId={project.current_user_id}
      />

      <AlertDialog
        open={archiveOpen}
        onOpenChange={(next) => {
          if (busy) return;
          if (!next) setError(null);
          setArchiveOpen(next);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="font-heading text-lg">
              {archived
                ? `Buka “${project.name}” dari arsip?`
                : `Arsipkan “${project.name}”?`}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {archived
                ? "Proyek akan kembali muncul di daftar proyek aktif."
                : "Proyek disembunyikan dari daftar aktif. Tugas, milestone, dan anggotanya tetap tersimpan dan dapat dibuka kembali kapan saja."}
            </AlertDialogDescription>
          </AlertDialogHeader>

          {error ? (
            <p
              role="alert"
              className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive"
            >
              {error}
            </p>
          ) : null}

          <AlertDialogFooter>
            <AlertDialogCancel className="h-11 md:h-9" disabled={busy}>
              Batal
            </AlertDialogCancel>
            <AlertDialogAction
              className="h-11 md:h-9"
              disabled={busy}
              onClick={(event) => {
                event.preventDefault();
                void toggleArchive();
              }}
            >
              {busy
                ? "Menyimpan…"
                : archived
                  ? "Buka dari arsip"
                  : "Arsipkan proyek"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
