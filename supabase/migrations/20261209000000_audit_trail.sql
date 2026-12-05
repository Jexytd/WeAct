-- Jejak audit WeAct.
--
-- audit_logs adalah catatan imutabel berantai hash. Baris hanya boleh masuk
-- lewat trigger audit_row_change() atau fungsi log_event(). Tidak ada
-- INSERT/UPDATE/DELETE langsung untuk role aplikasi, dan trigger penjaga
-- menolak perubahan bahkan untuk service_role.
--
-- audit_viewers menentukan siapa yang boleh membaca halaman /admin/audit.
-- scope_unit_id NULL berarti seluruh kantor; selain itu hanya unit tersebut
-- dan turunannya. Baris sensitif hanya terlihat oleh admin atau auditor
-- dengan scope seluruh kantor.

-- ---------------------------------------------------------------------------
-- Tabel
-- ---------------------------------------------------------------------------

create table public.audit_logs (
  id bigint generated always as identity primary key,
  occurred_at timestamptz not null default clock_timestamp(),
  actor_id uuid null,
  actor_name text null,
  actor_unit_id uuid null,
  action text not null,
  entity_type text not null,
  entity_id text null,
  unit_id uuid null,
  is_sensitive boolean not null default false,
  changed_fields text[] null,
  old_values jsonb null,
  new_values jsonb null,
  ip_address inet null,
  user_agent text null,
  prev_hash text null,
  row_hash text not null,
  constraint audit_logs_action_check check (
    action in (
      'create',
      'update',
      'delete',
      'login',
      'login_failed',
      'logout',
      'file_access',
      'export',
      'role_change',
      'integrity_check'
    )
  )
);

create index audit_logs_occurred_at_idx
  on public.audit_logs (occurred_at desc);
create index audit_logs_entity_idx
  on public.audit_logs (entity_type, entity_id);
create index audit_logs_actor_idx
  on public.audit_logs (actor_id, occurred_at desc);
create index audit_logs_unit_idx
  on public.audit_logs (unit_id, occurred_at desc);

create table public.audit_viewers (
  user_id uuid not null references public.profiles (id) on delete cascade,
  scope_unit_id uuid null references public.units (id) on delete cascade,
  created_by uuid null references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint audit_viewers_user_scope_key
    unique nulls not distinct (user_id, scope_unit_id)
);

create index audit_viewers_user_idx on public.audit_viewers (user_id);

-- ---------------------------------------------------------------------------
-- Imutabilitas
-- ---------------------------------------------------------------------------

create or replace function public.audit_logs_immutable()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  raise exception 'Catatan audit tidak dapat diubah atau dihapus';
end;
$$;

create trigger audit_logs_no_update
  before update on public.audit_logs
  for each row execute function public.audit_logs_immutable();

create trigger audit_logs_no_delete
  before delete on public.audit_logs
  for each row execute function public.audit_logs_immutable();

create trigger audit_logs_no_truncate
  before truncate on public.audit_logs
  for each statement execute function public.audit_logs_immutable();

-- ---------------------------------------------------------------------------
-- Pembantu hash dan redaksi
-- ---------------------------------------------------------------------------

create or replace function public.audit_row_hash(
  p_prev_hash text,
  p_occurred_at timestamptz,
  p_actor_id uuid,
  p_action text,
  p_entity_type text,
  p_entity_id text,
  p_old_values jsonb,
  p_new_values jsonb
)
returns text
language sql
stable
set search_path = public
as $$
  select encode(
    extensions.digest(
      coalesce(p_prev_hash, '')
      || to_char(
        p_occurred_at at time zone 'UTC',
        'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'
      )
      || coalesce(p_actor_id::text, '')
      || p_action
      || p_entity_type
      || coalesce(p_entity_id, '')
      || coalesce(p_old_values::text, '')
      || coalesce(p_new_values::text, ''),
      'sha256'
    ),
    'hex'
  );
$$;

