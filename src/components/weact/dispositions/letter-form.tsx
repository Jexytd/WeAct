"use client";

import {
  useMemo,
  useRef,
  useState,
  type DragEvent,
} from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  CheckCircle2,
  FileText,
  Loader2,
  Lock,
  Plus,
  TriangleAlert,
  Upload,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { formatFileSize } from "@/lib/task-comment-text";
import { putFileToSignedUrl } from "@/lib/documents-upload";
import {
  CLASSIFICATION_LABELS,
  LETTER_CLASSIFICATIONS,
  LETTER_MAX_SIZE,
  LETTER_MIME_LABELS,
  defaultAddresseeId,
  letterDraftSchema,
  resolveLetterMime,
  type LetterClassification,
  type LetterFormOptions,
  type LetterMimeType,
} from "@/lib/dispositions";
import {
  discardLetterUpload,
  prepareLetterUpload,
  registerLetter,
} from "@/app/(_authenticated)/dispositions/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

const ACCEPT = ".pdf,.doc,.docx,.png,.jpg,.jpeg";

type PickedFile = {
  id: string;
  file: File;
  mime: LetterMimeType;
  progress: number;
};

type RegisterLetterInput = Parameters<typeof registerLetter>[0];

type PendingRegistration = {
  letterId: string;
  unitId: string;
  signature: string;
  priorAgenda: string;
  values: RegisterLetterInput;
};

function todayValue() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function fileSignature(files: PickedFile[]) {
  return files
    .map((row) => `${row.file.name}:${row.file.size}:${row.mime}`)
    .join("|");
}

