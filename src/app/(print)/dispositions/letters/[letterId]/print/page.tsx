import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  CLASSIFICATION_LABELS,
  LETTER_STATUS_LABELS,
  uuidSchema,
  type DispositionNode,
} from "@/lib/dispositions";
import { loadLetterDetail } from "@/lib/dispositions.server";
import { formatDateTime, formatFullDate } from "@/lib/format";
import { PrintButton } from "@/components/weact/dispositions/print-button";

export const metadata: Metadata = {
  title: "Cetak lembar disposisi",
};

type PageProps = {
  params: Promise<{ letterId: string }>;
};

function flatten(nodes: DispositionNode[], depth = 0): {
  node: DispositionNode;
  depth: number;
}[] {
  const result: { node: DispositionNode; depth: number }[] = [];

  for (const node of nodes) {
    result.push({ node, depth });
    result.push(...flatten(node.children, depth + 1));
  }

  return result;
}

export default async function LetterPrintPage({ params }: PageProps) {
  const { letterId } = await params;

  if (!uuidSchema.safeParse(letterId).success) {
    notFound();
  }

  const detail = await loadLetterDetail(letterId);

  if (!detail || detail.restricted || !detail.permissions.can_print) {
    return (
      <div className="mx-auto max-w-lg rounded-md bg-white px-6 py-10 text-center shadow-sm print:shadow-none">
        <h1 className="font-heading text-lg font-semibold">
          Lembar disposisi tidak dapat dicetak
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Anda tidak berwenang mencetak surat ini, atau isinya dibatasi untuk
          peran Anda.
        </p>
        <Link
          href="/dispositions"
          className="mt-4 inline-flex min-h-11 items-center text-sm font-medium text-primary underline-offset-4 hover:underline"
        >
          Kembali ke daftar disposisi
        </Link>
      </div>
    );
  }

  const confidential = detail.classification === "rahasia";
  const rows = flatten(detail.tree);

  return (
    <main className="print-sheet relative mx-auto max-w-[210mm] bg-white px-6 py-8 shadow-sm ring-1 ring-black/10 sm:px-10 print:max-w-none print:p-0 print:shadow-none print:ring-0">
      <div className="absolute top-4 right-4 flex gap-2 print:hidden">
        <PrintButton />
      </div>

      {confidential ? (
        <p className="mb-5 border-y-2 border-black py-1 text-center text-sm font-bold tracking-[0.4em] uppercase">
          Rahasia
        </p>
      ) : null}

      <header className="border-b-2 border-black pb-3 text-center">
        <p className="text-xs font-semibold tracking-[0.2em] uppercase">
          Badan Pusat Statistik
        </p>
        <p className="mt-0.5 text-sm font-semibold">
          {detail.unit_name ?? "Unit kerja"}
        </p>
        <h1 className="mt-3 font-heading text-lg font-semibold tracking-wide uppercase">
          Lembar Disposisi Surat Masuk
        </h1>
        <p className="mt-0.5 text-xs text-black/70 tnum">
          {detail.agenda_number}
        </p>
      </header>

      <table className="mt-5 w-full border-collapse text-sm">
        <tbody>
          <tr>
            <th className="w-[18%] border border-black/40 bg-neutral-100 px-2 py-1.5 text-left align-top text-xs font-semibold uppercase">
              Nomor surat
            </th>
            <td className="w-[32%] border border-black/40 px-2 py-1.5 align-top">
              {detail.letter_number}
            </td>
            <th className="w-[18%] border border-black/40 bg-neutral-100 px-2 py-1.5 text-left align-top text-xs font-semibold uppercase">
              Tanggal surat
            </th>
            <td className="w-[32%] border border-black/40 px-2 py-1.5 align-top">
              {formatFullDate(detail.letter_date)}
            </td>
          </tr>
          <tr>
            <th className="border border-black/40 bg-neutral-100 px-2 py-1.5 text-left align-top text-xs font-semibold uppercase">
              Diterima
            </th>
            <td className="border border-black/40 px-2 py-1.5 align-top">
              {formatFullDate(detail.received_date)}
            </td>
            <th className="border border-black/40 bg-neutral-100 px-2 py-1.5 text-left align-top text-xs font-semibold uppercase">
              Pengirim
            </th>
            <td className="border border-black/40 px-2 py-1.5 align-top">
              {detail.sender}
            </td>
          </tr>
          <tr>
            <th className="border border-black/40 bg-neutral-100 px-2 py-1.5 text-left align-top text-xs font-semibold uppercase">
              Perihal
            </th>
            <td
              colSpan={3}
              className="border border-black/40 px-2 py-1.5 align-top font-medium"
            >
              {detail.subject ?? "-"}
            </td>
          </tr>
          <tr>
            <th className="border border-black/40 bg-neutral-100 px-2 py-1.5 text-left align-top text-xs font-semibold uppercase">
              Klasifikasi
            </th>
            <td className="border border-black/40 px-2 py-1.5 align-top">
              {CLASSIFICATION_LABELS[detail.classification]}
            </td>
            <th className="border border-black/40 bg-neutral-100 px-2 py-1.5 text-left align-top text-xs font-semibold uppercase">
              Status
            </th>
            <td className="border border-black/40 px-2 py-1.5 align-top">
              {LETTER_STATUS_LABELS[detail.status]}
            </td>
          </tr>
          <tr>
            <th className="border border-black/40 bg-neutral-100 px-2 py-1.5 text-left align-top text-xs font-semibold uppercase">
              Unit tujuan
            </th>
            <td className="border border-black/40 px-2 py-1.5 align-top">
              {detail.unit_name ?? "-"}
            </td>
            <th className="border border-black/40 bg-neutral-100 px-2 py-1.5 text-left align-top text-xs font-semibold uppercase">
              Penerima pertama
            </th>
            <td className="border border-black/40 px-2 py-1.5 align-top">
              {detail.addressee_name ?? "-"}
            </td>
          </tr>
          <tr>
            <th className="border border-black/40 bg-neutral-100 px-2 py-1.5 text-left align-top text-xs font-semibold uppercase">
              Pencatat
            </th>
            <td className="border border-black/40 px-2 py-1.5 align-top">
              {detail.registrar_name ?? "-"}
            </td>
            <th className="border border-black/40 bg-neutral-100 px-2 py-1.5 text-left align-top text-xs font-semibold uppercase">
              Dicatat pada
            </th>
            <td className="border border-black/40 px-2 py-1.5 align-top">
              {formatDateTime(detail.created_at)}
            </td>
          </tr>
        </tbody>
      </table>

      <h2 className="mt-6 text-sm font-semibold uppercase">Riwayat disposisi</h2>

      <table className="mt-2 w-full border-collapse text-xs">
        <thead>
          <tr>
            {[
              "Dari",
              "Kepada",
              "Instruksi",
              "Arahan",
              "Batas waktu",
              "Tanggal",
            ].map((label) => (
              <th
                key={label}
                className="border border-black/40 bg-neutral-100 px-2 py-1.5 text-left align-top font-semibold uppercase"
              >
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr>
              <td
                colSpan={6}
                className="border border-black/40 px-2 py-3 text-center text-black/70"
              >
                Belum ada disposisi.
              </td>
            </tr>
          ) : (
            rows.map(({ node, depth }) => (
              <tr key={node.id}>
                <td className="border border-black/40 px-2 py-1.5 align-top">
                  <div
                    style={{ paddingLeft: `${Math.min(depth, 5) * 12}px` }}
                  >
                    {depth > 0 ? (
                      <span className="block text-[0.625rem] text-black/60">
                        Turunan {depth}
                      </span>
                    ) : null}
                    <span className="font-medium">{node.giver_name}</span>
                  </div>
                </td>
                <td className="border border-black/40 px-2 py-1.5 align-top">
                  {node.recipients.length === 0
                    ? "-"
                    : node.recipients.map((recipient) => (
                        <span key={recipient.id} className="block">
                          {recipient.recipient_name}
                        </span>
                      ))}
                </td>
                <td className="border border-black/40 px-2 py-1.5 align-top">
                  {node.instructions.length === 0
                    ? "-"
                    : node.instructions
                        .map((instruction) => instruction.name)
                        .join(", ")}
                </td>
                <td className="border border-black/40 px-2 py-1.5 align-top whitespace-pre-line">
                  {node.note}
                </td>
                <td className="border border-black/40 px-2 py-1.5 align-top whitespace-nowrap">
                  {formatFullDate(node.due_date)}
                </td>
                <td className="border border-black/40 px-2 py-1.5 align-top whitespace-nowrap">
                  {formatDateTime(node.created_at)}
                </td>
              </tr>
            ))
          )}
        </tbody>
      </table>

      <p className="mt-4 text-[0.6875rem] text-black/60">
        Lembar disposisi ini dihasilkan dari WeAct. Tautan berkas pada aplikasi
        berlaku sementara selama sekitar 5 menit.
      </p>

      {confidential ? (
        <p className="mt-5 border-y-2 border-black py-1 text-center text-sm font-bold tracking-[0.4em] uppercase">
          Rahasia
        </p>
      ) : null}
    </main>
  );
}
