// Uji konkurensi rantai audit: 20 transaksi bersamaan menulis ke audit_logs
// melalui log_event. Setiap panggilan RPC adalah transaksi HTTP sendiri,
// sehingga pg_advisory_xact_lock di audit_append harus membuat rantai tetap
// lurus tanpa cabang.
//
// Jalankan pada database development:
//   node --env-file=.env.development.local supabase/tests/audit_concurrency.mjs
//
// Skrip akan menghapus baris uji di akhir (hanya bila baris uji berada di ujung
// rantai) dan memverifikasi rantai sebagai administrator sebelum dibersihkan.

import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const appEnvironment = process.env.NEXT_PUBLIC_APP_ENV;

if (!url || !serviceKey) {
  throw new Error(
    "Jalankan dengan --env-file yang berisi NEXT_PUBLIC_SUPABASE_URL dan SUPABASE_SERVICE_ROLE_KEY.",
  );
}

if (appEnvironment === "production") {
  throw new Error("Uji konkurensi tidak boleh dijalankan pada produksi.");
}

const projectRef = new URL(url).hostname.split(".")[0];
const keepRows = process.argv.includes("--keep");

const supabase = createClient(url, serviceKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

function runSql(sql) {
  const directory = mkdtempSync(path.join(tmpdir(), "weact-audit-"));
  const file = path.join(directory, "query.sql");
  writeFileSync(file, sql, "utf8");

  let output;

  try {
    output = execFileSync(
      "npx",
      [
        "supabase",
        "db",
        "query",
        `--remote=${projectRef}`,
        "--yes",
        "--file",
        file,
      ],
      { encoding: "utf8", maxBuffer: 10 * 1024 * 1024, shell: true },
    );
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }

  const start = output.indexOf("{");
  if (start === -1) {
    throw new Error(`Keluaran SQL tidak dikenali: ${output.slice(0, 400)}`);
  }

  return JSON.parse(output.slice(start));
}

function assert(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

const { data: admin, error: adminError } = await supabase
  .from("profiles")
  .select("id")
  .eq("role", "kepala_kantor")
  .eq("is_active", true)
  .limit(1)
  .maybeSingle();

assert(!adminError, `Gagal membaca administrator: ${adminError?.message}`);
assert(admin, "Tidak ada administrator aktif untuk verifikasi rantai.");

const { data: before, error: beforeError } = await supabase
  .from("audit_logs")
  .select("id")
  .order("id", { ascending: false })
  .limit(1)
  .maybeSingle();

assert(!beforeError, `Gagal membaca ujung rantai: ${beforeError?.message}`);

const runId = `conc-${Date.now()}`;
const total = 20;

const startedAt = Date.now();
const results = await Promise.all(
  Array.from({ length: total }, (_, index) =>
    supabase.rpc("log_event", {
      p_action: "update",
      p_entity_type: "concurrency_test",
      p_entity_id: `${runId}-${index}`,
      p_actor_name: "Uji konkurensi",
      p_changed_fields: ["concurrent"],
      p_old_values: { index },
      p_new_values: { index: index + 1 },
    }),
  ),
);
const elapsedMs = Date.now() - startedAt;

const failures = results.filter((result) => result.error);
assert(
  failures.length === 0,
  `Gagal menulis ${failures.length} baris: ${failures[0]?.error?.message}`,
);

const ids = results.map((result) => Number(result.data)).sort((a, b) => a - b);
assert(new Set(ids).size === total, "ID audit uji tidak unik.");

const minId = Math.min(...ids);
const maxId = Math.max(...ids);

const { data: rows, error: rowsError } = await supabase
  .from("audit_logs")
  .select("id, prev_hash, row_hash, entity_type")
  .gte("id", before?.id ?? minId)
  .lte("id", maxId)
  .order("id", { ascending: true });

assert(!rowsError, `Gagal membaca rantai: ${rowsError?.message}`);
assert(rows && rows.length > 0, "Rantai audit kosong.");

for (let index = 1; index < rows.length; index += 1) {
  assert(
    rows[index].prev_hash === rows[index - 1].row_hash,
    `Rantai bercabang di id ${rows[index].id}.`,
  );
}

const hashCount = new Set(rows.map((row) => row.row_hash)).size;
assert(hashCount === rows.length, "Ada row_hash duplikat di rantai.");

const verifySql = `begin;
set local request.jwt.claims = '{"sub":"${admin.id}","role":"authenticated"}';
select checked_count, is_valid, first_broken_id
from public.verify_audit_chain(${minId}, ${maxId});`;
const verification = runSql(verifySql);
const check = verification.rows?.[0];

assert(check, "Verifikasi rantai tidak mengembalikan hasil.");
assert(
  check.is_valid === true,
  `Rantai tidak valid; id rusak pertama: ${check.first_broken_id}.`,
);
assert(
  check.checked_count >= total,
  `Hanya ${check.checked_count} baris yang diperiksa.`,
);

let cleaned = false;

if (!keepRows) {
  const { data: tail } = await supabase
    .from("audit_logs")
    .select("id")
    .order("id", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (tail?.id === maxId) {
    const cleanup = runSql(`begin;
alter table public.audit_logs disable trigger audit_logs_no_delete;
delete from public.audit_logs
where entity_type = 'concurrency_test'
  and entity_id like '${runId}-%';
alter table public.audit_logs enable trigger audit_logs_no_delete;
commit;`);
    assert(
      !cleanup.error,
      `Gagal membersihkan baris uji: ${cleanup.error?.message}`,
    );
    cleaned = true;
  } else {
    console.warn(
      "Baris uji bukan lagi ujung rantai; pembersihan dilewati. Hapus manual bila perlu.",
    );
  }
}

console.log(
  JSON.stringify(
    {
      ok: true,
      project_ref: projectRef,
      concurrent_writes: total,
      elapsed_ms: elapsedMs,
      first_id: minId,
      last_id: maxId,
      checked_count: check.checked_count,
      chain_valid: check.is_valid,
      cleaned,
    },
    null,
    2,
  ),
);
