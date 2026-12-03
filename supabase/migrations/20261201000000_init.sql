-- WeAct Phase 1: organisasi, pengguna, tugas, dan riwayat status.
-- Dieksekusi pada project Supabase WeAct.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Tipe
-- ---------------------------------------------------------------------------

create type public.app_role as enum (
  'kepala_kantor',
  'wakil_kepala',
  'kepala_bagian',
  'kepala_subbagian',
  'ketua_tim',
  'staf'
);

create type public.task_status as enum (
  'todo',
  'in_progress',
  'on_hold',
  'completed'
);

create type public.task_priority as enum (
  'low',
  'medium',
  'high',
  'urgent'
);

-- ---------------------------------------------------------------------------
-- Tabel
-- ---------------------------------------------------------------------------

create table public.units (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) > 0),
  short_name text,
  parent_id uuid references public.units (id) on delete restrict,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint units_no_self_parent check (id <> parent_id)
);

create unique index units_parent_name_key
  on public.units (parent_id, lower(name)) nulls not distinct;

create table public.positions (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(btrim(title)) > 0),
  unit_id uuid references public.units (id) on delete set null,
  parent_id uuid references public.positions (id) on delete set null,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint positions_no_self_parent check (id <> parent_id)
);

create index positions_parent_idx on public.positions (parent_id);
create index positions_unit_idx on public.positions (unit_id);

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null check (length(btrim(full_name)) > 0),
  email text not null,
  role public.app_role not null default 'staf',
  unit_id uuid references public.units (id) on delete set null,
  position_id uuid references public.positions (id) on delete set null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index profiles_email_key on public.profiles (lower(email));
create index profiles_unit_idx on public.profiles (unit_id);
create index profiles_role_idx on public.profiles (role);

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(btrim(title)) > 0),
  description text,
  unit_id uuid not null references public.units (id) on delete restrict,
  creator_id uuid not null references public.profiles (id) on delete restrict,
  assignee_id uuid references public.profiles (id) on delete set null,
  status public.task_status not null default 'todo',
  priority public.task_priority not null default 'medium',
  progress smallint check (progress between 0 and 100),
  start_date date not null default current_date,
  due_date date not null default current_date,
  completed_at timestamptz,
  parent_task_id uuid references public.tasks (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint tasks_dates_check check (due_date >= start_date)
);

create index tasks_unit_idx on public.tasks (unit_id);
create index tasks_assignee_idx on public.tasks (assignee_id);
create index tasks_creator_idx on public.tasks (creator_id);
create index tasks_status_idx on public.tasks (status);
create index tasks_dates_idx on public.tasks (start_date, due_date);
create index tasks_parent_idx on public.tasks (parent_task_id);

create table public.task_collaborators (
  task_id uuid not null references public.tasks (id) on delete cascade,
  profile_id uuid not null references public.profiles (id) on delete cascade,
  added_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (task_id, profile_id)
);

create index task_collaborators_profile_idx
  on public.task_collaborators (profile_id);

create table public.task_status_history (
  id bigint generated always as identity primary key,
  task_id uuid not null references public.tasks (id) on delete cascade,
  changed_by uuid references public.profiles (id) on delete set null,
  from_status public.task_status,
  to_status public.task_status not null,
  note text,
  created_at timestamptz not null default now()
);

create index task_status_history_task_idx
  on public.task_status_history (task_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Fungsi bantu (security definer agar kebijakan tidak rekursif)
-- ---------------------------------------------------------------------------

create or replace function public.my_role()
returns public.app_role
language sql
stable
security definer
set search_path = ''
as $$
  select p.role
  from public.profiles p
  where p.id = auth.uid() and p.is_active;
$$;

create or replace function public.my_unit_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select p.unit_id
  from public.profiles p
  where p.id = auth.uid() and p.is_active;
$$;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(public.my_role() = 'kepala_kantor', false);
$$;

create or replace function public.sees_all()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    public.my_role() in ('kepala_kantor', 'wakil_kepala'),
    false
  );
$$;

create or replace function public.can_manage_org()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    public.my_role() in ('kepala_kantor', 'wakil_kepala'),
    false
  );
$$;

