# Deploy Produksi — Persetujuan, Disposisi, Audit Trail, dan Dashboard Pimpinan

**Status:** dieksekusi 6 Desember 2026 pada produksi `ynntbymkaoyirukopkpx`; deploy lanjutan Peran & Akses + Struktur Organisasi dieksekusi 7 Desember 2026 (ringkasan di 0.9). **WeAct Drive dieksekusi 9 Desember 2026** (ringkasan di 0.11); persiapan deploy ada di 0.10. Ringkasan hasil ada di bagian 0; rencana asli di bawah dipertahankan sebagai rujukan dan catatan penyimpangan.
**Branch sumber:** `feature/persetujuan-berjenjang`, `feature/disposisi-digital`, `feature/audit-trail`, dan `feature/dashboard-pimpinan` — seluruhnya sudah digabung ke `main`.
**Basis `main`:** `f841dff` saat rencana ditulis; deploy dijalankan dari `main` lokal setelah Dashboard Pimpinan digabung.
**Tujuan:** menerapkan modul ke produksi tanpa kehilangan data, dengan urutan migrasi yang terkendali dan rollback yang tersedia.

---

## 0. Hasil eksekusi 6 Desember 2026

### 0.1 Keadaan awal

| Item | Nilai |
| --- | --- |
| Riwayat migrasi | 2 entri: `20261201000000_initial_schema`, `20261201000001_tahap2_kolaborasi` |
| Skema dasar | Identik dengan `supabase/migrations/20261201000000_init.sql` (17 policy, seluruh fungsi init) |
| Data | 1 profil `admin@weact.com` (Kepala Kantor), 1 auth user, 0 unit/posisi/tugas |
| PITR / backup fisik | Tidak tersedia (`pitr_enabled: false`, `backups: []`) |
| Docker/Podman | Tidak tersedia, sehingga `supabase db dump` tidak dapat dipakai |

Catatan: `20261201000001` adalah entri lama Dashboard/Lovable yang pernyataan tersimpannya menggambarkan skema lama yang tidak ada di database. Skema nyata produksi hanya terdiri dari skema init. Berkas lokal `20261201000001_tahap2_kolaborasi.sql` sengaja hanya berisi komentar agar riwayat cocok tanpa menjalankan ulang skema lama.

### 0.2 Backup

Snapshot logis dibuat di `backups/prod-pre-deploy-20261206-073038/` (di luar git): `catalog.json`, `snapshot.sql`, `snapshot.raw.txt`, dan `README.md`. Isi: 1 profil, 0 unit/posisi/tugas, 22 fungsi, 17 policy, 29 constraint, 20 index, 14 enum. Karena tidak ada PITR dan Docker, rollback database hanya mungkin lewat restore logis ke proyek pengganti — lihat bagian 10.2 dan README snapshot.

### 0.3 Rehearsal

Rehearsal pada salinan data produksi **tidak dilakukan**: tidak ada proyek salinan/staging, PITR tidak aktif, dan `db dump` membutuhkan Docker. Penggantinya: snapshot logis, `db push --dry-run` yang menampilkan 24 migrasi, lalu penerapan langsung. Ini penyimpangan dari bagian 6 dan dicatat sebagai risiko yang diterima.

### 0.4 Pelaksanaan

| Waktu (WIB) | Perintah | Hasil |
| --- | --- | --- |
| 07:30:38 | `npm run backup:production` | Snapshot `backups/prod-pre-deploy-20261206-073038/` |
| 07:33:03–07:33:07 | `db push` pertama | Gagal di `20261203000000`: trigger `tasks_set_completion` sudah ada; tidak ada migrasi tercatat |
| 07:34:09–07:34:14 | `db push` kedua | 4 migrasi tercatat (`fix_task_status_log`, `task_comments`, `notifications`, `document_updated_enum`); gagal di `documents` (grant sebelum definisi) |
| 07:35:01–07:35:09 | `db push` ketiga | 20 migrasi sisanya tercatat; total 26 entri |
| 07:41:22–07:41:28 | `db push` korektif | `20261211000000_fix_leadership_scope_units` tercatat; total 27 entri |

Semua durasi adalah wall-clock perintah CLI, bukan durasi server per migrasi. CLI tidak mencetak durasi per berkas, dan karena database produksi masih kosong seluruh push selesai dalam hitungan detik.

### 0.5 Insiden dan perbaikan

1. **Trigger tugas sudah ada.** `20261203000000_fix_task_status_log.sql` gagal dengan `trigger "tasks_set_completion" for relation "tasks" already exists`. Produksi sudah memiliki trigger dan fungsi hasil migrasi remote lama. Berkas migrasi dijadikan idempoten dengan `drop trigger if exists tasks_set_completion on public.tasks;` sebelum dibuat ulang, lalu push dilanjutkan.
2. **Grant sebelum definisi.** `20261205020000_documents.sql` memberi `grant execute` pada `can_view_doc_object`, `can_upload_doc_object`, dan `can_delete_doc_object` sebelum fungsi itu didefinisikan. Ketiga grant dipindahkan setelah definisinya. Migrasi ini belum tercatat saat gagal, jadi perbaikan aman dilakukan di berkas yang sama.
3. **Cakupan unit gagal pada instalasi kosong.** Smoke test produksi menemukan `leadership_workload` gagal dengan “Unit pengguna belum diatur.” Penyebabnya `leadership_scope_units` memakai `return query` tanpa `return`; ketika tabel `units` kosong, eksekusi berlanjut ke `my_unit_id()` yang null. Migrasi korektif `20261211000000_fix_leadership_scope_units.sql` menambahkan `return` dan menghapus baris duplikat saat `include_children = true`. Diterapkan ke dev lalu produksi; suite SQL dev tetap lulus.

### 0.6 Verifikasi akhir

