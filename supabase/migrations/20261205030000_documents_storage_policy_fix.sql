-- Perbaikan kebijakan penyimpanan dokumen.
--
-- Kebijakan versi pertama memakai `name` tanpa kualifikasi di dalam subkueri
-- yang ikut menggabungkan public.doc_folders. Kolom `name` pada subkueri
-- tersebut terikat ke doc_folders.name, bukan storage.objects.name, sehingga
-- semua unggahan ditolak. Pemeriksaan path kini dipindahkan ke fungsi
-- security definer yang menerima nama objek sebagai parameter.

create or replace function public.doc_object_document_id(p_name text)
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_parts text[];
begin
  if p_name is null
    or strpos(p_name, chr(92)) > 0
    or p_name ~ '(^|/)\.\.(/|$)' then
    return null;
  end if;

  v_parts := storage.foldername(p_name);

  if array_length(v_parts, 1) is null
    or array_length(v_parts, 1) < 2 then
    return null;
  end if;

  if v_parts[1] !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    or v_parts[2] !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return null;
  end if;

  return v_parts[2]::uuid;
end;
$$;

create or replace function public.doc_object_scope(p_name text)
returns table (document_id uuid, unit_id uuid)
language sql
stable
security definer
set search_path = ''
as $$
  select d.id, f.unit_id
  from public.documents d
  join public.doc_folders f on f.id = d.folder_id
  where d.id = public.doc_object_document_id(p_name)
    and f.unit_id::text = lower(split_part(p_name, '/', 1));
$$;

create or replace function public.can_view_doc_object(p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.doc_object_scope(p_name) s
    where public.can_access_unit(s.unit_id)
  );
$$;

create or replace function public.can_upload_doc_object(p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.doc_object_scope(p_name) s
    join public.documents d on d.id = s.document_id
    where d.deleted_at is null
      and (public.my_unit_id() = s.unit_id or public.is_admin())
  );
$$;

create or replace function public.can_delete_doc_object(p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_admin() and public.can_view_doc_object(p_name);
$$;

drop policy if exists "documents_storage_select_accessible" on storage.objects;
drop policy if exists "documents_storage_insert_uploader" on storage.objects;
drop policy if exists "documents_storage_delete_admin" on storage.objects;

create policy "documents_storage_select_accessible"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'documents'
    and public.can_view_doc_object(name)
  );

create policy "documents_storage_insert_uploader"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'documents'
    and public.can_upload_doc_object(name)
  );

create policy "documents_storage_delete_admin"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'documents'
    and public.can_delete_doc_object(name)
  );

grant execute on function public.can_view_doc_object(text) to authenticated;
grant execute on function public.can_upload_doc_object(text) to authenticated;
grant execute on function public.can_delete_doc_object(text) to authenticated;
