# Rencana WeAct Drive

Tanggal: 2026-12-08
Branch: `feature/weact-drive`
Basis: `origin/main` (`508ea95`, restrukturisasi organisasi sudah merged)
Lingkungan: dev `jcwzzbhnnogniygqcapn`; produksi `ynntbymkaoyirukopkpx` hanya diverifikasi, tidak dimigrasi dan tidak dideploy.

## 1. Ruang lingkup

Mengganti modul dokumen lama dengan **WeAct Drive**: ruang kerja hierarkis,
folder, berkas berversi, izin per principal, bintang, terbaru, tempat sampah,
pencarian, pratinjau, dan integrasi lampiran tugas.

Di luar cakupan: drive pribadi, kuota per tim, pratinjau/edit Office, full-text
atau OCR, tautan publik, sinkronisasi Google Drive/OneDrive, dan migrasi
lampiran komentar tugas lama (`task_comment_attachments`) ke Drive.

Semua UI berbahasa Indonesia. Tampilan tetap aplikasi kerja kantor: tema terang,
lucide 16 px (ikon berkas 18–20 px), tanpa gradien/emoji/glassmorphism.

## 2. Temuan Step 0

### 2.1 Git, worktree, dan baseline

- Worktree: `C:\Users\naufa\.local\share\opencode\worktree\1021f3\weact-drive`.
- Branch `feature/weact-drive` dibuat dari `origin/main` (`508ea95`) dan bersih.
- `npm install` selesai (629 paket).
- Baseline `npm test`: **107 tes lulus, 0 gagal**.
- Tidak ada kode, migrasi, atau branch Drive sebelumnya. `docs/plans/` hanya
  berisi rencana struktur organisasi.
- Checkout utama `C:\Users\naufa\Desktop\WeAct` berada di
  `fix/dashboard-empty-state` dengan perubahan belum di-commit; tidak dicampur.

### 2.2 Skema dokumen lama

Tabel (migrasi `20261205020000_documents.sql`):

- `doc_folders`: `unit_id`, `parent_id`, `name`, `created_by`, `created_at`.
  Unik `(unit_id, parent_id, lower(name))`; tidak ada soft delete.
- `documents`: `folder_id`, `title`, `description`, `current_version_id`,
  `created_by`, timestamp, `deleted_at` (soft delete).
- `document_versions`: `document_id`, `version_number` otomatis, `file_path`
  unik, `file_name`, `size` ≤ 20 MB, `mime_type` terbatas, `uploaded_by`,
  `note`. Trigger menjaga nomor versi dan `current_version_id`.
- `task_documents`: tautan `(task_id, document_id)`, tanpa opsi berbagi atau
  kunci versi.

Akses lama berbasis unit: `can_access_unit`, `can_manage_doc_unit`,
`can_manage_doc_folder`, `can_manage_document` (kreator/admin),
`can_upload_doc_folder` (kepala kantor atau unit yang sama). Tidak ada peran
per berkas dan tidak ada pewarisan yang dapat dibatasi.

### 2.3 Storage, signed URL, dan audit unduhan

- Bucket privat `documents`, batas 20 MB.
- Pola path lama: `<unit_id>/<document_id>/<uuid>_<nama-aman>`.
  Versi ke-2 dan seterusnya memakai prefix dokumen yang sama.
- Signed URL berlaku 5 menit (`SIGNED_URL_TTL = 300`) dan dibuat setelah cek
  metadata; unduhan menulis audit `file_access` lewat `log_event`.
- Tidak ada audit trigger pada `doc_folders`, `documents`,
  `document_versions`, atau `task_documents`.
- Bucket lain: `task-attachments` (lampiran komentar, 10 MB),
  `approvals` (path `<request_id>/…`, 20 MB), `letters`
  (path `<unit_id>/<letter_id>/…`, 20 MB).

### 2.4 Tempat sampah dan purge

- Hapus dokumen = isi `deleted_at`; folder hanya boleh dihapus bila kosong.
- Hapus permanen = hapus semua versi + prefix storage, hanya admin/kreator.
- **Belum ada cron purge 30 hari.** Catatan `.opencode/documents-todo.md` masih
  mencantumkan `/api/cron/purge-documents` sebagai pekerjaan tertunda.
- Tidak ada pemulihan folder; pemulihan dokumen selalu ke folder asal.

### 2.5 Integrasi tugas, pengajuan, dan surat

