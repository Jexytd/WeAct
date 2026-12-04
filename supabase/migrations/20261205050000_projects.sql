-- Modul Proyek: proyek, anggota, milestone, dan integrasi tugas.
-- Semua aturan akses tugas lama dipertahankan; aturan proyek hanya menambah
-- akses bagi anggota proyek dan pengelola unit pemilik.

-- ---------------------------------------------------------------------------
-- Tipe dan tabel
-- ---------------------------------------------------------------------------

create type public.project_status as enum (
  'planning',
  'active',
  'on_hold',
  'completed',
  'cancelled'
);

create type public.project_role as enum (
  'lead',
  'member',
  'viewer'
);

create type public.milestone_status as enum (
  'open',
  'done'
);

create table public.projects (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 160),
  code text not null
    check (code = btrim(code) and code ~ '^[A-Za-z0-9][A-Za-z0-9._-]{1,23}$'),
  description text check (char_length(description) <= 5000),
  unit_id uuid not null references public.units (id) on delete restrict,
  lead_id uuid not null references public.profiles (id) on delete restrict,
  status public.project_status not null default 'planning',
  start_date date not null default current_date,
  due_date date not null default current_date,
  archived_at timestamptz,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint projects_dates_check check (due_date >= start_date)
);

create unique index projects_code_key on public.projects (lower(code));
create index projects_unit_idx on public.projects (unit_id);
create index projects_lead_idx on public.projects (lead_id);
create index projects_status_idx on public.projects (status);
create index projects_due_idx on public.projects (due_date);

create table public.project_members (
  project_id uuid not null references public.projects (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role public.project_role not null default 'member',
  added_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (project_id, user_id)
);

create index project_members_user_idx on public.project_members (user_id);
create index project_members_role_idx on public.project_members (project_id, role);

create table public.milestones (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 160),
  due_date date not null,
  status public.milestone_status not null default 'open',
  completed_at timestamptz,
  sort_order integer not null default 0,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index milestones_project_idx
  on public.milestones (project_id, due_date, sort_order);
create index milestones_status_idx on public.milestones (status, due_date);

-- ---------------------------------------------------------------------------
-- Kolom tugas untuk papan dan Gantt
-- ---------------------------------------------------------------------------

alter table public.tasks
  add column project_id uuid references public.projects (id) on delete set null,
  add column milestone_id uuid references public.milestones (id) on delete set null,
  add column board_position double precision not null default 0;

create index tasks_project_idx
  on public.tasks (project_id, status, board_position);
create index tasks_milestone_idx on public.tasks (milestone_id);
create index tasks_board_position_idx on public.tasks (board_position);

-- ---------------------------------------------------------------------------
-- Fungsi bantu akses proyek
-- ---------------------------------------------------------------------------

create or replace function public.can_user_view_project(
  target_user uuid,
  target_project uuid
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.projects p
    join public.profiles viewer on viewer.id = target_user
    where p.id = target_project
      and viewer.is_active
      and (
        viewer.role in ('kepala_kantor', 'wakil_kepala')
        or exists (
          select 1
          from public.project_members pm
          where pm.project_id = p.id and pm.user_id = viewer.id
        )
        or (
          viewer.role in (
            'kepala_bagian',
            'kepala_subbagian',
            'ketua_tim'
          )
          and exists (
            select 1
            from public.unit_chain(p.unit_id) as chain (id)
            where chain.id = viewer.unit_id
          )
        )
      )
  );
$$;

create or replace function public.can_view_project(target_project uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.can_user_view_project(auth.uid(), target_project);
$$;

create or replace function public.can_manage_project(target_project uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.projects p
    where p.id = target_project
      and (
        public.is_admin()
        or p.lead_id = auth.uid()
        or exists (
          select 1
          from public.project_members pm
          where pm.project_id = p.id
            and pm.user_id = auth.uid()
            and pm.role = 'lead'
        )
        or (public.is_leader() and public.can_access_unit(p.unit_id))
      )
  );
$$;

create or replace function public.can_edit_project_tasks(target_project uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    public.can_manage_project(target_project)
    or exists (
      select 1
      from public.project_members pm
      where pm.project_id = target_project
        and pm.user_id = auth.uid()
        and pm.role in ('lead', 'member')
    );
$$;

create or replace function public.is_project_viewer(target_project uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.project_members pm
    where pm.project_id = target_project
      and pm.user_id = auth.uid()
      and pm.role = 'viewer'
  );
$$;

create or replace function public.is_project_member(
  target_project uuid,
  target_user uuid,
  include_viewer boolean default true
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.project_members pm
    where pm.project_id = target_project
      and pm.user_id = target_user
      and (include_viewer or pm.role <> 'viewer')
  );
$$;

-- ---------------------------------------------------------------------------
-- Akses tugas kini mengenal keanggotaan proyek
-- ---------------------------------------------------------------------------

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
        or (t.project_id is not null and public.can_view_project(t.project_id))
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
        or (t.project_id is not null and public.can_edit_project_tasks(t.project_id))
        or (public.is_leader() and public.can_access_unit(t.unit_id))
        or exists (
          select 1
          from public.task_collaborators tc
          where tc.task_id = t.id and tc.profile_id = auth.uid()
        )
      )
  );
$$;

-- Dipakai oleh komentar, sebutan, lampiran, dan notifikasi untuk pengguna lain.
create or replace function public.can_user_view_task(
  target_user uuid,
  target_task uuid
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.tasks t
    join public.profiles p on p.id = target_user
    where t.id = target_task
      and p.is_active
      and (
        p.role in ('kepala_kantor', 'wakil_kepala')
        or t.creator_id = p.id
        or t.assignee_id = p.id
        or exists (
          select 1
          from public.unit_chain(t.unit_id) as chain (id)
          where chain.id = p.unit_id
        )
        or (
          t.project_id is not null
          and public.can_user_view_project(p.id, t.project_id)
        )
        or exists (
          select 1
          from public.task_collaborators tc
          where tc.task_id = t.id and tc.profile_id = p.id
        )
      )
  );
$$;

-- ---------------------------------------------------------------------------
-- Trigger: validasi dan sinkronisasi proyek
-- ---------------------------------------------------------------------------

create or replace function public.validate_project_lead()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1
    from public.profiles p
    where p.id = new.lead_id and p.is_active
  ) then
    raise exception 'Ketua proyek harus pengguna aktif.';
  end if;

  return new;
