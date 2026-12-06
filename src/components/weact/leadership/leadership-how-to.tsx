"use client";

import { Info } from "lucide-react";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";

const DEFINITIONS = [
  {
    term: "Tugas aktif",
    body: "Tugas berstatus belum dikerjakan atau sedang dikerjakan, tanpa memandang tenggat.",
  },
  {
    term: "Tugas terlambat",
    body: "Tugas aktif yang tenggatnya sudah lewat sebelum hari ini.",
  },
  {
    term: "Diselesaikan dalam periode",
    body: "Tugas berstatus selesai yang tanggal selesainya berada di dalam periode yang dipilih.",
  },
  {
    term: "Tepat waktu",
    body: "Tugas yang selesai di dalam periode dan tanggal selesainya tidak melewati tenggat. Tingkat tepat waktu adalah jumlah tepat waktu dibagi jumlah tugas selesai. Bila belum ada tugas selesai, nilainya ditampilkan sebagai “—”.",
  },
  {
    term: "Proyek berisiko",
    body: "Proyek aktif yang tenggatnya sudah lewat, atau progresnya lebih dari 20 poin di bawah waktu yang sudah berjalan. Progres dihitung dari tugas selesai dibagi seluruh tugas yang tidak dibatalkan.",
  },
  {
    term: "Pengajuan tertunda",
    body: "Pengajuan yang tahap persetujuannya sedang menunggu dan sudah aktif lebih dari 3 hari kerja. Hari kerja dihitung Senin sampai Jumat, tanpa kalender hari libur.",
  },
  {
    term: "Disposisi lewat batas",
    body: "Disposisi aktif yang penerimanya belum menyelesaikan tindak lanjut dan tenggatnya sudah lewat.",
  },
];

export function HowToCalculate() {
  return (
    <Sheet>
      <SheetTrigger asChild>
        <button
          type="button"
          className="inline-flex min-h-9 items-center gap-1 text-xs font-medium text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
        >
          <Info className="size-3.5" aria-hidden="true" />
          Cara menghitung
        </button>
      </SheetTrigger>
      <SheetContent className="w-full overflow-y-auto sm:max-w-md">
        <SheetHeader>
          <SheetTitle>Cara menghitung</SheetTitle>
          <SheetDescription>
            Angka di dashboard ini dihitung dari data tugas, proyek, persetujuan,
            dan disposisi yang boleh Anda lihat.
          </SheetDescription>
        </SheetHeader>

        <dl className="space-y-4 px-4 pb-6">
          {DEFINITIONS.map((item) => (
            <div key={item.term}>
              <dt className="text-sm font-medium text-foreground">
                {item.term}
              </dt>
              <dd className="mt-0.5 text-sm leading-relaxed text-muted-foreground">
                {item.body}
              </dd>
            </div>
          ))}

          <div className="border-t border-border pt-4">
            <dt className="text-sm font-medium text-foreground">Catatan data</dt>
            <dd className="mt-0.5 text-sm leading-relaxed text-muted-foreground">
              Tugas yang dibatalkan tidak dihitung. Surat berklasifikasi Rahasia
              hanya dihitung sebagai angka; perihalnya tidak pernah ditampilkan.
              Sebagian tugas lama tidak memiliki tanggal selesai; tugas itu tidak
              ikut dihitung dalam ketepatan waktu.
            </dd>
          </div>
        </dl>
      </SheetContent>
    </Sheet>
  );
}