- `task_documents` menghubungkan dokumen ke tugas; pemilih "Tautkan dokumen"
  memakai RLS `can_view_task` + `can_view_document`.
- Lampiran komentar tugas: `task_comment_attachments` + bucket
  `task-attachments`, path `<task_id>/<uuid>_<nama>`; tidak ada kolom
  `uploaded_by` (hanya komentar).
- Pengajuan: `approval_attachments` + bucket `approvals`, path
  `<request_id>/<uuid>_<nama>`, maks 20 MB.
- Surat masuk: `incoming_letter_files` + bucket `letters`, path
  `<unit_id>/<letter_id>/<uuid>_<nama>`, maks 20 MB.
- Disposisi → tugas saat ini tidak menyalin berkas; tidak ada perubahan Drive
  yang diperlukan.

### 2.6 UI dan route lama

- Route: `/documents`, `/documents/[folderId]`, tempat sampah lewat
  `/documents?lihat=sampah`.
- Komponen: `src/components/weact/documents/*` (shell folder tree, list,
  detail sheet, upload/new-version/move/delete dialog, trash).
- Nav global: `src/components/weact/app-shell.tsx` item
  `{ href: "/documents", label: "Dokumen", icon: FileText }`.
- Server actions: `src/app/(_authenticated)/documents/actions.ts`.
- Logika: `src/lib/documents.ts`, `src/lib/documents.server.ts`.
- Tidak ada fitur ekspor dokumen; ekspor yang ada hanya milik modul lain.
- Tidak ada route cron purge.

### 2.7 Data dev dan produksi

Dihitung langsung via Supabase CLI `--remote`, read-only, pada 2026-12-08.

| Entitas | Dev | Produksi |
| --- | ---: | ---: |
| Unit | 7 | 4 |
| Tim | 10 | 10 |
| Profil | 8 | 3 |
| Tugas | 31 | 2 |
| `doc_folders` | 2 | 1 |
| `documents` | 4 | 0 |
| `document_versions` | 7 | 0 |
| `task_documents` | 1 | 0 |
| `storage.objects` bucket `documents` | 7 | 0 |
| `task_comment_attachments` (storage) | 2 | 0 |
| `approval_attachments` | 0 | 1 |
| `incoming_letter_files` | 6 | 0 |

Kesimpulan: produksi tidak memiliki dokumen/versi lama; migrasi produksi akan
menjadi no-op untuk Drive. Dev memiliki data nyata yang harus dimigrasikan tanpa
kehilangan berkas dan dengan laporan jumlah sebelum = sesudah.

### 2.8 Fungsi organisasi yang dipakai

Dari `20261213000000_org_structure_schema.sql`:

- `active_memberships(user)`, `is_team_member(user, team)`,
  `is_org_leader(user)`, `led_unit_ids(user)`, `led_team_ids(user)`,
  `team_leader_id(team)`, `unit_leader_id(unit)`, `org_leader_id()`.
- Keanggotaan aktif = `start_date <= current_date` dan
  `end_date is null or end_date >= current_date`.
- Pemimpin ditentukan dari `positions.scope` + `positions.is_leader`; bukan
  dari `profiles.role`. Karena itu kepemilikan workspace harus dinamis.

### 2.9 Risiko yang ditemukan

1. **Nama unik lintas jenis entri.** Folder dan berkas berada di tabel berbeda;
   unique index tunggal tidak cukup. Perlu trigger pemeriksaan sibling di kedua
   tabel (case-insensitive, hanya yang tidak terhapus).
2. **Closure table harus tahan pemindahan.** Memindahkan folder harus menolak
   diri sendiri/keturunan dan memperbarui seluruh pasangan leluhur-turunan
   dalam satu transaksi.
3. **Pewarisan terbatas.** `inherits_permissions = false` harus menghentikan
   rantai ke atas, tetapi izin langsung pada folder itu dan berkas tetap berlaku.
4. **Pemimpin berganti.** Izin owner tidak boleh disalin sekali saat pembuatan;
   fungsi efektif harus membaca jabatan aktif setiap saat.
5. **Migrasi storage.** Path baru wajib `drive/<workspace>/<file>/<version>`,
   sedangkan versi lama harus tetap dapat diunduh. Rencana: versi lama
   menyimpan `bucket_id = 'documents'` + path lama; versi baru memakai
   `bucket_id = 'drive'` + path baru. Tidak ada penyalinan byte dan tidak ada
   perubahan objek lama.
