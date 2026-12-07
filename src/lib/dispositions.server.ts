import "server-only";

import { requireProfile } from "@/lib/auth";
import type { Database } from "@/lib/database.types";
import { createClient } from "@/lib/supabase/server";
import {
  SIGNED_URL_TTL,
  LETTERS_BUCKET,
  buildDispositionActionPositions,
  buildDispositionTree,
  canShowLetterSecrets,
  type DispositionEventItem,
  type DispositionEventType,
  type DispositionInstruction,
  type DispositionInstructionRef,
  type DispositionListFilters,
  type DispositionNode,
  type DispositionRecipientItem,
  type DispositionRecipientStatus,
  type DispositionsPageData,
  type IncomingLetterStatus,
  type LetterDetail,
  type LetterFileItem,
  type LetterFormOptions,
  type LetterListItem,
  type LetterPermissions,
  type LetterPersonOption,
  uuidSchema,
} from "@/lib/dispositions";
import type { AppRole } from "@/lib/roles";
import { jakartaDate } from "@/lib/format";
import { subtreeIds } from "@/lib/tree";

type ProfileRow = Database["public"]["Tables"]["profiles"]["Row"];
type LetterRow = Database["public"]["Tables"]["incoming_letters"]["Row"];
type DispositionRow = Database["public"]["Tables"]["dispositions"]["Row"];
type RecipientRow =
  Database["public"]["Tables"]["disposition_recipients"]["Row"];
type InstructionRow =
  Database["public"]["Tables"]["disposition_instructions"]["Row"];
type UnitRow = Database["public"]["Tables"]["units"]["Row"];

function joined<T>(value: T | T[] | null | undefined): T | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

function isAdminProfile(profile: Pick<ProfileRow, "role">) {
  return profile.role === "kepala_kantor";
}

function recipientPriority(status: DispositionRecipientStatus) {
  switch (status) {
    case "unread":
      return 0;
    case "in_progress":
      return 1;
    case "read":
      return 2;
    case "forwarded":
      return 3;
    case "done":
      return 4;
  }
}

function pickRecipient(
  rows: RecipientRow[],
): RecipientRow | null {
  if (rows.length === 0) return null;

  return [...rows].sort((left, right) => {
    const rank =
      recipientPriority(left.status) - recipientPriority(right.status);
    if (rank !== 0) return rank;
    return right.created_at.localeCompare(left.created_at);
  })[0];
}

function earliestDate(dates: string[]) {
  if (dates.length === 0) return null;
  return [...dates].sort()[0] ?? null;
}

function matchesFilters(
  letter: LetterRow,
  subject: string | null,
  filters: DispositionListFilters,
  done: boolean,
) {
  if (filters.status !== "all") {
    if (letter.status !== filters.status) return false;
  } else if (!filters.showDone && done) {
    return false;
  }

  if (
    filters.classification !== "all" &&
    letter.classification !== filters.classification
  ) {
    return false;
  }

  if (filters.from && letter.received_date < filters.from) return false;
  if (filters.to && letter.received_date > filters.to) return false;

  if (filters.q) {
    const haystack = [
      letter.agenda_number,
      letter.letter_number,
      letter.sender,
      subject ?? "",
    ]
      .join(" ")
      .toLowerCase();

    if (!haystack.includes(filters.q.toLowerCase())) return false;
  }

  return true;
}

function instructionRefs(
  dispositionId: string | null,
  linkMap: Map<string, string[]>,
  instructionMap: Map<string, InstructionRow>,
): DispositionInstructionRef[] {
  if (!dispositionId) return [];

  const ids = linkMap.get(dispositionId) ?? [];

  return ids
    .map((id) => instructionMap.get(id))
    .filter((row): row is InstructionRow => Boolean(row))
    .sort((left, right) => {
      if (left.sort_order === right.sort_order) {
        return left.name.localeCompare(right.name);
      }
      return left.sort_order - right.sort_order;
    })
    .map((row) => ({ id: row.id, name: row.name }));
}

// ---------------------------------------------------------------------------
// Daftar dan badge
// ---------------------------------------------------------------------------

export async function countDispositionUnread(): Promise<number> {
  const profile = await requireProfile();
  const supabase = await createClient();

  const { count } = await supabase
    .from("disposition_recipients")
    .select("id", { count: "exact", head: true })
    .eq("recipient_id", profile.id)
    .eq("status", "unread");

  return count ?? 0;
}

// ---------------------------------------------------------------------------
// Ringkasan kalender dan asal tugas
// ---------------------------------------------------------------------------

export type DashboardPendingDisposition = {
  count: number;
  deadlines: {
    letter_id: string;
    agenda_number: string;
    subject: string | null;
    due_date: string;
  }[];
};

