# Deploy Produksi — Persetujuan, Disposisi, Audit Trail, dan Dashboard Pimpinan

**Status:** rencana. Dokumen ini belum dieksekusi. Produksi `ynntbymkaoyirukopkpx` tidak disentuh pada 5 Desember 2026.
**Branch sumber:** `feature/persetujuan-berjenjang`, `feature/disposisi-digital`, `feature/audit-trail`, lalu `feature/dashboard-pimpinan`.
**Basis `main`:** `c2ad829` (modul proyek, kanban, gantt, persetujuan, dan disposisi sudah tergabung; branch audit di-rebase di atasnya).
**Tujuan:** menerapkan tiga modul ke produksi tanpa kehilangan data, dengan urutan migrasi yang terkendali dan rollback yang sudah diuji.

---

## 1. Prinsip deploy

1. **Database lebih dulu, aplikasi kemudian.** Migrasi bersifat aditif. Aplikasi lama tetap berjalan di atas skema baru, sedangkan aplikasi baru tidak boleh berjalan sebelum tabelnya ada. Karena itu migrasi diterapkan sebelum `main` di-push.
2. **Satu modul per jendela deploy.** Jangan menggabungkan ketiga branch lalu push sekaligus. Setiap modul diselesaikan, diuji asap, baru lanjut ke modul berikutnya.
3. **Urutan merge wajib:**
   `proyek-kanban-gantt` (sudah) → `persetujuan-berjenjang` → `disposisi-digital` → `audit-trail` → `dashboard-pimpinan`.
   Urutan ini ditentukan oleh ketergantungan migrasi dan oleh konflik antarmuka yang harus diselesaikan sekali.
4. **Selalu tulis target eksplisit.** CLI di mesin ini ter-link ke produksi. Jangan pernah memakai `db push` tanpa `--remote` dan jangan memakai `--linked` secara tidak sengaja.
5. **Tidak ada data uji di produksi.** Seed yang dijalankan hanya data master yang memang dibutuhkan modul (instruksi disposisi, alur persetujuan bawaan), bukan akun atau surat contoh.
6. **Rollback aplikasi dan rollback database dipisahkan.** Mengembalikan kode tidak otomatis mengembalikan skema. Keduanya punya prosedur sendiri di bagian 10.

---

## 2. Prasyarat

| Item | Nilai / syarat |
| --- | --- |
| Proyek produksi | `WeAct` (`ynntbymkaoyirukopkpx`, region `ap-northeast-1`) |
| Proyek development | `WeAct Dev` (`jcwzzbhnnogniygqcapn`) |
| Aplikasi | `https://we-act-steel.vercel.app`, proyek Vercel `we-act`, scope `gouangs-projects` |
| Repository | `Jexytd/WeAct`, branch `main` auto-deploy ke produksi |
| Supabase CLI | ≥ 3.4.0 (diuji dengan 3.4.0) |
| Node.js | ≥ 20 |
| `psql` | Untuk restore dump logis |
| Akses | Password database produksi, akses Vercel Production, akses Supabase Dashboard |
| Ekstensi | `pg_cron` harus aktif sebelum migrasi disposisi |
| Data kantor | Minimal unit, posisi, dan profil pegawai sudah ada sebelum registrar/auditor ditugaskan |

### 2.1 Data kantor minimum

Registrar surat, alur persetujuan per unit, dan auditor tidak dapat diisi pada database yang hanya berisi akun Kepala Kantor. Sebelum jendela deploy:

- Unit organisasi dan posisi sudah dibuat di `/organisasi`.
- Profil pegawai sudah dibuat di `/pengguna`, dengan peran dan unit yang benar.
- Minimal satu Kepala Bagian/atasan langsung ada untuk setiap unit yang akan memakai Persetujuan.
- Kepala Kantor production sudah diketahui kredensialnya.

Bila data kantor belum siap, migrasi tetap boleh dijalankan, tetapi modul hanya menampilkan empty state dan tugas pasca-migrasi registrar/auditor ditunda. Jangan mengisi data uji untuk “memanaskan” tampilan.

### 2.2 `pg_cron`

Migrasi `20261205070000_dispositions.sql` memanggil `cron.schedule(...)`. Bila ekstensi belum aktif, migrasi gagal di tengah jalan. Periksa lewat SQL Editor produksi:

```sql
select extname, extversion
from pg_extension
where extname = 'pg_cron';
```

Jika kosong: **Dashboard → Database → Extensions → `pg_cron` → Enable**, lalu ulangi pemeriksaan. Jangan menjalankan migrasi disposisi sebelum ekstensi aktif.

### 2.3 Konflik objek yang sudah ada

Bucket dibuat dengan `on conflict (id) do update`, jadi aman bila bucket sudah ada. Namun periksa tetap:

```sql
select id, public, file_size_limit
from storage.buckets
where id in ('letters', 'approvals');
```

Yang tidak boleh ada sebelum deploy adalah objek dari modul baru: tabel `incoming_letters`, `dispositions`, `approval_requests`, dan sejenisnya. Jika sebagian sudah ada karena percobaan sebelumnya, **jangan** menjalankan ulang migrasi. Gunakan `supabase migration repair --status applied <versi>` setelah memastikan objeknya lengkap, atau selesaikan dengan migrasi korektif baru.

---

## 3. Inventaris migrasi

Produksi saat ini diasumsikan sudah berada pada `main` `f841dff`, dengan riwayat migrasi sampai `20261205060000_tasks_realtime.sql`. Verifikasi dengan `migration list` sebelum mulai (bagian 7.1).

### 3.1 Modul Persetujuan (10 migrasi)

