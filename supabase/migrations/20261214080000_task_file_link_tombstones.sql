-- Lampiran tugas tetap tercatat ketika berkasnya dihapus permanen.
--
-- Sebelumnya task_file_links.file_id memakai on delete cascade sehingga tautan
-- ikut hilang dan tugas kehilangan jejak bukti. Sekarang tautan bertahan
-- sebagai tombstone: file_id menjadi null, nama terakhir disimpan di
-- file_name, dan UI menampilkan "File telah dihapus" tanpa tautan rusak.

alter table public.task_file_links
  add column if not exists file_name text;

update public.task_file_links l
set file_name = f.name
from public.drive_files f
where l.file_id = f.id
  and l.file_name is null;

alter table public.task_file_links
  alter column file_id drop not null;

alter table public.task_file_links
  drop constraint if exists task_file_links_file_id_fkey;

alter table public.task_file_links
  add constraint task_file_links_file_id_fkey
  foreign key (file_id) references public.drive_files (id) on delete set null;

-- ---------------------------------------------------------------------------
-- Snapshot nama berkas
-- ---------------------------------------------------------------------------

create or replace function public.task_file_link_snapshot_name()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.file_id is not null
    and (
      tg_op = 'INSERT'
      or new.file_id is distinct from old.file_id
      or new.file_name is null
    ) then
    select f.name into new.file_name
    from public.drive_files f
    where f.id = new.file_id;
  end if;

  return new;
end;
$$;

create trigger task_file_links_snapshot_name
  before insert or update on public.task_file_links
  for each row execute function public.task_file_link_snapshot_name();

-- Nama terakhir pada tombstone mengikuti nama berkas sebelum dihapus.
create or replace function public.drive_file_sync_task_link_name()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.name is distinct from old.name then
    update public.task_file_links
    set file_name = new.name
    where file_id = new.id;
  end if;

  return null;
end;
$$;

create trigger drive_files_sync_task_link_name
  after update of name on public.drive_files
  for each row execute function public.drive_file_sync_task_link_name();

-- Tautan tombstone tidak punya versi yang valid; lewati validasi versi.
create or replace function public.drive_task_link_validate()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.file_id is null then
    return new;
  end if;

  if new.version_id is not null and not exists (
    select 1
    from public.drive_file_versions v
    where v.id = new.version_id and v.file_id = new.file_id
  ) then
    raise exception 'Versi yang dikunci bukan milik berkas ini.';
  end if;

  return new;
end;
$$;

-- Tombstone boleh dilepas dari tugas tanpa akses ke berkas yang sudah hilang.
drop policy if exists "task_file_links_delete" on public.task_file_links;

create policy "task_file_links_delete"
  on public.task_file_links for delete
  to authenticated
  using (
    public.can_edit_task(task_id)
    and (
      file_id is null
      or public.drive_role_rank(
        coalesce(public.drive_effective_role(auth.uid(), null, file_id), 'viewer')
      ) >= 2
    )
  );
