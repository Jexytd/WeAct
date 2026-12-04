-- Jenis notifikasi untuk modul persetujuan berjenjang. Dipisah dari migrasi
-- tabel agar nilai enum sudah ter-commit sebelum dipakai fungsi dan trigger.

alter type public.notification_type add value if not exists 'approval_requested';
alter type public.notification_type add value if not exists 'approval_decided';
alter type public.notification_type add value if not exists 'approval_completed';
alter type public.notification_type add value if not exists 'approval_reminder';