| # | Berkas | Jenis | Catatan |
| --- | --- | --- | --- |
| 1 | `20261206010000_approval_notification_enum.sql` | Enum | Menambah nilai `approval_requested`, `approval_decided`, `approval_completed`, `approval_reminder`. Harus terpisah dari pemakaian nilai baru. |
| 2 | `20261206020000_approvals.sql` | DDL besar | Tabel alur, pengajuan, tahap, aksi, lampiran; RPC inti; RLS; bucket privat `approvals`; kolom tautan pada `notifications`. |
| 3 | `20261206030000_approvals_draft_flow.sql` | Fungsi | Draf/revisi boleh mengganti alur; snapshot subjek diperbaiki. |
| 4 | `20261206040000_approvals_resubmit_notifications.sql` | Fungsi | `approval_step_id` pada notifikasi boleh `NULL` saat tahap lama dihapus. |
| 5 | `20261206050000_approvals_save_flow_fix.sql` | Fungsi | Perbaikan variabel loop `save_approval_flow`. |
| 6 | `20261206060000_approvals_spec_alignment.sql` | DDL + DML | `description` wajib; `subject_type` `none` → `general`; `subject_version_id`; melengkapi `Persetujuan Umum` menjadi dua tahap; policy baca subjek. **Satu-satunya migrasi Persetujuan yang mengubah baris `approval_requests` lama.** Pada instalasi baru tabel dibuat di migrasi #2, sehingga `UPDATE` ini no-op; namun `DO` block tetap menambah tahap kedua pada alur `Persetujuan Umum` yang sudah di-seed #2. |
| 7 | `20261206070000_approvals_select_own.sql` | Policy | Pengaju dapat membaca barisnya sendiri (memperbaiki `INSERT ... RETURNING`). |
| 8 | `20261207010000_approvals_flow_unit.sql` | DDL + fungsi | Kolom `unit_id` pada alur; validasi cakupan unit. |
| 9 | `20261208010000_approval_resubmitted_enum.sql` | Enum | Nilai aksi `resubmitted`. |
| 10 | `20261208020000_approval_resubmit_action.sql` | Fungsi | Kirim ulang setelah revisi dicatat sebagai `resubmitted`. |

### 3.2 Modul Disposisi (3 migrasi)

| # | Berkas | Jenis | Catatan |
| --- | --- | --- | --- |
| 11 | `20261205065000_disposition_notification_enum.sql` | Enum | Lima nilai notifikasi disposisi. Versi ini menggantikan nama lama `20261205060000_disposition_notification_enum.sql` yang bentrok dengan migrasi realtime. Pastikan tidak ada dua berkas enum disposisi dengan versi `20261205060000`. |
| 12 | `20261205070000_dispositions.sql` | DDL besar + DML | Tabel surat/disposisi; RPC; RLS; bucket privat `letters`; seed 7 instruksi; preferensi notifikasi untuk profil yang ada; cron `disposition-reminders` pukul `0 1 * * *` (08.00 WIB). |
| 13 | `20261205080000_disposition_positions.sql` | Fungsi | Mengganti `create_disposition` dengan parameter `p_parent_recipient`. Disposisi akar hanya oleh penerima surat pertama; disposisi turunan hanya dari baris penerima milik pengguna yang belum selesai. |

### 3.3 Modul Audit Trail (1 migrasi)

| # | Berkas | Jenis | Catatan |
| --- | --- | --- | --- |
| 14 | `20261209000000_audit_trail.sql` | DDL besar + fungsi | Tabel `audit_logs` (rantai hash imutabel) dan `audit_viewers`; trigger `audit_row_change` pada tabel modul yang ada, termasuk persetujuan, disposisi, dan surat; RPC `log_event`, `entity_history`, `verify_audit_chain`; RLS auditor per unit; redaksi surat rahasia. |

Catatan:

- Versi ini sudah tercatat di `schema_migrations` dev dan **tidak boleh dijalankan ulang** di dev.
- Migrasi ini wajib diterapkan setelah `20261208020000`. Trigger hanya dipasang pada tabel yang sudah ada, sehingga aman bila salah satu modul belum diterapkan.
- `verify_audit_chain` memeriksa `is_admin()`; jalankan sebagai Kepala Kantor yang login, bukan `service_role`.
- Peristiwa `login_failed` dari aplikasi ditulis lewat `service_role` dengan `actor_id` kosong. Lihat keterbatasan di bagian 8.3.

### 3.4 Modul Dashboard Pimpinan (1 migrasi)

| # | Berkas | Jenis | Catatan |
| --- | --- | --- | --- |
| 15 | `20261210000000_leadership_dashboard.sql` | DDL + fungsi + DML | Enam fungsi `SECURITY DEFINER` (`leadership_summary`, `leadership_trend`, `leadership_workload`, `leadership_units`, `leadership_projects_at_risk`, `leadership_bottlenecks`), `leadership_log_export`, `unit_descendants`, backfill `tasks.completed_at`, dan 8 index dashboard. Tidak membuat materialized view atau cache. |

Catatan:

- Migrasi ini wajib diterapkan **setelah** `20261209000000_audit_trail.sql`. Bila Audit Trail dinomori ulang pada Opsi A, nomor `20261210000000` tetap berada di atasnya.
- Backfill `completed_at` hanya mengisi tugas berstatus `done` yang masih `NULL`, dengan sumber `audit_logs` lalu `task_status_history`. Tugas lama tanpa jejak penyelesaian tetap `NULL` dan dikecualikan dari metrik tepat waktu; UI menampilkan catatan “Sebagian data sebelum {tanggal} tidak tersedia”.
- Fungsi dashboard memakai `is_leader()` dan `leadership_scope_units()`; staf biasa ditolak di server. `sees_all()` (Kepala Kantor dan Wakil Kepala) melihat seluruh instansi, pimpinan lain melihat subtree unitnya.
- Surat Rahasia hanya dihitung sebagai angka; perihalnya tidak pernah dikembalikan oleh fungsi dashboard.
- Ekspor CSV dicatat sebagai `audit_logs.action = 'export'`, `entity_type = 'dashboard'`. Tidak ada perubahan RLS pada modul lama.
- Uji SQL: `supabase/tests/leadership_dashboard.sql`. Uji performa: `supabase/tests/leadership_performance_seed.sql` (hanya development; membuat penanda `public._leadership_perf_seed` dan selalu rollback).

---

## 4. Masalah urutan migrasi (out-of-order)

Ini bagian paling berisiko dari rencana. Migrasi disposisi bertanggal `20261205...`, sedangkan migrasi Persetujuan yang akan diterapkan lebih dulu bertanggal `20261206...`–`20261208...`. Setelah Persetujuan masuk, versi terakhir di riwayat produksi adalah `20261208020000`. Ketika branch disposisi digabung, `db push` akan berhenti dengan pesan:

```text
Found local migration files to be inserted before the last migration on remote database.
```

CLI menolak menerapkan migrasi yang versinya lebih lama daripada versi terakhir yang sudah tercatat. Ada dua jalan.

