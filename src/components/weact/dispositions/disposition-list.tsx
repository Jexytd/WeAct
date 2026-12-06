"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  CalendarClock,
  FileText,
  Inbox,
  Plus,
  Search,
  Send,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { formatShortDate } from "@/lib/format";
import {
  CLASSIFICATION_LABELS,
  DISPOSITION_TABS,
  DISPOSITION_TAB_LABELS,
  LETTER_CLASSIFICATIONS,
  LETTER_STATUSES,
  LETTER_STATUS_LABELS,
  dispositionDueLabel,
  dispositionDueTone,
  DUE_TONE_CLASSES,
  type DispositionListFilters,
  type DispositionTab,
  type DispositionsPageData,
  type IncomingLetterStatus,
  type LetterClassification,
  type LetterListItem,
} from "@/lib/dispositions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/components/ui/tabs";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/weact/empty-state";
import { ClassificationBadge } from "@/components/weact/dispositions/classification-badge";
import { LetterStatusBadge } from "@/components/weact/dispositions/disposition-status-badge";

type DateFilter = "all" | "7" | "30" | "90";

const DATE_OPTIONS: { value: DateFilter; label: string }[] = [
  { value: "all", label: "Semua tanggal" },
  { value: "7", label: "7 hari terakhir" },
  { value: "30", label: "30 hari terakhir" },
  { value: "90", label: "90 hari terakhir" },
];

function dateCutoff(filter: DateFilter) {
  if (filter === "all") return null;
  const days = Number(filter);
  if (!Number.isFinite(days)) return null;
  const cutoff = new Date();
  cutoff.setHours(0, 0, 0, 0);
  cutoff.setDate(cutoff.getDate() - days);
  return cutoff;
}

function matchesFilters(row: LetterListItem, filters: {
  query: string;
  status: IncomingLetterStatus | "all";
  classification: LetterClassification | "all";
  date: DateFilter;
  showDone: boolean;
  overdue: boolean;
}) {
  if (filters.status !== "all" && row.status !== filters.status) return false;

  if (
    filters.classification !== "all" &&
    row.classification !== filters.classification
  ) {
    return false;
  }

  if (!filters.showDone && row.done_for_me) return false;

  if (
    filters.overdue &&
    (row.done_for_me ||
      !row.due_date ||
      dispositionDueTone(row.due_date, "active") !== "overdue")
  ) {
    return false;
  }

  const cutoff = dateCutoff(filters.date);
  if (cutoff) {
    const received = new Date(`${row.received_date}T00:00:00`);
    if (Number.isNaN(received.getTime()) || received < cutoff) return false;
  }

  const needle = filters.query.trim().toLowerCase();
  if (needle) {
    const haystack = [
      row.agenda_number,
      row.subject ?? "",
      row.sender,
      row.unit_name ?? "",
      row.addressee_name ?? "",
      ...row.instructions,
    ]
      .join(" ")
      .toLowerCase();

    if (!haystack.includes(needle)) return false;
  }

  return true;
}

function InstructionChips({ names }: { names: string[] }) {
  if (names.length === 0) {
    return <span className="text-xs text-muted-foreground">-</span>;
  }

  const shown = names.slice(0, 2);
  const extra = names.length - shown.length;

  return (
    <div className="flex flex-wrap items-center gap-1">
      {shown.map((name) => (
        <Badge key={name} variant="secondary" className="max-w-full">
          <span className="truncate">{name}</span>
        </Badge>
      ))}
      {extra > 0 ? (
        <Badge variant="outline" aria-label={`${extra} instruksi lainnya`}>
          +{extra}
        </Badge>
      ) : null}
    </div>
  );
}