/** Disposisi yang masih menunggu tindakan pengguna, dengan tiga tenggat terdekat. */
export async function loadDashboardPendingDispositions(): Promise<DashboardPendingDisposition | null> {
  const profile = await requireProfile();
  const supabase = await createClient();

  const { data: recipientData, error: recipientError } = await supabase
    .from("disposition_recipients")
    .select("disposition_id")
    .eq("recipient_id", profile.id)
    .neq("status", "done");

  if (recipientError) {
    console.error(
      "loadDashboardPendingDispositions: recipients",
      recipientError.message,
    );
    return null;
  }

  const dispositionIds = [
    ...new Set((recipientData ?? []).map((row) => row.disposition_id)),
  ];

  if (dispositionIds.length === 0) {
    return { count: 0, deadlines: [] };
  }

  const { data: dispositionData, error: dispositionError } = await supabase
    .from("dispositions")
    .select("id, letter_id, due_date")
    .in("id", dispositionIds);

  if (dispositionError) {
    console.error(
      "loadDashboardPendingDispositions: dispositions",
      dispositionError.message,
    );
    return null;
  }

  const dispositions = dispositionData ?? [];
  const letterIds = [...new Set(dispositions.map((row) => row.letter_id))];

  const [lettersResult, contentsResult] = await Promise.all([
    supabase
      .from("incoming_letters")
      .select("id, agenda_number")
      .in("id", letterIds),
    supabase
      .from("incoming_letter_contents")
      .select("letter_id, subject")
      .in("letter_id", letterIds),
  ]);

  if (lettersResult.error || contentsResult.error) {
    console.error(
      "loadDashboardPendingDispositions: letters",
      lettersResult.error?.message ?? contentsResult.error?.message,
    );
    return null;
  }

  const agendaMap = new Map(
    (lettersResult.data ?? []).map((row) => [row.id, row.agenda_number]),
  );
  const subjectMap = new Map(
    (contentsResult.data ?? []).map((row) => [row.letter_id, row.subject]),
  );

  const deadlines = [...dispositions]
    .sort((left, right) => left.due_date.localeCompare(right.due_date))
    .slice(0, 3)
    .map((row) => ({
      letter_id: row.letter_id,
      agenda_number: agendaMap.get(row.letter_id) ?? "-",
      subject: subjectMap.get(row.letter_id) ?? null,
      due_date: row.due_date,
    }));

  return { count: dispositions.length, deadlines };
}

export type DispositionTaskOrigin = {
  disposition_id: string;
  letter_id: string;
  agenda_number: string;
  subject: string | null;
  due_date: string;
  recipient_status: DispositionRecipientStatus;
  letter_status: IncomingLetterStatus;
};

/** Tugas yang dibuat dari disposisi, hanya bila suratnya terlihat oleh pengguna. */
export async function loadDispositionTaskOrigin(
  taskId: string,
): Promise<DispositionTaskOrigin | null> {
  await requireProfile();
  const supabase = await createClient();

  const { data: recipient, error: recipientError } = await supabase
    .from("disposition_recipients")
    .select("disposition_id, status")
    .eq("task_id", taskId)
    .limit(1)
    .maybeSingle();

  if (recipientError) {
    console.error(
      "loadDispositionTaskOrigin: recipient",
      recipientError.message,
    );
    return null;
  }

  if (!recipient) return null;

  const { data: disposition, error: dispositionError } = await supabase
    .from("dispositions")
    .select("id, letter_id, due_date")
    .eq("id", recipient.disposition_id)
    .maybeSingle();

  if (dispositionError) {
    console.error(
      "loadDispositionTaskOrigin: disposition",
      dispositionError.message,
    );
    return null;
  }

  if (!disposition) return null;

  const { data: letter, error: letterError } = await supabase
    .from("incoming_letters")
    .select("id, agenda_number, status")
    .eq("id", disposition.letter_id)
    .maybeSingle();

  if (letterError) {
    console.error("loadDispositionTaskOrigin: letter", letterError.message);
    return null;
  }

  if (!letter) return null;

  const { data: contents } = await supabase
    .from("incoming_letter_contents")
    .select("subject")
    .eq("letter_id", letter.id)
    .maybeSingle();

  return {
    disposition_id: disposition.id,
    letter_id: letter.id,
    agenda_number: letter.agenda_number,
    subject: contents?.subject ?? null,
    due_date: disposition.due_date,
    recipient_status: recipient.status,
    letter_status: letter.status,
  };
}