| Pemeriksaan | Hasil |
| --- | --- |
| `schema_migrations` | 27 entri |
| Tabel public | 37 |
| Fungsi public / `SECURITY DEFINER` | 148 / 127 |
| Policy public | 90 |
| Index public | 143 |
| Bucket Storage | 4 (`approvals`, `documents`, `letters`, `task-attachments`) |
| `pg_cron` `disposition-reminders` | 1 job aktif, jadwal `0 1 * * *` |
| Alur persetujuan bawaan | 2 alur, 3 tahap |
| Instruksi disposisi | 7 |
| Preferensi notifikasi | 13 |
| `supabase_realtime` → `public.tasks` | ada |
| `verify_audit_chain()` | `is_valid = true`, `first_broken_id = null`; 1 baris saat verifikasi awal, 6 baris setelah smoke UI (0.8) |
| Data | 1 profil, 0 unit, 0 tugas |
| Smoke test SQL dashboard (7 fungsi, klaim admin) | lulus; summary nol, trend 12 bucket, daftar kosong tanpa error |
| `npm run build` | lulus (`EXIT=0`, 34 route) |
| Deploy Vercel | `dpl_BJWSDpmKJoHr7HmZXdGHWkmTwRwt`, `Ready` dalam 43 detik, alias `https://we-act-steel.vercel.app` |
| Pemeriksaan tanpa login | `/` 200, `/masuk` 200, `/pimpinan` 307 ke `/masuk?lanjut=%2Fpimpinan`, RPC dashboard tanpa sesi 401 |
| `npm run check:production` | 1 auth user, 1 profil, 0 unit/posisi/tugas |

Verifikasi dilakukan sebagai `authenticated` dengan `request.jwt.claims` milik `admin@weact.com` (`78c1bc91-6bc6-4078-a9ee-95b8f7f0a764`). Fungsi internal (`leadership_scope_units`, `leadership_today`, dan sejenisnya) tidak diberikan `execute` ke `authenticated` dan tidak dipanggil klien; hanya tujuh fungsi yang dipakai aplikasi yang diuji.

### 0.7 Deploy aplikasi

- `npm run build` lulus (`EXIT=0`, 34 route).
- `main` di-push `f841dff..84820c8`. Vercel membangun deploy produksi `dpl_BJWSDpmKJoHr7HmZXdGHWkmTwRwt` dalam 43 detik, status `Ready`, dengan alias `https://we-act-steel.vercel.app`.
- Pemeriksaan tanpa login: `/` dan `/masuk` 200; `/pimpinan` 307 ke `/masuk?lanjut=%2Fpimpinan`; panggilan RPC `leadership_summary` tanpa sesi ditolak 401.
- Variabel produksi menunjuk proyek `ynntbymkaoyirukopkpx`; publishable key produksi sama dengan lokal dan lolos query `profiles` (200, array kosong karena RLS).
- Smoke test UI 9.4 dijalankan pada 6 Desember 2026; hasilnya di bagian 0.8. Sisa verifikasi: alur penuh 9.1–9.3 dan 9.5 dengan data kantor, penolakan pengguna non-pimpinan, dan pratinjau cetak native.

### 0.8 Smoke test UI 9.4

Login `admin@weact.com` berhasil dan sesi mendarat di `/kalender`. Tidak ada error console di `/pimpinan`, `/tugas`, `/approvals`, dan `/dispositions`; `vercel logs --since 30m` tidak menunjukkan error runtime atau respons 5xx. Bukti tampilan: `docs/assets/prod-dashboard-20261206.jpeg`.

| Langkah | Hasil |
| --- | --- |
| 1 | Enam kartu, tren 12 minggu, beban kerja, proyek berisiko, dan hambatan tampil dengan empty state. Item "Dashboard Pimpinan" ada di navigasi. "Perbandingan unit" tidak dirender karena `leadership_units` kosong; komponen memang mengembalikan `null` bila tidak ada unit. |
| 2 | Minggu ini → `?periode=minggu`; Triwulan ini → `?periode=triwulan` dengan label 1 Okt–31 Des 2026; Tahun ini → `?periode=tahun` dengan label 1 Jan–31 Des 2026; kustom 1–7 Des → `?periode=kustom&dari=2026-12-01&sampai=2026-12-07`. Label "Saat ini" mengikuti periode. |
| 3 | Unit picker hanya berisi "Seluruh instansi" karena belum ada unit. Switch "Termasuk sub-unit" → `sub=0`; tidak ada angka yang dapat mengecil tanpa data unit. |
| 4 | "Tugas terlambat" → `/tugas?sub=0&status=terlambat`; chip Terlambat aktif; banner "Disaring dari Dashboard Pimpinan." tampil; 0 baris sama dengan kartu 0. Tautan ini tidak membawa periode karena metrik terlambat bersifat point-in-time; kartu "Tepat waktu" yang membawa `dari`/`sampai`. |
| 5 | "Pengajuan tertunda" → `/approvals?sub=0&tertunda=1` dengan banner dan chip "Tertunda lebih dari 3 hari kerja". "Disposisi lewat batas" → `/dispositions?sub=0&lewat=1` dengan banner. Keduanya 0 baris. |
| 6 | Empat ekspor mengembalikan 200 `text/csv`; nama berkas `weact-pimpinan-semua-unit-2026-12-01_2026-12-07.csv`; `audit_logs` mendapat 4 baris `export` (`entity_type = dashboard`) dengan bagian, periode, dan `include_children` yang benar. |
| 7 | CSS `@page pimpinan { size: A4 landscape; margin: 10mm }` dan `.print-pimpinan { page: pimpinan }` terpasang; header aplikasi `print:hidden`. Pratinjau cetak native tidak dijalankan. |
| 8 | Tidak diuji: produksi hanya memiliki satu pengguna, yaitu Kepala Kantor. |
| 9 | Sheet "Cara menghitung" tampil dengan definisi metrik; fokus Tab tetap di dalam dialog; Esc menutup sheet. |

`verify_audit_chain()` setelah smoke: `checked_count = 6`, `is_valid = true`, `first_broken_id = null`.

Batasan: 9.1–9.3 dan 9.5 belum dapat dijalankan penuh karena produksi belum memiliki unit, staf, surat, proyek, atau tugas. Halaman `/approvals` dan `/dispositions` yang dirender lewat drill-down tidak menghasilkan error, tetapi alur tulis, registrar, audit per unit, dan realtime aplikasi masih menunggu data kantor. Verifikasi logika tetap bertumpu pada suite dev (SQL Dashboard Pimpinan dan 81 tes Node).