create or replace function public.is_leader()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    public.my_role() in (
      'kepala_kantor',
      'wakil_kepala',
      'kepala_bagian',
      'kepala_subbagian',
      'ketua_tim'
    ),
    false
  );
$$;

create or replace function public.can_create_tasks()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_leader();
$$;

create or replace function public.unit_chain(target uuid)
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  with recursive chain as (
    select u.id, u.parent_id
    from public.units u
    where u.id = target
    union all
    select parent.id, parent.parent_id
    from public.units parent
    join chain child on parent.id = child.parent_id
  )
  select id from chain;
$$;

create or replace function public.can_access_unit(target uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    public.sees_all()
    or (
      target is not null
      and exists (
        select 1
        from public.unit_chain(target) as chain (id)
        where chain.id = public.my_unit_id()
      )
    );
$$;

create or replace function public.can_assign_to(target_profile uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    public.sees_all()
    or exists (
      select 1
      from public.profiles p
      where p.id = target_profile
        and p.is_active
        and public.can_access_unit(p.unit_id)
    );
$$;

create or replace function public.can_view_task(target_task uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.tasks t
    where t.id = target_task
      and (
        public.sees_all()
        or t.creator_id = auth.uid()
        or t.assignee_id = auth.uid()
        or public.can_access_unit(t.unit_id)
        or exists (
          select 1
          from public.task_collaborators tc
          where tc.task_id = t.id and tc.profile_id = auth.uid()
        )
      )
  );
$$;

create or replace function public.can_edit_task(target_task uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.tasks t
    where t.id = target_task
      and (
        public.sees_all()
        or t.creator_id = auth.uid()
        or t.assignee_id = auth.uid()
        or (public.is_leader() and public.can_access_unit(t.unit_id))
        or exists (
          select 1
          from public.task_collaborators tc
          where tc.task_id = t.id and tc.profile_id = auth.uid()
        )
      )
  );
$$;

-- ---------------------------------------------------------------------------
-- Trigger: updated_at
-- ---------------------------------------------------------------------------

create or replace function public.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger units_touch_updated_at
  before update on public.units
  for each row execute function public.touch_updated_at();

create trigger positions_touch_updated_at
  before update on public.positions
  for each row execute function public.touch_updated_at();

create trigger profiles_touch_updated_at
  before update on public.profiles
  for each row execute function public.touch_updated_at();

create trigger tasks_touch_updated_at
  before update on public.tasks
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- Trigger: cegah siklus pada pohon unit dan jabatan
-- ---------------------------------------------------------------------------

create or replace function public.check_unit_cycle()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.parent_id is null then
    return new;
  end if;

  if new.parent_id = new.id then
    raise exception 'Unit tidak boleh menjadi induk dirinya sendiri.';
  end if;

  if exists (
    with recursive ancestors as (
      select u.id, u.parent_id
      from public.units u
      where u.id = new.parent_id
      union all
      select parent.id, parent.parent_id
      from public.units parent
      join ancestors child on parent.id = child.parent_id
    )
    select 1 from ancestors where id = new.id
  ) then
    raise exception 'Induk unit tidak boleh berasal dari turunan unit ini.';
  end if;

  return new;
end;
$$;

create trigger units_check_cycle
  before insert or update of parent_id on public.units
  for each row execute function public.check_unit_cycle();

create or replace function public.check_position_cycle()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.parent_id is null then
    return new;
  end if;

  if new.parent_id = new.id then
    raise exception 'Jabatan tidak boleh menjadi atasan dirinya sendiri.';
  end if;

  if exists (
    with recursive ancestors as (
      select p.id, p.parent_id
      from public.positions p
      where p.id = new.parent_id
      union all
      select parent.id, parent.parent_id
      from public.positions parent
      join ancestors child on parent.id = child.parent_id
    )
    select 1 from ancestors where id = new.id
  ) then
    raise exception 'Atasan jabatan tidak boleh berasal dari bawahan jabatan ini.';
  end if;

  return new;
end;
$$;

create trigger positions_check_cycle
  before insert or update of parent_id on public.positions
  for each row execute function public.check_position_cycle();

-- ---------------------------------------------------------------------------
-- Trigger: profil otomatis untuk pengguna auth baru
-- ---------------------------------------------------------------------------

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_full_name text;
  v_role public.app_role := 'staf';
  v_unit_id uuid;
  v_position_id uuid;
begin
  v_full_name := nullif(btrim(coalesce(new.raw_user_meta_data ->> 'full_name', '')), '');

  if new.raw_user_meta_data ? 'role' then
    begin
      v_role := (new.raw_user_meta_data ->> 'role')::public.app_role;
    exception
      when invalid_text_representation then
        v_role := 'staf';
    end;
  end if;

  begin
    v_unit_id := nullif(new.raw_user_meta_data ->> 'unit_id', '')::uuid;
  exception
    when invalid_text_representation then
      v_unit_id := null;
  end;

  begin
    v_position_id := nullif(new.raw_user_meta_data ->> 'position_id', '')::uuid;
  exception
    when invalid_text_representation then
      v_position_id := null;
  end;

  insert into public.profiles (id, full_name, email, role, unit_id, position_id)
  values (
    new.id,
    coalesce(v_full_name, split_part(new.email, '@', 1)),
    new.email,
    v_role,
    v_unit_id,
    v_position_id
  )
  on conflict (id) do update set email = excluded.email;

  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- Trigger: lindungi kolom sensitif profil dari perubahan sendiri
-- ---------------------------------------------------------------------------

create or replace function public.protect_profile_fields()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() = old.id and not public.is_admin() then
    if new.role is distinct from old.role
      or new.unit_id is distinct from old.unit_id
      or new.position_id is distinct from old.position_id
      or new.email is distinct from old.email
      or new.is_active is distinct from old.is_active then
      raise exception 'Hanya administrator yang dapat mengubah peran, unit, jabatan, email, atau status akun.';
    end if;
  end if;

  return new;
end;
$$;

create trigger profiles_protect_fields
  before update on public.profiles
  for each row execute function public.protect_profile_fields();

create or replace function public.protect_last_admin()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.role = 'kepala_kantor' and old.is_active then
    if (tg_op = 'DELETE')
      or new.role <> 'kepala_kantor'
      or new.is_active = false then
      if not exists (
        select 1
        from public.profiles p
        where p.id <> old.id
          and p.role = 'kepala_kantor'
          and p.is_active
      ) then
        raise exception 'Minimal satu Kepala Kantor aktif harus tetap ada.';
      end if;
    end if;
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;

  return new;
end;
$$;

create trigger profiles_protect_last_admin
  before update or delete on public.profiles
  for each row execute function public.protect_last_admin();

-- ---------------------------------------------------------------------------
-- Trigger: batasi perubahan tugas oleh pelaksana
-- ---------------------------------------------------------------------------

create or replace function public.protect_task_fields()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    return new;
  end if;

  if public.sees_all()
    or old.creator_id = auth.uid()
    or (public.is_leader() and public.can_access_unit(old.unit_id)) then
    return new;
  end if;

  if new.title is distinct from old.title
    or new.description is distinct from old.description
    or new.unit_id is distinct from old.unit_id
    or new.assignee_id is distinct from old.assignee_id
    or new.creator_id is distinct from old.creator_id
    or new.priority is distinct from old.priority
    or new.start_date is distinct from old.start_date
    or new.due_date is distinct from old.due_date
    or new.parent_task_id is distinct from old.parent_task_id then
    raise exception 'Pelaksana hanya dapat mengubah status dan progres tugas.';
  end if;

  return new;
end;
$$;

create trigger tasks_protect_fields
  before update on public.tasks
  for each row execute function public.protect_task_fields();

-- ---------------------------------------------------------------------------
-- Trigger: riwayat status dan waktu selesai
-- ---------------------------------------------------------------------------

create or replace function public.log_task_status()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    insert into public.task_status_history (task_id, changed_by, from_status, to_status)
    values (new.id, new.creator_id, null, new.status);
    return new;
  end if;

  if new.status is distinct from old.status then
    insert into public.task_status_history (task_id, changed_by, from_status, to_status)
    values (new.id, coalesce(auth.uid(), new.creator_id), old.status, new.status);

    if new.status = 'completed' then
      new.completed_at := now();
      new.progress := 100;
    else
      new.completed_at := null;
    end if;
  end if;

  return new;
end;
$$;

create trigger tasks_log_status
  before insert or update of status on public.tasks
  for each row execute function public.log_task_status();

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------

alter table public.units enable row level security;
alter table public.positions enable row level security;
alter table public.profiles enable row level security;
alter table public.tasks enable row level security;
alter table public.task_collaborators enable row level security;
alter table public.task_status_history enable row level security;

-- Unit
create policy "units_select_authenticated"
  on public.units for select
  to authenticated
  using (true);

create policy "units_write_org_manager"
  on public.units for all
  to authenticated
  using (public.can_manage_org())
  with check (public.can_manage_org());

-- Jabatan
create policy "positions_select_authenticated"
  on public.positions for select
  to authenticated
  using (true);

create policy "positions_write_org_manager"
  on public.positions for all
  to authenticated
  using (public.can_manage_org())
  with check (public.can_manage_org());

-- Profil
create policy "profiles_select_authenticated"
  on public.profiles for select
  to authenticated
  using (true);

create policy "profiles_update_self_or_admin"
  on public.profiles for update
  to authenticated
  using (id = auth.uid() or public.is_admin())
  with check (id = auth.uid() or public.is_admin());

create policy "profiles_insert_admin"
  on public.profiles for insert
  to authenticated
  with check (public.is_admin());

create policy "profiles_delete_admin"
  on public.profiles for delete
  to authenticated
  using (public.is_admin());

-- Tugas
create policy "tasks_select_visible"
  on public.tasks for select
  to authenticated
  using (
    public.sees_all()
    or creator_id = auth.uid()
    or assignee_id = auth.uid()
    or public.can_access_unit(unit_id)
    or exists (
      select 1
      from public.task_collaborators tc
      where tc.task_id = tasks.id and tc.profile_id = auth.uid()
    )
  );

create policy "tasks_insert_leader"
  on public.tasks for insert
  to authenticated
  with check (
    public.can_create_tasks()
    and creator_id = auth.uid()
    and public.can_access_unit(unit_id)
    and (assignee_id is null or public.can_assign_to(assignee_id))
  );

create policy "tasks_update_editor"
  on public.tasks for update
  to authenticated
  using (
    public.sees_all()
    or creator_id = auth.uid()
    or assignee_id = auth.uid()
    or (public.is_leader() and public.can_access_unit(unit_id))
    or exists (
      select 1
      from public.task_collaborators tc
      where tc.task_id = tasks.id and tc.profile_id = auth.uid()
    )
  )
  with check (
    (assignee_id is null or public.can_assign_to(assignee_id))
    and public.can_access_unit(unit_id)
  );

create policy "tasks_delete_owner_or_leader"
  on public.tasks for delete
  to authenticated
  using (
    public.sees_all()
    or creator_id = auth.uid()
    or (public.is_leader() and public.can_access_unit(unit_id))
  );

-- Kolaborator
create policy "task_collaborators_select_visible"
  on public.task_collaborators for select
  to authenticated
  using (public.can_view_task(task_id));

create policy "task_collaborators_insert_editor"
  on public.task_collaborators for insert
  to authenticated
  with check (public.can_edit_task(task_id));

create policy "task_collaborators_delete_editor"
  on public.task_collaborators for delete
  to authenticated
  using (public.can_edit_task(task_id));

-- Riwayat status
create policy "task_status_history_select_visible"
  on public.task_status_history for select
  to authenticated
  using (public.can_view_task(task_id));

create policy "task_status_history_insert_editor"
  on public.task_status_history for insert
  to authenticated
  with check (changed_by = auth.uid() and public.can_edit_task(task_id));

-- ---------------------------------------------------------------------------
-- Hak akses
-- ---------------------------------------------------------------------------

grant usage on schema public to authenticated;

grant select on public.units, public.positions, public.profiles to authenticated;
grant insert, update, delete on public.units, public.positions, public.profiles to authenticated;

grant select, insert, update, delete on public.tasks, public.task_collaborators to authenticated;
grant select, insert on public.task_status_history to authenticated;

grant usage, select on all sequences in schema public to authenticated;
