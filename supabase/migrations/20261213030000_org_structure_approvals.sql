-- ---------------------------------------------------------------------------
-- Persetujuan: penyetuju tim dan pimpinan organisasi
--
-- Nilai enum 'team_leader' dan 'org_leader' sudah ditambahkan pada migrasi
-- sebelumnya sehingga aman dipakai di sini.
-- ---------------------------------------------------------------------------

alter table public.approval_flow_steps
  drop constraint if exists approval_flow_steps_target_check;

alter table public.approval_flow_steps
  add constraint approval_flow_steps_target_check check (
    (
      approver_type = 'specific_user'
      and specific_user_id is not null
      and position_id is null
    )
    or (
      approver_type = 'position_in_unit'
      and position_id is not null
      and specific_user_id is null
    )
    or (
      approver_type in (
        'direct_manager',
        'parent_unit_manager',
        'project_lead',
        'team_leader',
        'org_leader'
      )
      and specific_user_id is null
      and position_id is null
    )
  );

-- Atasan langsung dengan hierarki keanggotaan:
-- ketua tim -> ketua unit -> pimpinan organisasi -> rantai lama.
create or replace function public.approval_direct_manager(p_profile uuid)
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_unit uuid;
  v_role public.app_role;
  v_position uuid;
  v_team uuid;
  v_manager uuid;
  v_has_membership boolean;
begin
  select p.unit_id, p.role, p.position_id
  into v_unit, v_role, v_position
  from public.profiles p
  where p.id = p_profile and p.is_active;

  if not found then
    return null;
  end if;

  v_has_membership := exists (
    select 1 from public.active_memberships(p_profile)
  );

  select m.team_id
  into v_team
  from public.active_memberships(p_profile) m
  where m.team_id is not null
  order by m.is_primary desc, m.start_date desc, m.created_at
  limit 1;

  if v_team is not null then
    v_manager := public.team_leader_id(v_team);

    if v_manager is not null and v_manager <> p_profile then
      return v_manager;
    end if;
  end if;

  if v_unit is not null then
    v_manager := public.unit_leader_id(v_unit);

    if v_manager is not null and v_manager <> p_profile then
      return v_manager;
    end if;
  end if;

  v_manager := public.org_leader_id();

  if v_has_membership and v_manager is not null and v_manager <> p_profile then
    return v_manager;
  end if;

  -- Kompatibilitas data lama tanpa keanggotaan: rantai jabatan, peringkat
  -- peran, lalu pimpinan unit induk.
  if v_position is not null then
    with recursive chain as (
      select pos.id, pos.parent_id, 1 as depth
      from public.positions pos
      where pos.id = v_position
      union all
      select parent.id, parent.parent_id, child.depth + 1
      from public.positions parent
      join chain child on parent.id = child.parent_id
      where child.depth < 10
    )
    select p.id
    into v_manager
    from chain c
    join public.profiles p on p.position_id = c.id
    where c.depth > 1
      and p.id <> p_profile
      and p.is_active
    order by c.depth, p.full_name
    limit 1;

    if v_manager is not null then
      return v_manager;
    end if;
  end if;

  select p.id
  into v_manager
  from public.profiles p
  where p.is_active
    and p.id <> p_profile
    and p.unit_id = v_unit
    and public.approval_role_rank(p.role) > public.approval_role_rank(v_role)
  order by public.approval_role_rank(p.role), p.full_name
  limit 1;

  if v_manager is not null then
    return v_manager;
  end if;

  with recursive ancestors as (
    select u.id, u.parent_id, 1 as depth
    from public.units u
    where u.id = v_unit
    union all
    select parent.id, parent.parent_id, a.depth + 1
    from public.units parent
    join ancestors a on parent.id = a.parent_id
    where a.depth < 10
  )
  select p.id
  into v_manager
  from ancestors a
  join public.profiles p on p.unit_id = a.id and p.is_active
  where a.depth > 1
    and public.approval_role_rank(p.role) >= 2
  order by a.depth, public.approval_role_rank(p.role) desc, p.full_name
  limit 1;

  return v_manager;
end;
$$;

-- Pimpinan unit induk melalui keanggotaan, fallback ke peran lama.
create or replace function public.approval_parent_unit_manager(p_profile uuid)
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_parent uuid;
  v_manager uuid;
