-- Modul Persetujuan Berjenjang: alur, pengajuan, tahap beku, aksi, lampiran,
-- dan integrasi notifikasi. Semua perpindahan status hanya melalui fungsi
-- security definer di bawah; klien hanya boleh membuat draf dan mengubah isi
-- draf/revisi.

-- ---------------------------------------------------------------------------
-- Tipe
-- ---------------------------------------------------------------------------

create type public.approval_status as enum (
  'draft',
  'pending',
  'revision',
  'approved',
  'rejected',
  'cancelled'
);

create type public.approval_step_status as enum (
  'waiting',
  'pending',
  'approved',
  'rejected',
  'revision',
  'skipped',
  'cancelled'
);

create type public.approval_approver_type as enum (
  'direct_manager',
  'parent_unit_manager',
  'specific_user',
  'position_in_unit',
  'project_lead'
);

create type public.approval_action_kind as enum (
  'submitted',
  'approved',
  'rejected',
  'returned',
  'cancelled',
  'skipped'
);

-- ---------------------------------------------------------------------------
-- Urutan kode pengajuan
-- ---------------------------------------------------------------------------

create sequence public.approval_request_code_seq start 1;

create or replace function public.next_approval_code()
returns text
language sql
volatile
set search_path = ''
as $$
  select 'PRS-'
    || to_char(timezone('Asia/Jakarta', now()), 'YYYY')
    || '-'
    || lpad(nextval('public.approval_request_code_seq')::text, 6, '0');
$$;

-- ---------------------------------------------------------------------------
-- Tabel
-- ---------------------------------------------------------------------------

create table public.approval_flows (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 120),
  description text check (char_length(description) <= 500),
  subject_type text not null default 'general'
    check (subject_type in ('general', 'task', 'project', 'document')),
  is_active boolean not null default true,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index approval_flows_subject_idx
  on public.approval_flows (subject_type, is_active);

create table public.approval_flow_steps (
  id uuid primary key default gen_random_uuid(),
  flow_id uuid not null references public.approval_flows (id) on delete cascade,
  step_order smallint not null check (step_order between 1 and 6),
  name text not null check (char_length(btrim(name)) between 1 and 120),
  approver_type public.approval_approver_type not null,
  specific_user_id uuid references public.profiles (id) on delete restrict,
  position_id uuid references public.positions (id) on delete restrict,
  created_at timestamptz not null default now(),
  constraint approval_flow_steps_order_key unique (flow_id, step_order),
  constraint approval_flow_steps_target_check check (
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
      approver_type in ('direct_manager', 'parent_unit_manager', 'project_lead')
      and specific_user_id is null
      and position_id is null
    )
  )
);

create index approval_flow_steps_flow_idx
  on public.approval_flow_steps (flow_id, step_order);

create table public.approval_requests (
  id uuid primary key default gen_random_uuid(),
  code text not null default public.next_approval_code() unique,
  flow_id uuid not null references public.approval_flows (id) on delete restrict,
  flow_name text not null check (char_length(btrim(flow_name)) between 1 and 120),
  title text not null check (char_length(btrim(title)) between 1 and 180),
  description text check (char_length(description) <= 5000),
  subject_type text not null default 'none'
    check (subject_type in ('none', 'task', 'project', 'document')),
  subject_id uuid,
  subject_label text,
  requester_id uuid not null references public.profiles (id) on delete restrict,
  unit_id uuid not null references public.units (id) on delete restrict,
  status public.approval_status not null default 'draft',
  current_step_order smallint check (current_step_order between 1 and 6),
  submitted_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint approval_requests_subject_check check (
    (subject_type = 'none' and subject_id is null and subject_label is null)
    or (subject_type <> 'none' and subject_id is not null)
  )
);

create index approval_requests_requester_idx
  on public.approval_requests (requester_id, created_at desc);
create index approval_requests_unit_idx
  on public.approval_requests (unit_id, created_at desc);
create index approval_requests_status_idx
  on public.approval_requests (status, created_at desc);
create index approval_requests_flow_idx
  on public.approval_requests (flow_id);
create index approval_requests_subject_idx
  on public.approval_requests (subject_type, subject_id);

create table public.approval_request_steps (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.approval_requests (id) on delete cascade,
  step_order smallint not null check (step_order between 1 and 6),
  name text not null check (char_length(btrim(name)) between 1 and 120),
  approver_type public.approval_approver_type not null,
  approver_id uuid not null references public.profiles (id) on delete restrict,
  approver_unit_id uuid references public.units (id) on delete set null,
  approver_unit_name text,
  approver_position text,
  status public.approval_step_status not null default 'waiting',
  activated_at timestamptz,
  decided_at timestamptz,
  note text,
  unique (request_id, step_order)
);

create index approval_request_steps_approver_idx
  on public.approval_request_steps (approver_id, status);
create index approval_request_steps_request_idx
  on public.approval_request_steps (request_id, step_order);

create table public.approval_actions (
  id bigint generated always as identity primary key,
  request_id uuid not null references public.approval_requests (id) on delete cascade,
  step_id uuid references public.approval_request_steps (id) on delete set null,
  step_order smallint,
  actor_id uuid references public.profiles (id) on delete set null,
  action public.approval_action_kind not null,
  note text,
  created_at timestamptz not null default now()
);

create index approval_actions_request_idx
  on public.approval_actions (request_id, created_at, id);

