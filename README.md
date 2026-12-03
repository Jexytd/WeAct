# WeAct

Ruang kerja kantor untuk mengatur struktur organisasi, tugas, dan kalender dalam satu tempat. Seluruh antarmuka berbahasa Indonesia.

## Stack

- Next.js 16 App Router, TypeScript, Tailwind CSS 4
- shadcn/ui dan Radix UI
- Supabase Auth, Postgres, dan Row Level Security
- FullCalendar, react-hook-form, Zod, date-fns dengan locale `id`
- Deploy production di Vercel

## Dua lingkungan

WeAct memakai dua proyek Supabase dengan skema dan migrasi yang sama.

| Lingkungan | Proyek Supabase | Data |
| --- | --- | --- |
| Production | `WeAct` (`ynntbymkaoyirukopkpx`) | Data kantor sebenarnya, tanpa data uji |
| Development | `WeAct Dev` (`jcwzzbhnnogniygqcapn`) | Akun, unit, dan tugas untuk pengujian |

Kode dan UI selalu sama. Yang berbeda hanya kredensial environment. Migrasi diterapkan ke kedua proyek, sedangkan data uji hanya masuk ke development.

## Production

| Item | Nilai |
| --- | --- |
| URL | `https://we-act-steel.vercel.app` |
| Proyek Vercel | `we-act` pada scope `gouangs-projects` |
| Repository | `Jexytd/WeAct`, branch `main` |
| Database | `WeAct` (`ynntbymkaoyirukopkpx`) |

Push ke `main` otomatis memicu deployment production. Build production selalu memakai kredensial production dari scope Production di Vercel.

## Prasyarat

- Node.js 20 atau lebih baru
- npm
- Supabase CLI
- Akun Vercel untuk production

## Setup lokal

1. Pasang dependensi.

   ```bash
   npm install
   ```

2. Salin template environment.

   ```powershell
   Copy-Item .env.example .env.development.local
   ```

3. Isi `.env.development.local` dengan kredensial proyek `WeAct Dev`.

   ```dotenv
   NEXT_PUBLIC_APP_ENV=development
   NEXT_PUBLIC_SUPABASE_URL=https://jcwzzbhnnogniygqcapn.supabase.co
   NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=<publishable-key-dev>
   SUPABASE_SERVICE_ROLE_KEY=<service-role-key-dev>
   ```

4. Terapkan migrasi ke database development.

   ```bash
   supabase db push --remote jcwzzbhnnogniygqcapn --password "<password-db-dev>" --yes
   ```

5. Jalankan aplikasi.

   ```bash
   npm run dev
   ```

6. Buka `http://localhost:3000`. Selama belum ada akun Kepala Kantor, halaman `/masuk` menampilkan tautan ke `/siapkan` untuk membuat akun pertama.

Setelah login, halaman awal adalah `/kalender`. Penanda `Mode pengembangan` muncul di sidebar selama `NEXT_PUBLIC_APP_ENV=development`.

## Environment variables

| Variabel | Cakupan | Keterangan |
| --- | --- | --- |
| `NEXT_PUBLIC_APP_ENV` | Klien dan server | `development` atau `production` |
| `NEXT_PUBLIC_SUPABASE_URL` | Klien dan server | URL proyek Supabase |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Klien dan server | Publishable key |
| `SUPABASE_SERVICE_ROLE_KEY` | Server saja | Hanya untuk bootstrap dan pembuatan akun oleh admin |

Aturan:

- `npm run dev` menolak `NEXT_PUBLIC_APP_ENV=production`. Mode development harus memakai database development.
- Jangan pernah menaruh service role key di komponen klien atau membuka akses ke browser.
- File `.env*` tidak di-commit. Hanya `.env.example` yang ikut repository.
- Nilai `NEXT_PUBLIC_*` dibekukan saat build. Setelah mengubahnya di Vercel, deploy ulang.

## Proyek development

Proyek `WeAct Dev` sudah dibuat di region `ap-northeast-1`. Jika perlu membuat ulang:

1. Buka Supabase Dashboard pada organisasi yang sama dengan proyek production.
2. Buat proyek baru bernama `WeAct Dev`, region `ap-northeast-1`, lalu simpan database password.
3. Ambil Project URL, publishable key, dan service role key dari Project Settings.
4. Isi `.env.development.local` seperti pada langkah setup lokal.
5. Terapkan migrasi dengan `supabase db push --remote jcwzzbhnnogniygqcapn --password "<password>" --yes`.
6. Verifikasi database development masih kosong sebelum dipakai.

Pembuatan proyek lewat CLI memerlukan token akses dengan izin `organization_projects_create`. Jika CLI mengembalikan `403 Forbidden`, buat proyek lewat dashboard atau login ulang dengan token yang memiliki izin tersebut.