function DueLabel({ row }: { row: LetterListItem }) {
  if (!row.due_date) {
    return <span className="text-xs text-muted-foreground">-</span>;
  }

  const tone = dispositionDueTone(
    row.due_date,
    row.done_for_me ? "done" : "active",
  );

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 text-xs whitespace-nowrap",
        DUE_TONE_CLASSES[tone],
      )}
    >
      <CalendarClock className="size-3.5" aria-hidden="true" />
      {dispositionDueLabel(row.due_date)}
    </span>
  );
}

function UnreadDot({ unread }: { unread: boolean }) {
  if (!unread) {
    return <span className="size-2" aria-hidden="true" />;
  }

  return (
    <span
      className="size-2 rounded-full bg-primary"
      aria-label="Belum dibaca"
    />
  );
}

function SubjectLine({ row }: { row: LetterListItem }) {
  return (
    <span className="min-w-0">
      <Link
        href={`/dispositions/letters/${row.id}`}
        className="text-sm font-medium break-words text-foreground underline-offset-4 hover:underline"
      >
        {row.subject ?? (
          <span className="text-muted-foreground">Subjek disembunyikan</span>
        )}
      </Link>
      <span className="mt-0.5 block truncate text-xs text-muted-foreground">
        {row.agenda_number} · {formatShortDate(row.received_date)}
      </span>
    </span>
  );
}

function LetterRow({ row }: { row: LetterListItem }) {
  return (
    <li className={cn("px-4 py-3 hover:bg-muted/30", row.unread && "bg-primary/[0.035]")}>
      <div className="lg:hidden">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className="font-mono text-[11px] text-muted-foreground">
                {row.agenda_number}
              </span>
              {row.unread ? (
                <span className="inline-flex items-center gap-1 rounded bg-primary/10 px-1.5 py-0.5 text-[10px] font-medium text-primary">
                  <span
                    className="size-1.5 rounded-full bg-primary"
                    aria-hidden="true"
                  />
                  Belum dibaca
                </span>
              ) : null}
            </div>
            <Link
              href={`/dispositions/letters/${row.id}`}
              className="mt-0.5 inline-flex min-h-11 items-center text-sm font-medium break-words text-foreground underline-offset-4 hover:underline md:min-h-0"
            >
              {row.subject ?? (
                <span className="text-muted-foreground">
                  Subjek disembunyikan
                </span>
              )}
            </Link>
            <p className="text-xs text-muted-foreground">
              {row.sender}
              {row.unit_name ? ` · ${row.unit_name}` : ""}
            </p>
          </div>
          <ClassificationBadge classification={row.classification} />
        </div>

        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <InstructionChips names={row.instructions} />
          <DueLabel row={row} />
        </div>

        <div className="mt-2 flex flex-wrap items-center gap-2">
          <LetterStatusBadge status={row.status} />
          <span className="text-xs text-muted-foreground">
            Diterima {formatShortDate(row.received_date)}
          </span>
        </div>
      </div>

      <div className="hidden grid-cols-[0.5rem_7rem_minmax(0,1.9fr)_minmax(0,1fr)_minmax(0,1.2fr)_6.5rem_6.5rem_7.5rem] items-center gap-4 lg:grid">
        <UnreadDot unread={row.unread} />

        <span className="truncate font-mono text-xs text-muted-foreground">
          {row.agenda_number}
        </span>

        <SubjectLine row={row} />

        <span className="truncate text-sm text-muted-foreground">
          {row.sender}
        </span>

        <InstructionChips names={row.instructions} />

        <DueLabel row={row} />

        <ClassificationBadge classification={row.classification} />

        <LetterStatusBadge status={row.status} />
      </div>
    </li>
  );
}

