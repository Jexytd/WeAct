# Laporan Akhir — Surat Masuk dan Disposisi Digital

**Branch:** `feature/disposisi-digital` (basis `origin/main` `f841dff`)
**Tanggal:** 5 Desember 2026
**Lingkungan verifikasi:** Supabase Development `jcwzzbhnnogniygqcapn`
**Produksi:** `ynntbymkaoyirukopkpx` tidak disentuh. Tidak ada merge ke `main` dan tidak ada deploy produksi.

## 1. Ringkasan temuan Langkah 0 dan penyesuaian nama

### Temuan

- Branch dibuat dari `origin/main` terbaru (`f841dff`). Modul Persetujuan hanya ada di `feature/persetujuan-berjenjang` (`97ff9fb`) dan tidak di-merge ke `main`; pola Persetujuan dipelajari dari branch tersebut lalu diterapkan ulang di branch ini.
- Skema yang ada memakai `units.parent_id`, `profiles.role`, `positions`, `user_roles`, `tasks`, `projects`, dokumen, notifikasi, dan helper `my_role()`, `my_unit_id()`, `is_admin()`, `sees_all()`, `is_leader()`, `unit_chain(target)`, `can_access_unit(target)`.
- `can_access_unit(target)` bernilai benar bila unit pemanggil adalah unit target atau leluhurnya. Fungsi ini persis sama dengan kebutuhan validasi penerima disposisi di subtree pemberi, sehingga tidak perlu helper baru.
- Visibilitas admin modul ini memakai `is_admin()` (Kepala Kantor), **bukan** `sees_all()`. Alasannya, spesifikasi menyatakan manajer di luar pohon tidak boleh melihat surat; `sees_all()` juga mencakup Wakil Kepala Kantor yang visibilitas globalnya hanya untuk tugas.
- Pola yang dipakai ulang dari Persetujuan: RPC `security definer` dengan penguncian baris, tabel aksi/riwayat append-only, storage privat + signed URL berumur pendek, notifikasi yang menghormati preferensi, panel aksi sticky di desktop, action bar + bottom sheet di mobile, serta skeleton/empty/error yang sudah ada.
- Penomoran Persetujuan memakai sequence global (`PRS-…`). Surat membutuhkan agenda per tahun, sehingga ditambahkan `letter_agenda_sequences` dan `next_letter_agenda()` dengan format `SM-YYYY-NNNNNN`.
- Memori proyek dibaca sebelum implementasi. Tidak ada konvensi yang bertentangan; catatan tentang RLS, signed URL, dan pengujian tetap berlaku.

### Penyesuaian nama dan struktur

| Di prompt | Implementasi | Alasan |
| --- | --- | --- |
| `letter_registrars.user_id` | `letter_registrars.profile_id` | Mengikuti penamaan `profiles` yang sudah ada. |
| `incoming_letters.unit_id` | `incoming_letters.destination_unit_id` | Membedakan unit tujuan dari unit asal/pencatat. |
| `incoming_letters.addressed_to` | `incoming_letters.first_addressee_id` | Nama peran penerima pertama lebih eksplisit. |
| `incoming_letters.registered_by` | `incoming_letters.registrar_id` | Konsisten dengan istilah "pencatat surat". |
| `incoming_letters.subject`, `summary` | Tabel 1:1 `incoming_letter_contents` | Agar registrar tetap dapat melihat metadata surat rahasia tanpa pernah menerima perihal/ringkasan setelah didisposisikan. RLS baris tidak bisa menyembunyikan sebagian kolom. |
| Berkas surat | Tabel `incoming_letter_files` + bucket privat `letters` | Metadata berkas perlu RLS dan validasi ukuran/MIME; bucket privat memakai signed URL 5 menit. Ini tabel tambahan di luar daftar prompt. |
| `dispositions.from_user_id` | `dispositions.giver_id` | Istilah "pemberi disposisi" dipakai di UI dan kode. |
| `disposition_recipients.user_id` | `disposition_recipients.recipient_id` | Membedakan penerima baris dari pemberi. |
| `disposition_recipients.completed_at` | `disposition_recipients.done_at` | Selaras dengan status `done`. |
| `disposition_instructions.label` | `disposition_instructions.name` | Mengikuti penamaan master data yang ada. |
| Event `disposed`, `converted_to_task` | `disposition_created`, `task_created` | Nama kejadian lebih deskriptif; ditambah `letter_completed`, `forwarded`, `read`, `reopened`, `archived`, `registered`, `completed`. |
| — | Tabel `letter_agenda_sequences` + `next_letter_agenda()` | Agenda per tahun, aman dari race condition. |
| — | Migrasi enum notifikasi terpisah | `ALTER TYPE ... ADD VALUE` tidak boleh dicampur dengan pemakaian nilai baru pada transaksi yang sama. |
| — | `create_disposition_notification()` | Tidak mengubah signature `create_notification()` yang sudah dipakai modul lain. |
| `dispositions.parent_id` | Parameter RPC `p_parent_recipient` | Server memvalidasi baris penerima yang dipilih, bukan sekadar id disposisi induk yang dikirim klien. |

