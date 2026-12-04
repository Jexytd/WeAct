-- Jenis notifikasi dokumen ditambahkan pada migrasi terpisah agar nilai enum
-- sudah ter-commit sebelum dipakai untuk menyisipkan preferensi/notifikasi.
alter type public.notification_type add value if not exists 'document_updated';