### 4.1 Opsi A — nomor ulang sebelum merge (disarankan)

Ubah nama tiga migrasi disposisi menjadi versi setelah `20261208020000`, misalnya:

| Nama lama | Nama baru |
| --- | --- |
| `20261205065000_disposition_notification_enum.sql` | `20261209010000_disposition_notification_enum.sql` |
| `20261205070000_dispositions.sql` | `20261209020000_dispositions.sql` |
| `20261205080000_disposition_positions.sql` | `20261209030000_disposition_positions.sql` |

Kemudian:

```powershell
git mv supabase/migrations/20261205065000_disposition_notification_enum.sql supabase/migrations/20261209010000_disposition_notification_enum.sql
git mv supabase/migrations/20261205070000_dispositions.sql supabase/migrations/20261209020000_dispositions.sql
git mv supabase/migrations/20261205080000_disposition_positions.sql supabase/migrations/20261209030000_disposition_positions.sql
```

Perbarui laporan, tautan dokumen, dan riwayat development yang menyebut nama lama.

**Riwayat development** sudah memakai versi lama. Agar `migration list` di dev cocok tanpa menjalankan ulang SQL yang sama:

```powershell
$DEV = "jcwzzbhnnogniygqcapn"
$DEVPW = "<password-db-dev>"

npx supabase migration repair --remote=$DEV --password $DEVPW --status reverted 20261205065000 20261205070000 20261205080000
npx supabase migration repair --remote=$DEV --password $DEVPW --status applied 20261209010000 20261209020000 20261209030000
```

Ini hanya mengubah tabel riwayat, bukan objek database. Verifikasi dengan `migration list` bahwa tidak ada versi ganda dan objek tetap ada. Setelah nomor ulang, deploy produksi memakai `db push` biasa tanpa `--include-all`.

### 4.2 Opsi B — `db push --include-all`

Gunakan hanya jika nomor ulang tidak memungkinkan. Artinya:

- CLI menerapkan **semua** migrasi lokal yang belum ada di riwayat remote, termasuk yang versinya lebih lama, dalam urutan nama berkas.
- Riwayat remote akan berisi versi tidak berurutan. Migrasi baru berikutnya yang bertanggal lebih lama dari `20261208020000` akan memicu masalah yang sama dan harus memakai `--include-all` lagi.
- Bila salah satu migrasi gagal, migrasi sebelumnya sudah tercatat diterapkan. Tidak ada rollback otomatis; perbaikan harus forward-fix atau restore backup.
- `--include-all` tidak boleh dipakai sebelum Persetujuan benar-benar diterapkan dan diverifikasi, karena perintah itu juga akan menerapkan migrasi Persetujuan yang belum ada.

Prosedur wajib:

```powershell
$PROD = "ynntbymkaoyirukopkpx"
$PW = "<password-db-production>"

# 1. Pastikan hanya tiga migrasi disposisi yang akan masuk.
npx supabase db push --remote=$PROD --password $PW --include-all --dry-run --yes
```

Periksa keluaran. Yang boleh muncul **hanya**:

```text
20261205065000_disposition_notification_enum.sql
20261205070000_dispositions.sql
20261205080000_disposition_positions.sql
```

Jika muncul migrasi Persetujuan, migrasi `main` lain, atau berkas tak dikenal: **stop**. Jangan jalankan tanpa `--dry-run`.

```powershell
# 2. Baru setelah daftar dry-run cocok.
npx supabase db push --remote=$PROD --password $PW --include-all --yes
```

### 4.3 Dampak ke modul Audit Trail

Versi audit di repository adalah `20261209000000`, yaitu tepat setelah `20261208020000`.

- **Bila disposisi memakai Opsi B (`--include-all`, nama berkas lama):** urutan aman. `db push` audit hanya menampilkan `20261209000000`.
- **Bila disposisi memakai Opsi A (nomor ulang):** migrasi disposisi akan menempati `2026120901...`–`2026120903...`. Dalam hal itu audit **harus dinomori ulang** menjadi di atas versi disposisi tertinggi (misalnya `20261210010000`) sebelum push. Jangan menyalin riwayat `schema_migrations` dev mentah-mentah ke produksi.

Dashboard Pimpinan memakai versi `20261210000000`, sehingga tetap berada di atas Audit Trail (`20261209000000`) pada kedua opsi. Bila Audit Trail dinomori ulang melewati `20261210000000`, nomor Dashboard juga harus dinaikkan agar urutan `db push` benar.

---

## 5. Backup produksi sebelum deploy

Backup dilakukan **sebelum** migrasi pertama, bukan sebelum push kode. Simpan di luar repository.

### 5.1 Backup fisik / Dashboard

1. Buka Supabase Dashboard proyek `WeAct` → **Database → Backups**.
2. Catat waktu backup terakhir dan apakah proyek memiliki PITR. Ini jalur rollback utama.
3. Jika tersedia, buat backup manual atau catat titik PITR tepat sebelum migrasi.

### 5.2 Dump logis

```powershell
$PROD = "ynntbymkaoyirukopkpx"
$PW = "<password-db-production>"
$stamp = Get-Date -Format "yyyyMMdd-HHmm"
$dir = "backup\$stamp"

New-Item -ItemType Directory -Force $dir | Out-Null

# Skema public dan objek aplikasi. Skema internal Supabase (auth, storage, cron,
# realtime, supabase_migrations) tidak ikut dump skema.
npx supabase db dump --remote=$PROD --password $PW --file "$dir\schema.sql"

# Data seluruh skema yang didukung, termasuk auth dan storage, memakai COPY.
npx supabase db dump --remote=$PROD --password $PW --data-only --use-copy --file "$dir\data.sql"
```

Catatan penting tentang dump logis:

- `db dump` **tidak** menyertakan isi byte Storage. Unduh objek bucket secara terpisah:

  ```powershell
  npx supabase storage cp -r "ss:///letters" "$dir\letters" --remote=$PROD
  npx supabase storage cp -r "ss:///approvals" "$dir\approvals" --remote=$PROD
  ```

  Pada deploy pertama bucket belum ada; lewati perintah yang gagal dan ulangi pada backup berikutnya.

- `db dump` tidak menyertakan riwayat migrasi (`supabase_migrations`), job `cron`, keanggotaan publikasi `supabase_realtime`, dan policy pada `storage.objects` (karena skema `storage` dikecualikan dari dump skema). Semua itu harus dipulihkan terpisah bila memakai restore logis.
- Jangan pernah menjalankan dump data ke database yang sudah berisi data tanpa truncate. Restore logis hanya ke proyek kosong/pengganti.

