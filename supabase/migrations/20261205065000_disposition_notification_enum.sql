-- Nilai notifikasi modul disposisi dipisah agar nilai enum baru sudah
-- ter-commit sebelum dipakai di migrasi berikutnya.

alter type public.notification_type add value if not exists 'disposition_received';
alter type public.notification_type add value if not exists 'disposition_completed';
alter type public.notification_type add value if not exists 'letter_completed';
alter type public.notification_type add value if not exists 'disposition_due';
alter type public.notification_type add value if not exists 'disposition_overdue';
