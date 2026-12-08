-- Tipe notifikasi baru untuk WeAct Drive dipisah ke migrasi sendiri agar
-- nilai enum sudah ter-commit sebelum dipakai pada migrasi berikutnya.

alter type public.notification_type add value if not exists 'drive_access_granted';
alter type public.notification_type add value if not exists 'drive_access_requested';
alter type public.notification_type add value if not exists 'drive_file_permanently_deleted';