create table public.approval_attachments (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.approval_requests (id) on delete cascade,
  file_path text not null unique,
  file_name text not null check (char_length(btrim(file_name)) between 1 and 255),
  mime_type text not null,
  size bigint not null check (size > 0 and size <= 20971520),
  uploaded_by uuid not null references public.profiles (id) on delete restrict,
  created_at timestamptz not null default now()
);

create index approval_attachments_request_idx
  on public.approval_attachments (request_id);

-- ---------------------------------------------------------------------------
-- Fungsi bantu: peran, manajer, dan hari kerja
-- ---------------------------------------------------------------------------

create or replace function public.approval_role_rank(p_role public.app_role)
returns integer
language sql
immutable
set search_path = ''
as $$
  select case p_role
    when 'kepala_kantor' then 6
    when 'wakil_kepala' then 5
    when 'kepala_bagian' then 4
    when 'kepala_subbagian' then 3
    when 'ketua_tim' then 2
    else 1
  end;
$$;

create or replace function public.approval_role_label(p_role public.app_role)
returns text
language sql
immutable
set search_path = ''
as $$
  select case p_role
    when 'kepala_kantor' then 'Kepala Kantor'
    when 'wakil_kepala' then 'Wakil Kepala'
    when 'kepala_bagian' then 'Kepala Bagian'
    when 'kepala_subbagian' then 'Kepala Subbagian'
    when 'ketua_tim' then 'Ketua Tim'
    else 'Staf'
  end;
$$;

-- Manajer langsung: pemegang posisi induk terdekat, lalu pimpinan terdekat
-- dengan jenjang lebih tinggi di unit yang sama, lalu pimpinan unit induk.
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
  v_manager uuid;
begin
  select p.unit_id, p.role, p.position_id
  into v_unit, v_role, v_position
  from public.profiles p
  where p.id = p_profile and p.is_active;

  if not found then
    return null;
  end if;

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

-- Pimpinan unit induk: jenjang tertinggi di unit induk langsung.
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

create or replace function public.approval_project_lead(
  p_subject_type text,
  p_subject_id uuid
)
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_lead uuid;
begin
  if p_subject_id is null then
    return null;
  end if;

  if p_subject_type = 'project' then
    select pr.lead_id into v_lead
    from public.projects pr
    where pr.id = p_subject_id;
  elsif p_subject_type = 'task' then
    select pr.lead_id into v_lead
    from public.tasks t
    join public.projects pr on pr.id = t.project_id
    where t.id = p_subject_id;
  end if;

  return v_lead;
end;
$$;

-- Jumlah hari kerja (Senin-Jumat, zona Asia/Jakarta) setelah tanggal mulai.
create or replace function public.approval_working_days_between(
  p_from timestamptz,
  p_to timestamptz
)
returns integer
language sql
stable
set search_path = ''
as $$
  select count(*)::integer
  from generate_series(
    (timezone('Asia/Jakarta', p_from))::date + 1,
    (timezone('Asia/Jakarta', p_to))::date,
    interval '1 day'
  ) as day
  where extract(isodow from day) < 6;
$$;

-- ---------------------------------------------------------------------------
-- Resolusi penyetuju (dipakai pratinjau dan pengiriman)
-- ---------------------------------------------------------------------------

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