end;
$$;

create trigger projects_validate_lead
  before insert or update of lead_id on public.projects
  for each row execute function public.validate_project_lead();

create or replace function public.projects_add_lead()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.project_members (project_id, user_id, role, added_by)
  values (
    new.id,
    new.lead_id,
    'lead',
    coalesce(auth.uid(), new.created_by)
  )
  on conflict (project_id, user_id) do update set role = 'lead';

  return null;
end;
$$;

create trigger projects_add_lead
  after insert on public.projects
  for each row execute function public.projects_add_lead();

create or replace function public.projects_sync_lead()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.lead_id is not distinct from old.lead_id then
    return null;
  end if;

  insert into public.project_members (project_id, user_id, role, added_by)
  values (new.id, new.lead_id, 'lead', auth.uid())
  on conflict (project_id, user_id) do update set role = 'lead';

  update public.project_members
  set role = 'member'
  where project_id = new.id
    and user_id = old.lead_id
    and user_id <> new.lead_id
    and role = 'lead';

  return null;
end;
$$;

create trigger projects_sync_lead
  after update of lead_id on public.projects
  for each row execute function public.projects_sync_lead();

create or replace function public.projects_prepare_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.tasks
  set project_id = null, milestone_id = null
  where project_id = old.id;

  return old;
end;
$$;

create trigger projects_prepare_delete
  before delete on public.projects
  for each row execute function public.projects_prepare_delete();

create or replace function public.protect_project_member()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_is_primary boolean;
  v_project_exists boolean;
  v_other_lead boolean;