export function LetterForm({ options }: { options: LetterFormOptions }) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const today = todayValue();

  const registrableUnits = useMemo(() => {
    const allowed = new Set(options.registrableUnitIds);
    return options.units.filter((unit) => allowed.has(unit.id));
  }, [options.units, options.registrableUnitIds]);

  const initialUnitId =
    options.currentUnitId &&
    options.registrableUnitIds.includes(options.currentUnitId)
      ? options.currentUnitId
      : registrableUnits[0]?.id ?? "";

  const [unitId, setUnitId] = useState(initialUnitId);
  const [letterNumber, setLetterNumber] = useState("");
  const [letterDate, setLetterDate] = useState(today);
  const [receivedDate, setReceivedDate] = useState(today);
  const [sender, setSender] = useState("");
  const [subject, setSubject] = useState("");
  const [summary, setSummary] = useState("");
  const [classification, setClassification] =
    useState<LetterClassification>("biasa");
  const [addresseeId, setAddresseeId] = useState(
    defaultAddresseeId(initialUnitId, options.people) ?? "",
  );
  const [files, setFiles] = useState<PickedFile[]>([]);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<PendingRegistration | null>(null);
  const [success, setSuccess] = useState<{
    letterId: string;
    agenda: string;
  } | null>(null);

  const unitPeople = useMemo(() => {
    const inUnit = options.people.filter((person) => person.unit_id === unitId);
    return inUnit.length > 0 ? inUnit : options.people;
  }, [options.people, unitId]);

  function clearPending() {
    if (!pending) return;
    setPending(null);
    void discardLetterUpload(pending.unitId, pending.letterId);
  }

  function resetForm() {
    setLetterNumber("");
    setLetterDate(today);
    setReceivedDate(today);
    setSender("");
    setSubject("");
    setSummary("");
    setClassification("biasa");
    setFiles([]);
    setFieldErrors({});
    setFormError(null);
    setFileError(null);
    setPending(null);
    setSuccess(null);
    setAddresseeId(
      defaultAddresseeId(unitId, options.people) ?? "",
    );
  }

  function addFiles(list: File[]) {
    if (busy || list.length === 0) return;

    setFileError(null);
    const next: PickedFile[] = [];

    for (const file of list) {
      const mime = resolveLetterMime({ name: file.name, type: file.type });

      if (!mime) {
        setFileError(
          `Berkas "${file.name}" tidak didukung. Gunakan PDF, DOC, DOCX, PNG, atau JPEG.`,
        );
        continue;
      }

      if (file.size > LETTER_MAX_SIZE) {
        setFileError(`Berkas "${file.name}" melebihi 20 MB.`);
        continue;
      }

      if (file.size <= 0) {
        setFileError(`Berkas "${file.name}" kosong.`);
        continue;
      }

      next.push({
        id: crypto.randomUUID(),
        file,
        mime,
        progress: 0,
      });
    }

    if (next.length > 0) {
      clearPending();
      setFiles((current) => [...current, ...next]);
    }
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragging(false);
    addFiles(Array.from(event.dataTransfer.files));
  }

  function removeFile(id: string) {
    if (busy) return;
    clearPending();
    setFiles((current) => current.filter((row) => row.id !== id));
  }

  function updateProgress(id: string, progress: number) {
    setFiles((current) =>
      current.map((row) => (row.id === id ? { ...row, progress } : row)),
    );
  }

  async function finalize(values: RegisterLetterInput, confirmDuplicate: boolean) {
    const result = await registerLetter({
      ...values,
      confirm_duplicate: confirmDuplicate,
    });

    if (result.ok) {
      setPending(null);
      setSuccess({ letterId: result.letter_id, agenda: result.agenda_number });
      setFiles([]);
      toast.success(`Surat ${result.agenda_number} berhasil dicatat.`);
      router.refresh();
      return;
    }

    if (result.code === "duplicate") {
      setPending({
        letterId: values.letter_id,
        unitId: values.destination_unit_id,
        signature: fileSignature(files),
        priorAgenda: result.prior_agenda ?? "-",
        values,
      });
      setFormError(result.error);
      setBusy(false);
      return;
    }

    await discardLetterUpload(values.destination_unit_id, values.letter_id);
    setFormError(result.error);
    setBusy(false);
  }

  async function onSubmit() {
    if (busy) return;

    const values = {
      letter_number: letterNumber,
      letter_date: letterDate,
      received_date: receivedDate,
      sender,
      subject,
      summary,
      classification,
      destination_unit_id: unitId,
      first_addressee_id: addresseeId,
    };

    const parsed = letterDraftSchema.safeParse(values);

    if (!parsed.success) {
      const errors: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? "form");
        if (!errors[key]) errors[key] = issue.message;
      }
      setFieldErrors(errors);
      setFormError(parsed.error.issues[0]?.message ?? "Periksa kembali isian.");
      return;
    }

    if (files.length === 0) {
      setFileError("Lampirkan minimal satu berkas surat.");
      return;
    }

    setFieldErrors({});
    setFormError(null);
    setFileError(null);

    const signature = fileSignature(files);

    if (pending && pending.signature === signature) {
      setBusy(true);
      await finalize(pending.values, true);
      return;
    }

    if (pending) {
      await discardLetterUpload(pending.unitId, pending.letterId);
      setPending(null);
    }

    const letterId = crypto.randomUUID();
    const prepared: RegisterLetterInput["files"] = [];

    setBusy(true);

    for (const row of files) {
      updateProgress(row.id, 1);

      const upload = await prepareLetterUpload({
        unit_id: unitId,
        letter_id: letterId,
        file_name: row.file.name,
        mime_type: row.mime,
        size: row.file.size,
      });

      if (!upload.ok) {
        await discardLetterUpload(unitId, letterId);
        setFormError(upload.error);
        setBusy(false);
        return;
      }

      try {
        await putFileToSignedUrl(
          upload.upload.signed_url,
          row.file,
          row.mime,
          (percent) => updateProgress(row.id, percent),
        );
      } catch {
        await discardLetterUpload(unitId, letterId);
        setFormError(`Berkas "${row.file.name}" gagal diunggah. Coba lagi.`);
        setBusy(false);
        return;
      }

      prepared.push({
        path: upload.upload.path,
        file_name: row.file.name,
        mime_type: row.mime,
        size: row.file.size,
      });
    }

    const payload = {
      ...parsed.data,
      letter_id: letterId,
      files: prepared,
    };

    await finalize(payload, false);
  }

  if (success) {
    return (
      <div className="mt-6 rounded-lg border border-border bg-card p-6 sm:p-8">
        <div className="flex items-start gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-status-done text-status-done-foreground">
            <CheckCircle2 className="size-5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h2 className="text-lg font-semibold text-foreground">
              Surat masuk berhasil dicatat
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Nomor agenda surat ini adalah
            </p>
            <p className="mt-1 font-mono text-xl font-semibold text-foreground">
              {success.agenda}
            </p>
          </div>
        </div>

        <div className="mt-6 flex flex-wrap gap-2">
          <Button asChild>
            <Link href={`/dispositions/letters/${success.letterId}`}>
              Lihat detail surat
            </Link>
          </Button>
          <Button type="button" variant="outline" onClick={resetForm}>
            <Plus aria-hidden="true" />
            Catat surat lain
          </Button>
        </div>
      </div>
    );
  }

  return (
    <form
      className="mt-6"
      onSubmit={(event) => {
        event.preventDefault();
        void onSubmit();
      }}
      noValidate
    >
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div className="space-y-6">
          <section className="rounded-lg border border-border bg-card p-4 sm:p-5">
            <h2 className="text-sm font-semibold text-foreground">
              Identitas surat
            </h2>

            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="letter-number">Nomor surat</Label>
                <Input
                  id="letter-number"
                  value={letterNumber}
                  onChange={(event) => {
                    clearPending();
                    setLetterNumber(event.target.value);
                  }}
                  aria-invalid={Boolean(fieldErrors.letter_number)}
                  placeholder="mis. 123/BPS/XI/2026"
                  autoComplete="off"
                />
                {fieldErrors.letter_number ? (
                  <p className="text-sm text-destructive">
                    {fieldErrors.letter_number}
                  </p>
                ) : null}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="sender">Pengirim</Label>
                <Input
                  id="sender"
                  value={sender}
                  onChange={(event) => {
                    clearPending();
                    setSender(event.target.value);
                  }}
                  aria-invalid={Boolean(fieldErrors.sender)}
                  placeholder="Instansi atau nama pengirim"
                  autoComplete="organization"
                />
                {fieldErrors.sender ? (
                  <p className="text-sm text-destructive">
                    {fieldErrors.sender}
                  </p>
                ) : null}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="letter-date">Tanggal surat</Label>
                <Input
                  id="letter-date"
                  type="date"
                  value={letterDate}
                  max={today}
                  onChange={(event) => {
                    clearPending();
                    setLetterDate(event.target.value);
                  }}
                  aria-invalid={Boolean(fieldErrors.letter_date)}
                />
                {fieldErrors.letter_date ? (
                  <p className="text-sm text-destructive">
                    {fieldErrors.letter_date}
                  </p>
                ) : null}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="received-date">Tanggal diterima</Label>
                <Input
                  id="received-date"
                  type="date"
                  value={receivedDate}
                  max={today}
                  onChange={(event) => {
                    clearPending();
                    setReceivedDate(event.target.value);
                  }}
                  aria-invalid={Boolean(fieldErrors.received_date)}
                />
                {fieldErrors.received_date ? (
                  <p className="text-sm text-destructive">
                    {fieldErrors.received_date}
                  </p>
                ) : null}
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="subject">Perihal</Label>
                <Input
                  id="subject"
                  value={subject}
                  onChange={(event) => {
                    clearPending();
                    setSubject(event.target.value);
                  }}
                  aria-invalid={Boolean(fieldErrors.subject)}
                  placeholder="Ringkas isi surat"
                />
                {fieldErrors.subject ? (
                  <p className="text-sm text-destructive">
                    {fieldErrors.subject}
                  </p>
                ) : null}
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="summary">Ringkasan</Label>
                <Textarea
                  id="summary"
                  value={summary}
                  onChange={(event) => {
                    clearPending();
                    setSummary(event.target.value);
                  }}
                  aria-invalid={Boolean(fieldErrors.summary)}
                  placeholder="Ringkasan isi surat untuk penerima disposisi (opsional)"
                  rows={3}
                />
                {fieldErrors.summary ? (
                  <p className="text-sm text-destructive">
                    {fieldErrors.summary}
                  </p>
                ) : null}
              </div>
            </div>
          </section>

          <section className="rounded-lg border border-border bg-card p-4 sm:p-5">
            <h2 className="text-sm font-semibold text-foreground">
              Klasifikasi dan tujuan
            </h2>

            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="classification">Klasifikasi</Label>
                <Select
                  value={classification}
                  onValueChange={(value) => {
                    clearPending();
                    setClassification(value as LetterClassification);
                  }}
                >
                  <SelectTrigger
                    id="classification"
                    aria-invalid={Boolean(fieldErrors.classification)}
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {LETTER_CLASSIFICATIONS.map((value) => (
                      <SelectItem key={value} value={value}>
                        {CLASSIFICATION_LABELS[value]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {fieldErrors.classification ? (
                  <p className="text-sm text-destructive">
                    {fieldErrors.classification}
                  </p>
                ) : null}
                {classification === "rahasia" ? (
                  <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
                    <Lock className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                    Subjek dan berkas rahasia hanya terlihat oleh penerima
                    pertama, peserta disposisi, dan Kepala Kantor.
                  </p>
                ) : null}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="unit">Unit tujuan</Label>
                <Select
                  value={unitId}
                  onValueChange={(value) => {
                    clearPending();
                    setUnitId(value);
                    setAddresseeId(
                      defaultAddresseeId(value, options.people) ?? "",
                    );
                  }}
                  disabled={registrableUnits.length <= 1}
                >
                  <SelectTrigger
                    id="unit"
                    aria-invalid={Boolean(fieldErrors.destination_unit_id)}
                  >
                    <SelectValue placeholder="Pilih unit" />
                  </SelectTrigger>
                  <SelectContent>
                    {registrableUnits.map((unit) => (
                      <SelectItem key={unit.id} value={unit.id}>
                        {unit.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {fieldErrors.destination_unit_id ? (
                  <p className="text-sm text-destructive">
                    {fieldErrors.destination_unit_id}
                  </p>
                ) : null}
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="addressee">Penerima pertama</Label>
                <Select
                  value={addresseeId}
                  onValueChange={(value) => {
                    clearPending();
                    setAddresseeId(value);
                  }}
                >
                  <SelectTrigger
                    id="addressee"
                    aria-invalid={Boolean(fieldErrors.first_addressee_id)}
                  >
                    <SelectValue placeholder="Pilih penerima pertama" />
                  </SelectTrigger>
                  <SelectContent>
                    {unitPeople.map((person) => (
                      <SelectItem key={person.id} value={person.id}>
                        {person.full_name}
                        {person.unit_name ? ` — ${person.unit_name}` : ""}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {fieldErrors.first_addressee_id ? (
                  <p className="text-sm text-destructive">
                    {fieldErrors.first_addressee_id}
                  </p>
                ) : (
                  <p className="text-xs text-muted-foreground">
                    Penerima pertama dapat meneruskan disposisi ke bawahannya.
                  </p>
                )}
              </div>
            </div>
          </section>

          <section className="rounded-lg border border-border bg-card p-4 sm:p-5">
            <h2 className="text-sm font-semibold text-foreground">Lampiran</h2>
            <p className="mt-1 text-xs text-muted-foreground">
              Minimal satu berkas. PDF, DOC, DOCX, PNG, atau JPEG, maksimal 20
              MB per berkas.
            </p>

            <div
              className={cn(
                "mt-4 rounded-lg border border-dashed p-6 text-center transition-colors",
                dragging
                  ? "border-primary bg-primary/5"
                  : "border-border bg-muted/20",
                busy && "opacity-60",
              )}
              onDragEnter={(event) => {
                if (busy) return;
                if (!event.dataTransfer.types.includes("Files")) return;
                event.preventDefault();
                setDragging(true);
              }}
              onDragOver={(event) => {
                if (busy) return;
                event.preventDefault();
                event.dataTransfer.dropEffect = "copy";
              }}
              onDragLeave={(event) => {
                event.preventDefault();
                setDragging(false);
              }}
              onDrop={handleDrop}
            >
              <Upload
                className="mx-auto size-6 text-muted-foreground"
                aria-hidden="true"
              />
              <p className="mt-2 text-sm text-foreground">
                Tarik berkas ke sini atau{" "}
                <button
                  type="button"
                  className="font-medium text-primary underline-offset-4 hover:underline"
                  onClick={() => inputRef.current?.click()}
                  disabled={busy}
                >
                  pilih berkas
                </button>
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                Berlaku untuk ponsel dan desktop
              </p>
              <input
                ref={inputRef}
                type="file"
                accept={ACCEPT}
                multiple
                className="sr-only"
                aria-label="Pilih berkas surat"
                onChange={(event) => {
                  addFiles(Array.from(event.target.files ?? []));
                  event.target.value = "";
                }}
              />
            </div>

            {fileError ? (
              <p role="alert" className="mt-3 text-sm text-destructive">
                {fileError}
              </p>
            ) : null}

            {files.length > 0 ? (
              <ul className="mt-4 space-y-2">
                {files.map((row) => (
                  <li
                    key={row.id}
                    className="flex items-center gap-3 rounded-md border border-border px-3 py-2"
                  >
                    <FileText
                      className="size-4 shrink-0 text-muted-foreground"
                      aria-hidden="true"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm text-foreground">
                        {row.file.name}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {LETTER_MIME_LABELS[row.mime] ?? row.mime} ·{" "}
                        {formatFileSize(row.file.size)}
                      </p>
                      {busy ? (
                        <Progress
                          value={row.progress}
                          className="mt-1.5 h-1.5"
                          aria-label={`Progres unggah ${row.file.name}`}
                        />
                      ) : null}
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Hapus ${row.file.name}`}
                      onClick={() => removeFile(row.id)}
                      disabled={busy}
                    >
                      <X aria-hidden="true" />
                    </Button>
                  </li>
                ))}
              </ul>
            ) : null}
          </section>
        </div>

        <aside className="lg:sticky lg:top-6 lg:self-start">
          <div className="rounded-lg border border-border bg-card p-4 sm:p-5">
            <h2 className="text-sm font-semibold text-foreground">
              Catat surat
            </h2>
            <p className="mt-1 text-xs text-muted-foreground">
              Nomor agenda dibuat otomatis per tahun. Periksa kembali data
              sebelum menyimpan.
            </p>

            {formError ? (
              <div
                role="alert"
                className="mt-3 rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive"
              >
                <p className="flex items-start gap-2 font-medium">
                  <TriangleAlert
                    className="mt-0.5 size-4 shrink-0"
                    aria-hidden="true"
                  />
                  {formError}
                </p>
                {pending ? (
                  <>
                    <p className="mt-2 text-xs">
                      Agenda sebelumnya:{" "}
                      <span className="font-mono font-semibold">
                        {pending.priorAgenda}
                      </span>
                    </p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="destructive"
                        onClick={() => void onSubmit()}
                        disabled={busy}
                      >
                        Tetap catat
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          clearPending();
                          setFormError(null);
                        }}
                        disabled={busy}
                      >
                        Batal
                      </Button>
                    </div>
                  </>
                ) : null}
              </div>
            ) : null}

            {busy ? (
              <p className="mt-3 flex items-center gap-2 text-xs text-muted-foreground">
                <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                Mengunggah dan mencatat surat...
              </p>
            ) : null}

            <Button
              type="submit"
              className="mt-4 w-full"
              disabled={busy || !options.canRegister}
            >
              {busy ? (
                <Loader2 className="animate-spin" aria-hidden="true" />
              ) : (
                <Plus aria-hidden="true" />
              )}
              {busy ? "Menyimpan..." : "Simpan surat"}
            </Button>

            <Button asChild variant="ghost" className="mt-2 w-full">
              <Link href="/dispositions">
                <ArrowLeft aria-hidden="true" />
                Kembali ke daftar
              </Link>
            </Button>
          </div>
        </aside>
      </div>
    </form>
  );
}