const LETTER_LIST_SELECT = `id, agenda_number, letter_number, sender, classification,
  status, letter_date, received_date, created_at, destination_unit_id,
  first_addressee_id, registrar_id,
  unit:units!incoming_letters_destination_unit_id_fkey(name),
  addressee:profiles!incoming_letters_first_addressee_id_fkey(full_name)`;

type LetterListRow = LetterRow & {
  unit: { name: string } | { name: string }[] | null;
  addressee: { full_name: string } | { full_name: string }[] | null;
};

export async function loadDispositionsPage(
  filters: DispositionListFilters,
): Promise<DispositionsPageData | null> {
  const profile = await requireProfile();
  const supabase = await createClient();

  const [lettersResult, registrarsResult, instructionsResult] =
    await Promise.all([
      supabase
        .from("incoming_letters")
        .select(LETTER_LIST_SELECT)
        .order("received_date", { ascending: false })
        .order("created_at", { ascending: false })
        .limit(400),
      supabase
        .from("letter_registrars")
        .select("unit_id")
        .eq("profile_id", profile.id),
      supabase
        .from("disposition_instructions")
        .select("id, name, sort_order, is_active")
        .order("sort_order")
        .order("name"),
    ]);

  if (lettersResult.error) {
    console.error("loadDispositionsPage: letters", lettersResult.error.message);
    return null;
  }

  const letters = (lettersResult.data ?? []) as unknown as LetterListRow[];
  const letterIds = letters.map((letter) => letter.id);

  const [contentsResult, dispositionsResult] = await Promise.all([
    letterIds.length > 0
      ? supabase
          .from("incoming_letter_contents")
          .select("letter_id, subject")
          .in("letter_id", letterIds)
      : Promise.resolve({ data: [], error: null }),
    letterIds.length > 0
      ? supabase
          .from("dispositions")
          .select(
            "id, letter_id, giver_id, due_date, status, created_at",
          )
          .in("letter_id", letterIds)
      : Promise.resolve({ data: [], error: null }),
  ]);

  if (contentsResult.error || dispositionsResult.error) {
    console.error(
      "loadDispositionsPage: related",
      contentsResult.error?.message ?? dispositionsResult.error?.message,
    );
    return null;
  }

  const dispositions = (dispositionsResult.data ?? []) as Pick<
    DispositionRow,
    "id" | "letter_id" | "giver_id" | "due_date" | "status" | "created_at"
  >[];
  const dispositionIds = dispositions.map((row) => row.id);

  const [recipientsResult, linksResult] = await Promise.all([
    dispositionIds.length > 0
      ? supabase
          .from("disposition_recipients")
          .select(
            "id, disposition_id, recipient_id, status, task_id, read_at, done_at, completion_note, created_at",
          )
          .in("disposition_id", dispositionIds)
      : Promise.resolve({ data: [], error: null }),
    dispositionIds.length > 0
      ? supabase
          .from("disposition_instruction_links")
          .select("disposition_id, instruction_id")
          .in("disposition_id", dispositionIds)
      : Promise.resolve({ data: [], error: null }),
  ]);

  if (recipientsResult.error || linksResult.error) {
    console.error(
      "loadDispositionsPage: recipients",
      recipientsResult.error?.message ?? linksResult.error?.message,
    );
    return null;
  }

  const recipients = (recipientsResult.data ?? []) as RecipientRow[];
  const links = (linksResult.data ?? []) as {
    disposition_id: string;
    instruction_id: string;
  }[];

  const subjectMap = new Map(
    (contentsResult.data ?? []).map((row) => [row.letter_id, row.subject]),
  );
  const instructionMap = new Map(
    ((instructionsResult.data ?? []) as InstructionRow[]).map((row) => [
      row.id,
      row,
    ]),
  );
  const linkMap = new Map<string, string[]>();
  for (const link of links) {
    const list = linkMap.get(link.disposition_id) ?? [];
    list.push(link.instruction_id);
    linkMap.set(link.disposition_id, list);
  }

  const dispositionsByLetter = new Map<string, typeof dispositions>();
  for (const disposition of dispositions) {
    const list = dispositionsByLetter.get(disposition.letter_id) ?? [];
    list.push(disposition);
    dispositionsByLetter.set(disposition.letter_id, list);
  }

  const recipientsByDisposition = new Map<string, RecipientRow[]>();
  for (const recipient of recipients) {
    const list = recipientsByDisposition.get(recipient.disposition_id) ?? [];
    list.push(recipient);
    recipientsByDisposition.set(recipient.disposition_id, list);
  }

  const myRecipientsByLetter = new Map<string, RecipientRow[]>();
  for (const recipient of recipients) {
    if (recipient.recipient_id !== profile.id) continue;
    const disposition = dispositions.find(
      (row) => row.id === recipient.disposition_id,
    );
    if (!disposition) continue;
    const list = myRecipientsByLetter.get(disposition.letter_id) ?? [];
    list.push(recipient);
    myRecipientsByLetter.set(disposition.letter_id, list);
  }

  function makeItem(
    letter: LetterListRow,
    relevantDispositions: typeof dispositions,
    myRows: RecipientRow[],
    done: boolean,
  ): LetterListItem {
    const sorted = [...relevantDispositions].sort((left, right) =>
      left.created_at.localeCompare(right.created_at),
    );
    const latest = sorted[sorted.length - 1] ?? null;
    const chosen = pickRecipient(myRows);
    const activeDueDates = sorted
      .filter((row) => row.status === "active")
      .map((row) => row.due_date);
    const dueDate =
      chosen != null
        ? sorted.find((row) => row.id === chosen.disposition_id)?.due_date ??
          earliestDate(activeDueDates)
        : earliestDate(activeDueDates);

    return {
      id: letter.id,
      agenda_number: letter.agenda_number,
      subject: subjectMap.get(letter.id) ?? null,
      sender: letter.sender,
      classification: letter.classification,
      status: letter.status,
      letter_date: letter.letter_date,
      received_date: letter.received_date,
      created_at: letter.created_at,
      unit_name: joined(letter.unit)?.name ?? null,
      addressee_name: joined(letter.addressee)?.full_name ?? null,
      instructions: instructionRefs(
        latest?.id ?? null,
        linkMap,
        instructionMap,
      ).map((row) => row.name),
      due_date: dueDate,
      my_recipient_id: chosen?.id ?? null,
      my_recipient_status: chosen?.status ?? null,
      unread: myRows.some((row) => row.status === "unread"),
      can_act:
        chosen != null &&
        chosen.status !== "done" &&
        (letter.status === "registered" || letter.status === "in_disposition"),
      done_for_me: done,
    };
  }

  const inbox: LetterListItem[] = [];
  const sent: LetterListItem[] = [];
  const lettersList: LetterListItem[] = [];

  for (const letter of letters) {
    const subject = subjectMap.get(letter.id) ?? null;
    const related = dispositionsByLetter.get(letter.id) ?? [];
    const myRows = myRecipientsByLetter.get(letter.id) ?? [];
    const chosen = pickRecipient(myRows);
    const myDispositions = related.filter(
      (row) => row.giver_id === profile.id,
    );

    if (myRows.length > 0) {
      const done = chosen?.status === "done";
      if (matchesFilters(letter, subject, filters, done)) {
        inbox.push(makeItem(letter, related, myRows, done));
      }
    }

    if (myDispositions.length > 0) {
      const done = myDispositions.every((row) => row.status === "done");
      if (matchesFilters(letter, subject, filters, done)) {
        sent.push(makeItem(letter, myDispositions, myRows, done));
      }
    }

    const done =
      letter.status === "completed" || letter.status === "archived";
    if (matchesFilters(letter, subject, filters, done)) {
      lettersList.push(makeItem(letter, related, myRows, done));
    }
  }

  const registrarUnits = registrarsResult.data ?? [];
  const isRegistrar = registrarUnits.length > 0;

  return {
    inbox,
    sent,
    letters: lettersList,
    unreadCount: recipients.filter(
      (row) => row.recipient_id === profile.id && row.status === "unread",
    ).length,
    isRegistrar,
    canRegister: isRegistrar || isAdminProfile(profile),
  };
}