create or replace function public.audit_redact_keys(p_values jsonb)
returns jsonb
language plpgsql
immutable
set search_path = public
as $$
declare
  v_key text;
begin
  if p_values is null then
    return null;
  end if;

  foreach v_key in array array[
    'password',
    'token',
    'secret',
    'api_key',
    'access_token',
    'refresh_token'
  ]
  loop
    if p_values ? v_key then
      p_values := jsonb_set(
        p_values,
        array[v_key],
        '"[disembunyikan]"'::jsonb
      );
    end if;
  end loop;

  return p_values;
end;
$$;

create or replace function public.audit_redact_letter_content(p_values jsonb)
returns jsonb
language plpgsql
immutable
set search_path = public
as $$
begin
  if p_values is null then
    return null;
  end if;

  if p_values ? 'subject' then
    p_values := jsonb_set(p_values, '{subject}', '"[rahasia]"'::jsonb);
  end if;

  if p_values ? 'summary' then
    p_values := jsonb_set(p_values, '{summary}', '"[rahasia]"'::jsonb);
  end if;

  return p_values;
end;
$$;

-- Menentukan unit pemilik baris. Kolom unit_id langsung dipakai bila ada;
-- selebihnya diturunkan dari proyek, surat, folder, atau tugas induk.
create or replace function public.audit_unit_for(p_table text, p_row jsonb)
returns uuid
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_unit uuid;
begin
  if p_row is null then
    return null;
  end if;

  case p_table
    when 'units' then
      return (p_row ->> 'id')::uuid;
    when 'positions', 'profiles', 'letter_registrars', 'tasks',
         'projects', 'doc_folders', 'approval_flows', 'approval_requests' then
      return (p_row ->> 'unit_id')::uuid;
    when 'audit_viewers' then
      return (p_row ->> 'scope_unit_id')::uuid;
    when 'documents' then
      select f.unit_id into v_unit
      from public.doc_folders f
      where f.id = (p_row ->> 'folder_id')::uuid;
      return v_unit;
    when 'document_versions' then
      select f.unit_id into v_unit
      from public.documents d
      join public.doc_folders f on f.id = d.folder_id
      where d.id = (p_row ->> 'document_id')::uuid;
      return v_unit;
    when 'milestones', 'project_members' then
      select p.unit_id into v_unit
      from public.projects p
      where p.id = (p_row ->> 'project_id')::uuid;
      return v_unit;
    when 'task_collaborators', 'task_documents' then
      select t.unit_id into v_unit
      from public.tasks t
      where t.id = (p_row ->> 'task_id')::uuid;
      return v_unit;
    when 'incoming_letter_contents', 'incoming_letter_files', 'dispositions' then
      select l.destination_unit_id into v_unit
      from public.incoming_letters l
      where l.id = (p_row ->> 'letter_id')::uuid;
      return v_unit;
    when 'disposition_recipients', 'disposition_instruction_links' then
      select l.destination_unit_id into v_unit
      from public.dispositions d
      join public.incoming_letters l on l.id = d.letter_id
      where d.id = (p_row ->> 'disposition_id')::uuid;
      return v_unit;
    when 'approval_flow_steps' then
      select f.unit_id into v_unit
      from public.approval_flows f
      where f.id = (p_row ->> 'flow_id')::uuid;
      return v_unit;
    when 'approval_request_steps', 'approval_attachments' then
      select r.unit_id into v_unit
      from public.approval_requests r
      where r.id = (p_row ->> 'request_id')::uuid;
      return v_unit;
    else
      return null;
  end case;
end;
$$;

-- ---------------------------------------------------------------------------
-- Penambahan baris audit
-- ---------------------------------------------------------------------------

