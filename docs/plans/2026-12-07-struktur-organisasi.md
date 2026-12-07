# Rencana Restrukturisasi Struktur Organisasi WeAct

Tanggal: 2026-12-07
Branch: `feature/struktur-organisasi`
Basis: `feature/peran-akses` (`c193d53`)
Lingkungan: dev `jcwzzbhnnogniygqcapn`; produksi tidak disentuh.

## 1. Ruang lingkup

Yang dikerjakan hanya model organisasi: Unit, Tim, Jabatan, dan Keanggotaan,
beserta seed, akses tugas/disposisi/persetujuan, dashboard pimpinan, UI
Organisasi/Pengguna, dan dokumentasi deploy. Di luar cakupan: impor pegawai
massal, penonaktifan otomatis akhir magang, SKP/KPI, serta struktur
provinsi/pusat.

Peran sistem (`profiles.role`, `profiles.role_id`, `user_roles`,
`app_metadata`) tetap menjadi sumber hak akses. `positions.default_role` hanya
saran; perubahan peran tetap aksi eksplisit administrator dan tercatat audit.

## 2. Temuan Step 0

### 2.1 Git dan worktree

- Worktree utama `C:\Users\naufa\Desktop\WeAct` berada di
  `fix/dashboard-empty-state` (`f823b90`) dengan perubahan dashboard yang belum
  di-commit. Perubahan itu tidak boleh tercampur.
- Worktree basis `feature/peran-akses` berada di
  `...\weact-feature-peran-akses` (`c193d53`), bersih selain dua berkas
  untracked `.opencode-*.sql`.
- Worktree baru: `...\weact-feature-struktur-organisasi`, branch
  `feature/struktur-organisasi`, dibuat dari `feature/peran-akses`.

### 2.2 Skema saat ini

- `units`: `id`, `name`, `short_name`, `parent_id`, `sort_order`, timestamps.
  Belum ada `code` dan `is_active`.
- `positions`: memakai `title` (bukan `name`), `unit_id`, `parent_id`,
  `sort_order`. Belum ada `code`, `scope`, `is_leader`, `is_acting`,
  `default_role`, `is_active`.
- `profiles`: sudah memiliki `role`, `role_id` (dari `feature/peran-akses`),
  `unit_id`, `position_id`. `role_id` NOT NULL.
- Belum ada tabel `teams` dan `org_memberships`.
- `tasks`: belum ada `team_id`; `unit_id` NOT NULL.
- `approval_flow_steps.approver_type` saat ini:
  `direct_manager`, `parent_unit_manager`, `specific_user`,
  `position_in_unit`, `project_lead`.

### 2.3 Data dev

| Entitas | Jumlah | Catatan |
| --- | ---: | --- |
| Unit | 5 | Sekretariat, Bidang Program, Subbagian TU/Keuangan/Perencanaan |
| Jabatan | 5 | Semua `unit_id` terisi, `parent_id` NULL |
| Profil | 8 | 8 akun auth |
| Tugas | 31 | 21 Sekretariat, 3 Bidang Program, 4 Subbagian TU, 3 Keuangan |
| Surat masuk | 7 | 6 Sekretariat, 1 Keuangan |
| Proyek | 6 | 5 Sekretariat, 1 Bidang Program, 1 Subbagian TU |
| Folder dokumen | 2 | 1 Sekretariat, 1 Bidang Program |
| Alur persetujuan | 5 | Semua `unit_id` NULL (global) |
| Pengajuan persetujuan | 8 | Semua `unit_id` Sekretariat |
| Registrar surat | 1 | Sekretariat |
| Audit viewer | 1 | Sekretariat |

Alur "Persetujuan Umum" sudah dipakai 4 pengajuan. Alur itu tidak boleh
diubah. Bila perlu contoh alur baru, buat lewat mekanisme duplikasi.

### 2.4 Data produksi

- `units=0`, `positions=0`, `profiles=1` (`admin@weact.com`,
  `kepala_kantor`, `unit_id NULL`, `position_id NULL`), `tasks=0`,
  `dispositions=0`, `approval_requests=0`.
- Migrasi produksi berhenti di `20261211590000`; `20261212000000` (peran akses)
  belum diterapkan. Karena itu urutan deploy wajib
  `peran-akses` lalu `struktur-organisasi`.