// ---------------------------------------------------------------------------
// Opsi form
// ---------------------------------------------------------------------------

export async function loadLetterFormOptions(): Promise<LetterFormOptions | null> {
  const profile = await requireProfile();
  const supabase = await createClient();

  const [unitsResult, peopleResult, registrarsResult, instructionsResult] =
    await Promise.all([
      supabase
        .from("units")
        .select("id, name, parent_id")
        .order("name"),
      supabase
        .from("profiles")
        .select(
          "id, full_name, role, unit_id, unit:units!profiles_unit_id_fkey(name)",
        )
        .eq("is_active", true)
        .order("full_name"),
      supabase
        .from("letter_registrars")
        .select("unit_id")
        .eq("profile_id", profile.id),
      supabase
        .from("disposition_instructions")
        .select("id, name, sort_order, is_active")
        .eq("is_active", true)
        .order("sort_order")
        .order("name"),
    ]);

  if (
    unitsResult.error ||
    peopleResult.error ||
    registrarsResult.error ||
    instructionsResult.error
  ) {
    console.error(
      "loadLetterFormOptions",
      unitsResult.error?.message ??
        peopleResult.error?.message ??
        registrarsResult.error?.message ??
        instructionsResult.error?.message,
    );
    return null;
  }

  const units = (unitsResult.data ?? []) as Pick<
    UnitRow,
    "id" | "name" | "parent_id"
  >[];
  const people = (
    peopleResult.data as unknown as {
      id: string;
      full_name: string;
      role: AppRole;
      unit_id: string | null;
      unit: { name: string } | { name: string }[] | null;
    }[]
  ).map(
    (person): LetterPersonOption => ({
      id: person.id,
      full_name: person.full_name,
      role: person.role,
      unit_id: person.unit_id,
      unit_name: joined(person.unit)?.name ?? null,
    }),
  );

  const isAdmin = isAdminProfile(profile);
  const registrarUnitIds = (registrarsResult.data ?? []).map(
    (row) => row.unit_id,
  );
  const registrableUnitIds = isAdmin
    ? units.map((unit) => unit.id)
    : registrarUnitIds;

  return {
    units,
    registrableUnitIds,
    people,
    instructions: (instructionsResult.data ?? []) as DispositionInstruction[],
    canRegister: isAdmin || registrableUnitIds.length > 0,
    currentUserId: profile.id,
    currentUnitId: profile.unit_id,
    isAdmin,
  };
}