function EmptyForTab({
  tab,
  filtersActive,
  canRegister,
  onReset,
}: {
  tab: DispositionTab;
  filtersActive: boolean;
  canRegister: boolean;
  onReset: () => void;
}) {
  if (filtersActive) {
    return (
      <EmptyState
        className="rounded-none border-0 bg-transparent py-12"
        icon={<Search className="size-5" aria-hidden="true" />}
        title="Tidak ada hasil"
        description="Tidak ada surat yang cocok dengan filter saat ini."
        action={
          <Button type="button" variant="outline" onClick={onReset}>
            Hapus filter
          </Button>
        }
      />
    );
  }

  if (tab === "inbox") {
    return (
      <EmptyState
        className="rounded-none border-0 bg-transparent py-12"
        icon={<Inbox className="size-5" aria-hidden="true" />}
        title="Tidak ada disposisi masuk"
        description="Disposisi yang ditujukan kepada Anda akan muncul di sini."
      />
    );
  }

  if (tab === "sent") {
    return (
      <EmptyState
        className="rounded-none border-0 bg-transparent py-12"
        icon={<Send className="size-5" aria-hidden="true" />}
        title="Belum ada disposisi terkirim"
        description="Disposisi yang Anda berikan kepada orang lain akan tercatat di sini."
      />
    );
  }

  return (
    <EmptyState
      className="rounded-none border-0 bg-transparent py-12"
      icon={<FileText className="size-5" aria-hidden="true" />}
      title="Belum ada surat masuk"
      description="Surat yang tercatat untuk unit Anda akan muncul di sini."
      action={
        canRegister ? (
          <Button asChild className="h-11 md:h-9">
            <Link href="/dispositions/letters/new">
              <Plus aria-hidden="true" />
              Catat surat masuk
            </Link>
          </Button>
        ) : undefined
      }
    />
  );
}