### 2.5 Fungsi dan RLS yang terdampak

- `can_access_unit(target)`: unit sendiri + turunan. Menjadi fallback lama.
- `is_leader()`: hanya melihat role, bukan jabatan/keanggotaan.
- `can_create_tasks`, `can_assign_to`, `can_view_task`, `can_edit_task`:
  berbasis role/unit, belum mengenal tim.
- `create_disposition`: penerima divalidasi dengan
  `is_admin() or can_access_unit(v_profile.unit_id)`.
- `approval_direct_manager`: memakai `positions.parent_id`, peringkat role,
  lalu pimpinan unit induk. Harus menjadi hierarki tim -> unit -> organisasi.
- `approval_parent_unit_manager`: memakai pimpinan unit induk.
- `resolve_approval_step`: mendukung lima tipe lama; perlu dua tipe baru.
- `leadership_scope_units` / `leadership_units` dan RPC dashboard lain:
  cakupan berbasis unit/role, belum tim.
- `protect_profile_fields`: sudah melindungi `unit_id`, `position_id`,
  `role`, `role_id`, `email`, `is_active` dari perubahan sendiri.
- Audit `audit_units`/`audit_positions` sudah ada; `teams` dan
  `org_memberships` belum.

### 2.6 UI dan aksi yang terdampak

- `src/app/(_authenticated)/organisasi/page.tsx`, `actions.ts`,
  `src/components/weact/org/*`: CRUD unit/jabatan/peran dan bagan lama.
- `src/app/(_authenticated)/pengguna/*`: form membuat/mengubah pengguna masih
  menulis `unit_id`/`position_id` langsung.
- `src/app/(_authenticated)/tugas/actions.ts`,
  `src/components/weact/tasks/task-form-dialog.tsx`: belum ada field Tim.
- `src/lib/dispositions.server.ts`, aksi disposisi: penerima difilter dengan
  subtree unit.
- `src/lib/approvals.server.ts`, `src/lib/approvals.ts`,
  `src/components/weact/approvals/*`: label/tipe approver lama.
- `src/lib/leadership.server.ts`, `src/app/(_authenticated)/pimpinan/page.tsx`,
  komponen dashboard: pemilih unit datar.
- `src/lib/org.ts`, `src/lib/database.types.ts`: tipe organisasi lama.

## 3. Model dan aturan yang dipakai

### 3.1 Entitas

- **Unit** (`units`): tingkat organisasi; kode unik, urutan, status aktif.
  Seed awal semuanya puncak (`parent_id NULL`).
- **Tim** (`teams`): selalu milik satu unit (`unit_id NOT NULL`); kode unik.
- **Jabatan** (`positions`): template jabatan dengan `scope`
  `organization`/`unit`/`team`, `is_leader`, `is_acting`, `default_role`.
  Jabatan tidak menyimpan unit/tim; unit/tim melekat pada keanggotaan.
- **Keanggotaan** (`org_memberships`): menghubungkan pengguna, unit, tim,
  jabatan, periode, dan penanda utama.

### 3.2 Validasi scope

- `scope='organization'`: `unit_id` dan `team_id` harus NULL.
- `scope='unit'`: `unit_id` wajib, `team_id` NULL.
- `scope='team'`: `team_id` wajib, `unit_id` wajib dan sama dengan
  `teams.unit_id`.
- Pimpinan adalah jabatan `organization`; tidak dimasukkan ke tim.

### 3.3 Keaktifan dan periode

Keanggotaan dianggap aktif bila `end_date IS NULL OR end_date >= CURRENT_DATE`.
Mengakhiri keanggotaan mengisi `end_date`, bukan menghapus baris.

Karena `CURRENT_DATE` tidak immutable, unique parsial murni tidak cukup untuk
periode bertanggal. Implementasi:
- partial unique index untuk kasus `end_date IS NULL` (jaminan keras);
- trigger validasi untuk seluruh keanggotaan yang aktif saat ini, termasuk
  yang `end_date`-nya di masa depan.

### 3.4 Keunikan yang dijaga