### Hak disposisi berbasis posisi

Hak membuat disposisi tidak lagi berasal dari peran registrar atau admin. Hak itu ditentukan oleh posisi pengguna di pohon disposisi:

- Disposisi akar hanya boleh dibuat oleh penerima surat pertama (`first_addressee_id`).
- Disposisi turunan hanya boleh dibuat dari baris `disposition_recipients` milik pengguna sendiri yang belum selesai.
- Bila pengguna memiliki lebih dari satu posisi yang dapat bertindak, UI menampilkan pilihan wajib **Bertindak sebagai** (“Penerima surat” atau “Penerima disposisi dari {nama pemberi}”). Bila hanya satu posisi, pilihan disembunyikan.
- Server menerima `p_parent_recipient`, lalu memeriksa ulang identitas aktor, kecocokan surat, status induk, dan status baris penerima. Registrar di luar pohon tidak memiliki tombol dan ditolak bila memanggil RPC langsung.
- Registrar yang juga berada di pohon hanya dapat bertindak dari posisinya sendiri, bukan sebagai registrar.

### Penyimpangan yang perlu diketahui

- **Hak arsip.** Prompt menyebut `archive_letter` boleh dilakukan pencatat surat atau penerima pertama. Implementasi membatasi ke registrar unit tujuan atau admin. UI hanya menampilkan "Arsipkan surat" untuk pengguna tersebut dan hanya saat surat `completed`. Bila penerima pertama juga harus bisa mengarsipkan, perlu perubahan kecil pada RPC, permission UI, dan tes.
- **Buka kembali tidak merambat ke induk.** `reopen_disposition` mengaktifkan kembali disposisi yang dipilih dan baris penerimanya, tetapi tidak membuka kembali disposisi leluhur yang sudah `done`. Ini disengaja agar riwayat penyelesaian tidak berubah diam-diam; konsekuensinya, anak yang dibuka kembali bisa berjalan di bawah induk yang tetap `done`. Perlu keputusan bila perilaku sebaliknya diinginkan.
- **Penghapusan master instruksi.** Instruksi yang sudah dipakai tidak dihapus, melainkan dinonaktifkan. Penghapusan keras diblokir dengan pesan "Instruksi sudah dipakai pada disposisi. Nonaktifkan saja agar tidak dapat dipakai lagi."

## 2. File dan migrasi baru

### Migrasi

1. `supabase/migrations/20261205065000_disposition_notification_enum.sql`
   - Menambahkan nilai enum `notification_type`: `disposition_received`, `disposition_completed`, `letter_completed`, `disposition_due`, `disposition_overdue`.
   - Semula bernama `20261205060000_disposition_notification_enum.sql`. Namanya diganti karena bentrok versi dengan `20261205060000_tasks_realtime.sql`; urutannya harus tetap sebelum migrasi tabel disposisi.