6. **Konflik nama saat migrasi.** Judul dokumen lama tidak unik; migrasi harus
   mengganti nama otomatis dengan akhiran `(2)`, `(3)`, … dan mencatat konflik.
7. **Audit.** Tabel audit sudah menerima aksi `file_access` dan `export`, tetapi
   belum memetakan entity type Drive; perlu mapping unit dan trigger untuk enam
   tabel baru.
8. **Notifikasi.** Enum `notification_type` belum memiliki tipe akses Drive;
   perlu migrasi enum + preferensi pengguna.
9. **Performa.** `drive_effective_role` dipanggil setiap baris RLS; closure dan
   izin harus terindeks, dan daftar berkas harus memakai join versi terkini,
   bukan subkueri per baris.
10. **RLS dan signed URL.** Signed URL harus dibuat setelah cek peran di server,
    lalu audit `file_access`; bucket tetap privat.

## 3. Desain tujuan

### 3.1 Ruang kerja

`drive_workspaces`:

- `kind` enum `drive_workspace_kind`: `team`, `unit`, `leadership`.
- `team_id` (tim), `unit_id` (unit), `name`, `is_active`, timestamp.
- Tim: `team_id` wajib, `unit_id` = `teams.unit_id`.
- Unit: `team_id` null, `unit_id` wajib.
- Pimpinan: `team_id` dan `unit_id` null, hanya satu.
- Unique parsial: satu per tim, satu per unit, satu Pimpinan.
- Dibuat otomatis untuk setiap tim/unit aktif (termasuk yang baru) oleh
  `drive_ensure_workspace_for_team/unit`; Pimpinan oleh
  `drive_ensure_leadership_workspace`. Backfill saat migrasi. Menonaktifkan
  tim/unit tidak menghapus workspace/berkas.

Setiap workspace memiliki **tepat satu akar** `drive_folders`
(`parent_id is null`), dibuat oleh fungsi yang sama. Akar tidak dapat dihapus,
diganti nama, atau dipindah.

Izin awal:

- Workspace tim: principal `team` → `editor` pada akar.
- Workspace unit: principal `unit` → `editor` pada akar.
- Pimpinan: tanpa izin organisasi; pemimpin aktif organisasi menjadi owner
  secara dinamis.
- Pemimpin workspace (ketua tim / pimpinan unit / pimpinan organisasi) selalu
  owner secara dinamis, bukan baris izin statis.

### 3.2 Tabel dan constraint

- `drive_folders`: `workspace_id`, `parent_id`, `name`, `created_by`,
  `inherits_permissions` (default true), `created_at`, `updated_at`,
  `deleted_at`, `deleted_by`.
  - Unique parsial `(workspace_id, parent_id, lower(name))` untuk baris hidup.
  - Unique parsial satu akar per workspace.
  - Index `(workspace_id, parent_id, deleted_at)`, `(workspace_id, deleted_at)`.
- `drive_folder_closure`: `(ancestor_id, descendant_id, depth)` PK
  `(ancestor_id, descendant_id)`, FK cascade. Self row depth 0.
  - Index `(descendant_id, depth)` dan `(ancestor_id, depth)`.
- `drive_files`: `workspace_id`, `folder_id`, `name`, `description`,
  `current_version_id`, `owner_id`, timestamp, `deleted_at`, `deleted_by`.
  - Unique parsial `(folder_id, lower(name))` untuk baris hidup + trigger
    lintas folder/berkas.
  - Index `(folder_id, deleted_at, updated_at desc)`,
    `(workspace_id, updated_at desc)`, `(owner_id)`, GIN `lower(name)`
    (`pg_trgm`) untuk pencarian.
- `drive_file_versions`: `file_id`, `version_number`, `storage_bucket`
  (default `drive`), `storage_path`, `file_name`, `size` (1..20 MB),
  `mime_type`, `uploaded_by`, `note`, `created_at`.
  - Path baru wajib `drive/<workspace_id>/<file_id>/<version_id>`; trigger
    memvalidasi dan mengisi nomor versi.
  - Versi migrasi boleh memakai bucket/path lama.
