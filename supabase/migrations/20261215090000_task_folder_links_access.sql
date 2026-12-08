-- Perbaikan akses tautan folder tugas.
--
-- 1. Melepas tautan cukup memerlukan izin ubah tugas. Akses ke folder tidak
--    lagi menjadi syarat, sehingga tautan tetap dapat dilepas saat folder
--    tidak lagi dapat diakses, berada di Tempat sampah, atau sudah dihapus
--    permanen.
-- 2. Permintaan akses folder dikirim ke seluruh pemilik aktif workspace:
--    pimpinan sesuai scope jabatan (termasuk Plt. dengan periode aktif) dan,
--    bila tidak ada pimpinan aktif, seluruh admin aplikasi. Pembuat folder
--    tidak lagi menjadi penerima cadangan.

-- ---------------------------------------------------------------------------
-- Lepas tautan: cukup izin ubah tugas
-- ---------------------------------------------------------------------------

drop policy "task_folder_links_delete" on public.task_folder_links;

create policy "task_folder_links_delete"
  on public.task_folder_links for delete
  to authenticated
  using (public.can_edit_task(task_id));

-- ---------------------------------------------------------------------------
-- Penerima permintaan akses
-- ---------------------------------------------------------------------------

-- Sumber penerima yang sama dengan drive_workspace_owner, tetapi mengembalikan
-- semua pimpinan aktif (bukan hanya satu) dan seluruh admin saat tidak ada
-- pimpinan. Pemanggil dapat mengirim notifikasi ke setiap baris.
create or replace function public.drive_workspace_owner_ids(p_workspace uuid)
returns table (
  owner_id uuid,
  source text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_workspace public.drive_workspaces;
begin
  select * into v_workspace
  from public.drive_workspaces
  where id = p_workspace;

  if not found then
    return;
  end if;

  if v_workspace.kind = 'team' then
    return query
    select distinct m.user_id, 'leader'::text
    from public.org_memberships m
    join public.positions pos on pos.id = m.position_id
    where m.team_id = v_workspace.team_id
      and pos.scope = 'team'
      and pos.is_leader
      and m.start_date <= current_date
      and (m.end_date is null or m.end_date >= current_date);
  elsif v_workspace.kind = 'unit' then
    return query
    select distinct m.user_id, 'leader'::text
    from public.org_memberships m
    join public.positions pos on pos.id = m.position_id
    where m.unit_id = v_workspace.unit_id
      and pos.scope = 'unit'
      and pos.is_leader
      and m.start_date <= current_date
      and (m.end_date is null or m.end_date >= current_date);
  else
    return query
    select distinct m.user_id, 'leader'::text
    from public.org_memberships m
    join public.positions pos on pos.id = m.position_id
    where pos.scope = 'organization'
      and pos.is_leader
      and m.start_date <= current_date
      and (m.end_date is null or m.end_date >= current_date);
  end if;

  if found then
    return;
  end if;

  return query
  select p.id, 'admin_fallback'::text
  from public.profiles p
  where p.role = 'kepala_kantor'
    and p.is_active;
end;
$$;

revoke all on function public.drive_workspace_owner_ids(uuid) from public, anon;
grant execute on function public.drive_workspace_owner_ids(uuid)
  to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Minta akses folder
-- ---------------------------------------------------------------------------

create or replace function public.drive_request_folder_access(
  p_folder uuid,
  p_task uuid default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_folder public.drive_folders;
  v_unit uuid;
  v_owner uuid;
  v_actor text;
begin
  if auth.uid() is null then
    raise exception 'Anda harus masuk terlebih dahulu.';
  end if;

  select * into v_folder
  from public.drive_folders
  where id = p_folder
    and deleted_at is null;

  if not found then
    raise exception 'Folder tidak ditemukan.';
  end if;

  if public.drive_effective_role(auth.uid(), p_folder, null) is not null then
    raise exception 'Anda sudah memiliki akses ke folder ini.';
  end if;

  if exists (
    select 1
    from public.audit_logs a
    where a.action = 'access_request'
      and a.entity_type = 'drive_folder_access_request'
      and a.entity_id = p_folder::text
      and a.actor_id = auth.uid()
      and a.occurred_at > now() - interval '24 hours'
  ) then
    raise exception 'Permintaan akses baru saja dikirim. Coba lagi setelah 24 jam.';
  end if;

  v_actor := public.notification_actor_name(auth.uid());

  for v_owner in
    select o.owner_id
    from public.drive_workspace_owner_ids(v_folder.workspace_id) o
    where o.owner_id is not null
      and o.owner_id <> auth.uid()
  loop
    insert into public.notifications (
      user_id, type, task_id, actor_id, title, body, drive_folder_id
    )
    values (
      v_owner,
      'drive_access_requested'::public.notification_type,
      p_task,
      auth.uid(),
      v_actor || ' meminta akses folder',
      left(v_folder.name || ' · minta pemilik membagikan folder ini.', 300),
      p_folder
    );
  end loop;

  select w.unit_id into v_unit
  from public.drive_workspaces w
  where w.id = v_folder.workspace_id;

  perform public.audit_append(
    'access_request',
    'drive_folder_access_request',
    p_folder::text,
    v_unit,
    false,
    array['access_request'],
    null,
    jsonb_build_object(
      'folder_name', v_folder.name,
      'task_id', p_task
    ),
    null,
    null,
    null,
    null,
    null
  );
end;
$$;

revoke all on function public.drive_request_folder_access(uuid, uuid)
  from public, anon;
grant execute on function public.drive_request_folder_access(uuid, uuid)
  to authenticated;