create or replace function public.audit_append(
  p_action text,
  p_entity_type text,
  p_entity_id text,
  p_unit_id uuid,
  p_is_sensitive boolean,
  p_changed_fields text[],
  p_old_values jsonb,
  p_new_values jsonb,
  p_actor_id uuid,
  p_actor_name text,
  p_actor_unit_id uuid,
  p_ip_address inet,
  p_user_agent text
)
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  v_occurred_at timestamptz := clock_timestamp();
  v_actor_id uuid := coalesce(p_actor_id, auth.uid());
  v_actor_name text := p_actor_name;
  v_actor_unit_id uuid := p_actor_unit_id;
  v_unit_id uuid := p_unit_id;
  v_ip_address inet := p_ip_address;
  v_user_agent text := p_user_agent;
  v_prev_hash text;
  v_row_hash text;
  v_id bigint;
  v_headers jsonb;
  v_profile_name text;
  v_profile_unit uuid;
begin
  perform pg_advisory_xact_lock(7246000001);

  if v_actor_id is not null then
    select p.full_name, p.unit_id
    into v_profile_name, v_profile_unit
    from public.profiles p
    where p.id = v_actor_id;

    v_actor_name := coalesce(v_actor_name, v_profile_name);
    v_actor_unit_id := coalesce(v_actor_unit_id, v_profile_unit);
  end if;

  if v_unit_id is null and p_entity_type = 'auth' then
    v_unit_id := v_actor_unit_id;
  end if;

  if v_ip_address is null or v_user_agent is null then
    begin
      v_headers := nullif(current_setting('request.headers', true), '')::jsonb;
    exception
      when others then
        v_headers := null;
    end;

    if v_headers is not null then
      if v_ip_address is null then
        begin
          v_ip_address := nullif(
            split_part(
              coalesce(
                v_headers ->> 'x-forwarded-for',
                v_headers ->> 'cf-connecting-ip',
                ''
              ),
              ',',
              1
            ),
            ''
          )::inet;
        exception
          when others then
            v_ip_address := null;
        end;
      end if;

      if v_user_agent is null then
        v_user_agent := nullif(v_headers ->> 'user-agent', '');
      end if;
    end if;
  end if;

  select al.row_hash into v_prev_hash
  from public.audit_logs al
  order by al.id desc
  limit 1;

  v_row_hash := public.audit_row_hash(
    v_prev_hash,
    v_occurred_at,
    v_actor_id,
    p_action,
    p_entity_type,
    p_entity_id,
    p_old_values,
    p_new_values
  );

  insert into public.audit_logs (
    occurred_at,
    actor_id,
    actor_name,
    actor_unit_id,
    action,
    entity_type,
    entity_id,
    unit_id,
    is_sensitive,
    changed_fields,
    old_values,
    new_values,
    ip_address,
    user_agent,
    prev_hash,
    row_hash
  )
  values (
    v_occurred_at,
    v_actor_id,
    v_actor_name,
    v_actor_unit_id,
    p_action,
    p_entity_type,
    p_entity_id,
    v_unit_id,
    coalesce(p_is_sensitive, false),
    p_changed_fields,
    p_old_values,
    p_new_values,
    v_ip_address,
    v_user_agent,
    v_prev_hash,
    v_row_hash
  )
  returning id into v_id;

  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Trigger perubahan baris
-- ---------------------------------------------------------------------------

create or replace function public.audit_row_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_entity_type text := tg_argv[0];
  v_old jsonb;
  v_new jsonb;
  v_row jsonb;
  v_action text;
  v_entity_id text;
  v_changed text[];
  v_unit_id uuid;
  v_is_sensitive boolean := false;
  v_old_store jsonb;
  v_new_store jsonb;
  v_letter_classification text;
