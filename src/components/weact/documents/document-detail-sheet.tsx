"use client";

import { Fragment, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Check,
  ClipboardCheck,
  Download,
  ExternalLink,
  History,
  Maximize2,
  Pencil,
  Upload,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/components/ui/tabs";
import { DocumentIcon } from "@/components/weact/documents/document-icon";
import { NewVersionDialog } from "@/components/weact/documents/new-version-dialog";
import { ChangeHistory } from "@/components/weact/audit/change-history";
import {
  getDownloadUrl,
  loadDocumentDetail,
  makeVersionCurrent,
  renameDocument,
} from "@/app/(_authenticated)/documents/actions";
import { formatLongDate, formatRelative } from "@/lib/format";
import {
  canManageDocument,
  documentKind,
  type DocumentDetail,
  type DocumentVersionItem,
} from "@/lib/documents";
import { STATUS_LABELS, type AppRole, type TaskStatus } from "@/lib/roles";
import { formatFileSize } from "@/lib/task-comment-text";

type DetailState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; detail: DocumentDetail };

export function DocumentDetailSheet({
  open,
  onOpenChange,
  documentId,
  folderId,
  profileId,
  role,
  onChanged,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  documentId: string | null;
  folderId: string;
  profileId: string;
  role: AppRole;
  onChanged: () => void;
}) {
  const [state, setState] = useState<DetailState>({ status: "idle" });
  const [tab, setTab] = useState("versions");
  const [historyVersionId, setHistoryVersionId] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [titleDraft, setTitleDraft] = useState("");
  const [savingTitle, setSavingTitle] = useState(false);
  const [titleError, setTitleError] = useState<string | null>(null);
  const [downloading, setDownloading] = useState<string | null>(null);
  const [makingCurrent, setMakingCurrent] = useState<string | null>(null);
  const [newVersionOpen, setNewVersionOpen] = useState(false);
  const [fullscreenOpen, setFullscreenOpen] = useState(false);

  const load = useCallback(async () => {
    if (!documentId) return;

    const result = await loadDocumentDetail(documentId);

    if (result.ok) {
      setState({ status: "ready", detail: result.detail });
      setTitleDraft(result.detail.item.title);
      setTab("versions");
      setEditing(false);
      setTitleError(null);
    } else {
      setState({ status: "error", message: result.error });
    }
  }, [documentId]);

  useEffect(() => {
    if (!open || !documentId) return;
    const timer = setTimeout(() => void load(), 0);
    return () => clearTimeout(timer);
  }, [open, documentId, load]);

  const detail = state.status === "ready" ? state.detail : null;
  const item = detail?.item ?? null;
  const canManage = item
    ? canManageDocument(role, profileId, item.created_by)
    : false;
  const kind = item ? documentKind(item.mime_type) : null;
  const previewable = kind === "pdf" || kind === "image";

  async function saveTitle() {
    if (!item || savingTitle) return;

    setSavingTitle(true);
    setTitleError(null);

    const result = await renameDocument(item.id, titleDraft);

    if (!result.ok) {
      setTitleError(result.error);
      setSavingTitle(false);
      return;
    }

    setSavingTitle(false);
    setEditing(false);
    toast.success("Judul dokumen disimpan");
    await load();
    onChanged();
  }

  async function download(versionId: string | null) {
    if (!item || downloading) return;

    const key = versionId ?? "current";
    setDownloading(key);

    const result = await getDownloadUrl(item.id, versionId);
    setDownloading(null);

    if (!result.ok) {
      toast.error(result.error);
      return;
    }

    const anchor = document.createElement("a");
    anchor.href = result.url;
    anchor.rel = "noopener";
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  }

  async function promoteVersion(version: DocumentVersionItem) {
    if (!item || makingCurrent) return;

    setMakingCurrent(version.id);

    const result = await makeVersionCurrent(item.id, version.id);
    setMakingCurrent(null);

    if (!result.ok) {
      toast.error(result.error);
      return;
    }

    toast.success(
      `Versi ${result.version_number} dibuat dari versi ${version.version_number}`,
    );
    await load();
    onChanged();
  }

  return (
    <>
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent
          className="gap-0 p-0"
          style={{ width: 640, maxWidth: "100%" }}
          aria-describedby={undefined}
        >
          {state.status === "loading" || state.status === "idle" ? (
            <DetailSkeleton />
          ) : state.status === "error" ? (
            <div className="flex h-full flex-col items-center justify-center px-6 text-center">
              <p className="text-sm text-muted-foreground">{state.message}</p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="mt-3 h-8"
                onClick={() => void load()}
              >
                Coba lagi
              </Button>
            </div>
          ) : (
            <>
              <SheetHeader className="gap-3 border-b border-border px-4 pt-4 pr-14 pb-4">
                <div className="flex items-start gap-3">
                  <DocumentIcon
                    mimeType={item!.mime_type}
                    className="mt-0.5 size-5 shrink-0"
                  />

                  <div className="min-w-0 flex-1">
                    {editing ? (
                      <div className="space-y-1.5">
                        <Label htmlFor="document-title" className="sr-only">
                          Judul dokumen
                        </Label>
                        <div className="flex items-center gap-1.5">
                          <Input
                            id="document-title"
                            value={titleDraft}
                            maxLength={200}
                            disabled={savingTitle}
                            onChange={(event) =>
                              setTitleDraft(event.target.value)
                            }
                            onKeyDown={(event) => {
                              if (event.key === "Enter") {
                                event.preventDefault();
                                void saveTitle();
                              }
                              if (event.key === "Escape") {
                                setEditing(false);
                                setTitleError(null);
                                setTitleDraft(item!.title);
                              }
                            }}
                            className="h-8 text-sm"
                            autoFocus
                          />
                          <Button
                            type="button"
                            size="icon-sm"
                            className="size-8 shrink-0"
                            disabled={savingTitle}
                            aria-label="Simpan judul"
                            onClick={() => void saveTitle()}
                          >
                            <Check className="size-4" aria-hidden="true" />
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-sm"
                            className="size-8 shrink-0"
                            disabled={savingTitle}
                            aria-label="Batal ubah judul"
                            onClick={() => {
                              setEditing(false);
                              setTitleError(null);
                              setTitleDraft(item!.title);
                            }}
                          >
                            <X className="size-4" aria-hidden="true" />
                          </Button>
                        </div>
                        {titleError ? (
                          <p
                            className="text-xs text-destructive"
                            role="alert"
                          >
                            {titleError}
                          </p>
                        ) : null}
                      </div>
                    ) : (
                      <div className="flex items-start gap-1.5">
                        <SheetTitle className="min-w-0 text-lg leading-snug">
                          {item!.title}
                        </SheetTitle>
                        {canManage ? (
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-sm"
                            className="mt-0.5 size-7 shrink-0 text-muted-foreground"
                            aria-label="Ubah judul dokumen"
                            onClick={() => {
                              setTitleDraft(item!.title);
                              setTitleError(null);
                              setEditing(true);
                            }}
                          >
                            <Pencil className="size-4" aria-hidden="true" />
                          </Button>
                        ) : null}
                      </div>
                    )}

                    <SheetDescription className="mt-1 text-xs">
                      {item!.unit_name} · {item!.folder_name}
                      {item!.version_number
                        ? ` · Versi ${item!.version_number}`
                        : ""}
                    </SheetDescription>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    asChild
                    variant="outline"
                    size="sm"
                    className="h-8"
                  >
                    <Link href={`/approvals/new?documentId=${item!.id}`}>
                      <ClipboardCheck className="size-4" aria-hidden="true" />
                      Ajukan persetujuan
                    </Link>
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-8"
                    disabled={downloading !== null}
                    onClick={() => void download(null)}
                  >
                    <Download className="size-4" aria-hidden="true" />
                    {downloading === "current" ? "Menyiapkan…" : "Unduh"}
                  </Button>
                  {detail!.capabilities.canUpload ? (
                    <Button
                      type="button"
                      size="sm"
                      className="h-8"
                      onClick={() => setNewVersionOpen(true)}
                    >
                      <Upload className="size-4" aria-hidden="true" />
                      Unggah versi baru
                    </Button>
                  ) : null}
                </div>
              </SheetHeader>

              <div className="flex-1 overflow-y-auto">
                <section className="border-b border-border px-4 py-4">
                  {item!.version_id && previewable && detail!.preview_url ? (
                    <>
                      <div className="flex justify-end pb-2">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-7"
                          onClick={() => setFullscreenOpen(true)}
                        >
                          <Maximize2
                            className="size-4"
                            aria-hidden="true"
                          />
                          Layar penuh
                        </Button>
                      </div>
                      {kind === "image" ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={detail!.preview_url}
                          alt={`Pratinjau ${item!.title}`}
                          className="h-[280px] w-full rounded-md border border-border bg-muted object-contain sm:h-[420px]"
                        />
                      ) : (
                        <object
                          data={detail!.preview_url}
                          type="application/pdf"
                          aria-label={`Pratinjau ${item!.title}`}
                          className="h-[280px] w-full rounded-md border border-border bg-muted sm:h-[420px]"
                        >
                          <p className="p-4 text-sm text-muted-foreground">
                            Pratinjau tidak tersedia untuk berkas ini.
                          </p>
                        </object>
                      )}
                    </>
                  ) : (
                    <div className="flex h-[220px] flex-col items-center justify-center rounded-md border border-dashed border-border bg-muted/40 px-6 text-center sm:h-[280px]">
                      <DocumentIcon
                        mimeType={item!.mime_type}
                        className="size-5"
                      />
                      <p className="mt-2 text-sm text-muted-foreground">
                        Pratinjau tidak tersedia untuk berkas ini.
                      </p>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="mt-3 h-8"
                        disabled={downloading !== null}
                        onClick={() => void download(null)}
                      >
                        <Download className="size-4" aria-hidden="true" />
                        Unduh berkas
                      </Button>
                    </div>
                  )}
                </section>

                <section className="border-b border-border px-4 py-4">
                  <dl className="grid grid-cols-1 gap-x-6 gap-y-2.5 text-sm sm:grid-cols-2">
                    <Fact label="Folder">{item!.folder_name}</Fact>
                    <Fact label="Pembuat">
                      {item!.creator_name ?? "Pengguna tidak dikenal"}
                    </Fact>
                    <Fact label="Dibuat">
                      {formatLongDate(item!.created_at)}
                    </Fact>
                    <Fact label="Ukuran">
                      {item!.size === null
                        ? "—"
                        : formatFileSize(item!.size)}
                    </Fact>
                  </dl>
                  <div className="mt-3">
                    <p className="text-xs text-muted-foreground">Deskripsi</p>
                    <p className="mt-1 text-sm leading-relaxed whitespace-pre-line text-foreground">
                      {item!.description?.trim()
                        ? item!.description
                        : "Belum ada deskripsi."}
                    </p>
                  </div>
                </section>

                <Tabs value={tab} onValueChange={setTab} className="gap-0">
                  <div className="border-b border-border px-4 pt-3">
                    <TabsList variant="line" className="h-auto gap-4 p-0">
                      <TabsTrigger
                        value="versions"
                        className="flex-none px-0 pb-2.5 text-[13px]"
                      >
                        Riwayat versi ({detail!.versions.length})
                      </TabsTrigger>
                      <TabsTrigger
                        value="tasks"
                        className="flex-none px-0 pb-2.5 text-[13px]"
                      >
                        Tugas terkait ({detail!.tasks.length})
                      </TabsTrigger>
                    </TabsList>
                  </div>

                  <TabsContent value="versions" className="px-4 py-2">
                    <ul className="divide-y divide-border/70">
                      {detail!.versions.map((version) => {
                        const isCurrent =
                          version.id === item!.version_id;

                        return (
                          <Fragment key={version.id}>
                            <li className="flex items-start gap-3 py-3">
                            <div className="min-w-0 flex-1">
                              <p className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-sm">
                                <span className="font-semibold text-foreground">
                                  v{version.version_number}
                                </span>
                                <span className="text-muted-foreground">
                                  · {version.uploader_name ?? "Pengguna"}
                                </span>
                                <span
                                  className="text-muted-foreground"
                                  title={version.created_at}
                                  suppressHydrationWarning
                                >
                                  · {formatRelative(version.created_at)}
                                </span>
                                <span className="text-muted-foreground tnum">
                                  · {formatFileSize(version.size)}
                                </span>
                                {isCurrent ? (
                                  <Badge
                                    variant="secondary"
                                    className="ml-1 h-5"
                                  >
                                    Terkini
                                  </Badge>
                                ) : null}
                              </p>
                              {version.note ? (
                                <p className="mt-1 text-xs text-muted-foreground">
                                  {version.note}
                                </p>
                              ) : null}
                              {!isCurrent && detail!.capabilities.canManage ? (
                                <Button
                                  type="button"
                                  variant="link"
                                  size="sm"
                                  className="mt-1 h-auto px-0 text-xs"
                                  disabled={makingCurrent !== null}
                                  onClick={() => void promoteVersion(version)}
                                >
                                  {makingCurrent === version.id
                                    ? "Membuat versi…"
                                    : "Jadikan versi terkini"}
                                </Button>
                              ) : null}
                            </div>
                            <Button
                              asChild
                              variant="ghost"
                              size="icon-sm"
                              className="size-8 shrink-0 text-muted-foreground"
                            >
                              <Link
                                href={`/approvals/new?documentId=${item!.id}&versionId=${version.id}`}
                                aria-label={`Ajukan persetujuan untuk versi ${version.version_number}`}
                                title={`Ajukan persetujuan versi ${version.version_number}`}
                              >
                                <ClipboardCheck
                                  className="size-4"
                                  aria-hidden="true"
                                />
                              </Link>
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-sm"
                              className="size-8 shrink-0 text-muted-foreground"
                              aria-label={`Riwayat perubahan versi ${version.version_number}`}
                              aria-expanded={historyVersionId === version.id}
                              onClick={() =>
                                setHistoryVersionId((current) =>
                                  current === version.id ? null : version.id,
                                )
                              }
                            >
                              <History
                                className="size-4"
                                aria-hidden="true"
                              />
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-sm"
                              className="size-8 shrink-0 text-muted-foreground"
                              disabled={downloading !== null}
                              aria-label={`Unduh versi ${version.version_number}`}
                              onClick={() => void download(version.id)}
                            >
                              <Download
                                className="size-4"
                                aria-hidden="true"
                              />
                            </Button>
                            </li>
                            {historyVersionId === version.id ? (
                              <li className="pb-3">
                                <ChangeHistory
                                  entityType="document_version"
                                  entityId={version.id}
                                  title={`Riwayat versi ${version.version_number}`}
                                />
                              </li>
                            ) : null}
                          </Fragment>
                        );
                      })}
                    </ul>
                  </TabsContent>

                  <TabsContent value="tasks" className="px-4 py-2">
                    {detail!.tasks.length === 0 ? (
                      <p className="py-6 text-center text-sm text-muted-foreground">
                        Belum ada tugas yang tertaut.
                      </p>
                    ) : (
                      <ul className="divide-y divide-border/70">
                        {detail!.tasks.map((task) => (
                          <li key={task.id}>
                            <Link
                              href={`/tugas/${task.id}`}
                              onClick={() => onOpenChange(false)}
                              className="flex items-center justify-between gap-3 py-2.5 text-sm hover:text-primary"
                            >
                              <span className="min-w-0">
                                <span className="block truncate font-medium">
                                  {task.title}
                                </span>
                                <span className="block text-xs text-muted-foreground">
                                  {STATUS_LABELS[
                                    task.status as TaskStatus
                                  ] ?? task.status}
                                </span>
                              </span>
                              <ExternalLink
                                className="size-4 shrink-0 text-muted-foreground"
                                aria-hidden="true"
                              />
                            </Link>
                          </li>
                        ))}
                      </ul>
                    )}
                  </TabsContent>
                </Tabs>
              </div>

              {newVersionOpen ? (
                <NewVersionDialog
                  open
                  onOpenChange={setNewVersionOpen}
                  documentId={item!.id}
                  documentTitle={item!.title}
                  folderId={folderId}
                  onUploaded={() => {
                    void load();
                    onChanged();
                  }}
                />
              ) : null}

              {detail!.preview_url ? (
                <Dialog
                  open={fullscreenOpen}
                  onOpenChange={setFullscreenOpen}
                >
                  <DialogContent className="max-w-[calc(100%-2rem)] p-3 sm:max-w-5xl">
                    <DialogTitle className="sr-only">
                      Pratinjau {item!.title}
                    </DialogTitle>
                    <DialogDescription className="sr-only">
                      Pratinjau layar penuh berkas dokumen.
                    </DialogDescription>
                    {kind === "image" ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={detail!.preview_url}
                        alt={`Pratinjau ${item!.title}`}
                        className="mx-auto max-h-[85vh] w-auto rounded-md object-contain"
                      />
                    ) : (
                      <iframe
                        src={detail!.preview_url}
                        title={`Pratinjau ${item!.title}`}
                        className="h-[85vh] w-full rounded-md border border-border"
                      />
                    )}
                  </DialogContent>
                </Dialog>
              ) : null}
            </>
          )}
        </SheetContent>
      </Sheet>
    </>
  );
}

function Fact({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 truncate text-sm text-foreground">{children}</dd>
    </div>
  );
}

function DetailSkeleton() {
  return (
    <div className="flex h-full flex-col">
      <div className="space-y-3 border-b border-border px-4 py-4">
        <div className="h-5 w-2/3 animate-pulse rounded bg-muted" />
        <div className="h-3 w-1/3 animate-pulse rounded bg-muted" />
        <div className="flex gap-2">
          <div className="h-8 w-20 animate-pulse rounded bg-muted" />
          <div className="h-8 w-32 animate-pulse rounded bg-muted" />
        </div>
      </div>
      <div className="space-y-4 px-4 py-4">
        <div className="h-[280px] w-full animate-pulse rounded-md bg-muted sm:h-[420px]" />
        <div className="grid grid-cols-2 gap-4">
          <div className="h-10 animate-pulse rounded bg-muted" />
          <div className="h-10 animate-pulse rounded bg-muted" />
          <div className="h-10 animate-pulse rounded bg-muted" />
          <div className="h-10 animate-pulse rounded bg-muted" />
        </div>
      </div>
    </div>
  );
}