### 0.9 Deploy 7 Desember 2026 — Peran & Akses + Struktur Organisasi

| Item | Nilai |
| --- | --- |
| Commit | `9f8531e` (`feat: restrukturisasi unit, tim, jabatan, dan keanggotaan organisasi`) |
| `main` | `f823b90..9f8531e` (fast-forward) |
| Backup | `C:\Users\naufa\Backups\weact\prod-20261207-1150\` — `prod-public-auth-storage.dump` (custom, pg_dump 17.12), `prod-data.json`, `pg_restore.list`, `restore-row-counts.json`. Dump asal `prod-20261207-0815` dibuat 08:15 WIB dan telah lolos uji restore; data produksi saat backup: 1 auth user, 1 profil, 0 unit/jabatan/tugas |
| Migrasi diterapkan | `20261212000000_access_roles`, `20261213000000_org_structure_schema`, `20261213010000_org_structure_seed`, `20261213020000_org_structure_access`, `20261213030000_org_structure_approvals`, `20261213040000_leadership_teams` |
| Riwayat migrasi | 28 → 34 |
| Data setelah migrasi | 4 unit aktif, 10 tim (semua di `TEKNIS`), 7 jabatan aktif, 0 baris `LEGACY-*`, 0 keanggotaan, 1 profil, 0 registrar |
| Deploy Vercel | `dpl_6LHrjuo7kxZEmbrzDzjTBVxqtNbZ`, `Ready` (build 39 detik), alias `https://we-act-steel.vercel.app` |
| Smoke tanpa login | `/masuk` 200; `/`, `/pimpinan`, `/organisasi` 307 ke `/masuk?lanjut=...` |
| Verifikasi DB | Trigger audit ada pada `teams`, `positions`, dan `org_memberships`; grant helper (`org_leader_id`, `is_org_leader`, `active_memberships`, `led_unit_ids`, `led_team_ids`, `leadership_scope_user_ids`) hanya untuk `postgres`, `authenticated`, dan `service_role` |

Catatan:

- Tidak ada data uji atau akun baru di produksi. `org_leader_id()` masih `null` dan dashboard pimpinan belum menampilkan kepemimpinan sampai Kepala/Plt. serta keanggotaan ditetapkan lewat UI Organisasi.
- Registrar surat belum otomatis dibuat; tetapkan eksplisit setelah anggota `UMUM` ada.
- Smoke test dengan sesi login belum dijalankan pada deploy ini karena kredensial produksi tidak tersedia di mesin deploy; verifikasi terbatas pada build `Ready`, halaman tanpa login, dan query database.
- Rehearsal penuh tidak dilakukan; penggantinya backup custom yang sudah lolos restore, `db push --dry-run` yang menampilkan tepat 6 migrasi, dan suite dev. Ini penyimpangan dari bagian 6 dengan risiko yang diterima.

### 0.10 Persiapan deploy WeAct Drive (dieksekusi 9 Desember 2026)

Branch `feature/weact-drive` dibuat dari `main` `508ea95` dan sudah lengkap di dev. Saat persiapan ini ditulis, branch belum digabung ke `main` dan seluruh migrasi hanya diterapkan ke `jcwzzbhnnogniygqcapn`. Deploy dijalankan 9 Desember 2026 dengan hasil di 0.11.

| Item | Nilai |
| --- | --- |
| Migrasi | 12 berkas `20261214000000`–`20261214080000` (skema, storage, fix, tipe notifikasi, notifikasi+audit, akses audit, migrasi data, cron/hapus permanen, pencarian, peran efektif, default akses, tombstone lampiran tugas) |
| Bucket baru | `drive` — privat, batas 20 MB; bucket lama `documents` tetap dipakai untuk versi hasil migrasi |
| Cron | Route `/api/cron/purge-drive`, jadwal Vercel `30 19 * * *` (19.30 UTC = 02.30 WIB) |
| Env baru | `CRON_SECRET` **wajib** di Vercel Production dan Development; tanpa nilai ini route cron mengembalikan 401 (bukan 503) |
| Proxy | `/api/cron` (persis) dan `/api/cron/...` dikecualikan dari redirect login, bukan seluruh awalan `/api/cron`; route cron mengotorisasi dirinya dengan `Authorization: Bearer $CRON_SECRET` |
| Produksi saat ini | 1 folder dokumen lama, 0 dokumen/versi/tautan, 0 objek Storage |
| Dev pasca-migrasi | 15 workspace, 17 folder, 4 berkas, 7 versi, 1 tautan tugas, 20 izin; laporan sebelum=sesudah: `doc_folders` 2=2, `documents` 4=4, `document_versions` 7=7, `task_documents` 1=1, objek `storage_documents` 7=7, konflik 0 |

#### 0.10.1 Urutan deploy

1. **Backup produksi** mengikuti bagian 5–6, termasuk objek bucket `documents`. Produksi tidak punya PITR, jadi dump custom `public`+`auth`+`storage` wajib.
2. **Verifikasi branch:** `npm test`, `npm run typecheck`, `npm run lint`, `npm run build`; keempat suite SQL dev (`drive_rls.sql`, `drive_performance.sql`, `documents_rls.sql`, `notifications_rls.sql`) lulus.
3. **Dry-run** dengan target eksplisit:
   ```powershell
   npx supabase db push --remote=ynntbymkaoyirukopkpx --dry-run --yes
   ```
   Harus menampilkan tepat 12 migrasi `20261214...` dan tidak ada migrasi lain. Semua versi lebih baru dari `20261213040000`, sehingga tidak perlu `--include-all`.
4. **Terapkan migrasi** saat aplikasi produksi masih versi lama:
   ```powershell
   npx supabase db push --remote=ynntbymkaoyirukopkpx --yes
   ```
   Migrasi bersifat aditif: tabel `documents` lama tidak diubah, dan aplikasi lama tetap dapat membaca dokumennya.