- `drive_permissions`: `workspace_id`, `folder_id` xor `file_id`,
  `principal_type` (`user|team|unit|organization`), `principal_id` (null hanya
  untuk organization), `role` (`owner|editor|contributor|viewer`),
  `granted_by`, timestamp.
  - Unique parsial per folder dan per file untuk principal yang sama.
  - Index `(folder_id, principal_type, principal_id)`,
    `(file_id, principal_type, principal_id)`.
- `drive_stars`: `user_id`, `folder_id` xor `file_id`, `created_at`;
  unique per pengguna dan resource.
- `drive_recent`: `user_id`, `file_id`, `opened_at`; unique
  `(user_id, file_id)`; trigger memangkas menjadi 100 baris terbaru per
  pengguna.
- `task_file_links`: `task_id`, `file_id`, `linked_by`, `version_id` (null =
  versi terbaru), `share_with_task_viewers` (default false), `created_at`;
  unique `(task_id, file_id)`.

Semua tabel memakai `deleted_at` hanya pada folder/berkas; versi mengikuti
berkas. Hapus folder = soft delete folder + seluruh turunan dan berkasnya
dalam satu transaksi.

### 3.3 Closure dan pemindahan

- Trigger insert folder menambah self row dan seluruh leluhur parent.
- Pemindahan folder:
  - tolak akar, diri sendiri, dan keturunan dengan pesan
    **"Folder tidak dapat dipindahkan ke dalam subfoldernya sendiri."**;
  - tolak konflik nama sibling;
  - hapus pasangan closure yang menyeberang keluar subtree, lalu buat ulang
    pasangan dari leluhur baru ke seluruh subtree;
  - lintas workspace hanya owner/editor di sumber dan tujuan.
- Hapus permanen folder/berkas hanya owner; pemulihan memilih folder asal atau
  folder alternatif yang valid.
- Uji siklus closure dan 100 pemindahan berurutan.

### 3.4 Peran dan matriks

| Aksi | Owner | Editor | Contributor | Viewer |
| --- | :---: | :---: | :---: | :---: |
| Lihat/unduh/pratinjau | ✓ | ✓ | ✓ | ✓ |
| Buat folder/unggah berkas | ✓ | ✓ | ✓ | – |
| Ubah nama/pindah | semua | semua | berkas/folder milik sendiri | – |
| Unggah versi baru | ✓ | ✓ | ✓ | – |
| Hapus (sampah) | semua | semua | milik sendiri | – |
| Pulihkan | ✓ | ✓ | milik sendiri | – |
| Bagikan/ubah izin | ✓ | ✓ | – | – |
| Batasi/kembalikan pewarisan | ✓ | ✓ | – | – |
| Hapus permanen | ✓ | – | – | – |
| Pindah lintas workspace | ✓ | ✓ | – | – |
| Kunci versi / bagikan ke viewer tugas | ✓ | ✓ | – | – |

Peran tertinggi menang. Principal `organization` berlaku untuk semua pengguna
aktif. Principal `team`/`unit` mengikuti keanggotaan aktif; anggota yang keluar
langsung kehilangan akses.

### 3.5 `drive_effective_role`

`public.drive_effective_role(p_user uuid, p_folder_id uuid default null,
p_file_id uuid default null) returns public.drive_role`, security definer,
stable, `set search_path = ''`.

Algoritma:

1. Validasi tepat satu target; ambil folder/workspace/berkas dan pastikan
   berkas berada di folder yang dimaksud.
2. Pemimpin workspace → `owner`:
   - tim: `team_leader_id(workspace.team_id) = p_user`;
   - unit: `unit_leader_id(workspace.unit_id) = p_user`;
   - Pimpinan: `is_org_leader(p_user)`.
3. Kumpulkan izin langsung pada berkas (bila target berkas).
4. Telusuri folder target ke atas memakai closure, urut depth menaik. Sertakan
   izin folder; berhenti setelah folder pertama dengan
   `inherits_permissions = false`.
5. Cocokkan principal:
   - `user`: `principal_id = p_user`;
   - `team`: `is_team_member(p_user, principal_id)`;
   - `unit`: keanggotaan aktif di unit itu atau turunannya;
   - `organization`: pengguna aktif.
6. Ambil peringkat tertinggi (`owner` 4, `editor` 3, `contributor` 2,
   `viewer` 1). Null bila tidak ada.
7. Bila target berkas dan ada `task_file_links.share_with_task_viewers` untuk
   tugas yang boleh dilihat `p_user`, hasil minimum `viewer`.