1. Satu keanggotaan utama aktif per pengguna.
2. Satu pemimpin aktif per tim (jabatan `is_leader`, scope `team`).
3. Satu pemimpin aktif per unit (jabatan `is_leader`, scope `unit`).
4. Satu pimpinan organisasi aktif: Kepala ATAU Plt. (scope `organization`).
5. Tidak ada keanggotaan aktif duplikat (pengguna + unit + tim + jabatan).
6. Plt. organisasi ditolak bila Kepala definitif masih aktif; UI menawarkan
   akhiri dulu.

### 3.5 Turunan profil

`profiles.unit_id` dan `profiles.position_id` adalah turunan keanggotaan
utama aktif. Trigger `sync_profile_from_membership` mengisi keduanya setelah
insert/update/delete keanggotaan. Tidak ada jalur tulis klien langsung:
trigger `protect_profile_fields` tetap ada dan privilege UPDATE kolom
`unit_id`/`position_id` dicabut dari `authenticated`/`anon`.

## 4. Pemetaan data lama (dev)

| Data lama | Perlakuan | Alasan |
| --- | --- | --- |
| Unit `Sekretariat` | jadikan `UMUM`, nama "Umum", singkat "Umum/TU", `parent_id NULL`, aktif | Satu-satunya unit administrasi umum; mempertahankan 21 tugas, 5 profil, 6 surat, registrar, audit viewer |
| Unit `Bidang Program` | jadikan `TEKNIS`, nama "Teknis", `parent_id NULL`, aktif | Bidang teknis; mempertahankan 3 tugas, 1 profil, folder proyek |
| Subbagian Tata Usaha | nonaktifkan, `parent_id NULL`, kode `LEGACY-TU`; tugas/proyek dipindah ke `UMUM` | Turunan Sekretariat, bukan unit baru |
| Subbagian Keuangan | nonaktifkan, kode `LEGACY-KEUANGAN`; 3 tugas + 1 surat dipindah ke `UMUM` | Turunan Sekretariat |
| Subbagian Perencanaan | nonaktifkan, kode `LEGACY-PERENCANAAN` | Tidak ada referensi |
| 5 jabatan lama | pertahankan (tidak dihapus), beri kode `LEGACY-*`, `is_active=false` | Profil masih mereferensikan; akan diganti keanggotaan baru |
| Profil dev | diarahkan ke unit baru lewat keanggotaan contoh terpisah | Tidak membuat akun baru |

Pemetaan unit dijalankan sebagai bagian migrasi data dengan pencocokan nama dan
kondisi `code IS NULL`, sehingga aman dan idempoten. Pemindahan referensi
tugas/surat/proyek dari subbagian ke `UMUM` juga kondisional pada nama unit
lama; di produksi tidak ada baris yang cocok.

Keanggotaan contoh untuk 8 profil dev (Andi -> PIMPINAN/Kepala, Siti ->
UMUM/Ketua Umum, staf -> UMUM/Anggota Umum, Maya -> TEKNIS/PTI/Ketua Tim,
Rina -> TEKNIS/NERWILIS-UKP/Anggota Tim, satu profil dengan dua keanggotaan)
disiapkan sebagai skrip dev terpisah, bukan bagian migrasi, agar produksi tidak
mendapat keanggotaan fiktif.

## 5. Rencana dampak per modul

### 5.1 Database dan migrasi

Berkas baru:
1. `supabase/migrations/20261213000000_org_structure_schema.sql`
   - tambah `units.code` (nullable sementara), `units.is_active`;
   - tabel `teams` + index;
   - tambah `positions.code`, `scope`, `is_leader`, `is_acting`,
     `default_role`, `is_active`;
   - tabel `org_memberships` + index + constraint periode;
   - tipe enum `position_scope`;
   - helper `active_memberships`, `is_org_leader`, `led_unit_ids`,
     `led_team_ids`, `leadership_scope_user_ids`, `primary_membership`,
     `team_leader_id`, `unit_leader_id`, `org_leader_id`;
   - trigger validasi scope/keunikan, trigger sinkronisasi profil, trigger
     `updated_at`;
   - RLS: select authenticated; write hanya `can_manage_org()`.
