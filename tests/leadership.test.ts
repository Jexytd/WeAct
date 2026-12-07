import assert from "node:assert/strict";
import test from "node:test";
import {
  LEADERSHIP_PERIOD_LABELS,
  LEADERSHIP_SECTIONS,
  buildCsv,
  elapsedPercent,
  flattenUnitTree,
  formatDelta,
  formatNumber,
  formatPercent,
  formatPeriodContext,
  formatPeriodRange,
  formatPeriodSlug,
  isHighWorkload,
  leadershipHref,
  leadershipQuery,
  listHref,
  median,
  parseLeadershipParams,
  projectRiskState,
  todayJakarta,
  unitFileCode,
  type LeadershipParams,
  type LeadershipUnit,
} from "../src/lib/leadership.ts";

const UNIT_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1";
const UNIT_B = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2";

function params(overrides: Partial<LeadershipParams> = {}): LeadershipParams {
  return {
    period: "bulan",
    periodStart: "2026-12-01",
    periodEnd: "2026-12-31",
    unitId: null,
    teamId: null,
    includeChildren: true,
    customFrom: null,
    customTo: null,
    ...overrides,
  };
}

function unit(
  id: string,
  name: string,
  parentId: string | null,
  sortOrder = 0,
): LeadershipUnit {
  return {
    id,
    name,
    short_name: null,
    parent_id: parentId,
    sort_order: sortOrder,
  };
}

test("parseLeadershipParams: default bulan ini dan sub-unit aktif", () => {
  const result = parseLeadershipParams({}, "2026-12-05");

  assert.equal(result.period, "bulan");
  assert.equal(result.periodStart, "2026-12-01");
  assert.equal(result.periodEnd, "2026-12-31");
  assert.equal(result.unitId, null);
  assert.equal(result.includeChildren, true);
});

test("parseLeadershipParams: minggu, triwulan, tahun, dan kustom", () => {
  const week = parseLeadershipParams({ periode: "minggu" }, "2026-12-05");
  assert.equal(week.periodStart, "2026-11-30");
  assert.equal(week.periodEnd, "2026-12-06");

  const quarter = parseLeadershipParams({ periode: "triwulan" }, "2026-12-05");
  assert.equal(quarter.periodStart, "2026-10-01");
  assert.equal(quarter.periodEnd, "2026-12-31");

  const year = parseLeadershipParams({ periode: "tahun" }, "2026-12-05");
  assert.equal(year.periodStart, "2026-01-01");
  assert.equal(year.periodEnd, "2026-12-31");

  const custom = parseLeadershipParams(
    { periode: "kustom", dari: "2026-11-01", sampai: "2026-11-15" },
    "2026-12-05",
  );
  assert.equal(custom.periodStart, "2026-11-01");
  assert.equal(custom.periodEnd, "2026-11-15");
  assert.equal(custom.customFrom, "2026-11-01");
  assert.equal(custom.customTo, "2026-11-15");
});

test("parseLeadershipParams: rentang kustom tidak valid kembali ke bulan ini", () => {
  const result = parseLeadershipParams(
    { periode: "kustom", dari: "2026-12-20", sampai: "2026-12-01" },
    "2026-12-05",
  );

  assert.equal(result.periodStart, "2026-12-01");
  assert.equal(result.periodEnd, "2026-12-31");
  assert.equal(result.customFrom, "2026-12-20");
  assert.equal(result.customTo, "2026-12-01");
});

test("parseLeadershipParams: unit tidak valid diabaikan dan sub=0 mematikan sub-unit", () => {
  const invalid = parseLeadershipParams({ unit: "bukan-uuid" }, "2026-12-05");
  assert.equal(invalid.unitId, null);

  const valid = parseLeadershipParams(
    { unit: UNIT_A, sub: "0" },
    "2026-12-05",
  );
  assert.equal(valid.unitId, UNIT_A);
  assert.equal(valid.includeChildren, false);
});