2. `supabase/migrations/20261205070000_dispositions.sql` (1.743 baris)
   - Tabel: `letter_agenda_sequences`, `letter_registrars`, `incoming_letters`, `incoming_letter_contents`, `incoming_letter_files`, `disposition_instructions`, `dispositions`, `disposition_instruction_links`, `disposition_recipients`, `disposition_events`.
   - Enum: `letter_classification`, `incoming_letter_status`, `disposition_status`, `disposition_recipient_status`.
   - Seed tujuh instruksi: Tindak lanjuti, Pelajari dan laporkan, Siapkan jawaban, Koordinasikan, Hadiri/wakili, Untuk diketahui, Arsipkan.
   - RPC: `register_letter`, `create_disposition`, `mark_read`, `convert_to_task`, `complete_recipient`, `reopen_disposition`, `archive_letter`, plus helper `is_letter_registrar`, `is_letter_participant`, `can_view_letter`, `can_view_letter_secrets`, `can_user_view_letter`, `can_act_for_recipient`, `next_letter_agenda`, `create_disposition_notification`, `letter_object_unit`, `letter_object_letter`, `generate_disposition_reminders`.
   - RLS select untuk surat/isi/berkas/disposisi/penerima/instruksi/events; tabel master `letter_registrars` dan `disposition_instructions` memiliki policy tulis khusus admin, sedangkan seluruh alur disposisi ditulis lewat RPC. Bucket privat `letters` dengan policy select `can_view_letter_secrets` dan insert `is_letter_registrar`.
   - Trigger `disposition_events_immutable` menolak UPDATE/DELETE.
   - Cron `disposition-reminders` memanggil `generate_disposition_reminders()` untuk pengingat H-1 dan lewat tenggat sekali saja.
   - `updated_at` memakai `touch_updated_at()` yang sudah ada dari migrasi init.
3. `supabase/migrations/20261205080000_disposition_positions.sql` (250 baris)
   - Mengganti `public.create_disposition` dengan parameter `p_parent_recipient` (id baris `disposition_recipients`) menggantikan `p_parent` (id disposisi).
   - Disposisi akar hanya untuk `first_addressee_id = auth.uid()`; disposisi turunan hanya dari baris penerima milik aktor yang belum selesai. Surat, induk, status aktif, dan tenggat induk diperiksa ulang di server. Peran registrar/admin bukan jalan pintas.
4. `supabase/tests/dispositions_workflow.sql` (2.013 baris)
   - Suite regresi SQL dijalankan di dalam `begin; … rollback;`.

Migrasi diterapkan **hanya ke dev** secara manual:

```bash
npx supabase db query --remote=jcwzzbhnnogniygqcapn --yes --file supabase/migrations/20261205065000_disposition_notification_enum.sql
npx supabase db query --remote=jcwzzbhnnogniygqcapn --yes --file supabase/migrations/20261205070000_dispositions.sql
npx supabase db query --remote=jcwzzbhnnogniygqcapn --yes --file supabase/migrations/20261205080000_disposition_positions.sql
```

Riwayat migrasi remote tidak dipakai sebagai bukti; objek database diverifikasi langsung. Proyek yang ter-link di CLI adalah produksi, sehingga setiap perintah memakai `--remote=jcwzzbhnnogniygqcapn` dan tidak pernah `db push` polos.

### Kode aplikasi

**Domain dan server**

- `src/lib/dispositions.ts` — enum, label, warna, skema zod, pembentuk pohon, helper tenggat, judul/href tugas.
- `src/lib/dispositions.server.ts` — loader daftar, detail, opsi form, dashboard, asal tugas, signed URL, dan permission.
- `src/lib/letter-storage.ts` — path storage dan validasi path berkas.
- `src/lib/notifications.ts`, `src/lib/notifications.server.ts` — tipe, label, deskripsi, href, kolom baru.
- `src/lib/database.types.ts` — dibuat ulang dari dev.

**Route dan aksi**

- `src/app/(_authenticated)/dispositions/page.tsx`, `loading.tsx`, `error.tsx`, `actions.ts`.
- `src/app/(_authenticated)/dispositions/letters/new/page.tsx`.
- `src/app/(_authenticated)/dispositions/letters/[letterId]/page.tsx`, `loading.tsx`, `error.tsx`.
- `src/app/(print)/layout.tsx` dan `src/app/(print)/dispositions/letters/[letterId]/print/page.tsx`.
- `src/app/(_authenticated)/admin/letter-registrars/page.tsx`, `loading.tsx`.
- `src/app/(_authenticated)/admin/disposition-instructions/page.tsx`, `loading.tsx`.

**Komponen**