2. `supabase/migrations/20261213010000_org_structure_seed.sql`
   - backfill kode unit/jabatan lama, pemetaan Sekretariat/Bidang Program,
     pemindahan referensi subbagian, penonaktifan baris lama;
   - insert unit `PIMPINAN`, `UMUM`, `MAGANG`, `TEKNIS` dengan
     `ON CONFLICT (code) DO NOTHING`;
   - insert 10 tim di `TEKNIS`;
   - insert 7 jabatan seed;
   - set `units.code`/`positions.code` NOT NULL dan unique setelah backfill.
3. `supabase/migrations/20261213020000_org_structure_access.sql`
   - `tasks.team_id` + trigger kesesuaian unit;
   - ganti `can_assign_to`, `can_create_tasks`, `can_view_task`,
     `can_edit_task`, RLS tasks;
   - ganti `create_disposition` dan filter penerima;
   - tambah nilai enum `team_leader`, `org_leader`, ubah check constraint,
     `approval_direct_manager`, `approval_parent_unit_manager`,
     `resolve_approval_step`, validasi alur;
   - `letter_registrars`: bantuan default anggota UMUM (tetap eksplisit admin);
   - dashboard: parameter tim + cakupan pimpinan;
   - trigger audit `teams`, `org_memberships`, pemetaan `audit_unit_for`.

### 5.2 Tugas

- `tasks.team_id NULL` -> `teams(id) ON DELETE SET NULL`.
- Trigger memastikan `unit_id = teams.unit_id` bila tim diisi.
- Server action: bila tim dipilih, unit mengikuti tim; PIC wajib anggota aktif
  tim tersebut; ketua tim boleh membuat/menugaskan untuk timnya.
- RLS baca: aturan lama + anggota aktif tim + ketua tim + pimpinan organisasi
  + admin.
- Form: field "Tim" opsional; opsi tim mengikuti cakupan pengguna; opsi
  pelaksana terfilter anggota tim.
- Tampilan daftar/detail menampilkan nama tim bila ada.

### 5.3 Disposisi

- `create_disposition` memakai `leadership_scope_user_ids(pemberi)`:
  pimpinan organisasi -> semua pengguna; ketua tim -> anggota tim; ketua
  Umum/TU -> anggota unitnya; non-pemimpin -> tidak boleh memberi disposisi
  baru (hanya menindaklanjuti/menjadikan tugas).
- Penerusan tetap hanya boleh oleh penerima induk atau admin.
- Filter penerima di `dispositions.server.ts` memakai RPC cakupan, bukan
  subtree unit.
- `letter_registrars` default menampilkan anggota aktif unit UMUM, tetapi
  penetapan tetap aksi admin.

### 5.4 Persetujuan

- Tambah `team_leader` dan `org_leader` pada enum + check constraint.
- `approval_direct_manager`: ketua tim -> ketua unit -> pimpinan organisasi;
  fallback rantai lama bila tidak ada keanggotaan (kompatibilitas produksi).
- `approval_parent_unit_manager`: pimpinan unit induk via keanggotaan, fallback
  lama.
- `resolve_approval_step`: dua tipe baru; tipe lama tetap.
- `preview_approval_flow`/`validate_approval_flow_scope` menerima tipe baru.
- Alur "Persetujuan Umum" yang sudah dipakai tidak diubah. Contoh alur baru
  dibuat dengan duplikasi, bukan edit langsung.

### 5.5 Dashboard pimpinan

- Header memuat pohon Unit -> Tim; pimpinan organisasi melihat semua, ketua
  tim hanya timnya, ketua Umum/TU hanya unitnya.
- RPC dashboard menerima `p_team_id` opsional; semua agregat memfilter tim.
- Saat `TEKNIS` dipilih, "Perbandingan unit" menampilkan perbandingan per tim.
- Gate akses: `isLeader(role)` lama ATAU memiliki keanggotaan pemimpin;
  cakupan tetap ditentukan keanggotaan.
- Empty state dan skeleton dipertahankan.

### 5.6 UI Organisasi

- Pohon `BPS Kabupaten Bangka -> Unit -> Tim` (tim hanya di bawah TEKNIS),
  jumlah anggota aktif, `role="tree"`, `aria-expanded`, keyboard operable.
- Panel detail unit/tim/Pimpinan; admin dapat mengelola unit, tim, jabatan,
  dan keanggotaan.