### 5.3 Verifikasi backup

- Ukuran `schema.sql` dan `data.sql` > 0.
- `schema.sql` memuat `create table public.profiles`, `public.units`, dan tabel modul yang sudah ada.
- `data.sql` memuat baris `auth.users` dan `public.profiles`.
- Simpan juga `npm run check:production` sebelum deploy sebagai pembanding jumlah baris.

---

## 6. Rehearsal pada salinan data produksi

Rehearsal wajib dilakukan sebelum jendela produksi. Tujuannya mengukur durasi, menemukan konflik data, dan membuktikan rollback.

### 6.1 Siapkan target rehearsal

Pilih salah satu:

- **Supabase Branching** bila paket mendukung: buat branch dari produksi dengan data, lalu terapkan migrasi di branch tersebut.
- **Proyek sementara** `WeAct Rehearsal` di organisasi dan region yang sama. Proyek ini tidak boleh dipakai aplikasi dan dihapus setelah rehearsal.

Jangan menimpa proyek dev bersama (`jcwzzbhnnogniygqcapn`) dengan data produksi. Bila organisasi memiliki proyek staging khusus, proyek itu yang dipakai sebagai target rehearsal; bila tidak, gunakan branch atau proyek sementara di atas sebagai salinan staging sekali pakai.

Untuk proyek sementara:

```powershell
$REH = "<ref-proyek-rehearsal>"
$REHPW = "<password-rehearsal>"
$REH_URL = "postgresql://postgres.$REH:<password>@aws-0-ap-northeast-1.pooler.supabase.com:5432/postgres"

psql $REH_URL -v ON_ERROR_STOP=1 -f "backup\$stamp\schema.sql"
psql $REH_URL -v ON_ERROR_STOP=1 -f "backup\$stamp\data.sql"
```

Setelah restore:

1. Jalankan ulang blok `create policy ... on storage.objects` dari migrasi terkait (dump skema tidak membawanya).
2. Buat ulang job cron bila menguji pengingat.
3. Tambahkan `public.tasks` ke publikasi realtime bila menguji kanban.
4. Catat jumlah baris tabel utama dan bandingkan dengan produksi.

### 6.2 Samakan riwayat migrasi

Karena dump tidak membawa `supabase_migrations`, tandai versi yang sudah ada di produksi sebagai applied, tanpa menjalankan SQL-nya:

```powershell
$BASE = @(
  "20261201000000",
  "20261203000000",
  "20261203010000",
  "20261204010000",
  "20261205010000",
  "20261205020000",
  "20261205030000",
  "20261205040000",
  "20261205050000",
  "20261205060000"
)

npx supabase migration repair --remote=$REH --password $REHPW --status applied $BASE
npx supabase migration list --remote=$REH --password $REHPW
```

### 6.3 Ukur tiap migrasi

Terapkan berkas satu per satu pada salinan disposable dan catat durasinya:

```powershell
$files = @(
  "supabase\migrations\20261206010000_approval_notification_enum.sql",
  "supabase\migrations\20261206020000_approvals.sql",
  "supabase\migrations\20261206030000_approvals_draft_flow.sql",
  "supabase\migrations\20261206040000_approvals_resubmit_notifications.sql",
  "supabase\migrations\20261206050000_approvals_save_flow_fix.sql",
  "supabase\migrations\20261206060000_approvals_spec_alignment.sql",
  "supabase\migrations\20261206070000_approvals_select_own.sql",
  "supabase\migrations\20261207010000_approvals_flow_unit.sql",
  "supabase\migrations\20261208010000_approval_resubmitted_enum.sql",
  "supabase\migrations\20261208020000_approval_resubmit_action.sql",
  "supabase\migrations\20261205065000_disposition_notification_enum.sql",
  "supabase\migrations\20261205070000_dispositions.sql",
  "supabase\migrations\20261205080000_disposition_positions.sql",
  "supabase\migrations\20261209000000_audit_trail.sql",
  "supabase\migrations\20261210000000_leadership_dashboard.sql"
)

foreach ($file in $files) {
  $name = Split-Path $file -Leaf
  $sw = [System.Diagnostics.Stopwatch]::StartNew()
  npx supabase db query --remote=$REH --password $REHPW --yes --file $file | Out-Null
  $sw.Stop()
  "{0}`t{1:n1} s" -f $name, $sw.Elapsed.TotalSeconds
}
```

Setelah pengukuran per berkas, **restore ulang salinan bersih**, tandai ulang riwayat dasar seperti bagian 6.2, lalu jalankan jalur sebenarnya:

```powershell
npx supabase db push --remote=$REH --password $REHPW --dry-run --yes
npx supabase db push --remote=$REH --password $REHPW --include-all --yes   # hanya bila memakai Opsi B
```

### 6.4 Tabel timing (wajib diisi)

Jangan lanjut ke produksi sebelum tabel ini terisi dari rehearsal.

| # | Migrasi | Durasi | Locks / catatan | Hasil |
| --- | --- | --- | --- | --- |
| 1 | `20261206010000_approval_notification_enum.sql` | belum diukur | | |
| 2 | `20261206020000_approvals.sql` | belum diukur | DDL besar; bucket `approvals` | |
| 3 | `20261206030000_approvals_draft_flow.sql` | belum diukur | | |
| 4 | `20261206040000_approvals_resubmit_notifications.sql` | belum diukur | | |
| 5 | `20261206050000_approvals_save_flow_fix.sql` | belum diukur | | |
| 6 | `20261206060000_approvals_spec_alignment.sql` | belum diukur | `UPDATE approval_requests` | |
| 7 | `20261206070000_approvals_select_own.sql` | belum diukur | | |
| 8 | `20261207010000_approvals_flow_unit.sql` | belum diukur | `ALTER TABLE approval_flows` | |
| 9 | `20261208010000_approval_resubmitted_enum.sql` | belum diukur | | |
| 10 | `20261208020000_approval_resubmit_action.sql` | belum diukur | | |
| 11 | `20261205065000_disposition_notification_enum.sql` | belum diukur | | |
| 12 | `20261205070000_dispositions.sql` | belum diukur | DDL besar; seed; cron; bucket `letters` | |
| 13 | `20261205080000_disposition_positions.sql` | belum diukur | Ganti `create_disposition` | |
| 14 | `20261209000000_audit_trail.sql` | belum diukur | DDL besar; trigger audit pada tabel lama | |
| 15 | `20261210000000_leadership_dashboard.sql` | belum diukur | Backfill `completed_at`; 8 index; 6 fungsi | |
| — | **Total** | belum diukur | | |

Isi juga:

| Ukuran | Nilai |
| --- | --- |
| Ukuran database sebelum/sesudah | |
| Pertumbuhan disk | |
| Waktu `db push` end-to-end | |
| Waktu restore dari dump | |
| Jumlah baris `profiles`, `units`, `tasks` sebelum/sesudah | |

### 6.5 Uji di rehearsal

- Jalankan smoke test bagian 9 pada aplikasi yang diarahkan ke rehearsal (environment Vercel Preview), bukan hanya SQL.
- Uji rollback: restore dump ke proyek rehearsal kedua, nyalakan aplikasi, pastikan login dan data lama tampil.
- Hapus proyek/branch rehearsal setelah catatan timing dan hasil uji disimpan.

---

## 7. Runbook produksi

Jendela yang disarankan: di luar jam kerja, setelah pengumuman singkat bahwa aplikasi tidak dipakai selama proses. Perkiraan total mengikuti timing rehearsal, ditambah buffer 30 menit.

### 7.1 Verifikasi awal

```powershell
$PROD = "ynntbymkaoyirukopkpx"
$PW = "<password-db-production>"