begin
  if tg_op = 'INSERT' then
    if not exists (
      select 1
      from public.profiles p
      where p.id = new.user_id and p.is_active
    ) then
      raise exception 'Anggota proyek harus pengguna aktif.';
    end if;

    return new;
  end if;

  select exists (
    select 1 from public.projects p where p.id = old.project_id
  ) into v_project_exists;

  -- Penghapusan proyek meng-cascade anggota; tidak perlu dijaga.
  if not v_project_exists then
    return case when tg_op = 'DELETE' then old else new end;
  end if;

  select exists (
    select 1
    from public.projects p
    where p.id = old.project_id and p.lead_id = old.user_id
  ) into v_is_primary;

  if tg_op = 'DELETE' then
    if exists (
      select 1
      from public.tasks t
      where t.project_id = old.project_id
        and t.assignee_id = old.user_id
    ) then
      raise exception 'Ganti atau kosongkan pelaksana tugas sebelum mengeluarkan anggota ini.';
    end if;

    if v_is_primary then
      raise exception 'Ganti ketua proyek sebelum mengeluarkan anggota ini.';
    end if;

    select exists (
      select 1
      from public.project_members pm
      where pm.project_id = old.project_id
        and pm.user_id <> old.user_id
        and pm.role = 'lead'
    ) into v_other_lead;

    if old.role = 'lead' and not v_other_lead then
      raise exception 'Minimal satu ketua proyek harus tetap ada.';
    end if;

    return old;
  end if;

  if old.user_id = new.user_id
    and old.project_id = new.project_id
    and old.role = 'lead'
    and new.role <> 'lead' then
    if v_is_primary then
      raise exception 'Ganti ketua proyek terlebih dahulu melalui pengaturan proyek.';
    end if;

    select exists (
      select 1
      from public.project_members pm
      where pm.project_id = old.project_id
        and pm.user_id <> old.user_id
        and pm.role = 'lead'
    ) into v_other_lead;

    if not v_other_lead then
      raise exception 'Minimal satu ketua proyek harus tetap ada.';
    end if;
  end if;

  if old.role <> 'viewer'
    and new.role = 'viewer'
    and exists (
      select 1
      from public.tasks t
      where t.project_id = old.project_id
        and t.assignee_id = old.user_id
    ) then
    raise exception 'Ganti atau kosongkan pelaksana tugas sebelum menjadikan anggota sebagai pengamat.';
  end if;

  return new;
end;
$$;

create trigger project_members_protect
  before insert or update or delete on public.project_members
  for each row execute function public.protect_project_member();

create or replace function public.set_milestone_completion()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'done' then
    new.completed_at := coalesce(new.completed_at, now());
  else
    new.completed_at := null;
  end if;

  return new;
end;
$$;

create trigger milestones_set_completion
  before insert or update of status on public.milestones
  for each row execute function public.set_milestone_completion();

create or replace function public.validate_task_project()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_project_unit uuid;
  v_milestone_project uuid;
  v_member_role public.project_role;
begin
  if new.project_id is null then
    if new.milestone_id is not null then
      raise exception 'Milestone hanya dapat dipakai oleh tugas yang memiliki proyek.';
    end if;

    return new;
  end if;

  select p.unit_id into v_project_unit
  from public.projects p
  where p.id = new.project_id;

  if v_project_unit is null then
    raise exception 'Proyek tugas tidak ditemukan.';
  end if;

  new.unit_id := v_project_unit;

  if new.milestone_id is not null then
    select m.project_id into v_milestone_project
    from public.milestones m
    where m.id = new.milestone_id;

    if v_milestone_project is null
      or v_milestone_project <> new.project_id then
      raise exception 'Milestone harus berasal dari proyek tugas yang sama.';
    end if;
  end if;

  if new.assignee_id is not null then
    select pm.role into v_member_role
    from public.project_members pm
    where pm.project_id = new.project_id
      and pm.user_id = new.assignee_id;

    if v_member_role is null then
      raise exception 'Pelaksana tugas harus menjadi anggota proyek.';
    end if;

    if v_member_role = 'viewer' then
      raise exception 'Anggota dengan peran pengamat tidak dapat menjadi pelaksana.';
    end if;
  end if;

  return new;