test("formatPeriodRange: satu hari, satu bulan, satu tahun, dan lintas tahun", () => {
  assert.equal(formatPeriodRange("2026-12-05", "2026-12-05"), "5 Desember 2026");
  assert.equal(formatPeriodRange("2026-12-01", "2026-12-05"), "1–5 Desember 2026");
  assert.equal(
    formatPeriodRange("2026-11-28", "2026-12-03"),
    "28 Nov – 3 Des 2026",
  );
  assert.equal(
    formatPeriodRange("2025-12-28", "2026-01-03"),
    "28 Des 2025 – 3 Jan 2026",
  );
  assert.equal(formatPeriodRange("bukan-tanggal", "2026-12-05"), "-");
});

test("formatPeriodContext: menandai periode saat ini", () => {
  const today = todayJakarta();
  const current = formatPeriodContext(
    params({ periodStart: today, periodEnd: today }),
  );
  assert.match(current, /^Saat ini: /);

  const past = formatPeriodContext(
    params({ periodStart: "2020-01-01", periodEnd: "2020-01-31" }),
  );
  assert.match(past, /^Periode: /);
});

test("formatPeriodSlug: dipakai pada nama berkas ekspor", () => {
  assert.equal(
    formatPeriodSlug(params({ periodStart: "2026-12-01", periodEnd: "2026-12-31" })),
    "2026-12-01_2026-12-31",
  );
});

test("formatNumber dan formatPercent: format Indonesia dan nilai kosong", () => {
  assert.equal(formatNumber(1234), "1.234");
  assert.equal(formatNumber(0), "0");
  assert.equal(formatNumber(null), "—");

  assert.equal(formatPercent(87.5), "87,5%");
  assert.equal(formatPercent(100), "100%");
  assert.equal(formatPercent(0), "0%");
  assert.equal(formatPercent(null), "—");
});

test("formatDelta: arah perubahan dalam poin persentase", () => {
  assert.equal(
    formatDelta(80, 50),
    "+30% poin dari periode sebelumnya",
  );
  assert.equal(
    formatDelta(50, 80),
    "−30% poin dari periode sebelumnya",
  );
  assert.equal(formatDelta(50, 50), "Sama dengan periode sebelumnya");
  assert.equal(formatDelta(null, 50), null);
  assert.equal(formatDelta(50, null), null);
});

test("median dan isHighWorkload: ambang 1,5 kali median unit", () => {
  assert.equal(median([]), 0);
  assert.equal(median([3]), 3);
  assert.equal(median([1, 3, 5]), 3);
  assert.equal(median([1, 3, 5, 9]), 4);

  assert.equal(isHighWorkload(7, 4), true);
  assert.equal(isHighWorkload(6, 4), false);
  assert.equal(isHighWorkload(1, 0), false);
});

test("elapsedPercent: waktu berjalan proyek", () => {
  assert.equal(
    elapsedPercent("2026-12-01", "2026-12-11", "2026-12-06"),
    50,
  );
  assert.equal(
    elapsedPercent("2026-12-01", "2026-12-11", "2026-12-20"),
    100,
  );
  assert.equal(
    elapsedPercent("2026-12-01", "2026-12-11", "2026-11-20"),
    0,
  );
  assert.equal(elapsedPercent("bukan", "2026-12-11", "2026-12-06"), 0);
});

test("projectRiskState: lewat tenggat, progres tertinggal, dan aman", () => {
  const late = projectRiskState({
    status: "active",
    start_date: "2026-11-01",
    due_date: "2026-11-30",
    progress_percent: 90,
    today: "2026-12-05",
  });
  assert.equal(late.atRisk, true);
  assert.equal(late.remainingDays, -5);
  assert.equal(late.elapsed, 100);

  const behind = projectRiskState({
    status: "active",
    start_date: "2026-11-01",
    due_date: "2026-12-31",
    progress_percent: 20,
    today: "2026-12-05",
  });
  assert.equal(behind.atRisk, true);

  const safe = projectRiskState({
    status: "active",
    start_date: "2026-11-01",
    due_date: "2026-12-31",
    progress_percent: 40,
    today: "2026-12-05",
  });
  assert.equal(safe.atRisk, false);

  const done = projectRiskState({
    status: "done",
    start_date: "2026-11-01",
    due_date: "2026-11-30",
    progress_percent: 0,
    today: "2026-12-05",
  });
  assert.equal(done.atRisk, false);
});

