-- Menambahkan cakupan unit pada alur persetujuan.
--
-- Alur dengan unit_id NULL berlaku untuk semua unit. Alur dengan unit_id
-- tertentu hanya ditampilkan dan dapat dikirim oleh pegawai unit tersebut.

alter table public.approval_flows
  add column if not exists unit_id uuid
    references public.units (id) on delete restrict;

alter table public.approval_flows
  alter column description set default '';

create index if not exists approval_flows_unit_idx
  on public.approval_flows (unit_id, is_active);

-- Fungsi lama diganti agar menyimpan cakupan unit.
drop function if exists public.save_approval_flow(
  uuid, text, text, text, jsonb
);
drop function if exists public.save_approval_flow(
  uuid, text, text, text, uuid, jsonb
);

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
      'project_lead'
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

revoke all on function public.save_approval_flow(
  uuid, text, text, text, jsonb, uuid
) from public, anon;

grant execute on function public.save_approval_flow(
  uuid, text, text, text, jsonb, uuid
) to authenticated;

-- Server tetap memeriksa cakupan alur saat pengajuan dikirim, meskipun
-- formulir sudah menyaring pilihan alur.
create or replace function public.validate_approval_flow_scope()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_flow public.approval_flows;
begin
  if new.status = 'pending' and old.status is distinct from 'pending' then
    select * into v_flow
    from public.approval_flows f
    where f.id = new.flow_id;

    if not found then
      raise exception 'Alur persetujuan tidak ditemukan.';
    end if;

    if not v_flow.is_active then
      raise exception 'Alur persetujuan sudah tidak aktif. Pilih alur lain.';
    end if;

    if v_flow.unit_id is not null and v_flow.unit_id <> new.unit_id then
      raise exception 'Alur persetujuan tidak berlaku untuk unit pengajuan.';
    end if;

    if v_flow.subject_type <> 'general'
      and v_flow.subject_type <> new.subject_type then
      raise exception 'Alur persetujuan tidak berlaku untuk jenis pengajuan ini.';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists approval_requests_validate_flow_scope
  on public.approval_requests;

create trigger approval_requests_validate_flow_scope
  before update of status on public.approval_requests
  for each row execute function public.validate_approval_flow_scope();