end;
$$;

create trigger tasks_validate_project
  before insert or update of project_id, milestone_id, assignee_id, unit_id
  on public.tasks
  for each row execute function public.validate_task_project();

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

create trigger projects_touch_updated_at
  before update on public.projects
  for each row execute function public.touch_updated_at();

create trigger project_members_touch_updated_at
  before update on public.project_members
  for each row execute function public.touch_updated_at();

create trigger milestones_touch_updated_at
  before update on public.milestones
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- Trigger: lindungi perubahan tugas proyek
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

  if old.project_id is not null then
    if public.is_project_viewer(old.project_id) then
      raise exception 'Pengamat proyek hanya dapat melihat tugas.';
    end if;

    if public.can_edit_project_tasks(old.project_id) then
      return new;
    end if;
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
    or new.parent_task_id is distinct from old.parent_task_id
    or new.project_id is distinct from old.project_id
    or new.milestone_id is distinct from old.milestone_id then
    raise exception 'Pelaksana hanya dapat mengubah status, posisi papan, dan progres tugas.';
  end if;

  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Trigger: aktivitas milestone
-- ---------------------------------------------------------------------------

alter table public.task_activity
  drop constraint if exists task_activity_type_check;

alter table public.task_activity
  add constraint task_activity_type_check
  check (type in ('status', 'assignee', 'due_date', 'priority', 'milestone'));

create or replace function public.log_task_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_old_name text;
  v_new_name text;
begin
  if new.status is distinct from old.status then
    insert into public.task_activity (task_id, actor_id, type, old_value, new_value)
    values (new.id, v_actor, 'status', old.status::text, new.status::text);
  end if;

  if new.assignee_id is distinct from old.assignee_id then
    if old.assignee_id is not null then
      select p.full_name into v_old_name
      from public.profiles p
      where p.id = old.assignee_id;
    end if;

    if new.assignee_id is not null then
      select p.full_name into v_new_name
      from public.profiles p
      where p.id = new.assignee_id;
    end if;

    insert into public.task_activity (task_id, actor_id, type, old_value, new_value)
    values (new.id, v_actor, 'assignee', v_old_name, v_new_name);
  end if;

  if new.due_date is distinct from old.due_date then
    insert into public.task_activity (task_id, actor_id, type, old_value, new_value)
    values (new.id, v_actor, 'due_date', old.due_date::text, new.due_date::text);
  end if;

  if new.priority is distinct from old.priority then
    insert into public.task_activity (task_id, actor_id, type, old_value, new_value)
    values (new.id, v_actor, 'priority', old.priority::text, new.priority::text);
  end if;

  if new.milestone_id is distinct from old.milestone_id then
    v_old_name := null;
    v_new_name := null;

    if old.milestone_id is not null then
      select m.title into v_old_name
      from public.milestones m
      where m.id = old.milestone_id;
    end if;

    if new.milestone_id is not null then
      select m.title into v_new_name
      from public.milestones m
      where m.id = new.milestone_id;
    end if;

    insert into public.task_activity (task_id, actor_id, type, old_value, new_value)
    values (new.id, v_actor, 'milestone', v_old_name, v_new_name);
  end if;

  return null;
end;
$$;

drop trigger if exists tasks_log_activity on public.tasks;

create trigger tasks_log_activity
  after update of status, assignee_id, due_date, priority, milestone_id
  on public.tasks
  for each row execute function public.log_task_activity();

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------

alter table public.projects enable row level security;
alter table public.project_members enable row level security;
alter table public.milestones enable row level security;

create policy "projects_select_visible"
  on public.projects for select
  to authenticated
  using (public.can_view_project(id));

create policy "projects_insert_manager"
  on public.projects for insert
  to authenticated
  with check (
    public.is_admin()
    or (public.is_leader() and public.can_access_unit(unit_id))
  );

create policy "projects_update_manager"
  on public.projects for update
  to authenticated
  using (public.can_manage_project(id))
  with check (public.can_manage_project(id));