- `classification-badge.tsx`, `disposition-status-badge.tsx`, `disposition-list.tsx`, `letter-form.tsx`, `letter-files.tsx`, `disposition-tree.tsx`, `disposition-timeline.tsx`, `disposition-form-dialog.tsx`, `letter-workspace.tsx`, `note-action-dialog.tsx`, `print-button.tsx`, `letter-registrar-manager.tsx`, `instruction-manager.tsx` — semuanya di `src/components/weact/dispositions/`.

**Integrasi dan perubahan**

- `app-shell.tsx` — item "Disposisi" dengan ikon Inbox dan badge unread.
- `(_authenticated)/layout.tsx` — jumlah disposisi belum dibaca.
- `(_authenticated)/kalender/page.tsx` — kartu "Disposisi belum selesai".
- `(_authenticated)/tugas/[id]/page.tsx` — kartu "Berasal dari disposisi …" dan saran penyelesaian.
- `(_authenticated)/pengaturan/page.tsx` — tautan admin.
- `scripts/export-backup.mjs` — seluruh tabel disposisi dalam urutan FK.
- `src/app/globals.css` — aturan `@page A4 portrait` dan `@media print`.
- `tests/dispositions.test.ts`, `tests/notifications.test.ts`.

### Data demo dev

Fixture dibuat lewat RPC sebagai masing-masing pengguna, bukan insert mentah, agar notifikasi, event, status penerusan, dan tautan tugas realistis. Ringkasan tersimpan di `artifacts/fixtures/dispositions-demo.json`.

- `SM-2026-000002` (`a4b27a39-d485-4c6a-82ca-9e6047e47efe`) — penting, pohon 3 tingkat Andi → Budi → Dewi → Fajar; Fajar punya tugas `f0f9174f-1ea7-463c-8ad0-1beee8e6c513` yang sudah selesai.
- `SM-2026-000003` (`b65b22c9-50d2-443d-b5f0-ef706995922b`) — rahasia, akar Andi → Dewi, tenggat `2026-12-03` (lewat dua hari); Budi berada di luar pohon sehingga tampilan registrar dibatasi.
- `SM-2026-000004` (`a0e5a370-cb0a-4d24-8747-b7540090f90f`) — segera, Andi → Dewi.
- `SM-2026-000001` (`17855fcb-628d-4d70-80e1-7bd6c67fe4be`) — surat lama untuk memicu peringatan duplikat nomor + pengirim.
- `SM-2026-000006` (`e0b8c2be-5488-481c-8acd-ba8a9726c2ba`) — fixture khusus selektor posisi: Dewi adalah penerima surat pertama sekaligus penerima disposisi dari Fajar. Saat Dewi membuka detail, formulir menampilkan dua pilihan **Bertindak sebagai**.

## 3. Hasil tes

| Pemeriksaan | Perintah | Hasil |
| --- | --- | --- |
| Unit test | `npm test` | **49 lulus, 0 gagal**; 15 di antaranya `tests/dispositions.test.ts`. |
| Tipe | `npm run typecheck` | Bersih, tanpa error. |
| Lint | `npm run lint` | Bersih, tanpa warning/error. |
| Build | `npm run build` | Berhasil; route `/dispositions`, `/dispositions/letters/new`, `/dispositions/letters/[letterId]`, `/dispositions/letters/[letterId]/print`, `/admin/letter-registrars`, `/admin/disposition-instructions` ikut ter-build. |
| Regresi SQL | `npx supabase db query --remote=jcwzzbhnnogniygqcapn --yes --file supabase/tests/dispositions_workflow.sql` | `{"hasil":"lulus"}`; seluruh transaksi di-rollback. |
| Lingkungan | `npm run check:dev` | `development`, proyek `jcwzzbhnnogniygqcapn`, 8 auth user, 2 unit, 5 posisi, 8 profil. |

### Cakupan suite SQL

Suite `dispositions_workflow.sql` menguji:

