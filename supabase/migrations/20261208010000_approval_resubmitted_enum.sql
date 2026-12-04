-- Tambahkan aksi khusus untuk pengajuan yang dikirim ulang setelah revisi.
alter type public.approval_action_kind add value if not exists 'resubmitted';