## Migrasi

Berkas migrasi ada di `supabase/migrations/` dan bersifat maju saja. Alurnya:

1. Buat migrasi baru dan uji di development.
2. Jalankan `npm run build` dan periksa aplikasi.
3. Terapkan migrasi yang sama ke production.

```bash
# Development
supabase db push --remote jcwzzbhnnogniygqcapn --password "<password-db-dev>" --yes

# Production
supabase db push --remote ynntbymkaoyirukopkpx --password "<password-db-production>" --yes
```

Ketentuan:

- Jangan menjalankan `supabase db reset` pada database remote.
- Cadangkan data production sebelum migrasi yang menghapus atau mengubah kolom.
- Jangan menambahkan data uji ke production melalui SQL, seed, atau akun percobaan.
- Setelah perubahan skema, perbarui tipe TypeScript.

  ```powershell
  cmd /c "supabase gen types typescript --remote jcwzzbhnnogniygqcapn > src\lib\database.types.ts 2>nul"
  ```

## Deploy ke Vercel

1. Simpan kode ke repository Git, lalu hubungkan repository tersebut ke Vercel.
2. Isi environment variables di Project Settings, dengan pemisahan scope berikut.

   | Variabel | Production | Preview | Development |
   | --- | --- | --- | --- |
   | `NEXT_PUBLIC_APP_ENV` | `production` | `development` | `development` |
   | `NEXT_PUBLIC_SUPABASE_URL` | URL production | URL development | URL development |
   | `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Key production | Key development | Key development |
   | `SUPABASE_SERVICE_ROLE_KEY` | Key production | Key development | Key development |

3. Deploy. Build production memakai database production, sedangkan preview memakai database development.
4. Buka domain production sekali dan selesaikan `/siapkan` untuk membuat akun Kepala Kantor.
5. Pastikan penanda `Mode pengembangan` tidak muncul di production.

Proyek Vercel memakai **Standard Protection**: deployment production dapat dibuka publik dan dilindungi login aplikasi, sedangkan URL preview tetap memerlukan login Vercel. Jangan mengubah protection menjadi `all` karena staf tidak akan bisa membuka aplikasi tanpa akun Vercel.

Penting: selama belum ada profil `kepala_kantor`, halaman `/siapkan` terbuka untuk siapa saja yang mengetahui URL production. Selesaikan bootstrap segera setelah deploy pertama, lalu pastikan `/siapkan` mengarah ke `/masuk` dan tautannya hilang dari `/masuk`. Untuk proyek production saat ini bootstrap sudah selesai; jangan menghapus akun Kepala Kantor terakhir karena trigger database menolaknya.

Jangan menaruh kredensial production pada scope Preview atau Development. Sebaliknya, jangan memakai kredensial development untuk deployment production.

## Data uji

- Semua akun percobaan, unit organisasi fiktif, dan tugas uji hanya boleh berada di `WeAct Dev`.
- Production dimulai tanpa data dan hanya diisi data kantor yang sebenarnya.
- Penghapusan data uji tidak boleh menyentuh proyek production.
- URL dan kunci production hanya disimpan di dashboard Vercel dan pengelola rahasia kantor.

Untuk memeriksa isi database tanpa mengubah data:

```bash
npm run check:dev
npm run check:production
```

Keduanya hanya menghitung baris dan akun. Production hanya boleh berisi data kantor sebenarnya. Saat ini production berisi satu akun Kepala Kantor; unit, posisi, dan tugas harus tetap `0` sampai data kantor dimasukkan.

## Perintah

| Perintah | Fungsi |
| --- | --- |
| `npm run dev` | Menjalankan server development |
| `npm run build` | Build production |
| `npm start` | Menjalankan hasil build |
| `npm run lint` | ESLint |
| `npm run typecheck` | Pemeriksaan TypeScript |
| `npm run check:dev` | Menghitung data di database development |
| `npm run check:production` | Menghitung data di database production |

## Struktur utama

```text
src/app/(_authenticated)/   Halaman setelah login
src/app/masuk/              Halaman masuk
src/app/siapkan/            Bootstrap Kepala Kantor pertama
src/app/nonaktif/           Akun nonaktif
src/components/weact/       Komponen antarmuka WeAct
src/lib/supabase/           Klien Supabase untuk server, browser, dan admin
src/lib/roles.ts            Peran dan matriks izin
src/lib/task.ts             Aturan akses tugas
supabase/migrations/        Migrasi database
```

## Pemeriksaan sebelum deploy

```bash
npm run typecheck
npm run lint
npm run build
```

Pastikan build memakai environment production, lalu periksa bahwa database production tidak berisi data uji.