- Form tambah anggota: jabatan terfilter scope node; tanggal mulai/selesai;
  checkbox utama; konfirmasi pergantian ketua
  "Ketua saat ini (nama) akan diakhiri per {tanggal}." dan pengakhiran lama
  dalam satu transaksi; Plt. saat Kepala definitif aktif ditolak/ditawarkan
  akhiri dulu; saran ubah peran setelah simpan bersifat eksplisit.
- Akhiri keanggotaan mengisi `end_date`, bukan menghapus.
- Mobile: pohon menjadi daftar bertingkat collapsible, detail menjadi halaman
  sendiri.
- Wajib skeleton, empty state (mis. "Tim ini belum memiliki anggota."), error
  + "Coba lagi", tanpa SQL mentah, ikon lucide 16/18 px, tanpa gradien/emoji.

### 5.7 Pengguna dan profil

- Halaman pengguna menampilkan semua keanggotaan aktif dengan penanda utama.
- Form buat/ubah pengguna berhenti menulis `unit_id`/`position_id`; data
  keanggotaan dikelola di Organisasi. Ini mencegah pelanggaran turunan profil.
- Profil pengguna menampilkan unit/tim/jabatan/periode dari keanggotaan.

### 5.8 Audit

- Tambah trigger audit untuk `teams` dan `org_memberships`.
- `audit_unit_for` memetakan `teams.unit_id` dan `org_memberships.unit_id`.
- Audit trail lama tidak berubah.

### 5.9 Pengujian

SQL (`supabase/tests/struktur_organisasi.sql`):
- seed dua kali tetap idempoten;
- validasi scope jabatan/keanggotaan;
- dua ketua tim aktif ditolak;
- Kepala + Plt. aktif ditolak;
- satu keanggotaan utama aktif;
- sinkronisasi `profiles.unit_id`/`position_id`;
- akses anggota dua tim;
- penolakan server untuk pihak luar tim (tugas & disposisi);
- Plt. berakhir lewat `end_date`;
- fallback approver tanpa keanggotaan;
- RLS tulis klien ditolak.

Node (`tests/struktur-organisasi.test.ts`):
- helper pohon Unit -> Tim, flatten, scope label;
- filter jabatan per scope;
- label approver baru;
- kompatibilitas tipe lama.

Regresi: seluruh tes `access_roles` dan tes keamanan hotfix tetap lulus,
`npm test`, `npm run lint`, `npm run build`.

### 5.10 Dokumentasi deploy

- Perbarui `docs/deploy-production.md`: urutan
  `20261212000000_access_roles` -> migrasi struktur organisasi, kewajiban
  `pg_dump` sebelum migrasi, dan catatan bahwa production belum memiliki data
  unit/jabatan.
- Migrasi hanya dijalankan ke dev; `supabase db push --dry-run` wajib.
- Tidak merge ke `main`, tidak deploy produksi.

## 6. Urutan implementasi

1. Migrasi schema + helper + trigger + RLS.
2. Migrasi seed dan pemetaan data lama.
3. Migrasi akses tugas/disposisi/persetujuan/dashboard/audit.
4. Regenerasi tipe database dan helper TypeScript.
5. Aksi/server + UI Organisasi dan Pengguna.
6. Form tugas + filter PIC/tim.
7. Dashboard pimpinan (pohon unit/tim, perbandingan tim).
8. Tes SQL/Node + perbaikan regresi.
9. Skrip keanggotaan dev + verifikasi visual desktop/mobile.
10. Dokumentasi deploy dan laporan akhir.

## 7. Risiko dan mitigasi

- **Perubahan signature RPC dashboard**: fungsi lama di-drop dan dibuat ulang
  dengan parameter tim default; aplikasi diperbarui bersamaan. Di dev aman;
  produksi mengikuti urutan deploy yang didokumentasikan.
- **Unique aktif bertanggal**: diselesaikan dengan partial index + trigger.
- **Data dev lama**: semua baris yang direferensikan dipertahankan; hanya
  status/relasi yang diubah dan dilaporkan.
- **Peran vs jabatan**: hak akses tidak diubah otomatis; saran peran hanya
  tampil setelah simpan.
- **UI besar**: dipecah per komponen (pohon, detail, form anggota, manajer)
  agar dapat diuji bertahap.
