-- Manajemen dokumen: folder per unit, versi berkas, tempat sampah, dan tautan
-- ke tugas. Akses baca mengikuti public.can_access_unit; akses tulis lebih
-- ketat daripada tugas.

-- ---------------------------------------------------------------------------
-- Tabel
-- ---------------------------------------------------------------------------

create table public.doc_folders (
  id uuid primary key default gen_random_uuid(),
  unit_id uuid not null references public.units (id) on delete cascade,
  parent_id uuid references public.doc_folders (id) on delete restrict,
  name text not null check (char_length(btrim(name)) between 1 and 120),
  created_by uuid not null references public.profiles (id) on delete restrict,
  created_at timestamptz not null default now(),
  constraint doc_folders_no_self_parent check (id <> parent_id)
);

create unique index doc_folders_parent_name_key
  on public.doc_folders (unit_id, parent_id, lower(name)) nulls not distinct;
create index doc_folders_parent_idx on public.doc_folders (parent_id);
create index doc_folders_unit_idx on public.doc_folders (unit_id, created_at);

create table public.documents (
  id uuid primary key default gen_random_uuid(),
  folder_id uuid not null references public.doc_folders (id) on delete restrict,
  title text not null check (char_length(btrim(title)) between 1 and 200),
  description text check (
    description is null or char_length(description) <= 2000
  ),
  current_version_id uuid,
  created_by uuid not null references public.profiles (id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create index documents_folder_idx
  on public.documents (folder_id, deleted_at, updated_at desc);
create index documents_creator_idx
  on public.documents (created_by, deleted_at);
create index documents_trash_idx
  on public.documents (deleted_at)
  where deleted_at is not null;

create table public.document_versions (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.documents (id) on delete cascade,
  version_number integer not null check (version_number > 0),
  file_path text not null unique check (length(btrim(file_path)) > 0),
  file_name text not null check (length(btrim(file_name)) > 0),
  size bigint not null check (size > 0 and size <= 20971520),
  mime_type text not null check (
    mime_type in (
      'application/pdf',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.ms-excel',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'application/vnd.ms-powerpoint',
      'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      'text/csv',
      'image/png',
      'image/jpeg'
    )
  ),
  uploaded_by uuid not null references public.profiles (id) on delete restrict,
  note text check (note is null or char_length(note) <= 500),
  created_at timestamptz not null default now(),
  unique (document_id, version_number)
);

create index document_versions_document_idx
  on public.document_versions (document_id, version_number desc);
create index document_versions_uploader_idx
  on public.document_versions (uploaded_by);

alter table public.documents
  add constraint documents_current_version_fkey
  foreign key (current_version_id)
  references public.document_versions (id)
  on delete set null;

create table public.task_documents (
  task_id uuid not null references public.tasks (id) on delete cascade,
  document_id uuid not null references public.documents (id) on delete cascade,
  primary key (task_id, document_id)
);

create index task_documents_document_idx
  on public.task_documents (document_id);

-- ---------------------------------------------------------------------------
-- Fungsi bantu akses
-- ---------------------------------------------------------------------------

-- Siapa pun yang boleh melihat unit boleh melihat folder dan dokumennya:
-- anggota unit itu, unit induk di atasnya, dan pimpinan yang melihat semua.
create or replace function public.can_view_doc_folder(target_folder uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.doc_folders f
    where f.id = target_folder
      and public.can_access_unit(f.unit_id)
  );
$$;

-- Unggah hanya untuk anggota unit tersebut dan administrator.
create or replace function public.can_upload_doc_folder(target_folder uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.doc_folders f
    where f.id = target_folder
      and (public.my_unit_id() = f.unit_id or public.is_admin())
  );
$$;

-- Folder hanya dikelola administrator dan pimpinan pada unit yang terjangkau.
create or replace function public.can_manage_doc_unit(target_unit uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    target_unit is not null
    and public.is_leader()
    and public.can_access_unit(target_unit);
$$;

create or replace function public.can_manage_doc_folder(target_folder uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.doc_folders f
    where f.id = target_folder
      and public.can_manage_doc_unit(f.unit_id)
  );
$$;

create or replace function public.can_view_document(target_document uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.documents d
    join public.doc_folders f on f.id = d.folder_id
    where d.id = target_document
      and public.can_access_unit(f.unit_id)
  );
$$;

create or replace function public.can_upload_document(target_document uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.documents d
    join public.doc_folders f on f.id = d.folder_id
    where d.id = target_document
      and d.deleted_at is null
      and (public.my_unit_id() = f.unit_id or public.is_admin())
  );
$$;

-- Mengubah judul, memindahkan, menghapus, dan memulihkan dokumen.
create or replace function public.can_manage_document(target_document uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.documents d
    where d.id = target_document
      and (d.created_by = auth.uid() or public.is_admin())
  );
$$;

-- Dipakai trigger notifikasi agar judul dokumen tidak bocor kepada pelaksana
-- tugas yang tidak berhak melihat dokumen tersebut.
create or replace function public.can_user_view_document(
  target_user uuid,
  target_document uuid
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.documents d
    join public.doc_folders f on f.id = d.folder_id
    join public.profiles p on p.id = target_user
    where d.id = target_document
      and p.is_active
      and (
        p.role in ('kepala_kantor', 'wakil_kepala')
        or exists (
          select 1
          from public.unit_chain(f.unit_id) as chain (id)
          where chain.id = p.unit_id
        )
      )
  );
$$;

-- ---------------------------------------------------------------------------
-- Trigger folder: induk satu unit, tanpa siklus, tidak menghapus folder berisi
-- ---------------------------------------------------------------------------

create or replace function public.check_doc_folder()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.parent_id is null then
    return new;
  end if;

  if new.parent_id = new.id then
    raise exception 'Folder tidak boleh menjadi induk dirinya sendiri.';
  end if;

  if not exists (
    select 1
    from public.doc_folders f
    where f.id = new.parent_id
      and f.unit_id = new.unit_id
  ) then
    raise exception 'Folder induk harus berada pada unit yang sama.';
  end if;

  if exists (
    with recursive ancestors as (
      select f.id, f.parent_id
      from public.doc_folders f
      where f.id = new.parent_id
      union all
      select parent.id, parent.parent_id
      from public.doc_folders parent
      join ancestors child on parent.id = child.parent_id
    )
    select 1 from ancestors where id = new.id
  ) then
    raise exception 'Folder induk tidak boleh berasal dari turunan folder ini.';
  end if;

  return new;
end;
$$;

create trigger doc_folders_check_parent
  before insert or update of parent_id, unit_id on public.doc_folders
  for each row execute function public.check_doc_folder();

create or replace function public.check_doc_folder_delete()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if exists (
    select 1 from public.doc_folders f where f.parent_id = old.id
  ) or exists (
    select 1 from public.documents d where d.folder_id = old.id
  ) then
    raise exception 'Folder tidak dapat dihapus karena masih berisi folder atau dokumen.';
  end if;

  return old;
end;
$$;

create trigger doc_folders_check_delete
  before delete on public.doc_folders
  for each row execute function public.check_doc_folder_delete();

-- ---------------------------------------------------------------------------
-- Trigger dokumen: kunci kolom identitas dan cegah pindah antar-unit
-- ---------------------------------------------------------------------------

create or replace function public.prepare_document_insert()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.current_version_id := null;
  new.deleted_at := null;
  new.created_at := now();
  new.updated_at := now();
  return new;
end;
$$;

create trigger documents_prepare_insert
  before insert on public.documents
  for each row execute function public.prepare_document_insert();

create or replace function public.protect_document_fields()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.created_by is distinct from old.created_by
    or new.created_at is distinct from old.created_at then
    raise exception 'Pembuat dan waktu dibuat dokumen tidak dapat diubah.';
  end if;

  if new.current_version_id is distinct from old.current_version_id
    and coalesce(
      current_setting('weact.document_version_update', true),
      ''
    ) <> 'on' then
    raise exception 'Versi terkini hanya dapat diubah melalui unggahan versi baru.';
  end if;

  if new.folder_id is distinct from old.folder_id then
    if not exists (
      select 1
      from public.doc_folders new_folder
      join public.doc_folders old_folder on old_folder.id = old.folder_id
      where new_folder.id = new.folder_id
        and new_folder.unit_id = old_folder.unit_id
    ) then
      raise exception 'Dokumen hanya dapat dipindahkan ke folder pada unit yang sama.';
    end if;
  end if;

  return new;
end;
$$;

create trigger documents_protect_fields
  before update on public.documents
  for each row execute function public.protect_document_fields();

create trigger documents_touch_updated_at
  before update on public.documents
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- Trigger versi: nomor otomatis, versi terkini, jalur penyimpanan, notifikasi
-- ---------------------------------------------------------------------------

create or replace function public.assign_document_version()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_unit_id uuid;
  v_prefix text;
begin
  perform 1
  from public.documents d
  where d.id = new.document_id
    and d.deleted_at is null
  for update;

  if not found then
    raise exception 'Dokumen tidak ditemukan atau sudah dihapus.';
  end if;

  select f.unit_id
  into v_unit_id
  from public.documents d
  join public.doc_folders f on f.id = d.folder_id
  where d.id = new.document_id;

  v_prefix := v_unit_id::text || '/' || new.document_id::text || '/';

  if not new.file_path like v_prefix || '%'
    or length(new.file_path) <= length(v_prefix)
    or strpos(new.file_path, chr(92)) > 0
    or new.file_path ~ '(^|/)\.\.(/|$)' then
    raise exception 'Lokasi berkas tidak sesuai dengan dokumen.';
  end if;

  select coalesce(max(version_number), 0) + 1
  into new.version_number
  from public.document_versions
  where document_id = new.document_id;

  return new;
end;
$$;

create trigger document_versions_assign_number
  before insert on public.document_versions
  for each row execute function public.assign_document_version();

create or replace function public.set_current_document_version()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform set_config('weact.document_version_update', 'on', true);

  update public.documents
  set current_version_id = new.id
  where id = new.document_id;

  perform set_config('weact.document_version_update', 'off', true);

  return null;
end;
$$;

create trigger document_versions_set_current
  after insert on public.document_versions
  for each row execute function public.set_current_document_version();

create or replace function public.notify_document_updated()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_title text;
begin
  if new.version_number <= 1 then
    return null;
  end if;

  select d.title
  into v_title
  from public.documents d
  where d.id = new.document_id;

  if not found then
    return null;
  end if;

  perform public.create_notification(
    t.assignee_id,
    'document_updated',
    td.task_id,
    null,
    new.uploaded_by,
    public.notification_actor_name(new.uploaded_by)
      || ' memperbarui dokumen',
    v_title || ' · v' || new.version_number
  )
  from public.task_documents td
  join public.tasks t on t.id = td.task_id
  where td.document_id = new.document_id
    and t.assignee_id is not null
    and public.can_user_view_document(t.assignee_id, new.document_id);

  return null;
end;
$$;

create trigger document_versions_notify_updated
  after insert on public.document_versions
  for each row execute function public.notify_document_updated();

-- ---------------------------------------------------------------------------
-- Preferensi notifikasi dokumen
-- ---------------------------------------------------------------------------

create or replace function public.seed_notification_preferences()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.notification_preferences (user_id, type)
  select new.id, t.type
  from (
    values
      ('assigned'::public.notification_type),
      ('mention'::public.notification_type),
      ('comment'::public.notification_type),
      ('status_changed'::public.notification_type),
      ('due_soon'::public.notification_type),
      ('due_today'::public.notification_type),
      ('overdue'::public.notification_type),
      ('document_updated'::public.notification_type)
  ) as t(type)
  on conflict do nothing;

  return new;
end;
$$;

insert into public.notification_preferences (user_id, type)
select p.id, 'document_updated'::public.notification_type
from public.profiles p
on conflict do nothing;

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------

alter table public.doc_folders enable row level security;
alter table public.documents enable row level security;
alter table public.document_versions enable row level security;
alter table public.task_documents enable row level security;

-- Folder
create policy "doc_folders_select_accessible"
  on public.doc_folders for select
  to authenticated
  using (public.can_access_unit(unit_id));

create policy "doc_folders_insert_manager"
  on public.doc_folders for insert
  to authenticated
  with check (
    created_by = auth.uid()
    and public.can_manage_doc_unit(unit_id)
  );

create policy "doc_folders_delete_manager"
  on public.doc_folders for delete
  to authenticated
  using (public.can_manage_doc_folder(id));

-- Dokumen
create policy "documents_select_accessible"
  on public.documents for select
  to authenticated
  using (public.can_view_doc_folder(folder_id));

create policy "documents_insert_uploader"
  on public.documents for insert
  to authenticated
  with check (
    created_by = auth.uid()
    and public.can_upload_doc_folder(folder_id)
  );

create policy "documents_update_creator_or_admin"
  on public.documents for update
  to authenticated
  using (public.can_manage_document(id))
  with check (
    public.can_manage_document(id)
    and public.can_view_doc_folder(folder_id)
  );

-- Versi
create policy "document_versions_select_accessible"
  on public.document_versions for select
  to authenticated
  using (public.can_view_document(document_id));

create policy "document_versions_insert_uploader"
  on public.document_versions for insert
  to authenticated
  with check (
    uploaded_by = auth.uid()
    and public.can_upload_document(document_id)
  );

-- Tautan tugas
create policy "task_documents_select_visible"
  on public.task_documents for select
  to authenticated
  using (
    public.can_view_task(task_id)
    and public.can_view_document(document_id)
  );

create policy "task_documents_insert_editor"
  on public.task_documents for insert
  to authenticated
  with check (
    public.can_edit_task(task_id)
    and public.can_view_document(document_id)
  );

create policy "task_documents_delete_editor"
  on public.task_documents for delete
  to authenticated
  using (
    public.can_edit_task(task_id)
    and public.can_view_document(document_id)
  );

-- ---------------------------------------------------------------------------
-- Hak akses
-- ---------------------------------------------------------------------------

grant select, insert, update on public.documents to authenticated;
grant select, insert on public.document_versions to authenticated;
grant select, insert, delete on public.doc_folders to authenticated;
grant select, insert, delete on public.task_documents to authenticated;

grant execute on function public.can_view_doc_folder(uuid) to authenticated;
grant execute on function public.can_upload_doc_folder(uuid) to authenticated;
grant execute on function public.can_manage_doc_unit(uuid) to authenticated;
grant execute on function public.can_manage_doc_folder(uuid) to authenticated;
grant execute on function public.can_view_document(uuid) to authenticated;
grant execute on function public.can_upload_document(uuid) to authenticated;
grant execute on function public.can_manage_document(uuid) to authenticated;
grant execute on function public.can_user_view_document(uuid, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Penyimpanan: bucket privat, unduhan hanya lewat signed URL
-- Struktur path: <unit_id>/<document_id>/<nama unik>_<nama berkas>
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'documents',
  'documents',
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
    'image/png',
    'image/jpeg'
  ]
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Fungsi bantu penyimpanan. Pemeriksaan path dilakukan di dalam fungsi
-- security definer agar kolom `name` milik storage.objects tidak tertimpa
-- kolom bernama sama pada tabel yang di-join di dalam ekspresi kebijakan.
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

-- Pasangan dokumen dan unit yang cocok dengan path objek.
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

grant execute on function public.can_view_doc_object(text) to authenticated;
grant execute on function public.can_upload_doc_object(text) to authenticated;
grant execute on function public.can_delete_doc_object(text) to authenticated;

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