5. **Set `CRON_SECRET`** di Vercel Production (nilai acak minimal 32 karakter), lalu redeploy agar env terbaca. Variabel ini wajib: tanpa nilai ini cron purge mengembalikan 401.
6. **Gabungkan dan deploy aplikasi** dari `main` setelah review. `/documents` menjadi redirect ke `/drive`; nav “Dokumen” berganti menjadi “WeAct Drive”.
7. **Verifikasi pasca-deploy** (0.10.2) lalu jalankan smoke test 9.6.

#### 0.10.2 Verifikasi pasca-migrasi

```sql
-- Tabel dan RLS
select tablename, rowsecurity
from pg_tables
where schemaname = 'public' and tablename like 'drive_%'
order by tablename;

-- Bucket
select id, public, file_size_limit
from storage.buckets
where id = 'drive';

-- Tipe notifikasi baru
select enumlabel
from pg_enum e
join pg_type t on t.oid = e.enumtypid
where t.typname = 'notification_type'
  and e.enumlabel like 'drive_%'
order by e.enumsortorder;

-- Trigger penting harus aktif (pernah tertinggal nonaktif di dev)
select tgname, tgenabled
from pg_trigger
where tgname in ('drive_files_notify_permanent_delete', 'drive_folders_before_delete', 'audit_row_change');

-- Workspace otomatis: jumlah = unit aktif + tim aktif + 1 Pimpinan
select w.kind, count(*)
from public.drive_workspaces w
group by w.kind
order by w.kind;

-- Hanya service_role yang boleh memanggil purge
select grantee, privilege_type
from information_schema.routine_privileges
where routine_schema = 'public' and routine_name = 'drive_purge_expired';
```

Cron diuji dari terminal:

```powershell
curl.exe -s -o - -w "`nHTTP %{http_code}`n" "https://we-act-steel.vercel.app/api/cron/purge-drive"
# 401 tanpa token

curl.exe -s -o - -w "`nHTTP %{http_code}`n" `
  -H "Authorization: Bearer <CRON_SECRET>" `
  "https://we-act-steel.vercel.app/api/cron/purge-drive"
# 200 {"ok":true,...}
```

Catatan: `vercel.json` mengirim header `Authorization: Bearer $CRON_SECRET` otomatis untuk cron Vercel. Perbaikan proxy juga membuat `/api/cron/purge-documents` yang lama dapat diakses tanpa sesi login; route itu tetap mengotorisasi dirinya sendiri.

#### 0.10.3 Rollback

Promosikan deployment Vercel sebelumnya; tabel `drive_*` boleh tetap ada karena tidak mengubah tabel modul lama. Untuk menghentikan purge, hapus jadwal `/api/cron/purge-drive` dari `vercel.json` dan redeploy. Jangan hapus bucket `drive` atau baris versi yang masih direferensikan `drive_files`; objek `documents` yang dimigrasikan tetap diperlukan.

### 0.11 Deploy 9 Desember 2026 — WeAct Drive dan tautan folder tugas

| Item | Nilai |
| --- | --- |
| Commit | `89e3a12` (`feat(tugas): buat folder Drive langsung dari tugas`); PR #2 digabung ke `feature/weact-drive`, lalu `main` `508ea95..89e3a12` (fast-forward) |
| Backup | `backups/weact-production-2026-12-09T03-49-35-554Z.json` — ekspor data 35 tabel lama: 3 profil, 2 tugas, 1 `doc_folders`, 0 dokumen. `pg_dump`/`db dump` tidak tersedia karena Docker/Podman tidak ada; tidak ada dump skema, tetapi skema dapat dibangun ulang dari riwayat migrasi |
| Migrasi diterapkan | 15 berkas `20261214000000`–`20261215093000` (12 Drive + 3 tautan/buat folder tugas) |
| Riwayat migrasi | 34 → 49 |
| Hasil DB | 10 tabel `drive_*`; 15 workspace (4 unit, 10 tim, 1 pimpinan); 16 `drive_folders` (1 hasil migrasi + 15 akar workspace); 0 `drive_files`; 15 `drive_permissions`; 17 baris closure; 0 konflik migrasi |
| Data lama | 3 profil, 2 tugas, 1 `doc_folders`, 0 dokumen; tidak berubah |
| Bucket | `drive` privat, batas 20 MB |
| Env | `CRON_SECRET` ditambahkan ke Vercel Production; nilainya tidak dicatat di repo |
| Deploy Vercel | `dpl_8Jh232n7uUaBprWAK5L9pdi7vpjQ`, `Ready` 1 menit, alias `https://we-act-steel.vercel.app` |
| Cron | Tanpa token 401; dengan token 200 `{"ok":true,"examined":0,"removed":0,"failed":0}` |
| Smoke tanpa login | `/masuk` 200; `/`, `/drive`, `/tugas`, `/pimpinan` 307 ke `/masuk?lanjut=...` |

Catatan:

- Rehearsal penuh tidak dilakukan; penggantinya ekspor data JSON, `db push --dry-run` yang menampilkan tepat 15 migrasi, dan suite dev (137 tes Node serta tes SQL Drive). Ini penyimpangan dari bagian 6 dengan risiko diterima.
- Smoke test UI dengan sesi login belum dijalankan karena kredensial produksi tidak tersedia di mesin deploy. Verifikasi fungsi DB terbatas pada hak eksekusi: `authenticated` dapat memanggil `create_task_drive_folder`, `anon` tidak.
- Semua migrasi bersifat aditif; tabel `doc_folders`/`documents` lama tetap utuh dan `/documents` dialihkan ke `/drive`.

---

## 1. Prinsip deploy

1. **Database lebih dulu, aplikasi kemudian.** Migrasi bersifat aditif. Aplikasi lama tetap berjalan di atas skema baru, sedangkan aplikasi baru tidak boleh berjalan sebelum tabelnya ada. Karena itu migrasi diterapkan sebelum `main` di-push.
2. **Satu modul per jendela deploy.** Jangan menggabungkan ketiga branch lalu push sekaligus. Setiap modul diselesaikan, diuji asap, baru lanjut ke modul berikutnya.
3. **Urutan merge wajib:**
   `proyek-kanban-gantt` (sudah) → `persetujuan-berjenjang` → `disposisi-digital` → `audit-trail` → `dashboard-pimpinan`.
   Urutan ini ditentukan oleh ketergantungan migrasi dan oleh konflik antarmuka yang harus diselesaikan sekali.