git fetch origin
git checkout main
git pull --ff-only

npx supabase migration list --remote=$PROD --password $PW
npm run check:production
```

Pastikan:

- Riwayat remote berakhir di `20261205060000` sebelum modul pertama.
- Tidak ada migrasi lokal yang tidak dikenal akan ikut ter-push.
- Jumlah baris produksi sama dengan catatan backup.

### 7.2 Modul 1 — Persetujuan

```powershell
git merge --no-ff feature/persetujuan-berjenjang
```

Selesaikan konflik (bagian 11), lalu:

```powershell
npm ci
npm test
npm run typecheck
npm run lint
npm run build
```

Terapkan migrasi dari `main` lokal, sementara aplikasi produksi masih versi lama:

```powershell
npx supabase db push --remote=$PROD --password $PW --dry-run --yes
```

Dry-run harus menampilkan **10 migrasi Persetujuan** dan tidak ada yang lain.

```powershell
npx supabase db push --remote=$PROD --password $PW --yes
npx supabase migration list --remote=$PROD --password $PW
```

Verifikasi pasca-migrasi (bagian 8.1). Setelah bersih:

```powershell
git push origin main
```

Push memicu deploy Vercel. Tunggu deployment `Ready`, lalu jalankan smoke test Persetujuan (bagian 9.1). Jangan lanjut ke modul berikutnya bila ada kegagalan.

### 7.3 Modul 2 — Disposisi

```powershell
git merge --no-ff feature/disposisi-digital
```

Selesaikan konflik, ulangi `npm ci`, tes, typecheck, lint, dan build. Kemudian:

**Jika memakai Opsi A (nomor ulang):**

```powershell
npx supabase db push --remote=$PROD --password $PW --dry-run --yes
```

Dry-run harus menampilkan **3 migrasi disposisi** dengan versi baru. Lalu:

```powershell
npx supabase db push --remote=$PROD --password $PW --yes
```

**Jika memakai Opsi B (`--include-all`):**

```powershell
npx supabase db push --remote=$PROD --password $PW --include-all --dry-run --yes
```

Pastikan hanya tiga migrasi disposisi yang muncul, lalu jalankan tanpa `--dry-run`.

Verifikasi bagian 8.2, lalu:

```powershell
git push origin main
```

Tunggu deploy `Ready`, jalankan smoke test Disposisi (bagian 9.2).

### 7.4 Modul 3 — Audit Trail

```powershell
git merge --no-ff feature/audit-trail
```

Ulangi tes dan build. Terapkan migrasi audit `20261209000000` dengan `db push` biasa. Bila disposisi memakai Opsi A, nomor migrasi audit sudah disesuaikan lebih dulu (bagian 4.3). Setelah push, verifikasi bagian 8.3 sebagai Kepala Kantor, push `main`, lalu smoke test Audit (bagian 9.3).

### 7.5 Bila ada kegagalan di tengah

- **Migrasi gagal:** jangan push kode. Baca error, perbaiki dengan migrasi baru bila objek sebelumnya sudah tercatat, atau restore backup bila kerusakan menyebar. Jangan menjalankan ulang migrasi yang sama tanpa `migration repair`.
- **Deploy aplikasi gagal:** DB boleh tetap pada skema baru. Promosikan deployment Vercel sebelumnya (bagian 10.1), perbaiki kode, deploy ulang.
- **Data terlihat salah:** hentikan penggunaan aplikasi, ambil backup baru, lalu putuskan restore (bagian 10.2). Jangan menambal data produksi dengan SQL ad hoc tanpa catatan.

---

## 8. Verifikasi pasca-migrasi

### 8.1 Persetujuan

```sql
-- Tabel dan RLS
select tablename, rowsecurity
from pg_tables
where schemaname = 'public'
  and tablename in (
    'approval_flows', 'approval_flow_steps', 'approval_requests',
    'approval_request_steps', 'approval_actions', 'approval_attachments'
  )
order by tablename;

-- Bucket
select id, public, file_size_limit
from storage.buckets
where id = 'approvals';

-- Enum
select enumlabel
from pg_enum e
join pg_type t on t.oid = e.enumtypid
where t.typname = 'notification_type'
  and e.enumlabel like 'approval_%'
order by e.enumsortorder;
```

### 8.2 Disposisi

```sql
-- Instruksi bawaan: harus 7 baris aktif
select name, sort_order, is_active
from public.disposition_instructions
order by sort_order;

-- Cron: harus ada dan aktif
select jobid, jobname, schedule, command, active
from cron.job
where jobname = 'disposition-reminders';

-- Bucket
select id, public, file_size_limit
from storage.buckets
where id = 'letters';