begin
  if tg_op = 'INSERT' then
    v_new := to_jsonb(new);
    v_row := v_new;
    v_action := 'create';
  elsif tg_op = 'UPDATE' then
    v_old := to_jsonb(old);
    v_new := to_jsonb(new);
    v_row := v_new;
    v_action := 'update';
  else
    v_old := to_jsonb(old);
    v_row := v_old;
    v_action := 'delete';
  end if;

  if tg_op = 'UPDATE' then
    select coalesce(array_agg(k), '{}')
    into v_changed
    from jsonb_object_keys(v_new) as k
    where v_old -> k is distinct from v_new -> k;

    v_changed := array(
      select field
      from unnest(v_changed) as fields (field)
      where field not in ('updated_at', 'board_position')
    );

    if cardinality(v_changed) = 0 then
      return null;
    end if;

    if v_entity_type = 'profile' and 'role' = any(v_changed) then
      v_action := 'role_change';
    end if;
  end if;

  if v_row ? 'id' then
    v_entity_id := v_row ->> 'id';
  elsif v_entity_type = 'letter_registrar' then
    v_entity_id := (v_row ->> 'unit_id') || ':' || (v_row ->> 'profile_id');
  elsif v_entity_type = 'task_document' then
    v_entity_id := (v_row ->> 'task_id') || ':' || (v_row ->> 'document_id');
  elsif v_entity_type = 'project_member' then
    v_entity_id := (v_row ->> 'project_id') || ':' || (v_row ->> 'user_id');
  elsif v_entity_type = 'task_collaborator' then
    v_entity_id := (v_row ->> 'task_id') || ':' || (v_row ->> 'profile_id');
  elsif v_entity_type = 'incoming_letter_content' then
    v_entity_id := v_row ->> 'letter_id';
  elsif v_entity_type = 'disposition_instruction_link' then
    v_entity_id := (v_row ->> 'disposition_id') || ':' || (v_row ->> 'instruction_id');
  elsif v_entity_type = 'audit_viewer' then
    v_entity_id := (v_row ->> 'user_id') || ':' || coalesce(v_row ->> 'scope_unit_id', '*');
  end if;

  v_unit_id := public.audit_unit_for(tg_table_name, v_row);

  if v_entity_type = 'incoming_letter' then
    if coalesce(v_new ->> 'classification', v_old ->> 'classification') = 'rahasia' then
      v_is_sensitive := true;
      v_old_store := null;
      v_new_store := null;
    end if;
  elsif v_entity_type = 'incoming_letter_content' then
    select l.classification into v_letter_classification
    from public.incoming_letters l
    where l.id = (v_row ->> 'letter_id')::uuid;

    if v_letter_classification = 'rahasia' then
      v_is_sensitive := true;
      v_old_store := public.audit_redact_letter_content(v_old);
      v_new_store := public.audit_redact_letter_content(v_new);
    end if;
  end if;

  if not v_is_sensitive then
    v_old_store := public.audit_redact_keys(v_old);
    v_new_store := public.audit_redact_keys(v_new);
  end if;

  perform public.audit_append(
    v_action,
    v_entity_type,
    v_entity_id,
    v_unit_id,
    v_is_sensitive,
    case when tg_op = 'UPDATE' then v_changed else null end,
    v_old_store,
    v_new_store,
    null,
    null,
    null,
    null,
    null
  );

  return null;
end;
$$;

-- Tempelkan trigger hanya pada tabel yang ada. Branch ini harus aman untuk
-- database yang belum memiliki modul persetujuan/disposisi.
do $$
declare
  v_pairs text[][] := array[
    array['units', 'unit'],
    array['positions', 'position'],
    array['profiles', 'profile'],
    array['letter_registrars', 'letter_registrar'],
    array['audit_viewers', 'audit_viewer'],
    array['tasks', 'task'],
    array['task_documents', 'task_document'],
    array['task_collaborators', 'task_collaborator'],
    array['projects', 'project'],
    array['project_members', 'project_member'],
    array['milestones', 'milestone'],
    array['doc_folders', 'doc_folder'],
    array['documents', 'document'],
    array['document_versions', 'document_version'],
    array['approval_flows', 'approval_flow'],
    array['approval_flow_steps', 'approval_flow_step'],
    array['approval_requests', 'approval_request'],
    array['approval_request_steps', 'approval_request_step'],
    array['approval_attachments', 'approval_attachment'],
    array['incoming_letters', 'incoming_letter'],
    array['incoming_letter_contents', 'incoming_letter_content'],
    array['incoming_letter_files', 'incoming_letter_file'],
    array['dispositions', 'disposition'],
    array['disposition_recipients', 'disposition_recipient'],
    array['disposition_instructions', 'disposition_instruction'],
    array['disposition_instruction_links', 'disposition_instruction_link']
  ];
  i integer;