4. **Selalu tulis target eksplisit.** CLI di mesin ini ter-link ke `WeAct Dev` (`jcwzzbhnnogniygqcapn`). Untuk produksi selalu pakai `--remote=ynntbymkaoyirukopkpx`; jangan memakai `--remote` tanpa ref.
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

### 2.4 Pendaftaran publik dimatikan

Pendaftaran mandiri harus mati sebelum dan sesudah deploy. Periksa dari terminal, bukan hanya dari tampilan Dashboard:

```powershell
curl.exe -s "https://ynntbymkaoyirukopkpx.supabase.co/auth/v1/settings?cb=$(Get-Random)" `
  -H "apikey: sb_publishable_WX8s412DkqKGnhx0VTTEXQ_QPHgZbFP"
```

`disable_signup` harus bernilai `true`. Bila masih `false`:

1. Supabase Dashboard → Authentication → Sign In / Providers → matikan **Allow new users to sign up**.
2. Simpan, lalu ulangi perintah di atas sampai `disable_signup: true` terlihat di respons Auth API.
3. Jangan menjalankan deploy aplikasi selama nilai itu masih `false`.

Akun pegawai tetap dibuat oleh Kepala Kantor lewat `/pengguna` memakai service role, sehingga tidak memerlukan pendaftaran publik.

---

## 3. Inventaris migrasi

Keadaan awal produksi yang sebenarnya hanya memiliki dua entri riwayat (`20261201000000_initial_schema` dan `20261201000001_tahap2_kolaborasi`), bukan riwayat sampai `20261205060000` seperti asumsi awal dokumen ini. Sebanyak 24 migrasi lokal diterapkan pada 6 Desember 2026, lalu satu migrasi korektif `20261211000000` setelah smoke test. Rincian ada di bagian 0; daftar di bawah adalah inventaris rencana.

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
| 16 | `20261211000000_fix_leadership_scope_units.sql` | Fungsi | Mengganti `leadership_scope_units` agar berhenti setelah `return query` dan tidak mengembalikan unit ganda. Wajib untuk instalasi tanpa unit. |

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

> Rencana di bagian ini dieksekusi 7 Desember 2026; hasil dan penyimpangannya ada di 0.9.

Rehearsal wajib dilakukan sebelum jendela produksi. Tujuannya mengukur durasi, menemukan konflik data, dan membuktikan rollback.

**Deploy berikutnya — Peran & Akses lalu Struktur Organisasi.** Produksi berhenti di `20261211590000`; `20261212000000_access_roles` belum diterapkan. Urutan wajib:

1. `20261212000000_access_roles.sql`
2. `20261213000000_org_structure_schema.sql`
3. `20261213010000_org_structure_seed.sql`
4. `20261213020000_org_structure_access.sql`
5. `20261213030000_org_structure_approvals.sql`
6. `20261213040000_leadership_teams.sql`

Migrasi struktur organisasi memakai `roles`/`profiles.role_id` dari peran akses (kolom `positions.default_role` dan saran peran), sehingga tidak boleh diterapkan lebih dulu. Kedua branch belum digabung ke `main`; deploy baru dilakukan setelah keduanya digabung dan rehearsal selesai.

**Wajib `pg_dump` sebelum migrasi.** Produksi tidak memiliki PITR dan daftar backup Dashboard kosong. Sebelum `db push`, buat dump custom-format `public`, `auth`, dan `storage`:

```powershell
$PROD = "ynntbymkaoyirukopkpx"
$PW = "<password-db-production>"
$stamp = Get-Date -Format "yyyyMMdd-HHmm"
$DIR = "C:\Users\<user>\Backups\weact\prod-$stamp"
New-Item -ItemType Directory -Force $DIR | Out-Null

pg_dump "postgresql://postgres.$PROD`:$PW@aws-0-ap-northeast-1.pooler.supabase.com:5432/postgres" `
  --format=custom --schema=public --schema=auth --schema=storage `
  --file "$DIR\prod-public-auth-storage.dump" 2> "$DIR\pg_dump.log"

pg_restore --list "$DIR\prod-public-auth-storage.dump" > "$DIR\pg_restore.list"
```

Bila `pg_dump`/`pg_restore` tidak tersedia di mesin deploy, pasang client PostgreSQL yang versinya sama dengan server. Jangan melewati backup hanya karena Docker tidak ada; `npx supabase db dump` membutuhkan Docker dan hanya menghasilkan SQL.

Contoh dump terakhir: `C:\Users\naufa\Backups\weact\prod-20261207-0815\prod-public-auth-storage.dump` — 1 auth user, 1 profil (`admin@weact.com`), 0 unit, 0 jabatan, 0 tugas. Simpan dump ini sampai deploy dinyatakan stabil; dump yang sama dipakai untuk rehearsal dan rollback.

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
$DUMP = "C:\Users\<user>\Backups\weact\prod-<stamp>\prod-public-auth-storage.dump"

pg_restore --dbname $REH_URL --no-owner --no-privileges --clean --if-exists "$DUMP"
```

Dump custom-format di atas membawa skema dan data `public`, `auth`, serta metadata `storage` (bucket dan baris `storage.objects`), tetapi tidak membawa isi byte Storage. Produksi saat ini memiliki 0 objek, jadi tidak ada byte yang perlu disalin; bila nanti sudah ada, salin bucket terpisah seperti bagian 5.2.

Setelah restore:

1. Verifikasi `storage.buckets` berisi 4 bucket (`approvals`, `documents`, `letters`, `task-attachments`). Bila memakai dump SQL lama yang tidak menyertakan skema `storage`, jalankan ulang blok `create policy ... on storage.objects` dari migrasi terkait.
2. Buat ulang job cron bila menguji pengingat.
3. Tambahkan `public.tasks` ke publikasi realtime bila menguji kanban.
4. Catat jumlah baris tabel utama dan bandingkan dengan produksi: `auth.users` 1, `public.profiles` 1, `public.units` 0, `public.positions` 0, `public.tasks` 0.

