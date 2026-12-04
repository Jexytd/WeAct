"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  FileText,
  Link2,
  Loader2,
  Search,
  Unlink,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { DocumentIcon } from "@/components/weact/documents/document-icon";
import {
  linkTaskDocument,
  searchAccessibleDocuments,
  unlinkTaskDocument,
} from "@/app/(_authenticated)/documents/actions";
import { formatRelative } from "@/lib/format";
import type { LinkedDocumentItem } from "@/lib/documents.server";
import type { DocumentSearchItem } from "@/lib/documents";
import { cn } from "@/lib/utils";

function LinkButton({
  document,
  onUnlink,
  disabled,
}: {
  document: LinkedDocumentItem;
  onUnlink: (id: string) => void;
  disabled: boolean;
}) {
  return (
    <li className="group/link flex items-start gap-2 px-4 py-2.5">
      <DocumentIcon
        mimeType={document.mime_type}
        className="mt-0.5 size-4 shrink-0"
      />
      <Link
        href={`/documents/${document.folder_id}?doc=${document.id}`}
        className="min-w-0 flex-1"
      >
        <span className="block truncate text-sm font-medium text-foreground hover:text-primary">
          {document.title}
        </span>
        <span className="mt-0.5 block truncate text-xs text-muted-foreground">
          {document.folder_name}
          {document.version_number ? ` · v${document.version_number}` : ""} ·{" "}
          <span suppressHydrationWarning>
            {formatRelative(document.updated_at)}
          </span>
        </span>
      </Link>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        className="size-7 shrink-0 text-muted-foreground opacity-100 [@media(hover:hover)]:opacity-0 group-hover/link:opacity-100 group-focus-within/link:opacity-100"
        aria-label={`Lepas tautan ${document.title}`}
        title="Lepas tautan"
        disabled={disabled}
        onClick={() => onUnlink(document.id)}
      >
        <Unlink className="size-4" aria-hidden="true" />
      </Button>
    </li>
  );
}