create policy "projects_delete_admin"
  on public.projects for delete
  to authenticated
  using (public.is_admin());

create policy "project_members_select_visible"
  on public.project_members for select
  to authenticated
  using (public.can_view_project(project_id));

create policy "project_members_insert_manager"
  on public.project_members for insert
  to authenticated
  with check (public.can_manage_project(project_id));

create policy "project_members_update_manager"
  on public.project_members for update
  to authenticated
  using (public.can_manage_project(project_id))
  with check (public.can_manage_project(project_id));

create policy "project_members_delete_manager"
  on public.project_members for delete
  to authenticated
  using (public.can_manage_project(project_id));

create policy "milestones_select_visible"
  on public.milestones for select
  to authenticated
  using (public.can_view_project(project_id));

create policy "milestones_insert_manager"
  on public.milestones for insert
  to authenticated
  with check (public.can_manage_project(project_id));

create policy "milestones_update_manager"
  on public.milestones for update
  to authenticated
  using (public.can_manage_project(project_id))
  with check (public.can_manage_project(project_id));

create policy "milestones_delete_manager"
  on public.milestones for delete
  to authenticated
  using (public.can_manage_project(project_id));

-- Tugas: kebijakan lama dipertahankan, aturan proyek ditambahkan.
drop policy if exists "tasks_select_visible" on public.tasks;
create policy "tasks_select_visible"
  on public.tasks for select
  to authenticated
  using (
    public.sees_all()
    or creator_id = auth.uid()
    or assignee_id = auth.uid()
    or public.can_access_unit(unit_id)
    or (project_id is not null and public.can_view_project(project_id))
    or exists (
      select 1
      from public.task_collaborators tc
      where tc.task_id = tasks.id and tc.profile_id = auth.uid()
    )
  );

drop policy if exists "tasks_insert_leader" on public.tasks;
create policy "tasks_insert_leader"
  on public.tasks for insert
  to authenticated
  with check (
    creator_id = auth.uid()
    and (
      (
        project_id is null
        and public.can_create_tasks()
        and public.can_access_unit(unit_id)
        and (assignee_id is null or public.can_assign_to(assignee_id))
      )
      or (
        project_id is not null
        and public.can_edit_project_tasks(project_id)
        and (
          assignee_id is null
          or public.is_project_member(project_id, assignee_id, false)
        )
      )
    )
  );

drop policy if exists "tasks_update_editor" on public.tasks;
create policy "tasks_update_editor"
  on public.tasks for update
  to authenticated
  using (
    (
      public.sees_all()
      or creator_id = auth.uid()
      or assignee_id = auth.uid()
      or (project_id is not null and public.can_edit_project_tasks(project_id))
      or (public.is_leader() and public.can_access_unit(unit_id))
      or exists (
        select 1
        from public.task_collaborators tc
        where tc.task_id = tasks.id and tc.profile_id = auth.uid()
      )
    )
    and (project_id is null or not public.is_project_viewer(project_id))
  )
  with check (
    (project_id is null or not public.is_project_viewer(project_id))
    and (
      (
        project_id is null
        and public.can_access_unit(unit_id)
        and (assignee_id is null or public.can_assign_to(assignee_id))
      )
      or (
        project_id is not null
        and public.can_edit_project_tasks(project_id)
        and (
          assignee_id is null
          or public.is_project_member(project_id, assignee_id, false)
        )
      )
    )
  );

drop policy if exists "tasks_delete_owner_or_leader" on public.tasks;
create policy "tasks_delete_owner_or_leader"
  on public.tasks for delete
  to authenticated
  using (
    public.sees_all()
    or creator_id = auth.uid()
    or (public.is_leader() and public.can_access_unit(unit_id))
    or (project_id is not null and public.can_manage_project(project_id))
  );

-- ---------------------------------------------------------------------------
-- Notifikasi proyek dan milestone
-- ---------------------------------------------------------------------------

alter table public.notifications
  add column project_id uuid references public.projects (id) on delete cascade,
  add column milestone_id uuid references public.milestones (id) on delete cascade;