### 6.2 Samakan riwayat migrasi

Karena dump tidak membawa `supabase_migrations`, tandai versi yang sudah ada di produksi sebagai applied, tanpa menjalankan SQL-nya. Daftar ini adalah 28 versi yang tercatat di produksi sampai `20261211590000`:

```powershell
$BASE = @(
  "20261201000000",
  "20261201000001",
  "20261203000000",
  "20261203010000",
  "20261204010000",
  "20261205010000",
  "20261205020000",
  "20261205030000",
  "20261205040000",
  "20261205050000",
  "20261205060000",
  "20261205065000",
  "20261205070000",
  "20261205080000",
  "20261206010000",
  "20261206020000",
  "20261206030000",
  "20261206040000",
  "20261206050000",
  "20261206060000",
  "20261206070000",
  "20261207010000",
  "20261208010000",
  "20261208020000",
  "20261209000000",
  "20261210000000",
  "20261211000000",
  "20261211590000"
)

npx supabase migration repair --remote=$REH --password $REHPW --status applied $BASE
npx supabase migration list --remote=$REH --password $REHPW
```

`migration list` harus menampilkan enam migrasi berikutnya sebagai pending: `20261212000000`, `20261213000000`, `20261213010000`, `20261213020000`, `20261213030000`, dan `20261213040000`.

### 6.3 Ukur tiap migrasi

Terapkan berkas satu per satu pada salinan disposable dan catat durasinya. Hanya enam migrasi baru yang diukur; 28 versi sebelumnya sudah diterapkan di produksi.

```powershell
$files = @(
  "supabase\migrations\20261212000000_access_roles.sql",
  "supabase\migrations\20261213000000_org_structure_schema.sql",
  "supabase\migrations\20261213010000_org_structure_seed.sql",
  "supabase\migrations\20261213020000_org_structure_access.sql",
  "supabase\migrations\20261213030000_org_structure_approvals.sql",
  "supabase\migrations\20261213040000_leadership_teams.sql"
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
```

Dry-run harus menampilkan tepat enam berkas, berurutan, tanpa `--include-all`:

```text
20261212000000_access_roles.sql
20261213000000_org_structure_schema.sql
20261213010000_org_structure_seed.sql
20261213020000_org_structure_access.sql
20261213030000_org_structure_approvals.sql
20261213040000_leadership_teams.sql
```

```powershell
npx supabase db push --remote=$REH --password $REHPW --yes
```

### 6.4 Timing dan ukuran

Angka deploy 6 Desember 2026 (bagian 0.4) tidak berlaku untuk enam migrasi baru. Isi tabel berikut dari rehearsal:

| Berkas | Durasi | Catatan |
| --- | --- | --- |
| `20261212000000_access_roles.sql` | `<isi>` | Membuat `roles`, menambah `profiles.role_id`; seed 6 peran sistem. |
| `20261213000000_org_structure_schema.sql` | `<isi>` | Tabel `teams`, `org_memberships`, kolom baru `units`/`positions`, helper, trigger, RPC. |
| `20261213010000_org_structure_seed.sql` | `<isi>` | 4 unit, 10 tim, 7 jabatan; tidak membuat pegawai/akun. |
| `20261213020000_org_structure_access.sql` | `<isi>` | `tasks.team_id`, policy/fungsi tugas, `create_disposition`, audit trigger. |
| `20261213030000_org_structure_approvals.sql` | `<isi>` | Tipe approver `team_leader`/`org_leader`, `approval_direct_manager`, `resolve_approval_step`. |
| `20261213040000_leadership_teams.sql` | `<isi>` | `p_team_id` pada fungsi dashboard, `leadership_units.team_id`. |

Perubahan baris yang diharapkan di produksi setelah seluruh migrasi:

| Tabel | Sebelum | Sesudah |
| --- | --- | --- |
| `public.units` | 0 | 4 |
| `public.teams` | 0 (tabel baru) | 10 |
| `public.positions` | 0 | 7 |
| `public.org_memberships` | 0 (tabel baru) | 0 |
| `public.profiles` | 1 | 1 |
| `auth.users` | 1 | 1 |

Produksi tidak memiliki data unit/jabatan lama, sehingga tidak ada baris `LEGACY-*` dan tidak ada pemetaan data yang berjalan. Seed `letter_registrars` tidak menambah baris karena belum ada anggota aktif `UMUM`; registrar tetap ditetapkan admin setelah pegawai dibuat. Verifikasi juga bahwa `units.code` mengembalikan `PIMPINAN`, `UMUM`, `MAGANG`, `TEKNIS`, dan semua tim berada di bawah unit `TEKNIS`.

### 6.5 Uji di rehearsal

- Jalankan smoke test bagian 9 pada aplikasi yang diarahkan ke rehearsal (environment Vercel Preview), bukan hanya SQL.
- Jalankan migrasi seed dua kali pada salinan rehearsal (`db query --file 20261213010000_org_structure_seed.sql`). Run kedua harus 0 baris dibuat; tidak boleh ada error unique.
- Login `admin@weact.com`; buka `/organisasi`. Pohon harus menampilkan `BPS Kabupaten Bangka → Pimpinan, Subbagian Umum / Tata Usaha, Mahasiswa Magang, Tim Teknis` dengan 10 tim di bawah Tim Teknis. Semua hitungan anggota 0 dan panel menampilkan empty state, bukan error.
- Buka `/pengguna`: profil admin tampil tanpa keanggotaan; tidak ada field unit/jabatan yang bisa disunting langsung.
- Buka `/pimpinan`: seluruh RPC dashboard harus tetap berjalan tanpa unit/anggota. `leadership_units` boleh kosong, tetapi tidak boleh error “Unit pengguna belum diatur.”
- Buat satu tugas tanpa tim dan satu proyek; pastikan modul lama (tugas, proyek, persetujuan, disposisi, dokumen) tetap terbuka dan tidak ada policy yang menolak operasi yang sebelumnya diizinkan.
- Uji rollback: restore dump ke proyek rehearsal kedua, nyalakan aplikasi, pastikan login dan data lama (1 profil, 0 unit) tampil.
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