-- Preferensi notifikasi untuk profil yang ada
select type, count(*)
from public.notification_preferences
where type in (
  'disposition_received', 'disposition_completed', 'letter_completed',
  'disposition_due', 'disposition_overdue'
)
group by type
order by type;
```

### 8.3 Audit Trail

```sql
select checked_count, is_valid, first_broken_id
from public.verify_audit_chain();
```

Hasil yang diharapkan: `is_valid = true` dan `first_broken_id` kosong. Fungsi ini memeriksa `is_admin()` di dalamnya, jadi jalankan dari sesi login Kepala Kantor (SQL Editor dengan JWT pengguna), bukan sebagai `service_role`. Setiap pemanggilan juga menulis baris audit `integrity_check`.

**Keterbatasan `login_failed` yang diterima:** Supabase Auth menyimpan audit internal di `auth.audit_log_entries`, tetapi skema `auth` tidak dapat dibaca oleh role aplikasi. Karena itu halaman `/admin/audit` hanya menampilkan `login_failed` yang berhasil ditulis aplikasi lewat `log_event` dengan `service_role` (mis. kredensial salah pada form login). Percobaan login yang gagal sebelum handler aplikasi berjalan, atau peristiwa internal Supabase Auth lainnya, tidak muncul di audit trail. Baris `login_failed` memiliki `actor_id` kosong, menyimpan email di `actor_name`/`new_values`, dan hanya terlihat oleh admin atau auditor global — auditor per unit tidak melihatnya karena `unit_id` kosong.

**Akses berkas:** pembuatan signed URL untuk lampiran persetujuan dan berkas surat menulis baris `file_access`. Untuk surat berkas `rahasia`, baris ditandai `is_sensitive = true` sehingga auditor per unit tidak dapat melihatnya; admin dan auditor global tetap dapat melihat. Karena signed URL dibuat saat halaman detail dimuat, setiap pemuatan halaman detail dengan lampiran/berkas menghasilkan baris `file_access` baru.

### 8.4 Realtime `public.tasks`

Migrasi `20261205060000_tasks_realtime.sql` hanya menambahkan tabel bila publikasi `supabase_realtime` ada. Verifikasi:

```sql
select schemaname, tablename
from pg_publication_tables
where pubname = 'supabase_realtime'
  and schemaname = 'public'
  and tablename = 'tasks';
```

Jika kosong, tambahkan manual:

```sql
alter publication supabase_realtime add table public.tasks;
```

Uji dari aplikasi: buka papan Kanban di dua browser, pindahkan kartu di satu browser, pastikan browser lain menerima perubahan tanpa refresh. Ingat bahwa klien harus menyelesaikan `supabase.auth.getSession()` dan `supabase.realtime.setAuth()` sebelum `subscribe()`; perilaku ini sudah ada di kode dan perlu diuji ulang di produksi.

### 8.5 Data pasca-migrasi

1. **Alur persetujuan bawaan.** Migrasi `20261206020000` sudah membuat dua alur saat instalasi baru, dan `20261206060000` melengkapi `Persetujuan Umum` menjadi dua tahap. Login sebagai Kepala Kantor → `/admin/approval-flows` → pastikan keduanya ada:
   - `Persetujuan Umum` — dua tahap: Atasan Langsung, Pimpinan Unit Induk.
   - `Persetujuan Hasil Tugas` — satu tahap: Atasan Langsung.
   Tombol **Muat alur bawaan** hanya diperlukan bila daftar alur kosong. Bila sudah ada alur apa pun, fungsi mengembalikan `0` dan tidak mengubah apa pun. Jangan memanggil fungsi lewat SQL Editor tanpa sesi login karena fungsi memeriksa `is_admin()`.
2. **Registrar surat.** Login sebagai Kepala Kantor → `/admin/letter-registrars` → untuk setiap unit tujuannya, klik **Tambah** dan pilih pegawai. Tanpa registrar, tombol “Catat surat masuk” tidak muncul untuk unit tersebut.
3. **Instruksi disposisi.** Periksa `/admin/disposition-instructions`. Tujuh instruksi hasil migrasi boleh dinonaktifkan atau ditambah, tetapi jangan dihapus bila sudah dipakai.
4. **Auditor.** Setelah branch audit-trail digabung, tugaskan auditor melalui halaman admin yang disediakan branch tersebut. Route dan nama kolomnya belum ada di repository saat dokumen ini ditulis; perbarui bagian ini saat branch tersedia.
5. **Pemeriksaan tambahan.** `npm run check:production` untuk memastikan tidak ada data uji yang masuk.

---

## 9. Smoke test manual per modul

Lakukan pada `https://we-act-steel.vercel.app` setelah deploy masing-masing modul. Catat hasil dan screenshot bila ada kegagalan.

### 9.1 Persetujuan

| # | Langkah | Hasil yang diharapkan |
| --- | --- | --- |
| 1 | Login staf unit, buka `/approvals` | Halaman tampil, empty state benar bila belum ada pengajuan. |
| 2 | Kepala Kantor membuka `/admin/approval-flows` | Dua alur bawaan tampil: `Persetujuan Umum` (2 tahap) dan `Persetujuan Hasil Tugas` (1 tahap). |
| 3 | Staf membuat pengajuan baru, memilih alur, mengisi judul/deskripsi, melampirkan berkas, simpan draf lalu kirim | Kode `PRS-...` dibuat; status berpindah ke menunggu; lampiran dapat dipratinjau. |
| 4 | Atasan langsung membuka pengajuan dan menyetujui dengan catatan | Tahap 1 selesai; tahap 2 aktif; pengaju mendapat notifikasi. |
| 5 | Pimpinan unit induk menyetujui tahap akhir | Status `disetujui`; pengaju mendapat notifikasi penyelesaian. |
| 6 | Buat pengajuan kedua, kembalikan untuk revisi, lalu kirim ulang | Riwayat mencatat `resubmitted`; tahap lama tidak menggantung. |
| 7 | Batalkan satu draf/pengajuan | Status batal; aksi lanjutan tidak tersedia. |
| 8 | Buka pengajuan sebagai pegawai lain yang tidak berhak | Data tidak terlihat atau akses ditolak dengan pesan Indonesia. |

### 9.2 Disposisi

