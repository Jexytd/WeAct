// Seed keanggotaan organisasi untuk data contoh dev.
//
// Skrip ini BUKAN bagian dari migrasi. Jalankan hanya terhadap WeAct Dev:
//   node --env-file=.env.development.local scripts/seed-org-memberships.mjs
//
// Skenario contoh:
// - Andi (kepala_kantor) memegang jabatan Kepala, sudah berakhir kemarin.
// - Siti memegang Plt. Kepala (berperiode) sekaligus Ketua Subbagian Umum/TU,
//   sehingga panel Pimpinan menampilkan Plt. berperiode dan profilnya
//   menampilkan dua keanggotaan aktif.
// - Budi, Dewi, Yusuf menjadi anggota Subbagian Umum/TU.
// - Maya menjadi Ketua Tim PTI; Fajar anggota PTI; Rina anggota PSS.
//
// Idempoten: keanggotaan dengan pegawai + jabatan + node yang sama dilewati.

import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

if (!url || !key) {
  throw new Error(
    "Butuh NEXT_PUBLIC_SUPABASE_URL dan NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY.",
  );
}

if (!url.includes("jcwzzbhnnogniygqcapn")) {
  throw new Error(
    `Skrip ini hanya untuk WeAct Dev, bukan ${url}. Periksa .env.development.local.`,
  );
}

const ADMIN_EMAIL = "andi@weact.test";
const ADMIN_PASSWORD = "WeactDev2026!";

function localDate(offsetDays = 0) {
  const date = new Date();
  date.setDate(date.getDate() + offsetDays);
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

const admin = createClient(url, key, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const signIn = await admin.auth.signInWithPassword({
  email: ADMIN_EMAIL,
  password: ADMIN_PASSWORD,
});

if (signIn.error) {
  throw new Error(`Gagal masuk ${ADMIN_EMAIL}: ${signIn.error.message}`);
}

async function load(table, columns) {
  const { data, error } = await admin.from(table).select(columns);
  if (error) throw new Error(`Gagal membaca ${table}: ${error.message}`);
  return data ?? [];
}

const [profiles, units, teams, positions, memberships] = await Promise.all([
  load("profiles", "id, email"),
  load("units", "id, code"),
  load("teams", "id, code, unit_id"),
  load("positions", "id, code, scope, is_leader"),
  load("org_memberships", "user_id, position_id, unit_id, team_id, start_date, end_date"),
]);

const profileByEmail = new Map(profiles.map((row) => [row.email, row]));
const unitByCode = new Map(units.map((row) => [row.code, row]));
const teamByCode = new Map(teams.map((row) => [row.code, row]));
const positionByCode = new Map(positions.map((row) => [row.code, row]));

function requireRow(map, code, label) {
  const row = map.get(code);
  if (!row) throw new Error(`${label} dengan kode ${code} tidak ditemukan.`);
  return row;
}

const plan = [
  {
    email: "andi@weact.test",
    position: "KEPALA",
    start: "2024-01-01",
    end: localDate(-1),
    primary: true,
    note: "Kepala definitif (contoh dev), berakhir sebelum Plt. aktif.",
  },
  {
    email: "siti@weact.test",
    position: "KETUA-UMUM",
    unit: "UMUM",
    start: localDate(0),
    end: null,
    primary: false,
    note: "Ketua Subbagian Umum/TU.",
  },
  {
    email: "siti@weact.test",
    position: "PLT-KEPALA",
    start: localDate(0),
    end: localDate(90),
    primary: true,
    note: "Plt. Kepala (contoh dev), periode 90 hari.",
  },
  {
    email: "budi@weact.test",
    position: "ANGGOTA-UMUM",
    unit: "UMUM",
    start: "2024-01-01",
    end: null,
    primary: true,
    note: null,
  },
  {
    email: "dewi@weact.test",
    position: "ANGGOTA-UMUM",
    unit: "UMUM",
    start: "2024-01-01",
    end: null,
    primary: true,
    note: "Dipindahkan dari Subbagian Tata Usaha lama.",
  },
  {
    email: "yusuf@weact.test",
    position: "ANGGOTA-UMUM",
    unit: "UMUM",
    start: "2024-01-01",
    end: null,
    primary: true,
    note: "Dipindahkan dari Subbagian Keuangan lama.",
  },
  {
    email: "maya@weact.test",
    position: "KETUA-TIM",
    team: "PTI",
    start: "2024-01-01",
    end: null,
    primary: true,
    note: null,
  },
  {
    email: "fajar@weact.test",
    position: "ANGGOTA-TIM",
    team: "PTI",
    start: "2024-01-01",
    end: null,
    primary: true,
    note: "Anggota Tim Kerja PTI.",
  },
  {
    email: "rina@weact.test",
    position: "ANGGOTA-TIM",
    team: "PSS",
    start: "2024-01-01",
    end: null,
    primary: true,
    note: "Anggota Tim Pembinaan Statistik Sektoral.",
  },
];

let created = 0;
let skipped = 0;

for (const entry of plan) {
  const profile = requireRow(profileByEmail, entry.email, "Profil");
  const position = requireRow(positionByCode, entry.position, "Jabatan");

  let unitId = null;
  let teamId = null;

  if (position.scope === "unit") {
    unitId = entry.unit ? requireRow(unitByCode, entry.unit, "Unit").id : null;
  } else if (position.scope === "team") {
    const team = requireRow(teamByCode, entry.team, "Tim");
    teamId = team.id;
    unitId = team.unit_id;
  }

  const already = memberships.some(
    (row) =>
      row.user_id === profile.id &&
      row.position_id === position.id &&
      row.unit_id === unitId &&
      row.team_id === teamId,
  );

  if (already) {
    skipped += 1;
    console.log(`Lewati ${entry.email} — ${entry.position} sudah ada.`);
    continue;
  }

  const { data, error } = await admin.rpc("save_org_membership", {
    p_user_id: profile.id,
    p_unit_id: unitId,
    p_team_id: teamId,
    p_position_id: position.id,
    p_is_primary: entry.primary,
    p_start_date: entry.start,
    p_end_date: entry.end,
    p_note: entry.note,
    p_replace_current_leader: false,
  });

  if (error) {
    throw new Error(
      `Gagal menyimpan ${entry.email} — ${entry.position}: ${error.message}`,
    );
  }

  created += 1;
  console.log(`Buat ${entry.email} — ${entry.position} (${data}).`);
}

const { data: active, error: activeError } = await admin.rpc(
  "active_memberships",
  { p_user: profileByEmail.get(ADMIN_EMAIL).id },
);

if (activeError) {
  throw new Error(`Gagal membaca keanggotaan aktif: ${activeError.message}`);
}

console.log(
  `\nSelesai: ${created} keanggotaan dibuat, ${skipped} dilewati. ` +
    `Andi memiliki ${active?.length ?? 0} keanggotaan aktif.`,
);