begin
  for i in 1 .. array_length(v_pairs, 1) loop
    if to_regclass(format('public.%I', v_pairs[i][1])) is not null then
      execute format(
        'drop trigger if exists audit_row_change on public.%I',
        v_pairs[i][1]
      );
      execute format(
        'create trigger audit_row_change after insert or update or delete on public.%I for each row execute function public.audit_row_change(%L)',
        v_pairs[i][1],
        v_pairs[i][2]
      );
    end if;
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- Pencatatan peristiwa eksplisit
-- ---------------------------------------------------------------------------

create or replace function public.log_event(
  p_action text,
  p_entity_type text,
  p_entity_id text default null,
  p_unit_id uuid default null,
  p_is_sensitive boolean default false,
  p_changed_fields text[] default null,
  p_old_values jsonb default null,
  p_new_values jsonb default null,
  p_actor_id uuid default null,
  p_actor_name text default null
)
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text := auth.role();
  v_actor_id uuid := auth.uid();
  v_is_service boolean := coalesce(auth.role() = 'service_role', false);
begin
  if p_action is null or p_action not in (
    'create',
    'update',
    'delete',
    'login',
    'login_failed',
    'logout',
    'file_access',
    'export',
    'role_change',
    'integrity_check'
  ) then
    raise exception 'Aksi audit tidak valid.';
  end if;

  if p_entity_type is null or btrim(p_entity_type) = '' then
    raise exception 'Jenis data audit wajib diisi.';
  end if;

  if not v_is_service then
    if v_actor_id is null then
      raise exception 'Sesi tidak ditemukan.';
    end if;

    if p_action not in ('file_access', 'export', 'login', 'logout') then
      raise exception 'Aksi audit tidak diizinkan.';
    end if;

    if p_action = 'file_access'
      and not public.can_view_audit_entity(p_entity_type, p_entity_id)
    then
      raise exception 'Data tidak dapat diakses.';
    end if;
  end if;

  return public.audit_append(
    p_action,
    p_entity_type,
    p_entity_id,
    p_unit_id,
    p_is_sensitive,
    p_changed_fields,
    p_old_values,
    p_new_values,
    case when v_is_service then p_actor_id else null end,
    case when v_is_service then p_actor_name else null end,
    null,
    null,
    null
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Pembacaan
-- ---------------------------------------------------------------------------

create or replace function public.is_auditor()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.audit_viewers v
    where v.user_id = auth.uid()
  );
$$;

create or replace function public.can_view_audit_entity(
  p_entity_type text,
  p_entity_id text
)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_id uuid;
  v_parent text;
begin
  if p_entity_id is null then
    return false;
  end if;

  if public.is_admin() then
    return true;
  end if;

  if p_entity_type in (
    'task_document',
    'project_member',
    'task_collaborator',
    'letter_registrar'
  ) then
    v_parent := split_part(p_entity_id, ':', 1);
    begin
      v_id := v_parent::uuid;
    exception
      when others then
        return false;
    end;

    if p_entity_type = 'task_document' then
      return public.can_view_task(v_id);
    elsif p_entity_type = 'project_member' then
      return public.can_view_project(v_id);
    elsif p_entity_type = 'task_collaborator' then
      return public.can_view_task(v_id);
    else
      return public.can_access_unit(v_id);
    end if;
  end if;

  if p_entity_type in ('incoming_letter_content', 'incoming_letter_file') then
    begin
      v_id := p_entity_id::uuid;
    exception
      when others then
        return false;
    end;
    return public.can_view_letter(v_id);
  end if;

  begin
    v_id := p_entity_id::uuid;
  exception
    when others then
      return false;
  end;

  case p_entity_type
    when 'task' then
      return public.can_view_task(v_id);
    when 'project' then
      return public.can_view_project(v_id);
    when 'document' then
      return public.can_view_document(v_id);
    when 'document_version' then
      return exists (
        select 1
        from public.document_versions dv
        join public.documents d on d.id = dv.document_id
        where dv.id = v_id
          and public.can_view_document(d.id)
      );
    when 'incoming_letter' then
      return public.can_view_letter(v_id);
    when 'approval_request' then
      return public.can_view_approval_request(v_id);
    when 'milestone' then
      return exists (
        select 1
        from public.milestones m
        where m.id = v_id
          and public.can_view_project(m.project_id)
      );
    when 'profile' then
      return v_id = auth.uid();
    when 'unit', 'position' then
      return auth.uid() is not null;
    else
      return false;
  end case;