| # | Langkah | Hasil yang diharapkan |
| --- | --- | --- |
| 1 | Registrar unit membuka `/dispositions/letters/new`, catat surat dengan berkas | Agenda `SM-YYYY-NNNNNN`; surat muncul di daftar; duplikat nomor + pengirim meminta konfirmasi. |
| 2 | Penerima surat pertama membuka detail | Hanya satu tombol **Disposisikan**; tidak ada tombol teruskan per node. |
| 3 | Penerima pertama membuat disposisi ke bawahan | Penerima menerima notifikasi; pohon menampilkan pemberi, penerima, instruksi, dan tenggat. |
| 4 | Penerima disposisi membuka detail | Tombol **Disposisikan** muncul dari posisinya; bila ia juga penerima pertama, muncul **Bertindak sebagai** dengan dua pilihan. |
| 5 | Pilih posisi “Penerima disposisi dari …”, isi tenggat melebihi tenggat induk | Validasi menolak; tanggal maksimum mengikuti posisi yang dipilih. |
| 6 | Registrar yang berada di luar pohon membuka surat | Tidak ada tombol **Disposisikan** dan tidak ada aksi yang bisa menembus otorisasi. |
| 7 | Penerima menandai dibaca, lalu menyelesaikan disposisi anak lebih dulu | Induk belum bisa selesai; setelah semua anak selesai, induk dapat diselesaikan dan surat menjadi selesai. |
| 8 | Konversi ke tugas, lalu selesaikan tugas | Tugas tertaut ke surat; kartu asal disposisi tampil; saran penyelesaian disposisi muncul, tidak otomatis. |
| 9 | Cetak lembar disposisi; buka surat rahasia sebagai registrar di luar pohon | Cetakan A4 benar; perihal/ringkasan/berkas rahasia tidak tampil bagi registrar setelah disposisi. |
| 10 | Arsipkan surat sebagai admin/registrar; buka kembali disposisi dengan alasan | Arsip hanya untuk surat selesai; buka kembali meminta alasan minimal 10 karakter. |

### 9.3 Audit Trail

| # | Langkah | Hasil yang diharapkan |
| --- | --- | --- |
| 1 | Buka halaman audit trail sebagai auditor | Peristiwa dari tugas, persetujuan, dan disposisi tampil berurutan. |
| 2 | Jalankan `select checked_count, is_valid, first_broken_id from public.verify_audit_chain();` sebagai Kepala Kantor | `is_valid = true`, `first_broken_id` kosong. |
| 3 | Buka halaman yang sama sebagai staf biasa | Akses ditolak atau data tidak terlihat. |
| 4 | Lakukan satu aksi baru (mis. menyetujui pengajuan), lalu muat ulang audit | Peristiwa baru tercatat dengan aktor dan waktu yang benar. |
| 5 | Buka detail pengajuan dengan lampiran, lalu periksa audit | Tercatat `file_access` dengan `entity_type = approval_request`. |
| 6 | Buka detail surat rahasia yang memiliki berkas, lalu periksa audit sebagai auditor unit | Baris `file_access` surat rahasia tidak terlihat; auditor global/admin melihatnya dengan `is_sensitive = true`. |
| 7 | Login dengan kata sandi salah, lalu periksa audit sebagai admin | Tercatat `login_failed` dengan email di `actor_name`; tidak terlihat oleh auditor unit. |

### 9.4 Dashboard Pimpinan

| # | Langkah | Hasil yang diharapkan |
| --- | --- | --- |
| 1 | Login Kepala Kantor, buka `/pimpinan` | Enam kartu, tren, perbandingan unit, beban kerja, proyek berisiko, dan hambatan tampil. Sidebar “Dashboard Pimpinan” hanya terlihat untuk pimpinan. |
| 2 | Ganti periode ke Minggu ini, Triwulan ini, Tahun ini, dan Rentang kustom | Angka berubah; label “Saat ini” atau “Periode: …” benar; parameter tetap di URL. |
| 3 | Pilih unit induk dan matikan “Termasuk sub-unit” | Angka mengecil sesuai cakupan; unit picker tetap menampilkan pohon. |
| 4 | Klik angka “Tugas terlambat” | Halaman `/tugas` terbuka dengan saringan unit/periode/status yang sama dan banner “Disaring dari Dashboard Pimpinan”. Jumlah baris sama dengan kartu. |
| 5 | Klik angka pengajuan tertunda dan disposisi lewat batas | Halaman Persetujuan/Disposisi terbuka dengan saringan yang sesuai. |
| 6 | Ekspor ringkasan, perbandingan unit, beban kerja, dan proyek berisiko | Berkas `weact-pimpinan-{unit}-{periode}.csv` terunduh; angka sama dengan layar; baris `export` baru muncul di audit trail. |
| 7 | Klik “Cetak” | Pratinjau A4 landscape tanpa sidebar/header aplikasi; unit, periode, waktu cetak, kartu, tabel, dan tren tercetak. |
| 8 | Login staf biasa, buka `/pimpinan` | Pesan “Anda tidak memiliki akses ke Dashboard Pimpinan.”; tidak ada item sidebar. |
| 9 | Buka “Cara menghitung” | Sheet berisi definisi metrik dalam bahasa Indonesia; fokus keyboard terjebak di sheet dan dapat ditutup dengan Esc. |

### 9.5 Regresi modul lama

| Modul | Cek singkat |
| --- | --- |
| Kalender | Tugas dan tenggat tampil; navigasi bulan berjalan. |
| Tugas | Buat, ubah status, komentar, lampiran, dan selesaikan tugas. |
| Proyek | Papan Kanban menerima realtime; Gantt menampilkan milestone; anggota proyek benar. |
| Dokumen | Unggah versi baru, unduh, dan riwayat versi. |
| Notifikasi | Badge unread, buka notifikasi, dan preferensi notifikasi tersimpan. |
| Pengguna/Organisasi | Daftar pengguna, peran, unit, dan posisi tampil tanpa error. |

---

## 10. Rollback

### 10.1 Rollback aplikasi

Paling cepat dan paling aman untuk masalah UI/logika:

1. Vercel → proyek `we-act` → **Deployments**.
2. Pilih deployment production terakhir yang sehat → **Promote to Production**.
3. Verifikasi login dan halaman utama.

Alternatif berbasis Git:

```powershell
git checkout main
git revert -m 1 <merge-commit-yang-digugalkan>
git push origin main
```

Rollback aplikasi tidak membatalkan migrasi. Skema aditif tetap kompatibel dengan aplikasi lama. Jangan menghapus tabel baru hanya karena aplikasi dikembalikan.