// ---------------------------------------------------------------------------
// Detail surat
// ---------------------------------------------------------------------------

type DetailLetterRow = LetterRow & {
  unit: { name: string } | { name: string }[] | null;
  addressee: { full_name: string } | { full_name: string }[] | null;
  registrar: { full_name: string } | { full_name: string }[] | null;
};

export async function loadLetterDetail(
  letterId: string,
): Promise<LetterDetail | null> {
  if (!uuidSchema.safeParse(letterId).success) return null;

  const profile = await requireProfile();
  const supabase = await createClient();

  const letterResult = await supabase
    .from("incoming_letters")
    .select(
      `id, agenda_number, letter_number, letter_date, received_date, sender,
       classification, status, destination_unit_id, first_addressee_id,
       registrar_id, completed_at, archived_at, created_at, updated_at,
       unit:units!incoming_letters_destination_unit_id_fkey(name),
       addressee:profiles!incoming_letters_first_addressee_id_fkey(full_name),
       registrar:profiles!incoming_letters_registrar_id_fkey(full_name)`,
    )
    .eq("id", letterId)
    .maybeSingle();

  if (letterResult.error) {
    console.error("loadLetterDetail: letter", letterResult.error.message);
    return null;
  }

  if (!letterResult.data) return null;

  const letter = letterResult.data as unknown as DetailLetterRow;

  const [
    contentsResult,
    filesResult,
    dispositionsResult,
    eventsResult,
    registrarsResult,
    instructionsResult,
  ] = await Promise.all([
    supabase
      .from("incoming_letter_contents")
      .select("subject, summary")
      .eq("letter_id", letterId)
      .maybeSingle(),
    supabase
      .from("incoming_letter_files")
      .select("id, file_name, mime_type, size, created_at, file_path")
      .eq("letter_id", letterId)
      .order("created_at"),
    supabase
      .from("dispositions")
      .select(
        "id, letter_id, parent_id, giver_id, note, due_date, status, completed_at, created_at",
      )
      .eq("letter_id", letterId)
      .order("created_at"),
    supabase
      .from("disposition_events")
      .select(
        "id, letter_id, disposition_id, recipient_id, actor_id, type, note, created_at",
      )
      .eq("letter_id", letterId)
      .order("created_at", { ascending: true })
      .order("id", { ascending: true }),
    supabase
      .from("letter_registrars")
      .select("unit_id, profile_id")
      .eq("unit_id", letter.destination_unit_id),
    supabase
      .from("disposition_instructions")
      .select("id, name, sort_order, is_active")
      .order("sort_order")
      .order("name"),
  ]);

  if (
    contentsResult.error ||
    filesResult.error ||
    dispositionsResult.error ||
    eventsResult.error ||
    registrarsResult.error ||
    instructionsResult.error
  ) {
    console.error(
      "loadLetterDetail: related",
      contentsResult.error?.message ??
        filesResult.error?.message ??
        dispositionsResult.error?.message ??
        eventsResult.error?.message ??
        registrarsResult.error?.message ??
        instructionsResult.error?.message,
    );
    return null;
  }

  const dispositions = (dispositionsResult.data ?? []) as DispositionRow[];
  const dispositionIds = dispositions.map((row) => row.id);

  const [recipientsResult, linksResult] = await Promise.all([
    dispositionIds.length > 0
      ? supabase
          .from("disposition_recipients")
          .select(
            "id, disposition_id, recipient_id, status, read_at, done_at, completion_note, task_id, created_at",
          )
          .in("disposition_id", dispositionIds)
      : Promise.resolve({ data: [], error: null }),
    dispositionIds.length > 0
      ? supabase
          .from("disposition_instruction_links")
          .select("disposition_id, instruction_id")
          .in("disposition_id", dispositionIds)
      : Promise.resolve({ data: [], error: null }),
  ]);

  if (recipientsResult.error || linksResult.error) {
    console.error(
      "loadLetterDetail: recipients",
      recipientsResult.error?.message ?? linksResult.error?.message,
    );
    return null;
  }

  const recipients = (recipientsResult.data ?? []) as RecipientRow[];
  const links = (linksResult.data ?? []) as {
    disposition_id: string;
    instruction_id: string;
  }[];

  const profileIds = new Set<string>();
  for (const disposition of dispositions) profileIds.add(disposition.giver_id);
  for (const recipient of recipients) profileIds.add(recipient.recipient_id);
  for (const event of eventsResult.data ?? []) {
    if (event.actor_id) profileIds.add(event.actor_id);
  }

  const [profilesResult, unitsResult, activePeopleResult] = await Promise.all([
    profileIds.size > 0
      ? supabase
          .from("profiles")
          .select("id, full_name, unit_id")
          .in("id", [...profileIds])
      : Promise.resolve({ data: [], error: null }),
    supabase.from("units").select("id, name, parent_id"),
    supabase
      .from("profiles")
      .select(
        "id, full_name, role, unit_id, unit:units!profiles_unit_id_fkey(name)",
      )
      .eq("is_active", true)
      .order("full_name"),
  ]);

  if (
    profilesResult.error ||
    unitsResult.error ||
    activePeopleResult.error
  ) {
    console.error(
      "loadLetterDetail: people",
      profilesResult.error?.message ??
        unitsResult.error?.message ??
        activePeopleResult.error?.message,
    );
    return null;
  }

  const profileMap = new Map(
    (profilesResult.data ?? []).map((row) => [row.id, row]),
  );
  const units = unitsResult.data ?? [];
  const unitMap = new Map(units.map((row) => [row.id, row.name]));
  const instructionMap = new Map(
    ((instructionsResult.data ?? []) as InstructionRow[]).map((row) => [
      row.id,
      row,
    ]),
  );
  const seesAllUnits =
    profile.role === "kepala_kantor" || profile.role === "wakil_kepala";
  const allowedUnitIds = seesAllUnits
    ? null
    : subtreeIds(units, profile.unit_id);
  const people = (
    activePeopleResult.data as unknown as {
      id: string;
      full_name: string;
      role: AppRole;
      unit_id: string | null;
      unit: { name: string } | { name: string }[] | null;
    }[]
  )
    .map(
      (person): LetterPersonOption => ({
        id: person.id,
        full_name: person.full_name,
        role: person.role,
        unit_id: person.unit_id,
        unit_name: joined(person.unit)?.name ?? null,
      }),
    )
    .filter(
      (person) =>
        person.id !== profile.id &&
        (allowedUnitIds === null ||
          (person.unit_id !== null && allowedUnitIds.has(person.unit_id))),
    );
  const instructions = (
    (instructionsResult.data ?? []) as InstructionRow[]
  ).filter((row) => row.is_active);
  const linkMap = new Map<string, string[]>();
  for (const link of links) {
    const list = linkMap.get(link.disposition_id) ?? [];
    list.push(link.instruction_id);
    linkMap.set(link.disposition_id, list);
  }

  const recipientsByDisposition = new Map<string, RecipientRow[]>();
  for (const recipient of recipients) {
    const list = recipientsByDisposition.get(recipient.disposition_id) ?? [];
    list.push(recipient);
    recipientsByDisposition.set(recipient.disposition_id, list);
  }

  const nodes: DispositionNode[] = dispositions.map((disposition) => ({
    id: disposition.id,
    letter_id: disposition.letter_id,
    parent_id: disposition.parent_id,
    giver_id: disposition.giver_id,
    giver_name:
      profileMap.get(disposition.giver_id)?.full_name ?? "Pengguna",
    note: disposition.note,
    due_date: disposition.due_date,
    status: disposition.status,
    completed_at: disposition.completed_at,
    created_at: disposition.created_at,
    instructions: instructionRefs(
      disposition.id,
      linkMap,
      instructionMap,
    ),
    recipients: (recipientsByDisposition.get(disposition.id) ?? []).map(
      (recipient): DispositionRecipientItem => {
        const recipientProfile = profileMap.get(recipient.recipient_id);
        return {
          id: recipient.id,
          disposition_id: recipient.disposition_id,
          recipient_id: recipient.recipient_id,
          recipient_name: recipientProfile?.full_name ?? "Pengguna",
          unit_name: recipientProfile?.unit_id
            ? unitMap.get(recipientProfile.unit_id) ?? null
            : null,
          status: recipient.status,
          read_at: recipient.read_at,
          done_at: recipient.done_at,
          completion_note: recipient.completion_note,
          task_id: recipient.task_id,
          created_at: recipient.created_at,
        };
      },
    ),
    children: [],
    depth: 0,
  }));

  const files: LetterFileItem[] = await Promise.all(
    (filesResult.data ?? []).map(async (file) => {
      const signed = await supabase.storage
        .from(LETTERS_BUCKET)
        .createSignedUrl(file.file_path, SIGNED_URL_TTL);

      if (signed.data?.signedUrl) {
        const { error: logError } = await supabase.rpc("log_event", {
          p_action: "file_access",
          p_entity_type: "incoming_letter",
          p_entity_id: letterId,
          p_unit_id: letter.destination_unit_id,
          p_is_sensitive: letter.classification === "rahasia",
          p_changed_fields: ["file_access"],
          p_new_values: {
            file_id: file.id,
            file_name: file.file_name,
          },
        });

        if (logError) {
          console.error(
            "loadLetterDetail: failed to log file access",
            logError.message,
          );
        }
      }

      return {
        id: file.id,
        file_name: file.file_name,
        mime_type: file.mime_type,
        size: file.size,
        created_at: file.created_at,
        url: signed.error ? null : signed.data.signedUrl,
      };
    }),
  );

  const contents = contentsResult.data;
  const restricted = letter.classification === "rahasia" && !contents;

  const events: DispositionEventItem[] = (eventsResult.data ?? []).map(
    (event) => ({
      id: event.id,
      letter_id: event.letter_id,
      disposition_id: event.disposition_id,
      recipient_id: event.recipient_id,
      actor_id: event.actor_id,
      actor_name: event.actor_id
        ? profileMap.get(event.actor_id)?.full_name ?? "Pengguna"
        : null,
      type: event.type as DispositionEventType,
      note: event.note,
      created_at: event.created_at,
    }),
  );

  const isAdmin = isAdminProfile(profile);
  const registrarRows = registrarsResult.data ?? [];
  const isRegistrar = registrarRows.some(
    (row) => row.profile_id === profile.id,
  );
  const myRecipients = recipients.filter(
    (row) => row.recipient_id === profile.id,
  );
  const chosen = pickRecipient(myRecipients);

  const canSeeSecrets = canShowLetterSecrets({
    classification: letter.classification,
    status: letter.status,
    isAdmin,
    isAddressee: letter.first_addressee_id === profile.id,
    isParticipant: dispositions.some(
      (row) => row.giver_id === profile.id,
    ) || myRecipients.length > 0,
    isRegistrar,
  });

  const blockedByChildren =
    chosen != null &&
    dispositions.some(
      (row) =>
        row.parent_id === chosen.disposition_id && row.status !== "done",
    );

  const permissions: LetterPermissions = {
    is_admin: isAdmin,
    is_registrar: isRegistrar,
    can_archive:
      letter.status === "completed" && (isAdmin || isRegistrar),
    can_print: canSeeSecrets,
    my_recipient_id: chosen?.id ?? null,
    my_recipient_status: chosen?.status ?? null,
    can_convert_task:
      chosen != null &&
      chosen.task_id === null &&
      chosen.status !== "done" &&
      letter.status !== "archived",
    can_complete:
      chosen != null &&
      chosen.status !== "done" &&
      letter.status !== "archived" &&
      !blockedByChildren,
    blocked_by_children: blockedByChildren,
    action_positions: buildDispositionActionPositions({
      letterStatus: letter.status,
      firstAddresseeId: letter.first_addressee_id,
      currentUserId: profile.id,
      dispositions: nodes,
    }),
    reopenable_node_ids: dispositions
      .filter(
        (row) =>
          row.status === "done" && (isAdmin || row.giver_id === profile.id),
      )
      .map((row) => row.id),
  };

  // Surat rahasia: registrar kehilangan subjek/berkas setelah disposisi,
  // tetapi baris surat dan riwayat tetap terlihat.

  return {
    id: letter.id,
    agenda_number: letter.agenda_number,
    letter_number: letter.letter_number,
    letter_date: letter.letter_date,
    received_date: letter.received_date,
    sender: letter.sender,
    classification: letter.classification,
    status: letter.status,
    subject: contents?.subject ?? null,
    summary: contents?.summary ?? null,
    restricted,
    unit_id: letter.destination_unit_id,
    unit_name: joined(letter.unit)?.name ?? null,
    addressee_id: letter.first_addressee_id,
    addressee_name: joined(letter.addressee)?.full_name ?? null,
    registrar_name: joined(letter.registrar)?.full_name ?? null,
    created_at: letter.created_at,
    completed_at: letter.completed_at,
    archived_at: letter.archived_at,
    files: canSeeSecrets ? files : [],
    tree: buildDispositionTree(nodes),
    events,
    permissions,
    people,
    instructions,
    current_user_id: profile.id,
  };
}

