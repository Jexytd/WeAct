-- Kirim ulang pengajuan menghapus tahap lama. Relasi notifikasi ke tahap
-- memakai ON DELETE SET NULL, sehingga kolom approval_step_id perlu boleh
-- dikosongkan saat tahapnya benar-benar sudah tidak ada. Kolom lain tetap
-- terkunci dan klien tetap tidak dapat melepas tautan secara langsung.

create or replace function public.protect_notification_fields()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if auth.uid() is not null
    and (
      new.id is distinct from old.id
      or new.user_id is distinct from old.user_id
      or new.type is distinct from old.type
      or new.task_id is distinct from old.task_id
      or new.comment_id is distinct from old.comment_id
      or new.project_id is distinct from old.project_id
      or new.milestone_id is distinct from old.milestone_id
      or new.approval_request_id is distinct from old.approval_request_id
      or (
        new.approval_step_id is distinct from old.approval_step_id
        and not (
          new.approval_step_id is null
          and old.approval_step_id is not null
          and not exists (
            select 1
            from public.approval_request_steps s
            where s.id = old.approval_step_id
          )
        )
      )
      or new.actor_id is distinct from old.actor_id
      or new.title is distinct from old.title
      or new.body is distinct from old.body
      or new.created_at is distinct from old.created_at
    ) then
    raise exception 'Notifikasi hanya dapat ditandai dibaca.';
  end if;

  return new;
end;
$$;