Semua RLS, aksi server, dan signed URL memakai fungsi ini. Tidak ada jalan
pintas admin/pimpinan untuk melihat seluruh Drive.

### 3.6 RLS

- `drive_workspaces`: select bila peran pada akar ≠ null.
- `drive_folders`/`drive_files`: select bila peran target ≠ null; insert/update/
  delete sesuai matriks dan `deleted_at`.
- `drive_file_versions`: select bila peran berkas ≠ null; insert bila peran
  berkas ∈ owner/editor/contributor.
- `drive_permissions`: select bila peran folder/berkas ≠ null; tulis hanya
  owner/editor; tidak boleh mencabut owner terakhir (trigger).
- `drive_stars`, `drive_recent`: hanya baris milik `auth.uid()`.
- `task_file_links`: select bila `can_view_task(task_id)`; insert/delete bila
  `can_edit_task` dan peran berkas ∈ owner/editor untuk opsi share.
- `drive_folder_closure`: select bila peran folder descendant ≠ null (dipakai
  fungsi security definer; tetap dilindungi).

### 3.7 Storage

- Bucket privat baru `drive`, batas 20 MB, MIME mengikuti daftar dokumen lama +
  `text/plain` untuk pratinjau teks.
- Path baru: `drive/<workspace_id>/<file_id>/<version_id>`.
- Policy storage memakai fungsi security definer
  `drive_object_target(name)` + `drive_effective_role`.
- Signed URL 5 menit hanya setelah cek server; setiap unduh/pratinjau menulis
  audit `file_access`.
- Versi migrasi memakai bucket `documents` + path lama dan tetap dapat diunduh
  lewat bucket itu; policy lama dipertahankan selama masa transisi.

### 3.8 Index dan target performa

Target: 50.000 berkas / 5.000 folder, `drive_effective_role` < 200 ms.

- Closure PK + index descendant/depth.
- Izin per folder/berkas dengan principal.
- Daftar folder/berkas memakai index komposit.
- Pencarian `lower(name)` GIN trigram.
- Seed performa dev di `supabase/seed/drive-performance.sql` (idempoten,
  transaksi terpisah, dapat dibersihkan) + `EXPLAIN (ANALYZE, BUFFERS)` untuk:
  daftar folder, daftar berkas, pencarian, dan `drive_effective_role` pada
  folder terdalam.

### 3.9 Notifikasi dan audit

Notification type baru:

- `drive_access_granted` — saat izin diberikan kepada pengguna/team/unit.
- `drive_access_requested` — saat pengguna meminta akses lampiran tugas.
- `drive_file_permanently_deleted` — saat berkas yang dipakai tugas dihapus
  permanen.

Trigger audit `audit_row_change` pada `drive_workspaces`, `drive_folders`,
`drive_files`, `drive_file_versions`, `drive_permissions`, `task_file_links`.
Tambahan mapping `audit_unit_for` untuk entity Drive. Unduh/pratinjau tetap
`file_access`; ekspor (bila nanti ada) `export`.

## 4. Rencana migrasi dokumen lama

### 4.1 Pemetaan

| Lama | Baru |
| --- | --- |
| Unit workspace (baru) | `drive_workspaces` kind `unit`, `unit_id` |
| `doc_folders` top-level | folder tingkat pertama di bawah akar workspace unit; UUID lama dipertahankan |
| `doc_folders` anak | `drive_folders` dengan `parent_id` hasil pemetaan; UUID dipertahankan |
| `documents` | `drive_files`; UUID, `name = title`, deskripsi, `owner_id = created_by`, timestamp, `deleted_at` |
| `document_versions` | `drive_file_versions`; UUID, `version_number`, `file_name`, `size`, `mime_type`, `uploaded_by`, `note`, `created_at`, `storage_bucket = 'documents'`, `storage_path` lama |
| `task_documents` | `task_file_links`; `share_with_task_viewers = false`, versi tidak dikunci |
| Izin unit lama | principal `unit` → `viewer` pada akar workspace |
| Kreator dokumen/folder lama | principal `user` → `editor` pada resource hasil migrasi |
| `documents.deleted_at` | `drive_files.deleted_at` |

Catatan:

- `doc_folders` lama tidak memiliki soft delete; semua folder hidup.
- Folder lama yang berada di unit tanpa tim tetap masuk workspace unit.
- `task_comment_attachments`, `approval_attachments`, dan
  `incoming_letter_files` **tidak dimigrasikan**; lampiran komentar lama
  ditampilkan sebagai "Lampiran lama" di tab Lampiran dan bukti tugas.