- Pegawai bukan registrar tidak dapat mencatat surat; registrar subbagian tidak dapat mencatat untuk unit induk.
- Pencatatan surat menghasilkan agenda `SM-YYYY-NNNNNN`, berkas wajib ada, dan duplikat nomor + pengirim meminta konfirmasi.
- Disposisi akar hanya oleh penerima surat pertama; registrar di luar pohon ditolak, penerima di luar subtree ditolak, penerima diri sendiri ditolak, dan minimal satu penerima + satu instruksi.
- Registrar yang juga berada di pohon hanya dapat membuat disposisi turunan dari baris penerima miliknya; memakai baris penerima lain atau id disposisi induk ditolak.
- Batas waktu disposisi turunan yang melewati induk ditolak.
- Penerima hanya dapat mengubah barisnya sendiri; penerima turunan dapat melihat seluruh pohon.
- Penyelesaian induk tertahan selama disposisi turunan belum selesai.
- Surat otomatis `completed` saat seluruh penerima di pohon selesai, dan notifikasi terkait dibuat.
- `convert_to_task` hanya sekali per penerima, tugas tertaut dengan benar, dan tidak otomatis menyelesaikan disposisi.
- `reopen_disposition` hanya oleh pemberi/admin, wajib alasan minimal 10 karakter, dan mengembalikan surat ke `in_disposition`.
- `archive_letter` hanya untuk registrar, hanya surat `completed`, dan menutup aksi lanjutan.
- Surat rahasia: registrar kehilangan akses perihal/ringkasan/berkas setelah disposisi; pihak luar tidak melihat baris, isi, berkas, maupun objek storage. Policy storage dan pengecekan akses server diuji.
- `disposition_events` tidak dapat diubah, dihapus, atau ditulis langsung oleh authenticated.
- Pengingat H-1 dan lewat tenggat dibuat satu kali.

### Verifikasi manual dan screenshot

Semua screenshot berada di `artifacts/screenshots/disposisi/` (artefak lokal, tidak di-commit mengikuti konvensi folder `artifacts/` yang sudah ada). Label Radix Select ditunggu ter-hydrate sebelum capture.

| Berkas | Ukuran | Isi |
| --- | --- | --- |
| `01-inbox-1280.png` | 1280×832 | Tab Masuk terisi, tabel desktop, chip instruksi, badge sifat, tenggat. |
| `03-inbox-393.png` | 393×764 | Tab Masuk mobile, kartu dan tab. |
| `14-inbox-cards-393.png` | 393×764 | Daftar kartu mobile dengan beberapa disposisi. |
| `12-inbox-empty-1280.png` | 1280×832 | Empty state "Tidak ada disposisi masuk." |
| `13-inbox-empty-393.png` | 393×764 | Empty state mobile. |
| `10-duplicate-1280.png` | 1280×832 | Form catat surat dengan peringatan duplikat dan agenda sebelumnya. |
| `17-duplicate-393.png` | 393×764 | Peringatan duplikat di mobile. |
| `07-detail-1280.png` | 1280×832 | Detail surat dua kolom, metadata, berkas, panel Tindakan dengan satu tombol **Disposisikan**. |
| `08-tree-1280.png` | 1280×832 | Pohon disposisi, node milik pengguna disorot, tanpa tombol teruskan per node. |
| `04-detail-mobile-top-393.png` | 393×764 | Detail mobile dengan action bar lengket berisi **Disposisikan** dan **Tindakan**. |
| `05-tree-mobile-393.png` | 393×764 | Pohon disposisi di mobile, indentasi maksimal 12 px, tanpa tombol teruskan per node. |
| `09-disposisi-dialog-1280.png` | 1280×832 | Dialog **Disposisikan surat** dengan pilihan wajib **Bertindak sebagai**, instruksi, dan penerima. |
| `09b-disposisi-dialog-393.png` | 393×764 | Dialog yang sama di mobile dengan selektor posisi. |
| `06-actions-sheet-393.png` | 393×764 | Bottom sheet tindakan: **Disposisikan**, Jadikan tugas, Tandai selesai, Cetak lembar disposisi. |
| `02-print-1280.png` | 1280×832 | Pratinjau lembar disposisi A4 dengan tabel riwayat lengkap. |
| `19-print-393.png` | 393×764 | Lembar cetak di viewport mobile. |
| `11-confidential-registrar-1280.png` | 1280×832 | Surat rahasia dilihat registrar di luar pohon: perihal/berkas dibatasi. |
| `18-confidential-393.png` | 393×764 | Tampilan rahasia yang sama di mobile. |
| `15-no-access-1280.png` | 1280×832 | Halaman "Surat tidak ditemukan atau Anda tidak memiliki akses". |
| `16-no-access-393.png` | 393×764 | Halaman tanpa akses di mobile. |