### 10.2 Rollback database

Gunakan hanya bila data atau skema benar-benar rusak.

**Opsi utama — PITR / backup Dashboard:**

1. Hentikan penulisan: minta pengguna berhenti memakai aplikasi.
2. Ambil dump baru dari kondisi rusak untuk forensik.
3. Supabase Dashboard → **Database → Backups** → restore ke titik sebelum migrasi, atau gunakan PITR bila aktif.
4. Setelah restore, verifikasi:
   - login Kepala Kantor,
   - jumlah baris tabel utama,
   - bucket dan policy storage,
   - publikasi `supabase_realtime` untuk `public.tasks`,
   - job `cron` `disposition-reminders`.
5. Deploy ulang aplikasi yang sesuai dengan titik restore.

**Opsi cadangan — restore dump logis ke proyek pengganti:**

1. Buat proyek Supabase baru di region yang sama.
2. Restore `schema.sql` lalu `data.sql` dengan `psql`.
3. Unggah kembali isi bucket dari `backup\<stamp>\letters` dan `approvals`.
4. Jalankan ulang policy storage, publikasi realtime, dan job cron (tidak ikut dump).
5. Ubah environment Production Vercel: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SERVICE_ROLE_KEY` ke proyek baru.
6. Deploy ulang dan jalankan smoke test login + modul lama.
7. Jangan hapus proyek lama sampai investigasi selesai.

**Yang harus diingat:**

- Restore menghapus semua tulisan setelah titik restore. Catat dan ekspor data yang masih dibutuhkan sebelum restore.
- Restore logis tidak membawa isi byte Storage, policy storage, cron, realtime publication, dan riwayat migrasi. Semua harus disiapkan ulang.
- Jangan menjalankan restore data ke database produksi yang masih berisi data tanpa truncate; gunakan proyek pengganti.

### 10.3 Rollback per modul

| Modul | Tindakan |
| --- | --- |
| Persetujuan | Promosikan deployment sebelumnya. Tabel `approval_*` boleh tetap ada; tidak mengganggu modul lain. |
| Disposisi | Promosikan deployment sebelumnya. Tabel surat/disposisi boleh tetap ada. Hentikan cron `disposition-reminders` bila ingin menghentikan pengingat: `select cron.unschedule('disposition-reminders');`. |
| Audit Trail | Promosikan deployment sebelumnya. Jangan hapus tabel audit; simpan sebagai bukti. |

---

## 11. Catatan merge kode

Konflik yang diperkirakan saat menggabungkan branch:

| Berkas | Penyelesaian |
| --- | --- |
| `src/components/weact/app-shell.tsx` | Pertahankan kedua item navigasi, urutan: Proyek → Persetujuan → Disposisi → Dokumen. Badge unread masing-masing modul tetap dihitung. Setelah audit digabung, item **Audit** hanya tampil untuk admin atau auditor. |
| `src/app/(_authenticated)/layout.tsx` | Gabungkan perhitungan `pendingApprovals`, `unreadDispositions`, dan `is_auditor`. |
| `src/lib/notifications.ts`, `src/lib/notifications.server.ts` | Satukan tipe, label, deskripsi, dan href dari kedua modul. |
| `src/lib/database.types.ts` | Jangan selesaikan konflik manual. Setelah semua migrasi dev diterapkan, regenerasi dari dev (lihat README), lalu periksa diff. Tipe hasil regenerasi sudah mencakup audit, persetujuan, dan disposisi. |
| `src/app/(_authenticated)/pengaturan/page.tsx` | Tampilkan tautan admin kedua modul. |
| `README.md`, `docs/reports/*` | Gabungkan bagian modul; jangan menghapus catatan modul lain. |
| `tests/*.test.ts` | Pertahankan seluruh tes; tidak ada tes yang boleh dihapus untuk menyelesaikan konflik. |

Setelah setiap merge: `npm ci`, `npm test`, `npm run typecheck`, `npm run lint`, `npm run build`. Jangan push `main` bila salah satu gagal.

---

## 12. Checklist sign-off

### Sebelum jendela produksi

- [ ] Rehearsal pada salinan data produksi selesai.
- [ ] Tabel timing bagian 6.4 terisi.
- [ ] Backup Dashboard/PITR dicatat; dump skema, data, dan Storage tersimpan.
- [ ] Restore rehearsal berhasil dan login diuji.
- [ ] `pg_cron` aktif di produksi.
- [ ] Data kantor minimum (unit, posisi, profil) tersedia.
- [ ] Tidak ada objek modul baru yang tertinggal dari percobaan sebelumnya.
- [ ] Opsi urutan migrasi dipilih: nomor ulang (disarankan) atau `--include-all`.
- [ ] Pengumuman jendela deploy dikirim.

### Saat deploy

- [ ] `migration list` produksi bersih.
- [ ] Dry-run setiap modul menampilkan daftar yang diharapkan.
- [ ] Migrasi Persetujuan selesai dan diverifikasi.
- [ ] Deploy aplikasi Persetujuan `Ready`; smoke test lulus.
- [ ] Migrasi Disposisi selesai dan diverifikasi.
- [ ] Deploy aplikasi Disposisi `Ready`; smoke test lulus.
- [ ] Migrasi Audit Trail selesai dan `verify_audit_chain` lulus.
- [ ] Deploy aplikasi Audit Trail `Ready`; smoke test lulus.
- [ ] Migrasi Dashboard Pimpinan selesai dan fungsi dashboard dapat dipanggil pimpinan.
- [ ] Deploy aplikasi Dashboard Pimpinan `Ready`; smoke test lulus.
- [ ] Alur persetujuan bawaan terverifikasi (2 alur, `Persetujuan Umum` 2 tahap).
- [ ] Registrar surat ditugaskan per unit.
- [ ] Auditor ditugaskan.
- [ ] Realtime `public.tasks` terverifikasi.
- [ ] Regresi modul lama lulus.

### Setelah deploy

- [ ] `npm run check:production` menunjukkan data kantor, bukan data uji.
- [ ] Tidak ada error 500 di log Vercel/Supabase selama 24 jam.
- [ ] Cron pengingat berjalan pada jadwal berikutnya.
- [ ] Backup pasca-deploy dibuat.
- [ ] Laporan deploy diisi: waktu mulai/selesai, durasi tiap migrasi, insiden, dan tindakan.