- Disposisi → tugas tidak menyalin berkas, jadi tidak ada aksi migrasi.

### 4.2 Idempotensi dan laporan

Migrasi berupa fungsi SQL `public.migrate_documents_to_drive()` yang:

- dapat dijalankan ulang tanpa duplikasi (memakai UUID lama + `on conflict`);
- mengembalikan tabel laporan `drive_migration_report` berisi jumlah
  `doc_folders`, `documents`, `document_versions`, `task_documents`,
  `drive_folders`, `drive_files`, `drive_file_versions`, `task_file_links`
  sebelum dan sesudah;
- mencatat konflik nama yang diganti otomatis;
- tidak menghapus tabel lama (read-only transition), sehingga rollback aman.

Verifikasi wajib: jumlah dokumen/versi/folder/tautan sebelum = sesudah, dan
semua versi lama dapat diunduh.

### 4.3 Route lama

- `/documents` → redirect `/drive`.
- `/documents/[folderId]` → redirect `/drive/folder/[folderId]` karena UUID
  folder dipertahankan.
- Setelah verifikasi, UI lama tidak ditautkan lagi dari navigasi; halaman lama
  dapat dipertahankan sebagai redirect atau dihapus pada commit terpisah.

## 5. Rencana implementasi (TDD)

### Fase A — Skema dan fungsi database

1. `20261214000000_drive_schema.sql`: enum, tabel, constraint, index, trigger
   closure/nama/versi/current, fungsi workspace, `drive_effective_role`, RLS,
   grant.
2. `20261214010000_drive_storage.sql`: bucket `drive`, policy, helper object,
   signed URL path validation.
3. `20261214020000_drive_notifications_audit.sql`: enum notifikasi,
   preferensi, trigger audit + mapping unit.
4. `20261214030000_drive_migration.sql`: backfill workspace, migrasi data,
   laporan, redirect support.
5. `20261214040000_drive_cron.sql`: purge 30 hari (fungsi + jadwal pg_cron;
   route `/api/cron/purge-drive` bila diperlukan).
6. Regenerasi `src/lib/database.types.ts` dari dev.

### Fase B — Tes SQL

`supabase/tests/drive_rls.sql`:

- closure insert/pindah/100 pemindahan, tolak siklus;
- pewarisan, batasi/kembalikan, peran tertinggi;
- anggota tim masuk/keluar dan pergantian ketua;
- batas contributor, owner/editor;
- pencarian RLS lintas workspace;
- signed URL + audit `file_access`;
- `task_file_links` share/version lock/hapus permanen;
- konflik nama, trash/purge, migrasi sebelum = sesudah.

`supabase/tests/drive_performance.sql` + seed dev untuk `EXPLAIN ANALYZE`.

### Fase C — Logika TypeScript

- `src/lib/drive.ts`: tipe, enum label, skema zod, aturan MIME/ukuran,
  matriks peran, helper path, breadcrumb, format ukuran, konflik nama.
- `src/lib/drive.server.ts`: query folder/berkas, pohon, pencarian, signed URL
  + audit, versi, izin, bintang, terbaru, task links, laporan migrasi.
- Tes unit `tests/drive.test.ts` untuk helper murni.

### Fase D — Server actions

`src/app/(_authenticated)/drive/actions.ts`:

- buat/ganti nama/pindah/salin folder dan berkas;
- unggah (prepare/finalize/discard), versi baru, kunci versi;
- bagikan/cabut izin, batasi/kembalikan pewarisan, permintaan akses;
- bintang, recent, trash/restore/hapus permanen;
- tautkan/lepas berkas tugas + opsi share;
- validasi peran di server, bukan hanya UI.

### Fase E — UI Drive

- Layout `/drive` + nav internal (Drive saya, Dibagikan dengan saya, Terbaru,
  Berbintang, Ruang kerja, Tempat sampah; Sheet di mobile).
- Header pencarian, breadcrumb, tombol "Baru"; list/kisi default list.
- Kolom nama/pemilik/diubah/ukuran + indikator Dibagikan & Dipakai di N tugas;
  multi-select Shift; row actions.
- DnD unggah/pindah + dialog "Pindahkan ke…".
- Sheet Informasi (versi/akses/audit), dialog Bagikan (inherited vs langsung,
  batasi/kembalikan).
