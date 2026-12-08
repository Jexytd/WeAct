-- Perbaikan skema Drive sebelum pengujian RLS.
--
-- 1. INSERT ... RETURNING mengevaluasi ulang policy SELECT terhadap baris
--    yang baru dibuat. drive_effective_role membaca baris folder/berkas dari
--    tabel, sedangkan baris tersebut belum terlihat dalam snapshot perintah
--    yang sama. Akibatnya .insert().select() selalu ditolak 42501. Cabang
--    tambahan memverifikasi akses lewat induk folder/folder berkas yang sudah
--    ada, sehingga pembuat baris tetap dapat melihat baris yang ia buat dan
--    aksesnya tetap dicabut bila akses ke induk hilang.
-- 2. drive_assign_version: objek bucket drive memakai kunci
--    <workspace>/<file>/<version> (path lengkap drive/<workspace>/...), bukan
--    drive/<workspace>/.... Migrasi dokumen lama juga harus dapat menulis
--    versi bagi berkas yang sudah dihapus (soft delete) agar laporan
--    sebelum=sesudah tetap utuh.

drop policy if exists "drive_folders_select" on public.drive_folders;

create policy "drive_folders_select"
  on public.drive_folders for select
  to authenticated
  using (
    public.drive_effective_role(auth.uid(), id, null) is not null
    or (
      parent_id is not null
      and created_by = auth.uid()
      and public.drive_effective_role(auth.uid(), parent_id, null) is not null
    )
  );

drop policy if exists "drive_files_select" on public.drive_files;

create policy "drive_files_select"
  on public.drive_files for select
  to authenticated
  using (
    public.drive_effective_role(auth.uid(), null, id) is not null
    or (
      owner_id = auth.uid()
      and public.drive_effective_role(auth.uid(), folder_id, null) is not null
    )
  );

create or replace function public.drive_assign_version()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_workspace uuid;
  v_deleted timestamptz;
  v_migrating boolean :=
    coalesce(current_setting('weact.drive_migration', true), '') = 'on';
begin
  select df.workspace_id, df.deleted_at
  into v_workspace, v_deleted
  from public.drive_files df
  where df.id = new.file_id
  for update;

  if not found or (v_deleted is not null and not v_migrating) then
    raise exception 'Berkas tidak ditemukan atau sudah dihapus.';
  end if;

  if v_migrating then
    if new.version_number is null or new.version_number <= 0 then
      raise exception 'Nomor versi migrasi tidak valid.';
    end if;

    if new.storage_bucket not in ('drive', 'documents') then
      raise exception 'Bucket versi migrasi tidak valid.';
    end if;
  else
    select coalesce(max(v.version_number), 0) + 1
    into new.version_number
    from public.drive_file_versions v
    where v.file_id = new.file_id;

    new.storage_bucket := 'drive';
    -- Objek berada di bucket drive; kunci objek adalah
    -- <workspace>/<file>/<version> (path lengkap drive/<workspace>/...).
    new.storage_path :=
      v_workspace::text || '/' || new.file_id::text || '/' || new.id::text;
  end if;

  return new;
end;
$$;
