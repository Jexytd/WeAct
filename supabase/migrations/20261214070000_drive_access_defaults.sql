-- Default akses unit dan fallback kepemilikan WeAct Drive.
--
-- Ruang kerja tim tetap memberi anggota tim peran editor. Ruang kerja unit
-- hanya memberi contributor: anggota unit dapat membuat dan mengubah berkas
-- miliknya, tetapi tidak dapat mengubah berkas anggota lain. Pemimpin aktif
-- tetap owner. Bila posisi pemimpin kosong atau periodenya habis, admin
-- aplikasi menjadi owner melalui fungsi resolusi peran, bukan baris izin
-- statis, sehingga tidak ada izin manual yang tersentuh.

-- ---------------------------------------------------------------------------
-- Default unit contributor
-- ---------------------------------------------------------------------------

create or replace function public.drive_ensure_workspace_for_unit(p_unit uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_unit public.units;
  v_workspace uuid;
  v_root uuid;
begin
  select * into v_unit from public.units where id = p_unit;

  if not found then
    return null;
  end if;

  insert into public.drive_workspaces (kind, team_id, unit_id, name, is_active)
  values ('unit', null, v_unit.id, v_unit.name, v_unit.is_active)
  on conflict (unit_id) where kind = 'unit' do update set
    name = excluded.name,
    is_active = excluded.is_active
  returning id into v_workspace;

  v_root := public.drive_ensure_root(v_workspace);

  insert into public.drive_permissions (
    workspace_id, folder_id, principal_type, principal_id, role, granted_by
  )
  values (v_workspace, v_root, 'unit', v_unit.id, 'contributor', null)
  on conflict do nothing;

  return v_workspace;
end;
$$;

-- Hanya default lama yang dibuat fungsi di atas yang diubah. Izin manual
-- selalu memiliki granted_by, atau berada di folder selain akar ruang kerja.
update public.drive_permissions dp
set role = 'contributor',
    updated_at = now()
from public.drive_workspaces w
join public.drive_folders f
  on f.workspace_id = w.id
 and f.parent_id is null
where w.kind = 'unit'
  and dp.workspace_id = w.id
  and dp.folder_id = f.id
  and dp.principal_type = 'unit'
  and dp.principal_id = w.unit_id
  and dp.granted_by is null
  and dp.role = 'editor';

-- ---------------------------------------------------------------------------
-- Owner fallback ke admin aplikasi
-- ---------------------------------------------------------------------------

create or replace function public.drive_effective_role(
  p_user uuid,
  p_folder_id uuid default null,
  p_file_id uuid default null
)
returns public.drive_role
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_folder public.drive_folders;
  v_workspace public.drive_workspaces;
  v_role public.drive_role;
  v_rank integer;
  v_leader uuid;
  v_admin boolean;
begin
  if p_user is null then
    return null;
  end if;

  -- Tautan tugas yang berkasnya sudah dihapus permanen tidak punya target.
  -- Peran untuk baris tombstone ditentukan oleh RLS tautan tugas, bukan di sini.
  if p_folder_id is null and p_file_id is null then
    return null;
  end if;

  if p_folder_id is not null and p_file_id is not null then
    raise exception 'Tepat satu target folder atau berkas wajib diisi.';
  end if;

  if not exists (
    select 1 from public.profiles p
    where p.id = p_user and p.is_active
  ) then
    return null;
  end if;

  if p_file_id is not null then
    select f.*
    into v_folder
    from public.drive_files df
    join public.drive_folders f on f.id = df.folder_id
    where df.id = p_file_id;

    if not found then
      return null;
    end if;
  else
    select f.*
    into v_folder
    from public.drive_folders f
    where f.id = p_folder_id;

    if not found then
      return null;
    end if;
  end if;

  select w.*
  into v_workspace
  from public.drive_workspaces w
  where w.id = v_folder.workspace_id;

  if not found then
    return null;
  end if;

  v_admin := exists (
    select 1 from public.profiles p
    where p.id = p_user
      and p.is_active
      and p.role = 'kepala_kantor'
  );

  -- Pemimpin aktif workspace selalu owner. Kepemilikan mengikuti jabatan,
  -- bukan baris izin statis.
  if v_workspace.kind = 'team' then
    v_leader := public.team_leader_id(v_workspace.team_id);

    if v_leader = p_user then
      return 'owner';
    end if;

    -- Posisi kosong atau periode pemimpin habis: admin aplikasi menjadi owner
    -- sampai pemimpin baru diangkat.
    if v_leader is null and v_admin then
      return 'owner';
    end if;
  elsif v_workspace.kind = 'unit' then
    v_leader := public.unit_leader_id(v_workspace.unit_id);

    if v_leader = p_user then
      return 'owner';
    end if;

    if v_leader is null and v_admin then
      return 'owner';
    end if;
  elsif v_workspace.kind = 'leadership' then
    v_leader := public.org_leader_id();

    if public.is_org_leader(p_user) then
      return 'owner';
    end if;

    if v_leader is null and v_admin then
      return 'owner';
    end if;
  end if;

  -- Telusuri folder target ke atas. Folder pertama yang tidak mewarisi tetap
  -- disertakan, lalu rantai berhenti.
  with recursive chain as (
    select f.id, f.parent_id, f.inherits_permissions, 0 as depth
    from public.drive_folders f
    where f.id = v_folder.id
    union all
    select parent.id, parent.parent_id, parent.inherits_permissions, c.depth + 1
    from public.drive_folders parent
    join chain c on parent.id = c.parent_id
    where c.inherits_permissions
  ),
  applicable as (
    select dp.role
    from public.drive_permissions dp
    where dp.principal_type = 'organization'
      and (dp.file_id = p_file_id or dp.folder_id in (select id from chain))
    union all
    select dp.role
    from public.drive_permissions dp
    where dp.principal_type = 'user'
      and dp.principal_id = p_user
      and (dp.file_id = p_file_id or dp.folder_id in (select id from chain))
    union all
    select dp.role
    from public.drive_permissions dp
    where dp.principal_type = 'team'
      and public.is_team_member(p_user, dp.principal_id)
      and (dp.file_id = p_file_id or dp.folder_id in (select id from chain))
    union all
    select dp.role
    from public.drive_permissions dp
    where dp.principal_type = 'unit'
      and public.drive_user_in_unit(p_user, dp.principal_id)
      and (dp.file_id = p_file_id or dp.folder_id in (select id from chain))
  )
  select a.role, public.drive_role_rank(a.role)
  into v_role, v_rank
  from applicable a
  order by public.drive_role_rank(a.role) desc
  limit 1;

  -- Berkas yang dibagikan ke penonton tugas memberi akses baca minimum.
  if p_file_id is not null and exists (
    select 1
    from public.task_file_links l
    where l.file_id = p_file_id
      and l.share_with_task_viewers
      and public.drive_user_can_view_task(p_user, l.task_id)
  ) then
    if v_role is null or public.drive_role_rank(v_role) < 1 then
      v_role := 'viewer';
    end if;
  end if;

  return v_role;
end;
$$;

-- ---------------------------------------------------------------------------
-- Perlindungan pemilik statis dengan fallback admin
-- ---------------------------------------------------------------------------

-- Sebelum fallback admin ada, mencabut izin owner statis terakhir ditolak
-- ketika posisi pemimpin kosong. Dengan fallback ini, admin aplikasi tetap
-- menjadi owner sehingga pencabutan izin statis tidak menghilangkan pemilik.
create or replace function public.drive_permissions_protect_owner()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_other_owner integer;
  v_dynamic_owner boolean := false;
  v_workspace public.drive_workspaces;
begin
  if coalesce(current_setting('weact.drive_migration', true), '') = 'on'
    or coalesce(current_setting('weact.drive_purge', true), '') = 'on' then
    return coalesce(new, old);
  end if;

  if tg_op = 'UPDATE'
    and (old.role <> 'owner' or new.role = 'owner') then
    return new;
  end if;

  select count(*) into v_other_owner
  from public.drive_permissions dp
  where dp.id <> old.id
    and dp.folder_id is not distinct from old.folder_id
    and dp.file_id is not distinct from old.file_id
    and dp.role = 'owner';

  if v_other_owner > 0 then
    return coalesce(new, old);
  end if;

  select * into v_workspace
  from public.drive_workspaces w
  where w.id = old.workspace_id;

  if found then
    if v_workspace.kind = 'team' then
      v_dynamic_owner := public.team_leader_id(v_workspace.team_id) is not null;
    elsif v_workspace.kind = 'unit' then
      v_dynamic_owner := public.unit_leader_id(v_workspace.unit_id) is not null;
    else
      v_dynamic_owner := public.org_leader_id() is not null;
    end if;
  end if;

  if not v_dynamic_owner then
    v_dynamic_owner := exists (
      select 1
      from public.profiles p
      where p.role = 'kepala_kantor'
        and p.is_active
    );
  end if;

  if not v_dynamic_owner then
    raise exception 'Minimal satu pemilik harus tetap ada pada berkas atau folder ini.';
  end if;

  return coalesce(new, old);
end;
$$;

-- ---------------------------------------------------------------------------
-- Sumber kepemilikan untuk halaman pengaturan akses
-- ---------------------------------------------------------------------------

create or replace function public.drive_workspace_owner(p_workspace uuid)
returns table (
  owner_id uuid,
  owner_name text,
  position_title text,
  source text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_workspace public.drive_workspaces;
  v_owner uuid;
  v_title text;
begin
  select * into v_workspace
  from public.drive_workspaces
  where id = p_workspace;

  if not found then
    return;
  end if;

  if v_workspace.kind = 'team' then
    select m.user_id, pos.title
    into v_owner, v_title
    from public.org_memberships m
    join public.positions pos on pos.id = m.position_id
    where m.team_id = v_workspace.team_id
      and pos.scope = 'team'
      and pos.is_leader
      and m.start_date <= current_date
      and (m.end_date is null or m.end_date >= current_date)
    order by m.start_date desc, m.created_at desc
    limit 1;

    if v_owner is null then
      select pos.title
      into v_title
      from public.positions pos
      where pos.scope = 'team' and pos.is_leader
      order by pos.sort_order, pos.created_at
      limit 1;

      return query
      select null::uuid, null::text, coalesce(v_title, 'Ketua Tim'), 'admin_fallback'::text;
      return;
    end if;
  elsif v_workspace.kind = 'unit' then
    select m.user_id, pos.title
    into v_owner, v_title
    from public.org_memberships m
    join public.positions pos on pos.id = m.position_id
    where m.unit_id = v_workspace.unit_id
      and pos.scope = 'unit'
      and pos.is_leader
      and m.start_date <= current_date
      and (m.end_date is null or m.end_date >= current_date)
    order by m.start_date desc, m.created_at desc
    limit 1;

    if v_owner is null then
      select pos.title
      into v_title
      from public.positions pos
      where pos.scope = 'unit' and pos.is_leader
      order by pos.sort_order, pos.created_at
      limit 1;

      return query
      select null::uuid, null::text, coalesce(v_title, 'Kepala Unit'), 'admin_fallback'::text;
      return;
    end if;
  else
    select m.user_id, pos.title
    into v_owner, v_title
    from public.org_memberships m
    join public.positions pos on pos.id = m.position_id
    where pos.scope = 'organization'
      and pos.is_leader
      and m.start_date <= current_date
      and (m.end_date is null or m.end_date >= current_date)
    order by m.start_date desc, m.created_at desc
    limit 1;

    if v_owner is null then
      select pos.title
      into v_title
      from public.positions pos
      where pos.scope = 'organization' and pos.is_leader
      order by pos.sort_order, pos.created_at
      limit 1;

      return query
      select null::uuid, null::text, coalesce(v_title, 'Kepala BPS'), 'admin_fallback'::text;
      return;
    end if;
  end if;

  return query
  select v_owner, coalesce(p.full_name, 'Pemimpin'), v_title, 'leader'::text
  from public.profiles p
  where p.id = v_owner;
end;
$$;

revoke all on function public.drive_workspace_owner(uuid)
  from public, anon;
grant execute on function public.drive_workspace_owner(uuid)
  to authenticated, service_role;