- Pratinjau PDF/gambar/teks 200 baris; pencarian scope folder/semua dengan
  breadcrumb; tempat sampah.
- Empty/error/access-denied/skeleton sesuai spesifikasi; virtualisasi > 200.

### Fase F — Integrasi tugas

- Ganti `task-documents.tsx` menjadi "Lampiran dan bukti":
  - "Unggah dari perangkat" (default workspace tim → folder terakhir) dan
    "Pilih dari Drive";
  - tampilkan link Drive + status versi + "Dipakai di tugas";
  - opsi share ke viewer tugas hanya owner/editor; jika tidak, peringatan +
    "Minta pemilik membagikan";
  - "File terbatas" tanpa lokasi;
  - "Lampiran lama" untuk `task_comment_attachments`;
  - hapus permanen menampilkan konfirmasi tugas terkait dan mengirim
    notifikasi.

### Fase G — Navigasi, redirect, dokumentasi

- `app-shell.tsx`: ganti item Dokumen menjadi WeAct Drive (`/drive`).
- Redirect route lama.
- `docs/deploy-production.md`: langkah deploy Drive, daftar migrasi, verifikasi
  jumlah `doc_folders`/`documents`/`document_versions`/`task_documents` dan
  storage `documents` di production, serta peringatan 0 data.

### Fase H — Verifikasi

- `npm test`, `npm run typecheck`, `npm run lint`, `npm run build`.
- SQL tests pada dev.
- Smoke test 1280×832 dan 393×764; screenshot layar yang diminta.
- `supabase db push --dry-run` bersih; migrasi hanya dev; tanpa merge ke
  `main` dan tanpa deploy production.

## 6. Matriks pengujian wajib

| Uji | Bukti |
| --- | --- |
| Closure dan 100 pemindahan | SQL test + count closure |
| Pemindahan ke diri/keturunan | error persis sesuai spesifikasi |
| Pewarisan/batasi/kembalikan | peran efektif sebelum/sesudah |
| Peran tertinggi | user/team/unit/org |
| Anggota tim masuk/keluar | akses otomatis berubah |
| Pergantian ketua | owner lama → bukan owner, ketua baru → owner |
| Batas contributor | tidak dapat hapus milik orang lain/bagikan |
| Pencarian RLS | hasil lintas workspace tidak bocor |
| Signed URL + audit | 5 menit, baris `file_access` |
| Lampiran tugas/versi/hapus | link, kunci versi, notifikasi |
| Konflik nama | ganti otomatis/versi baru/batal |
| Trash/purge | restore asal/alternatif, purge 30 hari |
| Migrasi | sebelum = sesudah, unduhan lama |
| Performa | `EXPLAIN ANALYZE` < 200 ms |

## 7. Checklist 1–12

1. Temuan Step 0 dan rencana migrasi — dokumen ini.
2. Skema, closure, izin, dan `drive_effective_role`.
3. Workspace otomatis + kepemimpinan dinamis.
4. Perilaku folder/berkas (pindah, konflik, salin, hapus, pulihkan, purge).
5. Integrasi tugas dan lampiran lama.
6. Migrasi data lama + redirect.
7. UI Drive lengkap (nav, list/kisi, DnD, sheet, dialog, preview, search,
   trash).
8. Notifikasi dan audit.
9. Keadaan UI, aksesibilitas, virtualisasi.
10. Tes unit/SQL/performa.
11. Screenshot 1280×832 dan 393×764.
12. Dokumentasi deploy dan verifikasi produksi.

## 8. Keputusan yang perlu dicatat

- Workspace unit dibuat untuk **setiap unit aktif** (unit-level), bukan hanya
  unit tanpa tim; workspace tim tetap terpisah. Ini yang memungkinkan "satu per
  tim, satu per unit".
- Izin awal anggota tim/unit adalah `editor`; pemimpin menjadi `owner` dinamis.
- Workspace Pimpinan tidak dibagikan ke seluruh organisasi; hanya pemimpin
  organisasi aktif yang memiliki akses owner.
- Versi lama mempertahankan bucket/path lama; versi baru wajib path
  `drive/<workspace>/<file>/<version>`.
- Lampiran komentar, pengajuan, dan surat tidak dimigrasikan.
- Hapus permanen hanya owner dan selalu meminta konfirmasi tugas terkait.