export function TaskDocuments({
  taskId,
  initialDocuments,
  canManage,
}: {
  taskId: string;
  initialDocuments: LinkedDocumentItem[];
  canManage: boolean;
}) {
  const [documents, setDocuments] =
    useState<LinkedDocumentItem[]>(initialDocuments);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<DocumentSearchItem[]>([]);
  const [searching, setSearching] = useState(true);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    if (!pickerOpen) return;

    let cancelled = false;

    const timer = setTimeout(() => {
      setSearching(true);
      setSearchError(null);

      searchAccessibleDocuments(query)
        .then((items) => {
          if (!cancelled) setResults(items);
        })
        .catch(() => {
          if (!cancelled) {
            setSearchError("Dokumen belum dapat dimuat. Coba lagi.");
            setResults([]);
          }
        })
        .finally(() => {
          if (!cancelled) setSearching(false);
        });
    }, 250);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [pickerOpen, query]);

  const linkedIds = new Set(documents.map((item) => item.id));

  async function link(document: DocumentSearchItem) {
    if (busyId) return;

    setBusyId(document.id);
    const result = await linkTaskDocument(taskId, document.id);
    setBusyId(null);

    if (!result.ok) {
      toast.error(result.error);
      return;
    }

    const linked: LinkedDocumentItem = {
      id: document.id,
      title: document.title,
      folder_id: document.folder_id,
      folder_name: document.folder_name,
      version_number: document.version_number,
      mime_type: document.mime_type,
      updated_at: document.updated_at,
    };

    setDocuments((current) => [linked, ...current]);
    setPickerOpen(false);
    setQuery("");
    toast.success("Dokumen ditautkan ke tugas");
  }

  async function unlink(documentId: string) {
    if (busyId) return;

    setBusyId(documentId);
    const result = await unlinkTaskDocument(taskId, documentId);
    setBusyId(null);

    if (!result.ok) {
      toast.error(result.error);
      return;
    }

    setDocuments((current) =>
      current.filter((item) => item.id !== documentId),
    );
    toast.success("Tautan dokumen dilepas");
  }

  return (
    <>
      <section className="rounded-lg border border-border bg-card">
        <header className="flex items-center justify-between gap-2 border-b border-border px-4 py-3">
          <h2 className="font-heading text-base font-semibold">
            Dokumen terkait
          </h2>
          {canManage ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 px-2 text-xs"
              onClick={() => {
                setQuery("");
                setPickerOpen(true);
              }}
            >
              <Link2 className="size-4" aria-hidden="true" />
              Tautkan
            </Button>
          ) : null}
        </header>

        {documents.length === 0 ? (
          <div className="px-4 py-5 text-center">
            <FileText
              className="mx-auto size-5 text-muted-foreground"
              aria-hidden="true"
            />
            <p className="mt-2 text-sm text-muted-foreground">
              Belum ada dokumen yang tertaut.
            </p>
            {canManage ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="mt-3 h-8"
                onClick={() => {
                  setQuery("");
                  setPickerOpen(true);
                }}
              >
                <Link2 className="size-4" aria-hidden="true" />
                Tautkan dokumen
              </Button>
            ) : null}
          </div>
        ) : (
          <ul className="divide-y divide-border/70">
            {documents.map((document) => (
              <LinkButton
                key={document.id}
                document={document}
                disabled={busyId === document.id}
                onUnlink={(id) => void unlink(id)}
              />
            ))}
          </ul>
        )}
      </section>

      <Dialog open={pickerOpen} onOpenChange={setPickerOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Tautkan dokumen</DialogTitle>
            <DialogDescription>
              Pilih dokumen yang dapat Anda akses untuk ditautkan ke tugas ini.
            </DialogDescription>
          </DialogHeader>

          <div className="relative">
            <Search
              className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setSearching(true);
              }}
              placeholder="Cari dokumen"
              aria-label="Cari dokumen"
              className="h-9 pl-8"
              autoFocus
            />
            {query ? (
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                className="absolute top-1/2 right-1 size-7 -translate-y-1/2 text-muted-foreground"
                aria-label="Hapus kata kunci"
                onClick={() => {
                  setQuery("");
                  setSearching(true);
                }}
              >
                <X className="size-4" aria-hidden="true" />
              </Button>
            ) : null}
          </div>

          <ScrollArea className="max-h-[45vh]">
            {searching ? (
              <div className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground">
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                Mencari dokumen…
              </div>
            ) : searchError ? (
              <p className="py-8 text-center text-sm text-muted-foreground">
                {searchError}
              </p>
            ) : results.length === 0 ? (
              <p className="py-8 text-center text-sm text-muted-foreground">
                {query.trim()
                  ? `Tidak ada dokumen yang cocok dengan '${query.trim()}'`
                  : "Belum ada dokumen yang dapat ditautkan."}
              </p>
            ) : (
              <ul className="divide-y divide-border/70">
                {results.map((document) => {
                  const alreadyLinked = linkedIds.has(document.id);

                  return (
                    <li key={document.id}>
                      <button
                        type="button"
                        disabled={alreadyLinked || busyId !== null}
                        onClick={() => void link(document)}
                        className={cn(
                          "flex w-full items-start gap-2.5 px-1 py-2.5 text-left transition-colors",
                          alreadyLinked
                            ? "cursor-default opacity-60"
                            : "hover:bg-muted/60",
                        )}
                      >
                        <DocumentIcon
                          mimeType={document.mime_type}
                          className="mt-0.5 size-4 shrink-0"
                        />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium text-foreground">
                            {document.title}
                          </span>
                          <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                            {document.folder_name}
                            {document.version_number
                              ? ` · v${document.version_number}`
                              : ""}
                          </span>
                        </span>
                        {alreadyLinked ? (
                          <span className="shrink-0 text-xs text-muted-foreground">
                            Tertaut
                          </span>
                        ) : busyId === document.id ? (
                          <Loader2
                            className="mt-0.5 size-4 shrink-0 animate-spin text-muted-foreground"
                            aria-hidden="true"
                          />
                        ) : null}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </ScrollArea>
        </DialogContent>
      </Dialog>
    </>
  );
}