test("unitFileCode: kode unit untuk nama berkas", () => {
  const units = [
    { ...unit(UNIT_A, "Bagian Umum", null), short_name: "Bag. Umum" },
    { ...unit(UNIT_B, "Sub Bagian Keuangan", null), short_name: null },
  ];

  assert.equal(unitFileCode(units, null), "semua-unit");
  assert.equal(unitFileCode(units, UNIT_A), "bag-umum");
  assert.equal(unitFileCode(units, UNIT_B), "sub-bagian-keuangan");
  assert.equal(
    unitFileCode([{ ...unit("x", "Nama Unit Yang Sangat Panjang Sekali Untuk Berkas", null) }], "x"),
    "nama-unit-yang-sangat-panjang-sekali-unt",
  );
});

test("flattenUnitTree: urutan induk lalu anak dan penyaringan unit", () => {
  const units = [
    unit(UNIT_A, "Induk", null, 1),
    unit(UNIT_B, "Anak", UNIT_A, 1),
    unit("cccccccc-cccc-4ccc-8ccc-ccccccccccc3", "Anak Kedua", UNIT_A, 2),
  ];

  const flat = flattenUnitTree(units);
  assert.deepEqual(
    flat.map((entry) => [entry.name, entry.depth]),
    [
      ["Induk", 0],
      ["Anak", 1],
      ["Anak Kedua", 1],
    ],
  );

  const filtered = flattenUnitTree(units, new Set([UNIT_A, UNIT_B]));
  assert.deepEqual(
    filtered.map((entry) => entry.name),
    ["Induk", "Anak"],
  );
});

test("leadershipQuery dan leadershipHref: periode, unit, dan sub-unit", () => {
  const current = params({ unitId: UNIT_A });

  assert.equal(
    leadershipQuery(current),
    `periode=bulan&unit=${UNIT_A}`,
  );
  assert.equal(
    leadershipHref(current),
    `/pimpinan?periode=bulan&unit=${UNIT_A}`,
  );

  const withoutChildren = params({ unitId: UNIT_A, includeChildren: false });
  assert.equal(
    leadershipQuery(withoutChildren),
    `periode=bulan&unit=${UNIT_A}&sub=0`,
  );

  const custom = params({
    period: "kustom",
    periodStart: "2026-11-01",
    periodEnd: "2026-11-15",
  });
  assert.equal(
    leadershipQuery(custom),
    "periode=kustom&dari=2026-11-01&sampai=2026-11-15",
  );
});

test("listHref: membawa konteks dashboard dan saringan tambahan", () => {
  const current = params({ unitId: UNIT_A });

  assert.equal(
    listHref("/tugas", current, { status: "terlambat" }),
    `/tugas?unit=${UNIT_A}&sub=1&status=terlambat`,
  );

  assert.equal(
    listHref("/proyek", params({ includeChildren: false }), {
      risiko: "1",
      kosong: null,
    }),
    "/proyek?sub=0&risiko=1",
  );
});

test("buildCsv: BOM, CRLF, dan kutipan sel", () => {
  const csv = buildCsv(
    ["Unit", "Nilai", "Keterangan"],
    [
      ["Bagian Umum", 12, null],
      ['Nama, dengan koma', 3.5, 'Kutipan "uji"'],
    ],
  );

  assert.equal(csv.startsWith("\uFEFF"), true);
  assert.equal(csv.includes("\r\n"), true);
  assert.equal(
    csv,
    '\uFEFFUnit,Nilai,Keterangan\r\nBagian Umum,12,\r\n"Nama, dengan koma",3.5,"Kutipan ""uji"""\r\n',
  );
});

test("label periode dan bagian ekspor tersedia lengkap", () => {
  assert.equal(LEADERSHIP_PERIOD_LABELS.bulan, "Bulan ini");
  assert.deepEqual(LEADERSHIP_SECTIONS, [
    "ringkasan",
    "perbandingan-unit",
    "beban-kerja",
    "proyek-risiko",
  ]);
});