-- Unit milik pengguna tertentu, terpisah dari auth.uid() agar pratinjau dapat
-- memakai pengaju yang sedang login tanpa bergantung pada sesi di dalam fungsi.
create or replace function public.my_unit_id_of(p_profile uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select p.unit_id
  from public.profiles p
  where p.id = p_profile and p.is_active;
$$;

create or replace function public.preview_approval_flow(
  p_flow_id uuid,
  p_subject_type text default 'none',
  p_subject_id uuid default null
)
returns table (
  step_order smallint,
  step_name text,
  approver_id uuid,
  approver_name text,
  approver_position text,
  approver_unit_name text
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    fs.step_order,
    fs.name,
    resolved.approver_id,
    resolved.approver_name,
    resolved.approver_position,
    resolved.approver_unit_name
  from public.approval_flow_steps fs
  left join lateral public.resolve_approval_step(
    fs.id,
    auth.uid(),
    p_subject_type,
    p_subject_id
  ) resolved on true
  where fs.flow_id = p_flow_id
  order by fs.step_order;
$$;

-- ---------------------------------------------------------------------------
-- Notifikasi persetujuan
-- ---------------------------------------------------------------------------

alter table public.notifications
  add column approval_request_id uuid
    references public.approval_requests (id) on delete cascade,
  add column approval_step_id uuid
    references public.approval_request_steps (id) on delete set null;

create index notifications_approval_request_idx
  on public.notifications (approval_request_id);
create index notifications_approval_step_idx
  on public.notifications (approval_step_id);

create unique index notifications_approval_reminder_once_key
  on public.notifications (user_id, approval_step_id, type)
  where type = 'approval_reminder' and approval_step_id is not null;

-- Kolom tautan baru ikut dilindungi dari perubahan klien.
create or replace function public.protect_notification_fields()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if auth.uid() is not null
    and (
      new.id is distinct from old.id
      or new.user_id is distinct from old.user_id
      or new.type is distinct from old.type
      or new.task_id is distinct from old.task_id
      or new.comment_id is distinct from old.comment_id
      or new.project_id is distinct from old.project_id
      or new.milestone_id is distinct from old.milestone_id
      or new.approval_request_id is distinct from old.approval_request_id
      or new.approval_step_id is distinct from old.approval_step_id
      or new.actor_id is distinct from old.actor_id
      or new.title is distinct from old.title
      or new.body is distinct from old.body
      or new.created_at is distinct from old.created_at
    ) then
    raise exception 'Notifikasi hanya dapat ditandai dibaca.';
  end if;

  return new;
end;
$$;

create or replace function public.create_approval_notification(
  p_user_id uuid,
  p_type public.notification_type,
  p_request_id uuid,
  p_step_id uuid,
  p_actor_id uuid,
  p_title text,
  p_body text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if p_user_id is null or p_user_id = p_actor_id then
    return null;
  end if;

  if p_request_id is null or not exists (
    select 1
    from public.approval_requests r
    where r.id = p_request_id
      and (
        r.requester_id = p_user_id
        or exists (
          select 1
          from public.approval_request_steps s
          where s.request_id = r.id and s.approver_id = p_user_id
        )
      )
  ) then
    return null;
  end if;

  if not coalesce(
    (
      select np.in_app
      from public.notification_preferences np
      where np.user_id = p_user_id and np.type = p_type
    ),
    true
  ) then
    return null;
  end if;

  insert into public.notifications (
    user_id,
    type,
    approval_request_id,
    approval_step_id,
    actor_id,
    title,
    body
  )
  values (
    p_user_id,
    p_type,
    p_request_id,
    p_step_id,
    p_actor_id,
    p_title,
    left(p_body, 300)
  )
  on conflict do nothing
  returning id into v_id;

  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Hak akses baca dan ubah
-- ---------------------------------------------------------------------------

create or replace function public.can_view_approval_request(p_request uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.approval_requests r
    where r.id = p_request
      and (
        r.requester_id = auth.uid()
        or public.is_admin()
        or (
          public.is_leader()
          and public.can_access_unit(r.unit_id)
        )
        or exists (
          select 1
          from public.approval_request_steps s
          where s.request_id = r.id and s.approver_id = auth.uid()
        )
      )
  );
$$;

create or replace function public.can_edit_approval_request(p_request uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.approval_requests r
    where r.id = p_request
      and r.requester_id = auth.uid()
      and r.status in ('draft', 'revision')
  );
$$;

-- ---------------------------------------------------------------------------
-- Validasi dan pembekuan data pengajuan
-- ---------------------------------------------------------------------------

create or replace function public.approval_request_snapshot()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_flow public.approval_flows;
  v_label text;
begin
  if tg_op = 'INSERT' and auth.uid() is not null then
    new.requester_id := auth.uid();
    new.unit_id := public.my_unit_id();
  end if;

  if tg_op = 'UPDATE'
    and new.subject_type is not distinct from old.subject_type
    and new.subject_id is not distinct from old.subject_id
    and new.flow_id is not distinct from old.flow_id then
    new.title := btrim(new.title);
    return new;
  end if;

  select * into v_flow
  from public.approval_flows f
  where f.id = new.flow_id;

  if not found then
    raise exception 'Alur persetujuan tidak ditemukan.';
  end if;

  if v_flow.subject_type <> 'general'
    and v_flow.subject_type <> new.subject_type then
    raise exception 'Alur ini tidak berlaku untuk jenis subjek tersebut.';
  end if;

  if tg_op = 'INSERT' then
    new.flow_name := v_flow.name;
  end if;

  if new.subject_type = 'none' then
    new.subject_id := null;
    new.subject_label := null;
  elsif new.subject_type = 'task' then
    select t.title into v_label
    from public.tasks t
    where t.id = new.subject_id
      and public.can_view_task(t.id);

    if v_label is null then
      raise exception 'Tugas yang diajukan tidak ditemukan atau tidak dapat Anda akses.';
    end if;

    new.subject_label := v_label;
  elsif new.subject_type = 'project' then
    select pr.name into v_label
    from public.projects pr
    where pr.id = new.subject_id
      and public.can_view_project(pr.id);

    if v_label is null then
      raise exception 'Proyek yang diajukan tidak ditemukan atau tidak dapat Anda akses.';
    end if;

    new.subject_label := v_label;
  elsif new.subject_type = 'document' then
    select d.title into v_label
    from public.documents d
    where d.id = new.subject_id
      and d.deleted_at is null
      and public.can_view_document(d.id);

    if v_label is null then
      raise exception 'Dokumen yang diajukan tidak ditemukan atau tidak dapat Anda akses.';
    end if;

    new.subject_label := v_label;
  else
    raise exception 'Jenis subjek pengajuan tidak valid.';
  end if;

  new.title := btrim(new.title);

  return new;
end;
$$;

create or replace function public.protect_approval_request_fields()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_setting('weact.approval_transition', true) = 'on' then
    return new;
  end if;

  if new.code is distinct from old.code
    or new.flow_id is distinct from old.flow_id
    or new.flow_name is distinct from old.flow_name
    or new.requester_id is distinct from old.requester_id
    or new.unit_id is distinct from old.unit_id
    or new.status is distinct from old.status
    or new.current_step_order is distinct from old.current_step_order
    or new.submitted_at is distinct from old.submitted_at
    or new.completed_at is distinct from old.completed_at then
    raise exception 'Status pengajuan hanya dapat diubah melalui alur persetujuan.';
  end if;

  return new;
end;
$$;

create trigger approval_requests_snapshot
  before insert or update on public.approval_requests
  for each row execute function public.approval_request_snapshot();

create trigger approval_requests_protect
  before update on public.approval_requests
  for each row execute function public.protect_approval_request_fields();

create trigger approval_requests_touch
  before update on public.approval_requests
  for each row execute function public.touch_updated_at();

create trigger approval_flows_touch
  before update on public.approval_flows
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- Transisi status: hanya lewat fungsi security definer
-- ---------------------------------------------------------------------------

create or replace function public.submit_approval(p_request_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_request public.approval_requests;
  v_step public.approval_flow_steps;
  v_resolved record;
  v_first smallint;
  v_step_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Anda harus masuk untuk mengirim pengajuan.';
  end if;

  select * into v_request
  from public.approval_requests r
  where r.id = p_request_id
  for update;

  if not found then
    raise exception 'Pengajuan tidak ditemukan atau Anda tidak memiliki akses.';
  end if;

  if v_request.requester_id <> auth.uid() then
    raise exception 'Hanya pengaju yang dapat mengirim pengajuan ini.';
  end if;

  if v_request.status not in ('draft', 'revision') then
    raise exception 'Pengajuan ini tidak dapat dikirim ulang.';
  end if;

  perform set_config('weact.approval_transition', 'on', true);

  delete from public.approval_request_steps s
  where s.request_id = v_request.id;

  for v_step in
    select fs.*
    from public.approval_flow_steps fs
    where fs.flow_id = v_request.flow_id
    order by fs.step_order
  loop
    select * into v_resolved
    from public.resolve_approval_step(
      v_step.id,
      v_request.requester_id,
      v_request.subject_type,
      v_request.subject_id
    );

    if v_resolved.approver_id is null then
      raise exception 'Tahap ''%'' tidak memiliki penyetuju. Hubungi admin.', v_step.name;
    end if;

    if v_resolved.approver_id = v_request.requester_id then
      insert into public.approval_request_steps (
        request_id,
        step_order,
        name,
        approver_type,
        approver_id,
        approver_unit_id,
        approver_unit_name,
        approver_position,
        status,
        activated_at,
        decided_at,
        note
      )
      values (
        v_request.id,
        v_step.step_order,
        v_step.name,
        v_step.approver_type,
        v_resolved.approver_id,
        v_resolved.approver_unit_id,
        v_resolved.approver_unit_name,
        v_resolved.approver_position,
        'skipped',
        now(),
        now(),
        'Dilewati: pengaju adalah penyetuju'
      )
      returning id into v_step_id;

      insert into public.approval_actions (
        request_id, step_id, step_order, actor_id, action, note
      )
      values (
        v_request.id,
        v_step_id,
        v_step.step_order,
        v_request.requester_id,
        'skipped',
        'Dilewati: pengaju adalah penyetuju'
      );
    else
      insert into public.approval_request_steps (
        request_id,
        step_order,
        name,
        approver_type,
        approver_id,
        approver_unit_id,
        approver_unit_name,
        approver_position,
        status
      )
      values (
        v_request.id,
        v_step.step_order,
        v_step.name,
        v_step.approver_type,
        v_resolved.approver_id,
        v_resolved.approver_unit_id,
        v_resolved.approver_unit_name,
        v_resolved.approver_position,
        'waiting'
      );
    end if;
  end loop;

  if not exists (
    select 1
    from public.approval_request_steps s
    where s.request_id = v_request.id and s.status = 'waiting'
  ) then
    update public.approval_requests
    set
      status = 'approved',
      current_step_order = null,
      submitted_at = coalesce(submitted_at, now()),
      completed_at = now()
    where id = v_request.id;

    insert into public.approval_actions (
      request_id, step_id, step_order, actor_id, action, note
    )
    values (
      v_request.id,
      null,
      null,
      v_request.requester_id,
      'submitted',
      null
    );

    insert into public.approval_actions (
      request_id, step_id, step_order, actor_id, action, note
    )
    values (
      v_request.id,
      null,
      null,
      null,
      'approved',
      'Semua tahap dilewati karena pengaju adalah penyetuju.'
    );

    return;
  end if;

  select min(s.step_order) into v_first
  from public.approval_request_steps s
  where s.request_id = v_request.id and s.status = 'waiting';

  update public.approval_request_steps
  set status = 'pending', activated_at = now()
  where request_id = v_request.id and step_order = v_first;

  update public.approval_requests
  set
    status = 'pending',
    current_step_order = v_first,
    submitted_at = coalesce(submitted_at, now()),
    completed_at = null
  where id = v_request.id;

  insert into public.approval_actions (
    request_id, step_id, step_order, actor_id, action, note
  )
  select
    v_request.id,
    s.id,
    s.step_order,
    v_request.requester_id,
    'submitted',
    null
  from public.approval_request_steps s
  where s.request_id = v_request.id and s.step_order = v_first;

  perform public.create_approval_notification(
    (
      select s.approver_id
      from public.approval_request_steps s
      where s.request_id = v_request.id and s.step_order = v_first
    ),
    'approval_requested',
    v_request.id,
    (
      select s.id
      from public.approval_request_steps s
      where s.request_id = v_request.id and s.step_order = v_first
    ),
    v_request.requester_id,
    'Persetujuan diperlukan',
    'Pengajuan ' || v_request.code || ' memerlukan persetujuan Anda.'
  );
end;
$$;

create or replace function public.approve_step(
  p_request_id uuid,
  p_step_order smallint,
  p_note text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_request public.approval_requests;
  v_step public.approval_request_steps;
  v_next smallint;
  v_next_approver uuid;
  v_next_step_id uuid;
  v_clean_note text := nullif(btrim(coalesce(p_note, '')), '');
begin
  if auth.uid() is null then
    raise exception 'Anda harus masuk untuk menyetujui pengajuan.';
  end if;

  select * into v_request
  from public.approval_requests r
  where r.id = p_request_id
  for update;

  if not found then
    raise exception 'Pengajuan tidak ditemukan atau Anda tidak memiliki akses.';
  end if;

  if v_request.status <> 'pending' then
    raise exception 'Pengajuan ini tidak sedang menunggu persetujuan.';
  end if;

  select * into v_step
  from public.approval_request_steps s
  where s.request_id = v_request.id
    and s.step_order = p_step_order
    and s.status = 'pending'
  for update;

  if not found then
    raise exception 'Tahap ini tidak sedang menunggu persetujuan.';
  end if;

  if v_step.approver_id <> auth.uid() then
    raise exception 'Anda bukan penyetuju tahap ini.';
  end if;

  perform set_config('weact.approval_transition', 'on', true);

  update public.approval_request_steps
  set status = 'approved', decided_at = now(), note = v_clean_note
  where id = v_step.id;

  insert into public.approval_actions (
    request_id, step_id, step_order, actor_id, action, note
  )
  values (
    v_request.id, v_step.id, v_step.step_order, auth.uid(), 'approved', v_clean_note
  );

  select min(s.step_order) into v_next
  from public.approval_request_steps s
  where s.request_id = v_request.id and s.status = 'waiting';

  if v_next is null then
    update public.approval_requests
    set status = 'approved', current_step_order = null, completed_at = now()
    where id = v_request.id;

    perform public.create_approval_notification(
      v_request.requester_id,
      'approval_completed',
      v_request.id,
      v_step.id,
      auth.uid(),
      'Pengajuan disetujui',
      'Pengajuan ' || v_request.code || ' telah disetujui sepenuhnya.'
    );

    return;
  end if;

  update public.approval_request_steps
  set status = 'pending', activated_at = now()
  where request_id = v_request.id and step_order = v_next;

  update public.approval_requests
  set current_step_order = v_next
  where id = v_request.id;

  select s.approver_id, s.id
  into v_next_approver, v_next_step_id
  from public.approval_request_steps s
  where s.request_id = v_request.id and s.step_order = v_next;

  perform public.create_approval_notification(
    v_next_approver,
    'approval_requested',
    v_request.id,
    v_next_step_id,
    auth.uid(),
    'Persetujuan diperlukan',
    'Pengajuan ' || v_request.code || ' memerlukan persetujuan Anda.'
  );

  perform public.create_approval_notification(
    v_request.requester_id,
    'approval_decided',
    v_request.id,
    v_step.id,
    auth.uid(),
    'Tahap persetujuan disetujui',
    'Tahap ''' || v_step.name || ''' disetujui. Pengajuan menunggu tahap berikutnya.'
  );
end;
$$;

create or replace function public.reject_step(
  p_request_id uuid,
  p_step_order smallint,
  p_note text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_request public.approval_requests;
  v_step public.approval_request_steps;
  v_clean_note text := btrim(coalesce(p_note, ''));
begin
  if auth.uid() is null then
    raise exception 'Anda harus masuk untuk menolak pengajuan.';
  end if;

  if char_length(v_clean_note) < 10 then
    raise exception 'Catatan penolakan minimal 10 karakter.';
  end if;

  select * into v_request
  from public.approval_requests r
  where r.id = p_request_id
  for update;

  if not found then
    raise exception 'Pengajuan tidak ditemukan atau Anda tidak memiliki akses.';
  end if;

  if v_request.status <> 'pending' then
    raise exception 'Pengajuan ini tidak sedang menunggu persetujuan.';
  end if;

  select * into v_step
  from public.approval_request_steps s
  where s.request_id = v_request.id
    and s.step_order = p_step_order
    and s.status = 'pending'
  for update;

  if not found then
    raise exception 'Tahap ini tidak sedang menunggu persetujuan.';
  end if;

  if v_step.approver_id <> auth.uid() then
    raise exception 'Anda bukan penyetuju tahap ini.';
  end if;

  perform set_config('weact.approval_transition', 'on', true);

  update public.approval_request_steps
  set status = 'rejected', decided_at = now(), note = v_clean_note
  where id = v_step.id;

  update public.approval_request_steps
  set status = 'cancelled'
  where request_id = v_request.id
    and status in ('waiting', 'pending')
    and id <> v_step.id;

  update public.approval_requests
  set status = 'rejected', current_step_order = null, completed_at = now()
  where id = v_request.id;

  insert into public.approval_actions (
    request_id, step_id, step_order, actor_id, action, note
  )
  values (
    v_request.id, v_step.id, v_step.step_order, auth.uid(), 'rejected', v_clean_note
  );

  perform public.create_approval_notification(
    v_request.requester_id,
    'approval_decided',
    v_request.id,
    v_step.id,
    auth.uid(),
    'Pengajuan ditolak',
    'Pengajuan ' || v_request.code || ' ditolak pada tahap ''' || v_step.name || '''.'
  );
end;
$$;

create or replace function public.return_step(
  p_request_id uuid,
  p_step_order smallint,
  p_note text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_request public.approval_requests;
  v_step public.approval_request_steps;
  v_clean_note text := btrim(coalesce(p_note, ''));
begin
  if auth.uid() is null then
    raise exception 'Anda harus masuk untuk mengembalikan pengajuan.';
  end if;

  if char_length(v_clean_note) < 1 then
    raise exception 'Catatan pengembalian wajib diisi.';
  end if;

  select * into v_request
  from public.approval_requests r
  where r.id = p_request_id
  for update;

  if not found then
    raise exception 'Pengajuan tidak ditemukan atau Anda tidak memiliki akses.';
  end if;

  if v_request.status <> 'pending' then
    raise exception 'Pengajuan ini tidak sedang menunggu persetujuan.';
  end if;

  select * into v_step
  from public.approval_request_steps s
  where s.request_id = v_request.id
    and s.step_order = p_step_order
    and s.status = 'pending'
  for update;

  if not found then
    raise exception 'Tahap ini tidak sedang menunggu persetujuan.';
  end if;

  if v_step.approver_id <> auth.uid() then
    raise exception 'Anda bukan penyetuju tahap ini.';
  end if;

  perform set_config('weact.approval_transition', 'on', true);

  update public.approval_request_steps
  set status = 'revision', decided_at = now(), note = v_clean_note
  where id = v_step.id;

  update public.approval_request_steps
  set status = 'cancelled'
  where request_id = v_request.id
    and status in ('waiting', 'pending')
    and id <> v_step.id;

  update public.approval_requests
  set status = 'revision', current_step_order = null
  where id = v_request.id;

  insert into public.approval_actions (
    request_id, step_id, step_order, actor_id, action, note
  )
  values (
    v_request.id, v_step.id, v_step.step_order, auth.uid(), 'returned', v_clean_note
  );

  perform public.create_approval_notification(
    v_request.requester_id,
    'approval_decided',
    v_request.id,
    v_step.id,
    auth.uid(),
    'Pengajuan perlu revisi',
    'Pengajuan ' || v_request.code || ' dikembalikan pada tahap ''' || v_step.name || '''.'
  );
end;
$$;

create or replace function public.cancel_request(
  p_request_id uuid,
  p_note text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_request public.approval_requests;
  v_clean_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_current_approver uuid;
begin
  if auth.uid() is null then
    raise exception 'Anda harus masuk untuk membatalkan pengajuan.';
  end if;

  select * into v_request
  from public.approval_requests r
  where r.id = p_request_id
  for update;

  if not found then
    raise exception 'Pengajuan tidak ditemukan atau Anda tidak memiliki akses.';
  end if;

  if v_request.requester_id <> auth.uid() and not public.is_admin() then
    raise exception 'Hanya pengaju atau admin yang dapat membatalkan pengajuan.';
  end if;

  if v_request.status not in ('draft', 'pending', 'revision') then
    raise exception 'Pengajuan ini tidak dapat dibatalkan.';
  end if;

  select s.approver_id into v_current_approver
  from public.approval_request_steps s
  where s.request_id = v_request.id
    and s.step_order = v_request.current_step_order
    and s.status = 'pending';

  perform set_config('weact.approval_transition', 'on', true);

  update public.approval_request_steps
  set status = 'cancelled'
  where request_id = v_request.id and status in ('waiting', 'pending');

  update public.approval_requests
  set status = 'cancelled', current_step_order = null, completed_at = now()
  where id = v_request.id;

  insert into public.approval_actions (
    request_id, step_id, step_order, actor_id, action, note
  )
  values (
    v_request.id, null, null, auth.uid(), 'cancelled', v_clean_note
  );

  if v_current_approver is not null then
    perform public.create_approval_notification(
      v_current_approver,
      'approval_decided',
      v_request.id,
      null,
      auth.uid(),
      'Pengajuan dibatalkan',
      'Pengajuan ' || v_request.code || ' dibatalkan oleh pengaju.'
    );
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Pengingat satu kali per tahap setelah dua hari kerja
-- ---------------------------------------------------------------------------

create or replace function public.generate_approval_reminders()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.notifications (
    user_id,
    type,
    approval_request_id,
    approval_step_id,
    actor_id,
    title,
    body
  )
  select
    s.approver_id,
    'approval_reminder',
    r.id,
    s.id,
    null,
    'Pengingat persetujuan',
    'Pengajuan ' || r.code || ' telah menunggu lebih dari 2 hari kerja.'
  from public.approval_request_steps s
  join public.approval_requests r on r.id = s.request_id
  where r.status = 'pending'
    and s.status = 'pending'
    and s.activated_at is not null
    and public.approval_working_days_between(s.activated_at, now()) >= 2
    and coalesce(
      (
        select np.in_app
        from public.notification_preferences np
        where np.user_id = s.approver_id
          and np.type = 'approval_reminder'
      ),
      true
    )
  on conflict do nothing;
end;
$$;

do $$
begin
  if exists (
    select 1 from cron.job where jobname = 'weact-approval-reminders'
  ) then
    perform cron.unschedule('weact-approval-reminders');
  end if;

  perform cron.schedule(
    'weact-approval-reminders',
    '15 * * * *',
    'select public.generate_approval_reminders();'
  );
end $$;

-- ---------------------------------------------------------------------------
-- Pengelolaan alur oleh admin
-- ---------------------------------------------------------------------------

create or replace function public.save_approval_flow(
  p_flow_id uuid,
  p_name text,
  p_description text,
  p_subject_type text,
  p_steps jsonb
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
  v_step jsonb;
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
        name, description, subject_type, is_active, created_by
      )
      values (
        btrim(p_name),
        nullif(btrim(coalesce(p_description, '')), ''),
        p_subject_type,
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
        subject_type = p_subject_type
      where id = v_flow;

      delete from public.approval_flow_steps s where s.flow_id = v_flow;
    end if;
  else
    insert into public.approval_flows (
      name, description, subject_type, is_active, created_by
    )
    values (
      btrim(p_name),
      nullif(btrim(coalesce(p_description, '')), ''),
      p_subject_type,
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

create or replace function public.delete_approval_flow(p_flow_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Hanya admin yang dapat menghapus alur persetujuan.';
  end if;

  if exists (
    select 1 from public.approval_requests r where r.flow_id = p_flow_id
  ) then
    raise exception 'Alur yang sudah dipakai tidak dapat dihapus. Nonaktifkan atau buat alur baru.';
  end if;

  delete from public.approval_flows f where f.id = p_flow_id;
end;
$$;

create or replace function public.set_approval_flow_active(
  p_flow_id uuid,
  p_active boolean
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Hanya admin yang dapat mengubah status alur.';
  end if;

  update public.approval_flows
  set is_active = p_active
  where id = p_flow_id;
end;
$$;

create or replace function public.seed_default_approval_flows()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_flow uuid;
  v_created integer := 0;
begin
  if not public.is_admin() then
    raise exception 'Hanya admin yang dapat memuat alur bawaan.';
  end if;

  if exists (select 1 from public.approval_flows) then
    return 0;
  end if;

  insert into public.approval_flows (
    name, description, subject_type, is_active, created_by
  )
  values (
    'Persetujuan Umum',
    'Alur bawaan untuk pengajuan umum.',
    'general',
    true,
    auth.uid()
  )
  returning id into v_flow;

  insert into public.approval_flow_steps (
    flow_id, step_order, name, approver_type
  )
  values (v_flow, 1, 'Persetujuan Atasan Langsung', 'direct_manager');

  v_created := v_created + 1;

  insert into public.approval_flows (
    name, description, subject_type, is_active, created_by
  )
  values (
    'Persetujuan Hasil Tugas',
    'Alur bawaan untuk hasil tugas dan proyek.',
    'task',
    true,
    auth.uid()
  )
  returning id into v_flow;

  insert into public.approval_flow_steps (
    flow_id, step_order, name, approver_type
  )
  values (v_flow, 1, 'Persetujuan Atasan Langsung', 'direct_manager');

  return v_created + 1;
end;
$$;

-- Alur bawaan untuk instalasi baru.
do $$
declare
  v_flow uuid;
begin
  if exists (select 1 from public.approval_flows) then
    return;
  end if;

  insert into public.approval_flows (
    name, description, subject_type, is_active
  )
  values (
    'Persetujuan Umum',
    'Alur bawaan untuk pengajuan umum.',
    'general',
    true
  )
  returning id into v_flow;

  insert into public.approval_flow_steps (
    flow_id, step_order, name, approver_type
  )
  values (v_flow, 1, 'Persetujuan Atasan Langsung', 'direct_manager');

  insert into public.approval_flows (
    name, description, subject_type, is_active
  )
  values (
    'Persetujuan Hasil Tugas',
    'Alur bawaan untuk hasil tugas dan proyek.',
    'task',
    true
  )
  returning id into v_flow;

  insert into public.approval_flow_steps (
    flow_id, step_order, name, approver_type
  )
  values (v_flow, 1, 'Persetujuan Atasan Langsung', 'direct_manager');
end $$;

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------

alter table public.approval_flows enable row level security;
alter table public.approval_flow_steps enable row level security;
alter table public.approval_requests enable row level security;
alter table public.approval_request_steps enable row level security;
alter table public.approval_actions enable row level security;
alter table public.approval_attachments enable row level security;

create policy "approval_flows_select_authenticated"
  on public.approval_flows for select
  to authenticated
  using (true);

create policy "approval_flow_steps_select_authenticated"
  on public.approval_flow_steps for select
  to authenticated
  using (true);

create policy "approval_requests_select_visible"
  on public.approval_requests for select
  to authenticated
  using (public.can_view_approval_request(id));

create policy "approval_requests_insert_own_draft"
  on public.approval_requests for insert
  to authenticated
  with check (
    requester_id = auth.uid()
    and unit_id = public.my_unit_id()
    and status = 'draft'
    and current_step_order is null
    and submitted_at is null
    and completed_at is null
  );

create policy "approval_requests_update_own_draft"
  on public.approval_requests for update
  to authenticated
  using (
    requester_id = auth.uid()
    and status in ('draft', 'revision')
  )
  with check (
    requester_id = auth.uid()
    and status in ('draft', 'revision')
  );

create policy "approval_request_steps_select_visible"
  on public.approval_request_steps for select
  to authenticated
  using (public.can_view_approval_request(request_id));

create policy "approval_actions_select_visible"
  on public.approval_actions for select
  to authenticated
  using (public.can_view_approval_request(request_id));

create policy "approval_attachments_select_visible"
  on public.approval_attachments for select
  to authenticated
  using (public.can_view_approval_request(request_id));

create policy "approval_attachments_insert_own_draft"
  on public.approval_attachments for insert
  to authenticated
  with check (
    uploaded_by = auth.uid()
    and public.can_edit_approval_request(request_id)
  );

create policy "approval_attachments_delete_own_draft"
  on public.approval_attachments for delete
  to authenticated
  using (public.can_edit_approval_request(request_id));

-- ---------------------------------------------------------------------------
-- Hak akses tabel: aksi hanya dapat dibaca; transisi lewat fungsi
-- ---------------------------------------------------------------------------

revoke all on public.approval_flows from anon, authenticated;
revoke all on public.approval_flow_steps from anon, authenticated;
revoke all on public.approval_requests from anon, authenticated;
revoke all on public.approval_request_steps from anon, authenticated;
revoke all on public.approval_actions from anon, authenticated;
revoke all on public.approval_attachments from anon, authenticated;

grant select on public.approval_flows to authenticated;
grant select on public.approval_flow_steps to authenticated;
grant select, insert, update on public.approval_requests to authenticated;
grant select on public.approval_request_steps to authenticated;
grant select on public.approval_actions to authenticated;
grant select, insert, delete on public.approval_attachments to authenticated;
grant usage, select on sequence public.approval_request_code_seq to authenticated;

-- ---------------------------------------------------------------------------
-- Penyimpanan lampiran: bucket privat, path <request_id>/<berkas>
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'approvals',
  'approvals',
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
    'text/plain',
    'text/csv',
    'image/png',
    'image/jpeg'
  ]
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create or replace function public.approval_object_request_id(p_name text)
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

  if array_length(v_parts, 1) is null or array_length(v_parts, 1) < 1 then
    return null;
  end if;

  if v_parts[1] !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return null;
  end if;

  return v_parts[1]::uuid;
end;
$$;

create or replace function public.can_view_approval_object(p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.can_view_approval_request(
    public.approval_object_request_id(p_name)
  );
$$;

create or replace function public.can_upload_approval_object(p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.approval_requests r
    where r.id = public.approval_object_request_id(p_name)
      and r.requester_id = auth.uid()
      and r.status in ('draft', 'revision')
  );
$$;

create policy "approvals_storage_select_visible"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'approvals'
    and public.can_view_approval_object(name)
  );

create policy "approvals_storage_insert_requester"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'approvals'
    and public.can_upload_approval_object(name)
  );

create policy "approvals_storage_delete_requester"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'approvals'
    and public.can_upload_approval_object(name)
  );

-- ---------------------------------------------------------------------------
-- Hak eksekusi fungsi
-- ---------------------------------------------------------------------------

revoke all on function public.next_approval_code() from public, anon;
revoke all on function public.approval_role_rank(public.app_role) from public, anon;
revoke all on function public.approval_role_label(public.app_role) from public, anon;
revoke all on function public.approval_direct_manager(uuid) from public, anon;
revoke all on function public.approval_parent_unit_manager(uuid) from public, anon;
revoke all on function public.approval_project_lead(text, uuid) from public, anon;
revoke all on function public.approval_working_days_between(timestamptz, timestamptz) from public, anon;
revoke all on function public.my_unit_id_of(uuid) from public, anon;
revoke all on function public.resolve_approval_step(uuid, uuid, text, uuid) from public, anon;
revoke all on function public.preview_approval_flow(uuid, text, uuid) from public, anon;
revoke all on function public.can_view_approval_request(uuid) from public, anon;
revoke all on function public.can_edit_approval_request(uuid) from public, anon;
revoke all on function public.submit_approval(uuid) from public, anon;
revoke all on function public.approve_step(uuid, smallint, text) from public, anon;
revoke all on function public.reject_step(uuid, smallint, text) from public, anon;
revoke all on function public.return_step(uuid, smallint, text) from public, anon;
revoke all on function public.cancel_request(uuid, text) from public, anon;
revoke all on function public.generate_approval_reminders() from public, anon;
revoke all on function public.save_approval_flow(uuid, text, text, text, jsonb) from public, anon;
revoke all on function public.delete_approval_flow(uuid) from public, anon;
revoke all on function public.set_approval_flow_active(uuid, boolean) from public, anon;
revoke all on function public.seed_default_approval_flows() from public, anon;
revoke all on function public.create_approval_notification(uuid, public.notification_type, uuid, uuid, uuid, text, text) from public, anon;
revoke all on function public.approval_object_request_id(text) from public, anon;
revoke all on function public.can_view_approval_object(text) from public, anon;
revoke all on function public.can_upload_approval_object(text) from public, anon;

grant execute on function public.approval_role_rank(public.app_role) to authenticated;
grant execute on function public.approval_role_label(public.app_role) to authenticated;
grant execute on function public.approval_working_days_between(timestamptz, timestamptz) to authenticated;
grant execute on function public.resolve_approval_step(uuid, uuid, text, uuid) to authenticated;
grant execute on function public.preview_approval_flow(uuid, text, uuid) to authenticated;
grant execute on function public.can_view_approval_request(uuid) to authenticated;
grant execute on function public.can_edit_approval_request(uuid) to authenticated;
grant execute on function public.submit_approval(uuid) to authenticated;
grant execute on function public.approve_step(uuid, smallint, text) to authenticated;
grant execute on function public.reject_step(uuid, smallint, text) to authenticated;
grant execute on function public.return_step(uuid, smallint, text) to authenticated;
grant execute on function public.cancel_request(uuid, text) to authenticated;
grant execute on function public.save_approval_flow(uuid, text, text, text, jsonb) to authenticated;
grant execute on function public.delete_approval_flow(uuid) to authenticated;
grant execute on function public.set_approval_flow_active(uuid, boolean) to authenticated;
grant execute on function public.seed_default_approval_flows() to authenticated;
grant execute on function public.approval_object_request_id(text) to authenticated;
grant execute on function public.can_view_approval_object(text) to authenticated;
grant execute on function public.can_upload_approval_object(text) to authenticated;