- Riwayat remote sesuai keadaan awal bagian 0.1. Pada eksekusi nyata remote berakhir di `20261201000001`, bukan `20261205060000` seperti asumsi awal rencana.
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
| WeAct Drive | Buka `/drive`, unggah berkas, bagikan, pindahkan, dan buka pratinjau; `/documents` mengarah ke `/drive`. |
| Notifikasi | Badge unread, buka notifikasi, dan preferensi notifikasi tersimpan. |
| Pengguna/Organisasi | Daftar pengguna, peran, unit, dan posisi tampil tanpa error. |

### 9.6 WeAct Drive

| # | Langkah | Hasil yang diharapkan |
| --- | --- | --- |
| 1 | Login staf anggota tim, buka `/drive` | “Drive saya” menampilkan ruang tim/unit yang dikelola; nav Drive saya, Dibagikan dengan saya, Terbaru, Berbintang, Ruang kerja, dan Tempat sampah tampil; di mobile nav menjadi Sheet. |
| 2 | Buka ruang tim, unggah PDF/gambar/teks lewat tombol Baru dan seret berkas | Berkas tampil di daftar default; nama, pemilik, waktu diubah, dan ukuran benar; unggahan selesai tanpa error. |
| 3 | Buka berkas PDF/gambar/teks | Pratinjau tampil di `/drive/file/[id]`; teks dibatasi 200 baris; Sheet Informasi memuat Detail, Versi, Akses, dan Audit. |
| 4 | Bagikan folder ke anggota lain sebagai viewer/editor, lalu buka sebagai penerima | Folder muncul di “Dibagikan dengan saya”; peran sesuai; “Batasi akses” dan “Kembalikan pewarisan” bekerja. |
| 5 | Pindahkan folder ke dalam dirinya/keturunannya | Pesan “Folder tidak dapat dipindahkan ke dalam subfoldernya sendiri.”; data tidak berubah. |
| 6 | Pindahkan berkas lintas ruang kerja sebagai owner/editor, lalu coba sebagai contributor | Owner/editor berhasil; contributor ditolak. |
| 7 | Unggah berkas dengan nama yang sama | Dialog konflik menawarkan ganti otomatis, versi baru, atau batal; setiap pilihan berperilaku sesuai label. |
| 8 | Salin berkas ke folder lain | Salinan baru muncul; objek storage tersalin; berkas asal tidak berubah. |
| 9 | Hapus folder berisi berkas, buka Tempat sampah, pulihkan ke asal dan ke folder alternatif | Seluruh isi terhapus lunak; pemulihan mengembalikan isi ke lokasi yang dipilih; folder akar tidak dapat dihapus. |
| 10 | Hapus permanen sebagai owner | Konfirmasi menampilkan jumlah tugas terkait; hanya owner dapat melanjutkan; notifikasi hapus permanen terkirim. |
| 11 | Cari nama berkas dari dalam folder dan dari seluruh Drive | Hasil sesuai cakupan; breadcrumb menunjukkan lokasi; berkas tanpa akses tidak muncul. |
| 12 | Lampirkan berkas Drive ke tugas lewat “Unggah dari perangkat” dan “Pilih dari Drive” | Berkas tertaut; “Dipakai di N tugas” tampil; versi terkunci atau versi terbaru sesuai pilihan; viewer tugas hanya melihat berkas yang dibagikan. |
| 13 | Buka `/documents` dan `/documents?lihat=sampah` | Redirect ke `/drive` dan `/drive/trash`; halaman Dokumen lama tidak lagi dirender. |
| 14 | Ukur pada 1280×832 dan 393×764 | Tidak ada overflow horizontal; Sheet mobile dapat ditutup; target sentuh ≥44 px; kontras teks memenuhi WCAG AA. |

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
| WeAct Drive | Promosikan deployment sebelumnya; tabel `drive_*` boleh tetap ada. Hentikan cron dengan menghapus jadwal `/api/cron/purge-drive` dari `vercel.json` lalu redeploy. Jangan hapus bucket `drive` atau objek `documents` yang masih direferensikan `drive_file_versions`. |

---

## 11. Catatan merge kode

Konflik yang diperkirakan saat menggabungkan branch:

| Berkas | Penyelesaian |
| --- | --- |
| `src/components/weact/app-shell.tsx` | Pertahankan kedua item navigasi, urutan: Proyek → Persetujuan → Disposisi → WeAct Drive. Badge unread masing-masing modul tetap dihitung. Setelah audit digabung, item **Audit** hanya tampil untuk admin atau auditor. Item “Dokumen” lama diganti “WeAct Drive” dengan ikon `FileText` dan `href="/drive"`. |
| `src/app/(_authenticated)/documents/*` | Ganti isi dengan redirect: `/documents` → `/drive`, `/documents?lihat=sampah` → `/drive/trash`, `/documents/[folderId]` → `/drive/folder/[folderId]`, dan `?doc=` → `/drive/file/[id]`. Jangan pertahankan implementasi lama. |
| `src/components/weact/tasks/task-documents.tsx` | Dihapus; digantikan `task-drive-attachments.tsx`. Pastikan `tugas/[id]/page.tsx` hanya merender komponen baru. |
| `src/lib/audit.ts`, `src/lib/approvals.ts` | Tautan `document` → `/drive/file/{id}`, `doc_folder` → `/drive/folder/{id}`, `document_version` → `/drive/file/{file_id}`; subjek persetujuan `document` juga diarahkan ke `/drive/file/{id}`. |
| `src/proxy.ts` | Tambahkan `/api/cron` ke `PUBLIC_PATHS`; route cron mengotorisasi dengan `CRON_SECRET`, bukan sesi pengguna. Tanpa ini Vercel Cron menerima 307 ke `/masuk`. |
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