end;
$$;

-- Riwayat perubahan untuk komponen ChangeHistory. Tidak pernah mengembalikan
-- ip_address atau user_agent.
create or replace function public.entity_history(
  p_entity_type text,
  p_entity_id text,
  p_limit integer default 20,
  p_offset integer default 0
)
returns table (
  id bigint,
  occurred_at timestamptz,
  actor_name text,
  action text,
  changed_fields text[],
  old_values jsonb,
  new_values jsonb
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_limit integer := greatest(1, least(coalesce(p_limit, 20), 100));
  v_offset integer := greatest(0, coalesce(p_offset, 0));
begin
  if auth.uid() is null then
    return;
  end if;

  if not public.can_view_audit_entity(p_entity_type, p_entity_id) then
    return;
  end if;

  return query
  select
    al.id,
    al.occurred_at,
    al.actor_name,
    al.action,
    al.changed_fields,
    al.old_values,
    al.new_values
  from public.audit_logs al
  where al.entity_type = p_entity_type
    and al.entity_id = p_entity_id
    and (
      not al.is_sensitive
      or public.is_admin()
      or exists (
        select 1
        from public.audit_viewers v
        where v.user_id = auth.uid()
          and v.scope_unit_id is null
      )
    )
  order by al.id desc
  limit v_limit
  offset v_offset;
end;
$$;

create or replace function public.verify_audit_chain(
  p_from_id bigint default null,
  p_to_id bigint default null
)
returns table (
  checked_count integer,
  is_valid boolean,
  first_broken_id bigint
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.audit_logs%rowtype;
  v_prev_hash text;
  v_checked integer := 0;
  v_valid boolean := true;
  v_first_broken bigint := null;
  v_computed text;
  v_start bigint;
  v_end bigint;
begin
  if not public.is_admin() then
    raise exception 'Hanya administrator yang dapat memverifikasi rantai audit.';
  end if;

  perform pg_advisory_xact_lock(7246000001);

  select min(al.id), max(al.id) into v_start, v_end
  from public.audit_logs al;

  v_start := coalesce(p_from_id, v_start);
  v_end := coalesce(p_to_id, v_end);

  if v_start is null or v_end is null then
    return query select 0, true, null::bigint;
    return;
  end if;

  for v_row in
    select *
    from public.audit_logs al
    where al.id >= v_start
      and al.id <= v_end
    order by al.id
  loop
    v_checked := v_checked + 1;

    if v_checked > 1 and v_row.prev_hash is distinct from v_prev_hash then
      v_valid := false;
      v_first_broken := v_row.id;
      exit;
    end if;

    v_computed := public.audit_row_hash(
      v_row.prev_hash,
      v_row.occurred_at,
      v_row.actor_id,
      v_row.action,
      v_row.entity_type,
      v_row.entity_id,
      v_row.old_values,
      v_row.new_values
    );

    if v_computed is distinct from v_row.row_hash then
      v_valid := false;
      v_first_broken := v_row.id;
      exit;
    end if;

    v_prev_hash := v_row.row_hash;
  end loop;

  perform public.audit_append(
    'integrity_check',
    'audit_logs',
    v_start::text || '-' || v_end::text,
    null,
    false,
    null,
    null,
    jsonb_build_object(
      'from_id', v_start,
      'to_id', v_end,
      'checked', v_checked,
      'valid', v_valid,
      'first_broken_id', v_first_broken
    ),
    null,
    null,
    null,
    null,
    null
  );

  return query select v_checked, v_valid, v_first_broken;
end;
$$;

-- ---------------------------------------------------------------------------
-- RLS dan hak akses
-- ---------------------------------------------------------------------------

alter table public.audit_logs enable row level security;

create policy audit_logs_select_admin
  on public.audit_logs
  for select
  to authenticated
  using (public.is_admin());

create policy audit_logs_select_auditor
  on public.audit_logs
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.audit_viewers v
      where v.user_id = auth.uid()
        and (not audit_logs.is_sensitive or v.scope_unit_id is null)
        and (
          v.scope_unit_id is null
          or (
            audit_logs.unit_id is not null
            and exists (
              select 1
              from public.unit_chain(audit_logs.unit_id) as chain (id)
              where chain.id = v.scope_unit_id
            )
          )
        )
    )
  );

