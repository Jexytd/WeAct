-- Bucket privat untuk WeAct Drive.
--
-- Kunci objek: <workspace_id>/<file_id>/<version_id>
-- Path lengkap: drive/<workspace_id>/<file_id>/<version_id>
-- Versi hasil migrasi dokumen lama tetap berada di bucket documents dengan
-- path lama dan dibaca lewat server setelah pemeriksaan peran Drive.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'drive',
  'drive',
  false,
  20971520,
  array[
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.ms-powerpoint',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'text/csv',
    'text/plain',
    'image/png',
    'image/jpeg'
  ]
)
on conflict (id) do update set
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create or replace function public.drive_object_file_id(p_name text)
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

  v_parts := string_to_array(p_name, '/');

  if coalesce(array_length(v_parts, 1), 0) <> 3 then
    return null;
  end if;

  if v_parts[2] !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return null;
  end if;

  return v_parts[2]::uuid;
end;
$$;

create or replace function public.drive_object_version_exists(p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.drive_file_versions v
    where v.file_id = public.drive_object_file_id(p_name)
      and v.storage_bucket = 'drive'
      and v.storage_path = p_name
  );
$$;

-- Kebijakan hanya pertahanan berlapis: aplikasi selalu memeriksa peran di
-- server sebelum membuat signed URL atau signed upload URL.
drop policy if exists "drive_storage_select" on storage.objects;
drop policy if exists "drive_storage_insert" on storage.objects;
drop policy if exists "drive_storage_delete" on storage.objects;

create policy "drive_storage_select"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'drive'
    and public.drive_effective_role(
      auth.uid(), null, public.drive_object_file_id(name)
    ) is not null
    and public.drive_object_version_exists(name)
  );

create policy "drive_storage_insert"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'drive'
    and public.drive_role_rank(
      coalesce(
        public.drive_effective_role(
          auth.uid(), null, public.drive_object_file_id(name)
        ),
        'viewer'
      )
    ) >= 2
    and exists (
      select 1
      from public.drive_file_versions v
      where v.file_id = public.drive_object_file_id(name)
        and v.storage_bucket = 'drive'
        and v.storage_path = name
        and v.uploaded_by = auth.uid()
    )
  );

create policy "drive_storage_delete"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'drive'
    and public.drive_effective_role(
      auth.uid(), null, public.drive_object_file_id(name)
    ) = 'owner'
  );

grant execute on function public.drive_object_file_id(text) to authenticated;
grant execute on function public.drive_object_version_exists(text) to authenticated;