create index notifications_project_idx on public.notifications (project_id);
create index notifications_milestone_idx on public.notifications (milestone_id);

create unique index notifications_milestone_due_once_key
  on public.notifications (user_id, milestone_id, type)
  where type = 'milestone_due' and milestone_id is not null;

create or replace function public.create_project_notification(
  p_user_id uuid,
  p_type public.notification_type,
  p_project_id uuid,
  p_milestone_id uuid,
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

  if p_project_id is null
    or not public.can_user_view_project(p_user_id, p_project_id) then
    return null;
  end if;

  if not coalesce(
    (
      select np.in_app
      from public.notification_preferences np
      where np.user_id = p_user_id
        and np.type = p_type
    ),
    true
  ) then
    return null;
  end if;

  insert into public.notifications (
    user_id, type, project_id, milestone_id, actor_id, title, body
  )
  values (
    p_user_id,
    p_type,
    p_project_id,
    p_milestone_id,
    p_actor_id,
    p_title,
    left(p_body, 300)
  )
  on conflict do nothing
  returning id into v_id;

  return v_id;
end;
$$;

create or replace function public.notify_project_member_added()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_project_name text;
  v_actor uuid := coalesce(auth.uid(), new.added_by);
begin
  select p.name into v_project_name
  from public.projects p
  where p.id = new.project_id;

  if v_project_name is null then
    return null;
  end if;

  perform public.create_project_notification(
    new.user_id,
    'project_added',
    new.project_id,
    null,
    v_actor,
    'Anda ditambahkan ke proyek ' || v_project_name,
    case new.role
      when 'lead' then 'Peran Anda: ketua proyek.'
      when 'viewer' then 'Peran Anda: pengamat.'
      else 'Peran Anda: anggota.'
    end
  );

  return null;
end;
$$;

create trigger project_members_notify_added
  after insert on public.project_members
  for each row execute function public.notify_project_member_added();

create or replace function public.generate_milestone_due_notifications()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date := (now() at time zone 'Asia/Jakarta')::date;
  v_count integer := 0;
begin
  insert into public.notifications (
    user_id, type, project_id, milestone_id, actor_id, title, body
  )
  select
    pm.user_id,
    'milestone_due',
    m.project_id,
    m.id,
    null,
    'Milestone jatuh tempo besok',
    m.title || ' — ' || p.name
  from public.milestones m
  join public.projects p on p.id = m.project_id
  join public.project_members pm on pm.project_id = m.project_id
  where m.status = 'open'
    and m.due_date = v_today + 1
    and p.archived_at is null
    and p.status not in ('completed', 'cancelled')
    and coalesce(
      (
        select np.in_app
        from public.notification_preferences np
        where np.user_id = pm.user_id
          and np.type = 'milestone_due'
      ),
      true
    )
    and public.can_user_view_project(pm.user_id, m.project_id)
  on conflict do nothing;

  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

do $$
begin
  if exists (
    select 1 from cron.job where jobname = 'weact-milestone-notifications'
  ) then
    perform cron.unschedule('weact-milestone-notifications');
  end if;

  perform cron.schedule(
    'weact-milestone-notifications',
    '0 1 * * *',
    'select public.generate_milestone_due_notifications();'
  );
end $$;

-- ---------------------------------------------------------------------------
-- Hak akses
-- ---------------------------------------------------------------------------

grant select, insert, update, delete on public.projects to authenticated;
grant select, insert, update, delete on public.project_members to authenticated;
grant select, insert, update, delete on public.milestones to authenticated;

grant execute on function public.can_user_view_project(uuid, uuid) to authenticated;
grant execute on function public.can_view_project(uuid) to authenticated;
grant execute on function public.can_manage_project(uuid) to authenticated;
grant execute on function public.can_edit_project_tasks(uuid) to authenticated;
grant execute on function public.is_project_viewer(uuid) to authenticated;
grant execute on function public.is_project_member(uuid, uuid, boolean) to authenticated;

revoke all on function public.generate_milestone_due_notifications()
  from public, anon, authenticated;
