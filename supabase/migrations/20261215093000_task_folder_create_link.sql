-- Buat folder baru langsung dari tugas dan tautkan dalam satu transaksi.
--
-- Form tugas membutuhkan deskripsi folder (opsional), sehingga kolom
-- description ditambahkan ke drive_folders. Pembuatan folder dan penautan
-- dijalankan lewat satu RPC agar folder tidak tertinggal bila penautan gagal.
-- Folder baru mewarisi izin folder induk dan tidak membuat baris izin baru.

-- ---------------------------------------------------------------------------
-- Deskripsi folder
-- ---------------------------------------------------------------------------

alter table public.drive_folders
  add column if not exists description text
  constraint drive_folders_description_check
  check (description is null or char_length(description) <= 2000);

-- ---------------------------------------------------------------------------
-- Aktivitas "membuat dan menautkan folder"
-- ---------------------------------------------------------------------------

alter table public.task_activity
  drop constraint if exists task_activity_type_check;

alter table public.task_activity
  add constraint task_activity_type_check
  check (
    type in (
      'status',
      'assignee',
      'due_date',
      'priority',
      'milestone',
      'folder_link',
      'folder_unlink',
      'folder_create_link'
    )
  );

create or replace function public.log_task_folder_link_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_task_id uuid;
  v_name text;
  v_mode text := coalesce(
    current_setting('weact.task_folder_link_activity', true),
    ''
  );
begin
  if tg_op = 'DELETE' then
    v_task_id := old.task_id;
    v_name := old.folder_name_snapshot;
  else
    v_task_id := new.task_id;
    v_name := new.folder_name_snapshot;
  end if;

  -- Saat tugas dihapus, baris aktivitas ikut terhapus. Lewati agar cascade
  -- tidak gagal karena induk sudah tidak ada.
  if not exists (select 1 from public.tasks t where t.id = v_task_id) then
    return coalesce(new, old);
  end if;

  if tg_op = 'INSERT' then
    insert into public.task_activity (task_id, actor_id, type, old_value, new_value)
    values (
      v_task_id,
      auth.uid(),
      case when v_mode = 'create' then 'folder_create_link' else 'folder_link' end,
      null,
      v_name
    );
  elsif tg_op = 'DELETE' then
    insert into public.task_activity (task_id, actor_id, type, old_value, new_value)
    values (v_task_id, auth.uid(), 'folder_unlink', v_name, null);
  end if;

  return coalesce(new, old);
end;
$$;

-- ---------------------------------------------------------------------------
-- RPC: buat folder + tautkan ke tugas
-- ---------------------------------------------------------------------------

create or replace function public.create_task_drive_folder(
  p_task uuid,
  p_parent uuid,
  p_name text,
  p_description text default null
)
returns table (
  link_id uuid,
  folder_id uuid
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_profile uuid := auth.uid();
  v_parent public.drive_folders;
  v_name text := btrim(coalesce(p_name, ''));
  v_description text := nullif(btrim(coalesce(p_description, '')), '');
  v_folder_id uuid;
  v_link_id uuid;
begin
  if v_profile is null then
    raise exception 'Anda harus masuk terlebih dahulu.';
  end if;

  if not public.can_edit_task(p_task) then
    raise exception 'Anda tidak memiliki akses untuk mengubah lampiran tugas ini.';
  end if;

  select * into v_parent
  from public.drive_folders f
  where f.id = p_parent
    and f.deleted_at is null;

  if not found then
    raise exception 'Folder tidak ditemukan.';
  end if;

  if public.drive_role_rank(
    public.drive_effective_role(v_profile, p_parent, null)
  ) < 2 then
    raise exception 'Anda tidak memiliki akses untuk membuat folder di sini.';
  end if;

  if v_name = '' then
    raise exception 'Nama folder wajib diisi.';
  end if;

  if char_length(v_name) > 120 then
    raise exception 'Nama folder maksimal 120 karakter.';
  end if;

  if v_name ~ '[/\\]' then
    raise exception 'Nama folder tidak boleh mengandung / atau \.';
  end if;

  if v_name in ('.', '..') then
    raise exception 'Nama folder tidak valid.';
  end if;

  if p_description is not null
    and char_length(btrim(coalesce(p_description, ''))) > 2000 then
    raise exception 'Deskripsi maksimal 2000 karakter.';
  end if;

  -- Kunci per folder induk agar pemeriksaan nama tidak balapan dengan
  -- pembuatan folder/berkas lain.
  perform pg_advisory_xact_lock(
    hashtextextended(coalesce(p_parent::text, v_parent.workspace_id::text), 0)
  );

  if exists (
    select 1
    from public.drive_folders f
    where f.workspace_id = v_parent.workspace_id
      and f.parent_id = v_parent.id
      and f.deleted_at is null
      and lower(f.name) = lower(v_name)
  ) or exists (
    select 1
    from public.drive_files df
    where df.workspace_id = v_parent.workspace_id
      and df.folder_id = v_parent.id
      and df.deleted_at is null
      and lower(df.name) = lower(v_name)
  ) then
    raise exception 'Nama "%" sudah dipakai di folder ini. Coba "%" atau nama lain.',
      v_name,
      v_name || ' (2)'
      using errcode = '23505';
  end if;

  begin
    insert into public.drive_folders (
      workspace_id,
      parent_id,
      name,
      description,
      created_by,
      inherits_permissions
    )
    values (
      v_parent.workspace_id,
      v_parent.id,
      v_name,
      v_description,
      v_profile,
      true
    )
    returning id into v_folder_id;
  exception
    when unique_violation then
      raise exception 'Nama "%" sudah dipakai di folder ini. Coba "%" atau nama lain.',
        v_name,
        v_name || ' (2)'
        using errcode = '23505';
  end;

  -- Trigger aktivitas membaca penanda ini agar mencatat satu jenis aktivitas
  -- "membuat dan menautkan", bukan tautan biasa.
  perform set_config('weact.task_folder_link_activity', 'create', true);

  insert into public.task_folder_links (task_id, folder_id, linked_by)
  values (p_task, v_folder_id, v_profile)
  returning id into v_link_id;

  perform set_config('weact.task_folder_link_activity', '', true);

  return query select v_link_id, v_folder_id;
end;
$$;

revoke all on function public.create_task_drive_folder(uuid, uuid, text, text)
  from public, anon;
grant execute on function public.create_task_drive_folder(uuid, uuid, text, text)
  to authenticated;