begin
  select parent.id
  into v_parent
  from public.profiles p
  join public.units child on child.id = p.unit_id
  join public.units parent on parent.id = child.parent_id
  where p.id = p_profile and p.is_active;

  if v_parent is null then
    return null;
  end if;

  v_manager := public.unit_leader_id(v_parent);

  if v_manager is not null and v_manager <> p_profile then
    return v_manager;
  end if;

  select p.id
  into v_manager
  from public.profiles p
  where p.unit_id = v_parent
    and p.is_active
    and public.approval_role_rank(p.role) >= 2
  order by public.approval_role_rank(p.role) desc, p.full_name
  limit 1;

  return v_manager;
end;
$$;

create or replace function public.resolve_approval_step(
  p_flow_step_id uuid,
  p_requester uuid,
  p_subject_type text default 'none',
  p_subject_id uuid default null
)
returns table (
  approver_id uuid,
  approver_name text,
  approver_position text,
  approver_unit_id uuid,
  approver_unit_name text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_step public.approval_flow_steps;
  v_approver uuid;
  v_team uuid;
begin
  select * into v_step
  from public.approval_flow_steps fs
  where fs.id = p_flow_step_id;

  if not found then
    return;
  end if;

  if v_step.approver_type = 'specific_user' then
    v_approver := v_step.specific_user_id;
  elsif v_step.approver_type = 'position_in_unit' then
    select p.id
    into v_approver
    from public.profiles p
    where p.is_active
      and p.position_id = v_step.position_id
      and p.unit_id = public.my_unit_id_of(p_requester)
    order by public.approval_role_rank(p.role) desc, p.full_name
    limit 1;
  elsif v_step.approver_type = 'direct_manager' then
    v_approver := public.approval_direct_manager(p_requester);
  elsif v_step.approver_type = 'parent_unit_manager' then
    v_approver := public.approval_parent_unit_manager(p_requester);
  elsif v_step.approver_type = 'project_lead' then
    v_approver := public.approval_project_lead(p_subject_type, p_subject_id);
  elsif v_step.approver_type = 'team_leader' then
    if p_subject_type = 'task' and p_subject_id is not null then
      select t.team_id into v_team
      from public.tasks t
      where t.id = p_subject_id;
    end if;

    if v_team is null then
      select m.team_id
      into v_team
      from public.active_memberships(p_requester) m
      where m.team_id is not null
      order by m.is_primary desc, m.start_date desc, m.created_at
      limit 1;
    end if;

    if v_team is not null then
      v_approver := public.team_leader_id(v_team);
    end if;
  elsif v_step.approver_type = 'org_leader' then
    v_approver := public.org_leader_id();
  end if;

  if v_approver is null then
    return;
  end if;

  return query
  select
    p.id,
    p.full_name,
    coalesce(pos.title, public.approval_role_label(p.role)),
    p.unit_id,
    u.name
  from public.profiles p
  left join public.positions pos on pos.id = p.position_id
  left join public.units u on u.id = p.unit_id
  where p.id = v_approver and p.is_active;
end;
$$;

-- Simpan alur: terima dua jenis penyetuju baru tanpa mengubah alur terpakai.
-- Alur yang sudah dipakai tetap diduplikasi seperti perilaku sebelumnya.
create or replace function public.save_approval_flow(
  p_flow_id uuid,
  p_name text,
  p_description text,
  p_subject_type text,
  p_steps jsonb,
  p_unit_id uuid default null
)
returns table (saved_flow_id uuid, duplicated boolean)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_flow uuid;
  v_used boolean := false;
  v_count integer;
  v_index integer := 0;
  v_step record;
  v_type_text text;
  v_approver_type public.approval_approver_type;
  v_name text;
  v_specific uuid;
  v_position uuid;
begin
  if not public.is_admin() then
    raise exception 'Hanya admin yang dapat mengubah alur persetujuan.';
  end if;

  if p_subject_type not in ('general', 'task', 'project', 'document') then
    raise exception 'Jenis subjek alur tidak valid.';
  end if;

  if p_name is null or char_length(btrim(p_name)) not between 1 and 120 then
    raise exception 'Nama alur wajib diisi (1-120 karakter).';
  end if;

  if p_description is not null and char_length(p_description) > 500 then
    raise exception 'Deskripsi alur maksimal 500 karakter.';
  end if;

  if p_unit_id is not null and not exists (
    select 1 from public.units u where u.id = p_unit_id
  ) then
    raise exception 'Unit alur tidak ditemukan.';
  end if;

  if p_steps is null or jsonb_typeof(p_steps) <> 'array' then
    raise exception 'Tahap alur tidak valid.';
  end if;

  v_count := jsonb_array_length(p_steps);

  if v_count < 1 or v_count > 6 then
    raise exception 'Alur harus memiliki 1 sampai 6 tahap.';
  end if;

  if p_flow_id is not null then
    perform 1
    from public.approval_flows f
    where f.id = p_flow_id
    for update;

    if not found then
      raise exception 'Alur persetujuan tidak ditemukan.';
    end if;

    select exists (
      select 1 from public.approval_requests r where r.flow_id = p_flow_id
    ) into v_used;

    if v_used then
      insert into public.approval_flows (
        name, description, subject_type, unit_id, is_active, created_by
      )
      values (
        btrim(p_name),
        nullif(btrim(coalesce(p_description, '')), ''),
        p_subject_type,
        p_unit_id,
        true,
        auth.uid()
      )
      returning id into v_flow;

      update public.approval_flows
      set is_active = false
      where id = p_flow_id;
    else
      v_flow := p_flow_id;

      update public.approval_flows
      set
        name = btrim(p_name),
        description = nullif(btrim(coalesce(p_description, '')), ''),
        subject_type = p_subject_type,
        unit_id = p_unit_id
      where id = v_flow;

      delete from public.approval_flow_steps s where s.flow_id = v_flow;
    end if;
  else
    insert into public.approval_flows (
      name, description, subject_type, unit_id, is_active, created_by
    )
    values (
      btrim(p_name),
      nullif(btrim(coalesce(p_description, '')), ''),
      p_subject_type,
      p_unit_id,
      true,
      auth.uid()
    )
    returning id into v_flow;
  end if;

  for v_step in select value from jsonb_array_elements(p_steps)
  loop
    v_index := v_index + 1;
    v_name := btrim(coalesce(v_step.value ->> 'name', ''));
    v_type_text := coalesce(v_step.value ->> 'approver_type', '');

    if v_name = '' or char_length(v_name) > 120 then
      raise exception 'Nama tahap % wajib diisi (1-120 karakter).', v_index;
    end if;

    if v_type_text not in (
      'direct_manager',
      'parent_unit_manager',
      'specific_user',
      'position_in_unit',
      'project_lead',
      'team_leader',
      'org_leader'
    ) then
      raise exception 'Jenis penyetuju tahap % tidak valid.', v_index;
    end if;

    v_approver_type := v_type_text::public.approval_approver_type;
    v_specific := nullif(v_step.value ->> 'specific_user_id', '')::uuid;
    v_position := nullif(v_step.value ->> 'position_id', '')::uuid;

    if v_approver_type = 'project_lead'
      and p_subject_type not in ('task', 'project') then
      raise exception 'Penyetuju ketua proyek hanya berlaku untuk alur tugas atau proyek.';
    end if;

    if v_approver_type = 'specific_user' then
      if v_specific is null or not exists (
        select 1 from public.profiles p
        where p.id = v_specific and p.is_active
      ) then
        raise exception 'Penyetuju khusus tahap % tidak ditemukan.', v_index;
      end if;

      v_position := null;
    elsif v_approver_type = 'position_in_unit' then
      if v_position is null or not exists (
        select 1 from public.positions pos where pos.id = v_position
      ) then
        raise exception 'Posisi penyetuju tahap % tidak ditemukan.', v_index;
      end if;

      v_specific := null;
    else
      v_specific := null;
      v_position := null;
    end if;

    insert into public.approval_flow_steps (
      flow_id,
      step_order,
      name,
      approver_type,
      specific_user_id,
      position_id
    )
    values (
      v_flow,
      v_index,
      v_name,
      v_approver_type,
      v_specific,
      v_position
    );
  end loop;

  return query select v_flow, v_used;
end;
$$;