// ---------------------------------------------------------------------------
// Halaman admin
// ---------------------------------------------------------------------------

export type LetterRegistrarAdminData = {
  units: { id: string; name: string; parent_id: string | null }[];
  people: {
    id: string;
    full_name: string;
    role: AppRole;
    unit_id: string | null;
    unit_name: string | null;
    /** Anggota aktif unit UMUM, kandidat default registrar. */
    umum_member: boolean;
  }[];
  registrars: { unit_id: string; profile_id: string; created_at: string }[];
};

export async function loadLetterRegistrarAdmin(): Promise<LetterRegistrarAdminData | null> {
  await requireProfile();
  const supabase = await createClient();
  const today = jakartaDate();

  const unitsResult = await supabase
    .from("units")
    .select("id, name, parent_id, code")
    .order("name");

  if (unitsResult.error) {
    console.error("loadLetterRegistrarAdmin", unitsResult.error.message);
    return null;
  }

  const units = (unitsResult.data ?? []) as {
    id: string;
    name: string;
    parent_id: string | null;
    code: string;
  }[];
  const umumUnitId = units.find((unit) => unit.code === "UMUM")?.id ?? null;

  const [peopleResult, registrarsResult, umumMembersResult] =
    await Promise.all([
      supabase
        .from("profiles")
        .select(
          "id, full_name, role, unit_id, unit:units!profiles_unit_id_fkey(name)",
        )
        .eq("is_active", true)
        .order("full_name"),
      supabase
        .from("letter_registrars")
        .select("unit_id, profile_id, created_at")
        .order("created_at"),
      umumUnitId
        ? supabase
            .from("org_memberships")
            .select("user_id")
            .eq("unit_id", umumUnitId)
            .lte("start_date", today)
            .or(`end_date.is.null,end_date.gte.${today}`)
        : Promise.resolve({ data: [], error: null }),
    ]);

  if (peopleResult.error || registrarsResult.error || umumMembersResult.error) {
    console.error(
      "loadLetterRegistrarAdmin",
      peopleResult.error?.message ??
        registrarsResult.error?.message ??
        umumMembersResult.error?.message,
    );
    return null;
  }

  const umumMemberIds = new Set(
    (umumMembersResult.data ?? []).map((membership) => membership.user_id),
  );

  return {
    units: units.map(({ id, name, parent_id }) => ({ id, name, parent_id })),
    people: (
      peopleResult.data as unknown as {
        id: string;
        full_name: string;
        role: AppRole;
        unit_id: string | null;
        unit: { name: string } | { name: string }[] | null;
      }[]
    ).map((person) => ({
      id: person.id,
      full_name: person.full_name,
      role: person.role,
      unit_id: person.unit_id,
      unit_name: joined(person.unit)?.name ?? null,
      umum_member: umumMemberIds.has(person.id),
    })),
    registrars: (registrarsResult.data ?? []) as {
      unit_id: string;
      profile_id: string;
      created_at: string;
    }[],
  };
}

export type DispositionInstructionAdminData = {
  instructions: DispositionInstruction[];
  usage: Record<string, number>;
};

export async function loadDispositionInstructionAdmin(): Promise<
  DispositionInstructionAdminData | null
> {
  await requireProfile();
  const supabase = await createClient();

  const [instructionsResult, linksResult] = await Promise.all([
    supabase
      .from("disposition_instructions")
      .select("id, name, sort_order, is_active")
      .order("sort_order")
      .order("name"),
    supabase.from("disposition_instruction_links").select("instruction_id"),
  ]);

  if (instructionsResult.error || linksResult.error) {
    console.error(
      "loadDispositionInstructionAdmin",
      instructionsResult.error?.message ?? linksResult.error?.message,
    );
    return null;
  }

  const usage: Record<string, number> = {};
  for (const link of linksResult.data ?? []) {
    usage[link.instruction_id] = (usage[link.instruction_id] ?? 0) + 1;
  }

  return {
    instructions: (instructionsResult.data ?? []) as DispositionInstruction[],
    usage,
  };
}
