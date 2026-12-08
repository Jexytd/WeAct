-- Hapus permanen dan pembersihan otomatis WeAct Drive.
--
-- Baris database dihapus oleh fungsi SQL. Objek storage dihapus oleh route
-- cron dengan service role memakai daftar (bucket, path) yang dikembalikan.
-- Retensi tempat sampah: 30 hari.

create or replace function public.drive_permanently_delete_file(p_file uuid)
returns table (storage_bucket text, storage_path text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_file public.drive_files;
begin
  if auth.uid() is null then
    raise exception 'Anda harus masuk terlebih dahulu.';
  end if;

  select * into v_file
  from public.drive_files
  where id = p_file;

  if not found then
    raise exception 'Berkas tidak ditemukan.';
  end if;

  if public.drive_effective_role(auth.uid(), null, p_file) <> 'owner' then
    raise exception 'Hanya pemilik yang dapat menghapus permanen.';
  end if;

  return query
  select v.storage_bucket, v.storage_path
  from public.drive_file_versions v
  where v.file_id = p_file;

  delete from public.drive_files where id = p_file;
end;
$$;

create or replace function public.drive_permanently_delete_folder(p_folder uuid)
returns table (storage_bucket text, storage_path text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_folder public.drive_folders;
begin
  if auth.uid() is null then
    raise exception 'Anda harus masuk terlebih dahulu.';
  end if;

  select * into v_folder
  from public.drive_folders
  where id = p_folder;

  if not found then
    raise exception 'Folder tidak ditemukan.';
  end if;

  if v_folder.parent_id is null then
    raise exception 'Folder akar tidak dapat dihapus.';
  end if;

  if v_folder.deleted_at is null then
    raise exception 'Folder harus berada di tempat sampah.';
  end if;

  if public.drive_effective_role(auth.uid(), p_folder, null) <> 'owner' then
    raise exception 'Hanya pemilik yang dapat menghapus permanen.';
  end if;

  return query
  select v.storage_bucket, v.storage_path
  from public.drive_file_versions v
  join public.drive_files df on df.id = v.file_id
  where df.folder_id in (
    select c.descendant_id
    from public.drive_folder_closure c
    where c.ancestor_id = p_folder
  );

  delete from public.drive_files
  where folder_id in (
    select c.descendant_id
    from public.drive_folder_closure c
    where c.ancestor_id = p_folder
  );

  delete from public.drive_folders
  where id in (
    select c.descendant_id
    from public.drive_folder_closure c
    where c.ancestor_id = p_folder
  )
    and id <> p_folder
    and parent_id is not null;

  delete from public.drive_folders where id = p_folder;
end;
$$;

grant execute on function public.drive_permanently_delete_file(uuid)
  to authenticated;
grant execute on function public.drive_permanently_delete_folder(uuid)
  to authenticated;

create or replace function public.drive_purge_expired()
returns table (storage_bucket text, storage_path text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cutoff timestamptz := now() - interval '30 days';
  v_removed integer;
begin
  perform set_config('weact.drive_purge', 'on', true);

  return query
  select v.storage_bucket, v.storage_path
  from public.drive_file_versions v
  join public.drive_files df on df.id = v.file_id
  where df.deleted_at < v_cutoff;

  delete from public.drive_files where deleted_at < v_cutoff;

  loop
    delete from public.drive_folders f
    where f.parent_id is not null
      and f.deleted_at < v_cutoff
      and not exists (
        select 1 from public.drive_folders child where child.parent_id = f.id
      );

    get diagnostics v_removed = row_count;
    exit when v_removed = 0;
  end loop;

  perform set_config('weact.drive_purge', 'off', true);
end;
$$;

revoke all on function public.drive_purge_expired()
  from public, anon, authenticated;
grant execute on function public.drive_purge_expired() to service_role;
