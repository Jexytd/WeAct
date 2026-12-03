# WeAct: arah desain

Ruang kerja kantor Indonesia yang terasa seperti buku kerja yang dirawat baik: tenang, rapi, dan jelas siapa mengerjakan apa.

## Design Read

Membaca ini sebagai: aplikasi kerja internal untuk pegawai kantor, dengan bahasa visual "hijau arsip", dial ENERGY 1 / RHYTHM 1 / MOTION 1.

## Identitas

- **Kata kunci:** arsip, buku kerja, hijau tua, kertas hangat, serif yang tenang, tabel yang rapi.
- **Satu fokus per layar:** judul halaman dan pekerjaan yang sedang ditangani. Dekorasi tidak boleh bersaing dengan isi.
- **Motif identitas:** garis ganda tipis di bawah judul halaman, seperti kepala lembar kerja arsip. Motif ini berulang di setiap halaman dan menjadi tanda WeAct.
- **Nada copy:** tenang, langsung, bahasa kantor sehari-hari. Tidak memakai kata pemasaran.

## Dial

| Dial | Nilai | Alasan |
|---|---|---|
| ENERGY | 1 | Alat kerja internal. Kejelasan lebih penting daripada kesan dramatis. |
| RHYTHM | 1 | Halaman harus mudah dipindai dan dipelajari. Variasi datang dari isi, bukan dari komposisi yang berubah-ubah. |
| MOTION | 1 | Hanya transisi hover, fokus, dan buka-tutup yang membantu orientasi. Tidak ada animasi dekoratif. |

## Warna

Palet inti: hijau arsip, kertas hangat, tinta gelap. Satu aksen: kuning kuningan untuk penanda penting dan status menunggu.

| Token | Nilai | Peran |
|---|---|---|
| `--background` | `#F5F0E6` | Kertas hangat sebagai kanvas utama. |
| `--foreground` | `#1E2A24` | Tinta hijau gelap untuk teks utama. |
| `--card` | `#FBF8F1` | Lembar kerja yang sedikit lebih terang dari kanvas. |
| `--primary` | `#1F4A38` | Hijau arsip untuk aksi utama dan penanda aktif. |
| `--primary-foreground` | `#F8F4EA` | Teks di atas hijau tua. |
| `--secondary` | `#E9E2D3` | Latar sekunder hangat. |
| `--muted` | `#EFE9DC` | Latar tenang untuk kepala tabel dan area bantu. |
| `--muted-foreground` | `#5D685F` | Teks sekunder, rasio 5.12:1 di atas kanvas. |
| `--accent` | `#E8D3A8` | Kuningan muda untuk sorotan terbatas. |
| `--accent-foreground` | `#4A3511` | Teks di atas kuningan muda. |
| `--border` | `#D8CEBB` | Garis arsip, tipis dan hangat. |
| `--destructive` | `#A63A2F` | Merah bata untuk hapus dan kesalahan. |
| `--ring` | `#1F4A38` | Cincin fokus. |

Warna status adalah warna fungsional, bukan bagian palet merek:

| Status | Latar | Teks |
|---|---|---|
| Belum mulai | `#E8E4DA` | `#3F463F` |
| Dikerjakan | `#D9E7DF` | `#1F4A38` |
| Ditunda | `#F3E2BF` | `#6B4A12` |
| Selesai | `#CFE3D8` | `#173A2D` |
| Terlambat | `#F0D6D1` | `#7C2D24` |

Semua pasangan teks di atas sudah diperiksa dan melewati WCAG AA untuk teks normal. Kuningan `#B98A3E` hanya untuk garis atau bidang dekoratif, tidak untuk teks.

Tema gelap tidak dipakai pada Phase 1: identitas produk adalah kertas kerja siang hari. Ini keputusan merek, bukan kelalaian, dan tidak ada tombol tema yang dipamerkan.

## Tipografi

- **Judul:** Source Serif 4. Serif buku arsip memberi rasa tenang dan berwibawa tanpa terasa kuno.
- **Teks dan antarmuka:** Public Sans. Huruf administratif yang jelas di ukuran kecil, dengan karakter yang lebih khas daripada Inter.
- **Angka tanggal dan kode:** varian tabular dari Public Sans, bukan monospace besar.
- **Skala:** judul halaman 28-32px, judul bagian 18-20px, teks 15px, tabel 14px, metadata 12-13px. Tidak memakai huruf besar dengan tracking lebar sebagai hiasan.

## Bentuk dan ruang

- Radius 8px untuk kontrol dan kartu. Tidak ada pil untuk semua elemen.
- Bayangan hanya untuk lapisan mengambang (popover, dialog, sheet). Permukaan halaman memakai garis, bukan bayangan.
- Kepadatan sedang: tabel dan daftar rapat, tetapi setiap kelompok punya jarak yang jelas.
- Sidebar hijau tua di desktop, sheet di mobile. Kanvas tetap kertas hangat.

## Komponen

- **Kepala halaman:** judul serif, satu baris keterangan, dan garis ganda tipis. Di sisi kanan, metadata nyata (tanggal hari ini, jumlah tugas) bila tersedia.
- **Tabel tugas:** baris dengan garis bawah tipis, status sebagai label persegi membulat kecil, prioritas sebagai teks berbobot, tenggat dengan penanda terlambat.
- **Kalender:** warna status yang tenang, teks gelap di atas latar pastel, bukan blok warna menyala.
- **Formulir:** label di atas field, pesan bantuan singkat, kesalahan di bawah field. Tidak ada placeholder yang menggantikan label.
- **Keadaan kosong:** menjelaskan apa yang belum ada dan tindakan berikutnya. Tidak memakai ilustrasi generatif.

## Ikon dan aset

- Ikon Lucide hanya untuk navigasi dan aksi yang sudah jelas; setiap ikon punya label teks atau `aria-label`.
- Tidak ada logo, avatar, atau foto yang dibuat tanpa persetujuan. Wordmark sementara adalah teks "WeAct" dalam Source Serif 4. Avatar pengguna memakai inisial dengan latar hijau muda.

## Gerak

- Transisi 150-200ms untuk hover, fokus, dan buka-tutup.
- Tidak ada fade-up massal, parallax, atau animasi masuk halaman.
- `prefers-reduced-motion` mematikan transisi non-esensial.

## Keadaan dan aksesibilitas

- Setiap daftar punya keadaan kosong, memuat, dan galat.
- Fokus terlihat di semua kontrol. Target sentuh minimal 44px di mobile.
- Semua aksi memakai elemen native (`button`, `a`, `label`), bukan div yang bisa diklik.
- Kontras diperiksa untuk setiap pasangan teks/latar yang dipakai.
