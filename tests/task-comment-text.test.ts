import assert from "node:assert/strict";
import test from "node:test";
import {
  activitySentence,
  applyMention,
  findMentionQuery,
  formatFileSize,
  sanitizeFileName,
  splitCommentBody,
} from "../src/lib/task-comment-text.ts";

test("findMentionQuery: mendeteksi mention setelah spasi", () => {
  assert.deepEqual(findMentionQuery("Halo @re", 8), {
    start: 5,
    end: 8,
    query: "re",
  });
});

test("findMentionQuery: mention kosong tepat setelah @", () => {
  assert.deepEqual(findMentionQuery("Halo @", 6), {
    start: 5,
    end: 6,
    query: "",
  });
});

test("findMentionQuery: bukan mention di dalam email", () => {
  assert.equal(findMentionQuery("surel@contoh.id", 15), null);
});

test("findMentionQuery: bukan mention setelah garis miring", () => {
  assert.equal(findMentionQuery("https://contoh.id/@re", 22), null);
});

test("applyMention: mengganti token dan menaruh kursor", () => {
  const query = findMentionQuery("Halo @re", 8);
  assert.ok(query);

  assert.deepEqual(applyMention("Halo @re", query, "Rekan Uji"), {
    value: "Halo @Rekan Uji ",
    caret: 16,
  });
});

test("applyMention: tidak menambah spasi ganda", () => {
  const query = findMentionQuery("Halo @re ", 9);
  assert.ok(query);

  assert.deepEqual(applyMention("Halo @re ", query, "Rekan Uji"), {
    value: "Halo @Rekan Uji ",
    caret: 16,
  });
});

test("splitCommentBody: mention dan tautan dipisah", () => {
  assert.deepEqual(
    splitCommentBody("Halo @Rekan Uji, lihat https://contoh.id/a.", [
      "Rekan Uji",
    ]),
    [
      { type: "text", value: "Halo " },
      { type: "mention", value: "@Rekan Uji", name: "Rekan Uji" },
      { type: "text", value: ", lihat " },
      { type: "link", value: "https://contoh.id/a", href: "https://contoh.id/a" },
      { type: "text", value: "." },
    ],
  );
});

test("splitCommentBody: nama mention terpanjang menang", () => {
  assert.deepEqual(splitCommentBody("@Rekan Uji dan @Rekan", ["Rekan", "Rekan Uji"]), [
    { type: "mention", value: "@Rekan Uji", name: "Rekan Uji" },
    { type: "text", value: " dan " },
    { type: "mention", value: "@Rekan", name: "Rekan" },
  ]);
});

test("splitCommentBody: teks biasa tetap utuh", () => {
  assert.deepEqual(splitCommentBody("Baris satu\nBaris dua", []), [
    { type: "text", value: "Baris satu\nBaris dua" },
  ]);
});

test("splitCommentBody: tautan tetap terdeteksi tanpa mention", () => {
  assert.deepEqual(
    splitCommentBody("Buka https://contoh.id/rekap", []),
    [
      { type: "text", value: "Buka " },
      { type: "link", value: "https://contoh.id/rekap", href: "https://contoh.id/rekap" },
    ],
  );
});

test("formatFileSize: byte, kilobyte, dan megabyte", () => {
  assert.equal(formatFileSize(800), "800 B");
  assert.equal(formatFileSize(1024), "1 KB");
  assert.equal(formatFileSize(1536), "1,5 KB");
  assert.equal(formatFileSize(12345), "12,1 KB");
  assert.equal(formatFileSize(10485760), "10 MB");
});

test("sanitizeFileName: membuang jalur dan karakter aneh", () => {
  assert.equal(sanitizeFileName("../../Rencana Kerja.pdf"), "Rencana-Kerja.pdf");
  assert.equal(sanitizeFileName("nota: rapat (final).docx"), "nota-rapat-final.docx");
  assert.equal(sanitizeFileName("   "), "berkas");
});

test("activitySentence: status memakai label Indonesia", () => {
  const copy = {
    statusLabels: { todo: "Belum mulai", in_progress: "Dikerjakan" },
    priorityLabels: { medium: "Sedang", high: "Tinggi" },
    formatDate: (value: string | null) => value ?? "-",
  };

  assert.equal(
    activitySentence("status", "todo", "in_progress", copy),
    "mengubah status dari Belum mulai ke Dikerjakan",
  );
  assert.equal(
    activitySentence("status", null, "todo", copy),
    "membuat tugas dengan status Belum mulai",
  );
});

test("activitySentence: pelaksana, tenggat, dan prioritas", () => {
  const copy = {
    statusLabels: {},
    priorityLabels: { medium: "Sedang", high: "Tinggi" },
    formatDate: (value: string | null) => (value ? value.split("-").reverse().join("/") : "-"),
  };

  assert.equal(
    activitySentence("assignee", "Penulis Uji", "Rekan Uji", copy),
    "mengganti pelaksana dari Penulis Uji ke Rekan Uji",
  );
  assert.equal(
    activitySentence("assignee", null, "Rekan Uji", copy),
    "menetapkan Rekan Uji sebagai pelaksana",
  );
  assert.equal(
    activitySentence("assignee", "Rekan Uji", null, copy),
    "melepas Rekan Uji dari pelaksana",
  );
  assert.equal(
    activitySentence("due_date", "2026-12-01", "2026-12-03", copy),
    "mengubah tenggat dari 01/12/2026 ke 03/12/2026",
  );
  assert.equal(
    activitySentence("priority", "medium", "high", copy),
    "mengubah prioritas dari Sedang ke Tinggi",
  );
});

test("activitySentence: tautan folder memakai nama folder", () => {
  const copy = {
    statusLabels: {},
    priorityLabels: {},
    formatDate: (value: string | null) => value ?? "-",
  };

  assert.equal(
    activitySentence("folder_link", null, "Arsip Umum", copy),
    "menautkan folder Arsip Umum",
  );
  assert.equal(
    activitySentence("folder_link", null, null, copy),
    "menautkan folder tanpa nama",
  );
  assert.equal(
    activitySentence("folder_unlink", "Arsip Umum", null, copy),
    "melepas tautan folder Arsip Umum",
  );
  assert.equal(
    activitySentence("folder_unlink", null, null, copy),
    "melepas tautan folder tanpa nama",
  );
  assert.equal(
    activitySentence("folder_create_link", null, "Arsip Umum", copy),
    "membuat dan menautkan folder Arsip Umum",
  );
});