export function DispositionList({
  data,
  initialTab,
  initialFilters,
}: {
  data: DispositionsPageData;
  initialTab: DispositionTab;
  initialFilters: DispositionListFilters;
}) {
  const [tab, setTab] = useState<DispositionTab>(initialTab);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<IncomingLetterStatus | "all">("all");
  const [classification, setClassification] = useState<
    LetterClassification | "all"
  >("all");
  const [date, setDate] = useState<DateFilter>("all");
  const [showDone, setShowDone] = useState(initialFilters.showDone);
  const [overdue, setOverdue] = useState(initialFilters.overdue);

  const filters = { query, status, classification, date, showDone, overdue };
  const filtersActive =
    query.trim().length > 0 ||
    status !== "all" ||
    classification !== "all" ||
    date !== "all" ||
    showDone ||
    overdue;

  function resetFilters() {
    setQuery("");
    setStatus("all");
    setClassification("all");
    setDate("all");
    setShowDone(false);
    setOverdue(false);
  }

  const rowsByTab = useMemo(
    () => ({
      inbox: data.inbox.filter((row) => matchesFilters(row, filters)),
      sent: data.sent.filter((row) => matchesFilters(row, filters)),
      letters: data.letters.filter((row) => matchesFilters(row, filters)),
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data, query, status, classification, date, showDone, overdue],
  );

  const counts = {
    inbox: data.inbox.length,
    sent: data.sent.length,
    letters: data.letters.length,
  };

  const activeRows = rowsByTab[tab];

  return (
    <Tabs
      value={tab}
      onValueChange={(value) => {
        setTab(value as DispositionTab);
      }}
      className="mt-6"
    >
      <div className="overflow-x-auto overflow-y-hidden border-b border-border pb-1.5">
        <TabsList
          variant="line"
          className="h-auto min-w-max gap-2.5 p-0 sm:gap-4"
        >
          {DISPOSITION_TABS.map((entry) => (
            <TabsTrigger
              key={entry}
              value={entry}
              className="flex-none gap-1.5 px-0 pb-2.5 text-xs sm:text-[13px]"
            >
              {DISPOSITION_TAB_LABELS[entry]}
              <span className="tnum text-xs text-muted-foreground">
                {counts[entry]}
              </span>
            </TabsTrigger>
          ))}
        </TabsList>
      </div>

      <div className="mt-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,0.9fr)_minmax(0,0.9fr)_minmax(0,0.8fr)_auto]">
        <div className="relative">
          <Search
            className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Cari agenda, subjek, pengirim, atau instruksi"
            aria-label="Cari surat"
            className="h-11 w-full pl-8 md:h-9"
          />
        </div>

        <Select
          value={status}
          onValueChange={(value) =>
            setStatus(value as IncomingLetterStatus | "all")
          }
        >
          <SelectTrigger
            aria-label="Saring status surat"
            className="h-11 w-full md:h-9"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Semua status</SelectItem>
            {LETTER_STATUSES.map((value) => (
              <SelectItem key={value} value={value}>
                {LETTER_STATUS_LABELS[value]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select
          value={classification}
          onValueChange={(value) =>
            setClassification(value as LetterClassification | "all")
          }
        >
          <SelectTrigger
            aria-label="Saring klasifikasi surat"
            className="h-11 w-full md:h-9"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Semua klasifikasi</SelectItem>
            {LETTER_CLASSIFICATIONS.map((value) => (
              <SelectItem key={value} value={value}>
                {CLASSIFICATION_LABELS[value]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select
          value={date}
          onValueChange={(value) => setDate(value as DateFilter)}
        >
          <SelectTrigger
            aria-label="Saring tanggal diterima"
            className="h-11 w-full md:h-9"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {DATE_OPTIONS.map((option) => (
              <SelectItem key={option.value} value={option.value}>
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Button
          type="button"
          variant="outline"
          className="h-11 md:h-9"
          onClick={resetFilters}
          disabled={!filtersActive}
        >
          Hapus filter
        </Button>
      </div>

      {overdue ? (
        <div className="mt-3 flex flex-wrap items-center gap-2 rounded-md border border-border bg-muted/30 px-3 py-2 text-xs">
          <span className="text-muted-foreground">
            Disaring dari Dashboard Pimpinan: disposisi yang belum selesai dan
            sudah lewat tenggat.
          </span>
          <button
            type="button"
            onClick={() => setOverdue(false)}
            className="ml-auto font-medium text-foreground underline underline-offset-4"
          >
            Hapus saringan
          </button>
        </div>
      ) : null}

      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
        <label className="flex min-h-11 items-center gap-2 text-xs text-muted-foreground md:min-h-0">
          <Switch
            checked={showDone}
            onCheckedChange={setShowDone}
            aria-label="Tampilkan surat yang sudah selesai"
          />
          Tampilkan yang selesai
        </label>

        <p className="text-xs text-muted-foreground tnum">
          Menampilkan {activeRows.length} dari {counts[tab]} surat
        </p>
      </div>

      <section className="mt-3 overflow-hidden rounded-lg border border-border bg-card">
        {DISPOSITION_TABS.map((entry) => (
          <TabsContent key={entry} value={entry} className="mt-0">
            {rowsByTab[entry].length > 0 ? (
              <>
                <div className="hidden grid-cols-[0.5rem_7rem_minmax(0,1.9fr)_minmax(0,1fr)_minmax(0,1.2fr)_6.5rem_6.5rem_7.5rem] gap-4 border-b border-border bg-muted/40 px-4 py-2 text-xs font-medium text-muted-foreground lg:grid">
                  <span>
                    <span className="sr-only">Status baca</span>
                  </span>
                  <span>Agenda</span>
                  <span>Perihal</span>
                  <span>Pengirim</span>
                  <span>Instruksi</span>
                  <span>Batas waktu</span>
                  <span>Klasifikasi</span>
                  <span>Status</span>
                </div>
                <ul className="divide-y divide-border/70">
                  {rowsByTab[entry].map((row) => (
                    <LetterRow key={row.id} row={row} />
                  ))}
                </ul>
              </>
            ) : (
              <EmptyForTab
                tab={entry}
                filtersActive={filtersActive}
                canRegister={data.canRegister}
                onReset={resetFilters}
              />
            )}
          </TabsContent>
        ))}
      </section>
    </Tabs>
  );
}