Verifikasi fungsional manual juga mencakup: login/logout, badge unread, filter status/klasifikasi/tanggal/pencarian, toggle surat selesai, pratinjau/unduh berkas, konversi tugas, penyelesaian penerima, buka kembali, arsip, kartu dashboard, dan kartu asal tugas.

## 4. Checklist poin 1–14

1. **Database (migrasi baru)** — ✅
   Seluruh tabel yang diminta ada. `incoming_letter_contents` dan `incoming_letter_files` ditambahkan agar redaksi surat rahasia dan berkas privat dapat diterapkan di tingkat RLS. Agenda per tahun memakai `letter_agenda_sequences`; berkas dibatasi 20 MB dan MIME yang diizinkan; events dijaga trigger append-only.

2. **Logika server-side** — ✅ dengan satu catatan
   Ketujuh RPC ada dan memvalidasi subtree penerima, larangan menunjuk diri sendiri, minimal satu penerima dan satu instruksi, induk belum selesai, tenggat anak tidak melewati induk, status `forwarded` pada penerima induk, serta status surat `in_disposition`. `create_disposition` memakai `p_parent_recipient` dan memeriksa posisi aktor di pohon: akar hanya untuk penerima surat pertama, turunan hanya dari baris penerima milik aktor yang belum selesai. Peran registrar/admin tidak menjadi jalan pintas. Catatan: hak `archive_letter` dibatasi ke registrar/admin, bukan penerima pertama (lihat bagian 1 dan 5).

3. **Akses (RLS)** — ✅
   Policy select-only untuk seluruh tabel domain; penulisan hanya lewat RPC. Surat rahasia menyembunyikan perihal, ringkasan, dan berkas dari registrar setelah disposisi; pihak di luar pohon tidak melihat apa pun; penerima melihat pohon tetapi hanya dapat bertindak pada barisnya. Signed URL dibuat server setelah pengecekan akses, berlaku 300 detik, dan policy storage memakai pemeriksaan yang sama.

4. **Route dan navigasi** — ✅ dengan catatan
   Semua route yang diminta tersedia, termasuk halaman cetak di luar shell `(_authenticated)`. Sidebar menampilkan "Disposisi" dengan ikon Inbox dan badge unread. Karena branch ini belum memuat modul Persetujuan, item ditempatkan setelah "Proyek"; setelah digabung dengan branch Persetujuan, urutannya menjadi setelah "Persetujuan" sesuai komentar di `app-shell.tsx`.

5. **Daftar** — ✅
   Tabel desktop memuat status baca, agenda, perihal, pengirim/pemberi, maksimal dua chip instruksi + "+1", tenggat dengan warna, badge sifat, dan status. Mobile memakai kartu. Filter status/sifat/rentang tanggal/pencarian tersedia; default menyembunyikan yang selesai dengan toggle "Tampilkan yang selesai". Badge "Lewat N hari" muncul untuk tenggat yang terlewat.

6. **Form catat surat** — ✅
   Field lengkap, unit tujuan hanya unit yang dilayani registrar, penerima pertama default manajer unit, drag-and-drop berkas dengan nama/ukuran, validasi zod (tanggal diterima tidak sebelum tanggal surat dan tidak di masa depan), peringatan duplikat dengan agenda sebelumnya dan tombol "Tetap catat"/"Batal", serta layar sukses berisi nomor agenda dan "Catat surat lain".

7. **Detail surat** — ✅
   Dua kolom di desktop dan satu kolom di mobile. Metadata, ringkasan, pratinjau/unduh berkas, pohon disposisi dengan `role="tree"`, `aria-expanded`, pelipatan, dan sorotan halus untuk node milik pengguna. Linimasa riwayat dilipat secara default. Hanya ada satu tombol **Disposisikan**; tidak ada tombol teruskan per node. Bila pengguna punya lebih dari satu posisi, dialog menampilkan pilihan wajib **Bertindak sebagai**; bila hanya satu, pilihan disembunyikan. Panel aksi sticky di desktop, action bar + bottom sheet di mobile. Halaman tanpa akses memakai pesan yang diminta.