alter table public.audit_viewers enable row level security;

create policy audit_viewers_select_admin
  on public.audit_viewers
  for select
  to authenticated
  using (public.is_admin());

create policy audit_viewers_select_self
  on public.audit_viewers
  for select
  to authenticated
  using (user_id = auth.uid());

create policy audit_viewers_insert_admin
  on public.audit_viewers
  for insert
  to authenticated
  with check (public.is_admin());

create policy audit_viewers_update_admin
  on public.audit_viewers
  for update
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

create policy audit_viewers_delete_admin
  on public.audit_viewers
  for delete
  to authenticated
  using (public.is_admin());

revoke all on public.audit_logs from public, anon, authenticated, service_role;
grant select on public.audit_logs to authenticated, service_role;

revoke all on public.audit_viewers from public, anon;
grant select, insert, update, delete on public.audit_viewers to authenticated;
grant select on public.audit_viewers to service_role;

revoke all on function public.audit_append(
  text, text, text, uuid, boolean, text[], jsonb, jsonb,
  uuid, text, uuid, inet, text
) from public, anon, authenticated, service_role;

revoke all on function public.audit_row_hash(
  text, timestamptz, uuid, text, text, text, jsonb, jsonb
) from public, anon, authenticated, service_role;

revoke all on function public.audit_redact_keys(jsonb)
  from public, anon, authenticated, service_role;

revoke all on function public.audit_redact_letter_content(jsonb)
  from public, anon, authenticated, service_role;

revoke all on function public.audit_unit_for(text, jsonb)
  from public, anon, authenticated, service_role;

revoke all on function public.can_view_audit_entity(text, text)
  from public, anon, authenticated, service_role;

revoke all on function public.log_event(
  text, text, text, uuid, boolean, text[], jsonb, jsonb, uuid, text
) from public, anon;
grant execute on function public.log_event(
  text, text, text, uuid, boolean, text[], jsonb, jsonb, uuid, text
) to authenticated, service_role;

revoke all on function public.entity_history(text, text, integer, integer)
  from public, anon, service_role;
grant execute on function public.entity_history(text, text, integer, integer)
  to authenticated;

revoke all on function public.verify_audit_chain(bigint, bigint)
  from public, anon, service_role;
grant execute on function public.verify_audit_chain(bigint, bigint)
  to authenticated;

revoke all on function public.is_auditor() from public, anon, service_role;
grant execute on function public.is_auditor() to authenticated;

-- Penanda awal rantai. Tidak ada backfill data lama.
select public.audit_append(
  'integrity_check',
  'audit_logs',
  null,
  null,
  false,
  null,
  null,
  jsonb_build_object(
    'phase', 'initial',
    'checked', 0,
    'valid', true,
    'first_broken_id', null
  ),
  null,
  'Sistem',
  null,
  null,
  null
);