- [ ] Rehearsal pada salinan data produksi selesai. — tidak dilakukan; lihat 0.3.
- [x] Tabel timing deploy 6 Desember terisi. — hasil aktual di 0.4.
- [x] Backup Dashboard/PITR dicatat; dump skema, data, dan Storage tersimpan. — snapshot logis di `backups/prod-pre-deploy-20261206-073038/`; PITR tidak tersedia dan bucket masih kosong.
- [ ] Restore rehearsal berhasil dan login diuji. — tidak dilakukan.
- [x] `pg_cron` aktif di produksi. — job `disposition-reminders`, `active = true`, jadwal `0 1 * * *`.
- [ ] Data kantor minimum (unit, posisi, profil) tersedia. — produksi masih 0 unit; modul menampilkan empty state.
- [x] Tidak ada objek modul baru yang tertinggal dari percobaan sebelumnya.
- [x] Opsi urutan migrasi dipilih: nomor ulang (disarankan) atau `--include-all`. — tidak diperlukan; seluruh versi lokal lebih baru dari remote.
- [ ] **`disable_signup: true` terverifikasi lewat `/auth/v1/settings` produksi.** — wajib; lihat 2.4. Jangan deploy selama masih `false`.
- [ ] Pengumuman jendela deploy dikirim.

### Saat deploy

- [ ] **`disable_signup: true` diperiksa ulang tepat sebelum migrasi dan deploy.** — lihat 2.4.
- [x] `migration list` produksi bersih. — 27 entri, tidak ada yang pending.
- [x] Dry-run setiap modul menampilkan daftar yang diharapkan. — 24 migrasi.
- [x] Migrasi Persetujuan selesai dan diverifikasi.
- [x] Deploy aplikasi Persetujuan `Ready` — deploy tunggal `dpl_BJWSDpmKJoHr7HmZXdGHWkmTwRwt`.
- [ ] Smoke test UI Persetujuan lulus.
- [x] Migrasi Disposisi selesai dan diverifikasi.
- [x] Deploy aplikasi Disposisi `Ready` — deploy yang sama.
- [ ] Smoke test UI Disposisi lulus.
- [x] Migrasi Audit Trail selesai dan `verify_audit_chain` lulus. — `checked_count = 1`, `is_valid = true`.
- [x] Deploy aplikasi Audit Trail `Ready` — deploy yang sama.
- [ ] Smoke test UI Audit Trail lulus.
- [x] Migrasi Dashboard Pimpinan selesai dan fungsi dashboard dapat dipanggil pimpinan. — 7 fungsi lulus smoke SQL.
- [x] Deploy aplikasi Dashboard Pimpinan `Ready` — deploy yang sama.
- [x] Smoke test UI Dashboard Pimpinan lulus. — 9.4 lulus untuk kondisi produksi kosong; langkah 8 (pengguna non-pimpinan) belum diuji. Lihat 0.8.
- [x] Alur persetujuan bawaan terverifikasi (2 alur, `Persetujuan Umum` 2 tahap). — 2 alur, 3 tahap lewat SQL; verifikasi UI menyusul.
- [ ] Registrar surat ditugaskan per unit.
- [ ] Auditor ditugaskan.
- [x] Realtime `public.tasks` terverifikasi. — tabel ada di publikasi; uji aplikasi menyusul.
- [ ] Regresi modul lama lulus. — halaman Kalender, Tugas, Persetujuan, dan Disposisi terbuka tanpa error; alur tulis belum diuji.

Kotak yang tidak dicentang menunggu data kantor, verifikasi UI lanjutan, atau pengujian 24 jam; lihat bagian 0.7.

### Setelah deploy

- [x] `npm run check:production` menunjukkan data kantor, bukan data uji. — 1 auth user, 1 profil, 0 unit/posisi/tugas, 0 kolaborator/riwayat status.
- [ ] Tidak ada error 500 di log Vercel/Supabase selama 24 jam.
- [ ] Cron pengingat berjalan pada jadwal berikutnya.
- [ ] Backup pasca-deploy dibuat.
- [x] Laporan deploy diisi: waktu mulai/selesai, durasi tiap migrasi, insiden, dan tindakan. — bagian 0.4–0.8 dokumen ini.

### Deploy berikutnya — Peran & Akses + Struktur Organisasi

- [ ] `pg_dump` custom-format `public`+`auth`+`storage` dibuat sebelum migrasi dan berhasil direstore ke rehearsal.
- [ ] Rehearsal enam migrasi selesai; tabel timing 6.4 terisi.
- [ ] Dry-run menampilkan tepat enam migrasi berurutan, tanpa `--include-all`.
- [ ] Seed dijalankan dua kali pada rehearsal tanpa error (idempoten).
- [ ] Setelah migrasi: 4 unit, 10 tim, 7 jabatan, 0 keanggotaan; `profiles` dan `auth.users` tetap 1.
- [ ] Smoke `/organisasi`, `/pengguna`, `/pimpinan`, dan modul lama lulus di rehearsal.
- [ ] `20261212000000_access_roles` diterapkan sebelum lima migrasi `20261213...`.

### Deploy berikutnya — WeAct Drive (`feature/weact-drive`)

- [ ] Backup custom `public`+`auth`+`storage`, termasuk objek bucket `documents`, dibuat dan diverifikasi.
- [ ] `npm test` (132/132), `npm run typecheck` (tanpa error), `npm run lint` (0 error), dan `npm run build` lulus di branch.
- [ ] Empat suite SQL dev lulus: `drive_rls.sql`, `drive_performance.sql`, `documents_rls.sql`, `notifications_rls.sql`.
- [ ] `db push --dry-run` produksi menampilkan tepat 12 migrasi `20261214000000`–`20261214080000`, tanpa `--include-all`.
- [ ] Migrasi diterapkan; laporan sebelum=sesudah produksi dicatat (folder, dokumen, versi, tautan tugas, objek Storage).
- [ ] `CRON_SECRET` Production diatur; `/api/cron/purge-drive` mengembalikan 401 tanpa token dan 200 dengan token.
- [ ] Merge ke `main` dan deploy Vercel `Ready`; `/documents` redirect ke `/drive`.
- [ ] Smoke test 9.6 lulus pada 1280×832 dan 393×764.
- [ ] Audit `file_access` tercatat untuk unduh dan pratinjau berkas Drive.
- [ ] Backup pasca-deploy dibuat.