8. **Lembar disposisi (cetak)** — ✅
   Halaman bersih tanpa sidebar/header, A4 portrait, kop "Badan Pusat Statistik" + nama unit, tabel metadata, tabel disposisi (Dari, Kepada, Instruksi, Arahan, Batas waktu, Tanggal), tombol Cetak yang hilang saat dicetak, dan tanda "RAHASIA" di atas serta bawah untuk surat rahasia.

9. **Integrasi** — ✅
   Notifikasi penerima baru, pemberi saat penerima selesai, penerima pertama saat surat selesai, dan label "Segera" pada judul. Pengingat H-1 dan lewat tenggat dibuat satu kali lewat cron. Kartu asal disposisi di detail tugas hanya menautkan bila pengguna masih punya akses. Saat tugas selesai, saran "Tandai disposisi selesai juga?" ditampilkan tetapi tidak otomatis. Kartu "Disposisi belum selesai" menampilkan jumlah dan tiga tenggat terdekat. Ekspor JSON mencakup seluruh tabel disposisi. Tidak ada kaitan ke modul Persetujuan.

10. **Keadaan UI** — ✅
    `loading.tsx` menyediakan skeleton untuk daftar, detail, dan halaman admin. Empty state memakai teks yang diminta. Error berbahasa Indonesia dengan tombol "Coba lagi", tanpa pesan SQL mentah. Tombol aksi nonaktif dan menampilkan indikator proses saat request berjalan.

11. **Standar visual** — ✅
    Memakai token tema, tanpa hex hardcoded. Sifat surat memakai warna + label + ikon (Rahasia dengan gembok). Ikon lucide 16 px di konten dan 18 px di sidebar. Tidak ada gradien, emoji, glassmorphism, atau teks internal. Indentasi pohon dibatasi 12 px per tingkat dan tetap terbaca sampai lima tingkat. Fokus terlihat dan kontras mengikuti token WCAG AA yang sudah dipakai aplikasi.

12. **Di luar cakupan** — ✅
    Surat keluar, TTE/BSrE, OCR, integrasi persuratan eksternal, dan audit trail/dashboard pimpinan tidak dibangun. Tidak ada perubahan pada modul Persetujuan.

13. **Pengujian** — ✅
    Seluruh tes otomatis wajib tercakup di `tests/dispositions.test.ts` dan `supabase/tests/dispositions_workflow.sql`; hasil `npm test`, `typecheck`, `lint`, `build`, dan suite SQL semuanya lulus. Verifikasi manual dilakukan pada 1280×832 dan 393×764 dengan screenshot di atas.

14. **Git dan deploy** — ✅
    Pekerjaan berada di `feature/disposisi-digital`. Migrasi hanya diterapkan ke dev. Tidak ada merge ke `main`, tidak ada deploy produksi, dan proyek produksi tidak disentuh. Rencana penerapan produksi, termasuk urutan migrasi, backup, rehearsal, smoke test, dan rollback, ada di `docs/deploy-production.md`.

## 5. Hal yang butuh keputusan pengguna

1. **Hak arsip penerima pertama.** Saat ini `archive_letter` hanya untuk registrar unit tujuan atau admin. Bila penerima pertama juga harus dapat mengarsipkan sesuai teks prompt, perlu penyesuaian RPC, permission UI, dan tes.
2. **Perilaku buka kembali berjenjang.** Membuka kembali disposisi anak tidak membuka kembali induk yang sudah `done`. Bila induk harus ikut aktif kembali, perlu aturan eksplisit agar status dan riwayat tetap konsisten.
3. **Penyimpanan artefak.** Screenshot dan fixture saat ini berada di `artifacts/` yang tidak di-commit. Bila bukti visual harus ikut repositori atau review PR, folder disposisi dapat dipindahkan ke lokasi yang dilacak.
4. **Rencana produksi.** Tiga migrasi belum dijalankan ke produksi. Prosedur lengkap ada di `docs/deploy-production.md`; keputusan yang tersisa adalah memilih nomor ulang migrasi (disarankan) atau `db push --include-all`, serta menetapkan jadwal dan pelaksana.
