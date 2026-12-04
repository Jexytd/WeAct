"use client";

import { useState } from "react";
import { FolderPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/weact/empty-state";
import { FolderCreateDialog } from "@/components/weact/documents/folder-create-dialog";
import type { DocumentFolder, DocumentUnit } from "@/lib/documents";

export function DocumentsEmpty({
  units,
  folders,
  canCreate,
}: {
  units: DocumentUnit[];
  folders: DocumentFolder[];
  canCreate: boolean;
}) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <EmptyState
        icon={<FolderPlus className="size-8" aria-hidden="true" />}
        title="Belum ada folder dokumen"
        description="Buat folder pertama untuk mulai menyimpan dokumen unit."
        action={
          canCreate ? (
            <Button type="button" onClick={() => setOpen(true)}>
              <FolderPlus className="size-4" aria-hidden="true" />
              Buat folder
            </Button>
          ) : null
        }
      />

      {canCreate ? (
        <FolderCreateDialog
          open={open}
          onOpenChange={setOpen}
          units={units}
          folders={folders}
          defaultUnitId={units[0]?.id ?? null}
          defaultParentId={null}
        />
      ) : null}
    </>
  );
}
