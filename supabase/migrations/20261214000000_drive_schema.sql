-- WeAct Drive: ruang kerja hierarkis, folder, berkas berversi, izin per
-- principal, bintang, terbaru, dan tautan berkas ke tugas.
--
-- Semua pemeriksaan akses memakai public.drive_effective_role. Tidak ada
-- jalan pintas admin/pimpinan: peran hanya berasal dari kepemimpinan workspace
-- aktif atau drive_permissions.

create extension if not exists pg_trgm;

-- ---------------------------------------------------------------------------
-- Tipe
-- ---------------------------------------------------------------------------

do $$
begin
  create type public.drive_workspace_kind as enum ('team', 'unit', 'leadership');
exception
  when duplicate_object then null;
end $$;

do $$
begin
  create type public.drive_role as enum ('viewer', 'contributor', 'editor', 'owner');
exception
  when duplicate_object then null;
end $$;

do $$
begin
  create type public.drive_principal_type as enum ('user', 'team', 'unit', 'organization');
exception
  when duplicate_object then null;
end $$;

create or replace function public.drive_role_rank(p_role public.drive_role)
returns integer
language sql
immutable
as $$
  select case p_role
    when 'viewer' then 1
    when 'contributor' then 2
    when 'editor' then 3
    when 'owner' then 4
  end;
$$;

-- ---------------------------------------------------------------------------
-- Tabel
-- ---------------------------------------------------------------------------

create table public.drive_workspaces (
  id uuid primary key default gen_random_uuid(),
  kind public.drive_workspace_kind not null,
  team_id uuid references public.teams (id) on delete restrict,
  unit_id uuid references public.units (id) on delete restrict,
  name text not null check (char_length(btrim(name)) between 1 and 120),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint drive_workspaces_scope_check check (
    (kind = 'team' and team_id is not null and unit_id is not null)
    or (kind = 'unit' and team_id is null and unit_id is not null)
    or (kind = 'leadership' and team_id is null and unit_id is null)
  )
);

create unique index drive_workspaces_team_key
  on public.drive_workspaces (team_id)
  where team_id is not null;
create unique index drive_workspaces_unit_key
  on public.drive_workspaces (unit_id)
  where kind = 'unit';
create unique index drive_workspaces_leadership_key
  on public.drive_workspaces (kind)
  where kind = 'leadership';

create table public.drive_folders (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.drive_workspaces (id) on delete cascade,
  parent_id uuid references public.drive_folders (id) on delete restrict,
  name text not null check (char_length(btrim(name)) between 1 and 120),
  created_by uuid references public.profiles (id) on delete set null,
  inherits_permissions boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  deleted_by uuid references public.profiles (id) on delete set null,
  deleted_batch_id uuid,
  constraint drive_folders_no_self_parent check (id <> parent_id)
);

create unique index drive_folders_sibling_name_key
  on public.drive_folders (workspace_id, parent_id, lower(name)) nulls not distinct
  where deleted_at is null;
create unique index drive_folders_single_root_key
  on public.drive_folders (workspace_id)
  where parent_id is null;
create index drive_folders_parent_idx
  on public.drive_folders (workspace_id, parent_id, deleted_at);
create index drive_folders_trash_idx
  on public.drive_folders (workspace_id, deleted_at)
  where deleted_at is not null;

create table public.drive_files (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.drive_workspaces (id) on delete cascade,
  folder_id uuid not null references public.drive_folders (id) on delete restrict,
  name text not null check (char_length(btrim(name)) between 1 and 255),
  description text check (description is null or char_length(description) <= 2000),
  current_version_id uuid,
  owner_id uuid not null references public.profiles (id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  deleted_by uuid references public.profiles (id) on delete set null,
  deleted_batch_id uuid
);

create unique index drive_files_sibling_name_key
  on public.drive_files (folder_id, lower(name))
  where deleted_at is null;
create index drive_files_folder_idx
  on public.drive_files (folder_id, deleted_at, updated_at desc);
create index drive_files_workspace_idx
  on public.drive_files (workspace_id, updated_at desc)
  where deleted_at is null;
create index drive_files_owner_idx
  on public.drive_files (owner_id, deleted_at);
create index drive_files_trash_idx
  on public.drive_files (workspace_id, deleted_at)
  where deleted_at is not null;
create index drive_files_name_trgm_idx
  on public.drive_files using gin (lower(name) gin_trgm_ops);

create table public.drive_file_versions (
  id uuid primary key default gen_random_uuid(),
  file_id uuid not null references public.drive_files (id) on delete cascade,
  version_number integer not null check (version_number > 0),
  storage_bucket text not null default 'drive'
    check (storage_bucket in ('drive', 'documents')),
  storage_path text not null unique check (length(btrim(storage_path)) > 0),
  file_name text not null check (char_length(btrim(file_name)) between 1 and 255),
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
      'text/plain',
      'image/png',
      'image/jpeg'
    )
  ),
  uploaded_by uuid not null references public.profiles (id) on delete restrict,
  note text check (note is null or char_length(note) <= 500),
  created_at timestamptz not null default now(),
  unique (file_id, version_number)
);

create index drive_file_versions_file_idx
  on public.drive_file_versions (file_id, version_number desc);
create index drive_file_versions_uploader_idx
  on public.drive_file_versions (uploaded_by);

alter table public.drive_files
  add constraint drive_files_current_version_fkey
  foreign key (current_version_id)
  references public.drive_file_versions (id)
  on delete set null;

create table public.drive_folder_closure (
  ancestor_id uuid not null references public.drive_folders (id) on delete cascade,
  descendant_id uuid not null references public.drive_folders (id) on delete cascade,
  depth integer not null check (depth >= 0),
  primary key (ancestor_id, descendant_id)
);

create index drive_folder_closure_desc_idx
  on public.drive_folder_closure (descendant_id, depth);
create index drive_folder_closure_asc_idx
  on public.drive_folder_closure (ancestor_id, depth);

create table public.drive_permissions (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.drive_workspaces (id) on delete cascade,
  folder_id uuid references public.drive_folders (id) on delete cascade,
  file_id uuid references public.drive_files (id) on delete cascade,
  principal_type public.drive_principal_type not null,
  principal_id uuid,
  role public.drive_role not null,
  granted_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint drive_permissions_target_check check (
    (folder_id is not null and file_id is null)
    or (folder_id is null and file_id is not null)
  ),
  constraint drive_permissions_principal_check check (
    (principal_type = 'organization' and principal_id is null)
    or (principal_type in ('user', 'team', 'unit') and principal_id is not null)
  )
);

create unique index drive_permissions_folder_key
  on public.drive_permissions (folder_id, principal_type, principal_id) nulls not distinct
  where folder_id is not null;
create unique index drive_permissions_file_key
  on public.drive_permissions (file_id, principal_type, principal_id) nulls not distinct
  where file_id is not null;
create index drive_permissions_folder_idx
  on public.drive_permissions (folder_id, principal_type, principal_id);
create index drive_permissions_file_idx
  on public.drive_permissions (file_id, principal_type, principal_id);

create table public.drive_stars (
  user_id uuid not null references public.profiles (id) on delete cascade,
  folder_id uuid references public.drive_folders (id) on delete cascade,
  file_id uuid references public.drive_files (id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint drive_stars_target_check check (
    (folder_id is not null and file_id is null)
    or (folder_id is null and file_id is not null)
  )
);

create unique index drive_stars_folder_key
  on public.drive_stars (user_id, folder_id)
  where folder_id is not null;
create unique index drive_stars_file_key
  on public.drive_stars (user_id, file_id)
  where file_id is not null;
create index drive_stars_user_idx
  on public.drive_stars (user_id, created_at desc);

create table public.drive_recent (
  user_id uuid not null references public.profiles (id) on delete cascade,
  file_id uuid not null references public.drive_files (id) on delete cascade,
  opened_at timestamptz not null default now(),
  primary key (user_id, file_id)
);

create index drive_recent_user_idx
  on public.drive_recent (user_id, opened_at desc);

create table public.task_file_links (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.tasks (id) on delete cascade,
  file_id uuid not null references public.drive_files (id) on delete cascade,
  version_id uuid references public.drive_file_versions (id) on delete set null,
  linked_by uuid references public.profiles (id) on delete set null,
  share_with_task_viewers boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (task_id, file_id)
);

create index task_file_links_file_idx
  on public.task_file_links (file_id);
create index task_file_links_task_idx
  on public.task_file_links (task_id, created_at);

-- ---------------------------------------------------------------------------
-- Fungsi bantu keanggotaan dan target
-- ---------------------------------------------------------------------------

-- Keanggotaan aktif di unit itu atau turunannya.
create or replace function public.drive_user_in_unit(p_user uuid, p_unit uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  with recursive tree as (
    select u.id
    from public.units u
    where u.id = p_unit
    union all
    select child.id
    from public.units child
    join tree parent on child.parent_id = parent.id
  )
  select exists (
    select 1
    from public.org_memberships m
    where m.user_id = p_user
      and m.unit_id in (select id from tree)
      and m.start_date <= current_date
      and (m.end_date is null or m.end_date >= current_date)
  );
$$;

-- Padanan can_view_task untuk pengguna eksplisit (dipakai fungsi efektif).
create or replace function public.drive_user_can_view_task(p_user uuid, p_task uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.tasks t
    where t.id = p_task
      and (
        exists (
          select 1 from public.profiles p
          where p.id = p_user
            and p.role in ('kepala_kantor', 'wakil_kepala')
        )
        or public.is_org_leader(p_user)
        or t.creator_id = p_user
        or t.assignee_id = p_user
        or public.drive_user_in_unit(p_user, t.unit_id)
        or (t.team_id is not null and public.is_team_member(p_user, t.team_id))
        or (
          t.project_id is not null
          and exists (
            select 1 from public.project_members pm
            where pm.project_id = t.project_id and pm.user_id = p_user
          )
        )
        or exists (
          select 1 from public.task_collaborators tc
          where tc.task_id = t.id and tc.profile_id = p_user
        )
      )
  );
$$;

create or replace function public.drive_target_workspace(
  p_folder_id uuid,
  p_file_id uuid
)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when p_file_id is not null then (
      select df.workspace_id from public.drive_files df where df.id = p_file_id
    )
    else (
      select f.workspace_id from public.drive_folders f where f.id = p_folder_id
    )
  end;
$$;

-- ---------------------------------------------------------------------------
-- Peran efektif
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
begin
  if p_user is null then
    return null;
  end if;

  if (p_folder_id is null) = (p_file_id is null) then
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

  -- Pemimpin aktif workspace selalu owner. Kepemilikan mengikuti jabatan,
  -- bukan baris izin statis.
  if v_workspace.kind = 'team'
    and public.team_leader_id(v_workspace.team_id) = p_user then
    return 'owner';
  end if;

  if v_workspace.kind = 'unit'
    and public.unit_leader_id(v_workspace.unit_id) = p_user then
    return 'owner';
  end if;

  if v_workspace.kind = 'leadership'
    and public.is_org_leader(p_user) then
    return 'owner';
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
-- Trigger closure folder
-- ---------------------------------------------------------------------------

create or replace function public.drive_folder_closure_after_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.drive_folder_closure (ancestor_id, descendant_id, depth)
  values (new.id, new.id, 0);

  if new.parent_id is not null then
    insert into public.drive_folder_closure (ancestor_id, descendant_id, depth)
    select c.ancestor_id, new.id, c.depth + 1
    from public.drive_folder_closure c
    where c.descendant_id = new.parent_id;
  end if;

  return new;
end;
$$;

create trigger drive_folder_closure_insert
  after insert on public.drive_folders
  for each row execute function public.drive_folder_closure_after_insert();

create or replace function public.drive_folder_closure_after_move()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.parent_id is distinct from old.parent_id then
    delete from public.drive_folder_closure c
    where c.descendant_id in (
      select d.descendant_id
      from public.drive_folder_closure d
      where d.ancestor_id = new.id
    )
      and c.ancestor_id not in (
        select d.descendant_id
        from public.drive_folder_closure d
        where d.ancestor_id = new.id
      );

    insert into public.drive_folder_closure (ancestor_id, descendant_id, depth)
    select a.ancestor_id, d.descendant_id, a.depth + d.depth + 1
    from public.drive_folder_closure a
    join public.drive_folder_closure d on d.ancestor_id = new.id
    where a.descendant_id = new.parent_id
    on conflict do nothing;
  end if;

  return new;
end;
$$;

create trigger drive_folder_closure_move
  after update of parent_id on public.drive_folders
  for each row execute function public.drive_folder_closure_after_move();

-- ---------------------------------------------------------------------------
-- Validasi nama, folder, dan berkas
-- ---------------------------------------------------------------------------

create or replace function public.drive_assert_sibling_name(
  p_workspace_id uuid,
  p_parent_id uuid,
  p_name text,
  p_folder_id uuid default null,
  p_file_id uuid default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text := lower(btrim(p_name));
begin
  if p_name is null or v_name = '' then
    raise exception 'Nama wajib diisi.';
  end if;

  -- Kunci per folder agar pemeriksaan folder+berkas tidak balapan.
  perform pg_advisory_xact_lock(
    hashtextextended(coalesce(p_parent_id::text, p_workspace_id::text), 0)
  );

  if exists (
    select 1
    from public.drive_folders f
    where f.workspace_id = p_workspace_id
      and f.parent_id is not distinct from p_parent_id
      and f.deleted_at is null
      and f.id <> coalesce(p_folder_id, '00000000-0000-0000-0000-000000000000'::uuid)
      and lower(f.name) = v_name
  ) then
    raise exception 'Nama "%" sudah dipakai di folder ini.', btrim(p_name)
      using errcode = '23505';
  end if;

  if p_parent_id is not null and exists (
    select 1
    from public.drive_files df
    where df.workspace_id = p_workspace_id
      and df.folder_id = p_parent_id
      and df.deleted_at is null
      and df.id <> coalesce(p_file_id, '00000000-0000-0000-0000-000000000000'::uuid)
      and lower(df.name) = v_name
  ) then
    raise exception 'Nama "%" sudah dipakai di folder ini.', btrim(p_name)
      using errcode = '23505';
  end if;
end;
$$;

create or replace function public.drive_folder_before_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.drive_workspaces w where w.id = new.workspace_id
  ) then
    raise exception 'Ruang kerja tidak ditemukan.';
  end if;

  if new.parent_id is not null then
    if not exists (
      select 1
      from public.drive_folders p
      where p.id = new.parent_id
        and p.workspace_id = new.workspace_id
        and p.deleted_at is null
    ) then
      raise exception 'Folder induk tidak ditemukan pada ruang kerja ini.';
    end if;

    perform public.drive_assert_sibling_name(
      new.workspace_id, new.parent_id, new.name, new.id, null
    );
  end if;

  return new;
end;
$$;

create trigger drive_folders_before_insert
  before insert on public.drive_folders
  for each row execute function public.drive_folder_before_insert();

create or replace function public.drive_folder_before_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.parent_id is null then
    if new.parent_id is not null
      or new.name is distinct from old.name
      or new.workspace_id is distinct from old.workspace_id
      or new.inherits_permissions is distinct from old.inherits_permissions
      or new.deleted_at is not null then
      raise exception 'Folder akar tidak dapat diubah, dipindahkan, atau dihapus.';
    end if;

    return new;
  end if;

  if new.parent_id is distinct from old.parent_id then
    if new.parent_id is null then
      raise exception 'Folder tidak dapat dipindahkan ke akar.';
    end if;

    if new.parent_id = new.id then
      raise exception 'Folder tidak dapat dipindahkan ke dalam subfoldernya sendiri.';
    end if;

    if exists (
      select 1
      from public.drive_folder_closure c
      where c.ancestor_id = new.id and c.descendant_id = new.parent_id
    ) then
      raise exception 'Folder tidak dapat dipindahkan ke dalam subfoldernya sendiri.';
    end if;

    if not exists (
      select 1
      from public.drive_folders p
      where p.id = new.parent_id
        and p.workspace_id = new.workspace_id
        and p.deleted_at is null
    ) then
      raise exception 'Folder tujuan tidak ditemukan pada ruang kerja ini.';
    end if;
  end if;

  if new.name is distinct from old.name
    or new.parent_id is distinct from old.parent_id
    or new.workspace_id is distinct from old.workspace_id then
    perform public.drive_assert_sibling_name(
      new.workspace_id,
      new.parent_id,
      new.name,
      new.id,
      null
    );
  end if;

  if new.inherits_permissions is distinct from old.inherits_permissions
    and public.drive_role_rank(
      coalesce(public.drive_effective_role(auth.uid(), old.id, null), 'viewer')
    ) < 3 then
    raise exception 'Hanya pemilik atau editor yang dapat mengubah pewarisan akses.';
  end if;

  return new;
end;
$$;

create trigger drive_folders_before_update
  before update on public.drive_folders
  for each row execute function public.drive_folder_before_update();

create or replace function public.drive_folder_before_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.parent_id is null then
    raise exception 'Folder akar tidak dapat dihapus.';
  end if;

  return old;
end;
$$;

create trigger drive_folders_before_delete
  before delete on public.drive_folders
  for each row execute function public.drive_folder_before_delete();

create or replace function public.drive_file_before_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_folder public.drive_folders;
begin
  select f.*
  into v_folder
  from public.drive_folders f
  where f.id = new.folder_id;

  if not found then
    raise exception 'Folder tidak ditemukan.';
  end if;

  if v_folder.workspace_id <> new.workspace_id then
    raise exception 'Berkas harus berada pada ruang kerja folder tujuannya.';
  end if;

  if v_folder.deleted_at is not null then
    raise exception 'Folder sudah dihapus.';
  end if;

  if tg_op = 'UPDATE' then
    if new.owner_id is distinct from old.owner_id
      or new.created_at is distinct from old.created_at then
      raise exception 'Pemilik dan waktu dibuat berkas tidak dapat diubah.';
    end if;

    if new.current_version_id is distinct from old.current_version_id
      and coalesce(current_setting('weact.drive_version_update', true), '') <> 'on'
      and new.current_version_id is not null then
      raise exception 'Versi terkini hanya dapat diubah melalui unggahan versi baru.';
    end if;

    if new.name is distinct from old.name
      or new.folder_id is distinct from old.folder_id
      or new.workspace_id is distinct from old.workspace_id then
      perform public.drive_assert_sibling_name(
        new.workspace_id, new.folder_id, new.name, null, new.id
      );
    end if;
  else
    new.current_version_id := null;
    perform public.drive_assert_sibling_name(
      new.workspace_id, new.folder_id, new.name, null, new.id
    );
  end if;

  return new;
end;
$$;

create trigger drive_files_before_write
  before insert or update on public.drive_files
  for each row execute function public.drive_file_before_write();

create or replace function public.drive_touch_updated_at()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if coalesce(current_setting('weact.drive_skip_touch', true), '') = 'on' then
    return new;
  end if;

  new.updated_at := now();
  return new;
end;
$$;

create trigger drive_workspaces_touch_updated_at
  before update on public.drive_workspaces
  for each row execute function public.drive_touch_updated_at();
create trigger drive_folders_touch_updated_at
  before update on public.drive_folders
  for each row execute function public.drive_touch_updated_at();
create trigger drive_files_touch_updated_at
  before update on public.drive_files
  for each row execute function public.drive_touch_updated_at();
create trigger drive_permissions_touch_updated_at
  before update on public.drive_permissions
  for each row execute function public.drive_touch_updated_at();
create trigger task_file_links_touch_updated_at
  before update on public.task_file_links
  for each row execute function public.drive_touch_updated_at();

-- ---------------------------------------------------------------------------
-- Versi berkas
-- ---------------------------------------------------------------------------

create or replace function public.drive_assign_version()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_workspace uuid;
  v_deleted timestamptz;
  v_migrating boolean :=
    coalesce(current_setting('weact.drive_migration', true), '') = 'on';
begin
  select df.workspace_id, df.deleted_at
  into v_workspace, v_deleted
  from public.drive_files df
  where df.id = new.file_id
  for update;

  if not found or (v_deleted is not null and not v_migrating) then
    raise exception 'Berkas tidak ditemukan atau sudah dihapus.';
  end if;

  if v_migrating then
    if new.version_number is null or new.version_number <= 0 then
      raise exception 'Nomor versi migrasi tidak valid.';
    end if;

    if new.storage_bucket not in ('drive', 'documents') then
      raise exception 'Bucket versi migrasi tidak valid.';
    end if;
  else
    select coalesce(max(v.version_number), 0) + 1
    into new.version_number
    from public.drive_file_versions v
    where v.file_id = new.file_id;

    new.storage_bucket := 'drive';
    -- Objek berada di bucket drive; kunci objek adalah
    -- <workspace>/<file>/<version> (path lengkap drive/<workspace>/...).
    new.storage_path :=
      v_workspace::text || '/' || new.file_id::text || '/' || new.id::text;
  end if;

  return new;
end;
$$;

create trigger drive_file_versions_assign_number
  before insert on public.drive_file_versions
  for each row execute function public.drive_assign_version();

create or replace function public.drive_set_current_version()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform set_config('weact.drive_version_update', 'on', true);

  update public.drive_files
  set current_version_id = new.id
  where id = new.file_id;

  perform set_config('weact.drive_version_update', 'off', true);

  return null;
end;
$$;

create trigger drive_file_versions_set_current
  after insert on public.drive_file_versions
  for each row execute function public.drive_set_current_version();

create or replace function public.drive_file_version_validate()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.storage_bucket = 'documents' then
    if coalesce(current_setting('weact.drive_migration', true), '') <> 'on' then
      raise exception 'Versi baru wajib memakai bucket drive.';
    end if;
  end if;

  return new;
end;
$$;

create trigger drive_file_versions_validate
  before insert on public.drive_file_versions
  for each row execute function public.drive_file_version_validate();

-- ---------------------------------------------------------------------------
-- Validasi izin dan tautan tugas
-- ---------------------------------------------------------------------------

create or replace function public.drive_permission_validate()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_workspace uuid;
begin
  v_workspace := public.drive_target_workspace(new.folder_id, new.file_id);

  if v_workspace is null then
    raise exception 'Target izin tidak ditemukan.';
  end if;

  if new.workspace_id <> v_workspace then
    raise exception 'Ruang kerja izin tidak sesuai dengan target.';
  end if;

  if new.principal_type = 'user' and not exists (
    select 1 from public.profiles p where p.id = new.principal_id
  ) then
    raise exception 'Pengguna penerima izin tidak ditemukan.';
  end if;

  if new.principal_type = 'team' and not exists (
    select 1 from public.teams t where t.id = new.principal_id
  ) then
    raise exception 'Tim penerima izin tidak ditemukan.';
  end if;

  if new.principal_type = 'unit' and not exists (
    select 1 from public.units u where u.id = new.principal_id
  ) then
    raise exception 'Unit penerima izin tidak ditemukan.';
  end if;

  return new;
end;
$$;

create trigger drive_permissions_validate
  before insert or update on public.drive_permissions
  for each row execute function public.drive_permission_validate();

create or replace function public.drive_task_link_validate()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.version_id is not null and not exists (
    select 1
    from public.drive_file_versions v
    where v.id = new.version_id and v.file_id = new.file_id
  ) then
    raise exception 'Versi yang dikunci bukan milik berkas ini.';
  end if;

  return new;
end;
$$;

create trigger task_file_links_validate
  before insert or update on public.task_file_links
  for each row execute function public.drive_task_link_validate();

-- ---------------------------------------------------------------------------
-- Perlindungan pemilik dan integritas lintas tabel
-- ---------------------------------------------------------------------------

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
      select exists (
        select 1
        from public.org_memberships m
        join public.positions pos on pos.id = m.position_id
        where pos.scope = 'organization'
          and pos.is_leader
          and m.start_date <= current_date
          and (m.end_date is null or m.end_date >= current_date)
      ) into v_dynamic_owner;
    end if;
  end if;

  if not v_dynamic_owner then
    raise exception 'Minimal satu pemilik harus tetap ada pada berkas atau folder ini.';
  end if;

  return coalesce(new, old);
end;
$$;

create trigger drive_permissions_protect_owner
  before update or delete on public.drive_permissions
  for each row execute function public.drive_permissions_protect_owner();

create or replace function public.drive_recent_trim()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.drive_recent r
  where r.user_id = new.user_id
    and r.file_id not in (
      select r2.file_id
      from public.drive_recent r2
      where r2.user_id = new.user_id
      order by r2.opened_at desc
      limit 100
    );

  return null;
end;
$$;

create trigger drive_recent_trim
  after insert or update of opened_at on public.drive_recent
  for each row execute function public.drive_recent_trim();

-- Folder yang pindah ruang kerja membawa berkas dan izin di dalamnya.
create or replace function public.drive_folder_move_cascade()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.workspace_id is distinct from old.workspace_id then
    update public.drive_files
    set workspace_id = new.workspace_id
    where folder_id in (
      select c.descendant_id
      from public.drive_folder_closure c
      where c.ancestor_id = new.id
    );

    update public.drive_permissions
    set workspace_id = new.workspace_id
    where folder_id in (
      select c.descendant_id
      from public.drive_folder_closure c
      where c.ancestor_id = new.id
    )
      or file_id in (
        select df.id
        from public.drive_files df
        where df.folder_id in (
          select c.descendant_id
          from public.drive_folder_closure c
          where c.ancestor_id = new.id
        )
      );
  end if;

  return null;
end;
$$;

create trigger drive_folders_move_cascade
  after update of workspace_id on public.drive_folders
  for each row execute function public.drive_folder_move_cascade();

create or replace function public.drive_file_move_cascade()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.workspace_id is distinct from old.workspace_id then
    update public.drive_permissions
    set workspace_id = new.workspace_id
    where file_id = new.id;
  end if;

  return null;
end;
$$;

create trigger drive_files_move_cascade
  after update of workspace_id on public.drive_files
  for each row execute function public.drive_file_move_cascade();

-- ---------------------------------------------------------------------------
-- Ruang kerja otomatis
-- ---------------------------------------------------------------------------

create or replace function public.drive_ensure_root(p_workspace uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_root uuid;
begin
  insert into public.drive_folders (
    workspace_id, parent_id, name, created_by, inherits_permissions
  )
  values (p_workspace, null, 'Berkas', null, true)
  on conflict (workspace_id) where parent_id is null do nothing
  returning id into v_root;

  if v_root is null then
    select f.id into v_root
    from public.drive_folders f
    where f.workspace_id = p_workspace and f.parent_id is null;
  end if;

  return v_root;
end;
$$;

create or replace function public.drive_ensure_workspace_for_team(p_team uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_team public.teams;
  v_workspace uuid;
  v_root uuid;
begin
  select * into v_team from public.teams where id = p_team;

  if not found then
    return null;
  end if;

  insert into public.drive_workspaces (kind, team_id, unit_id, name, is_active)
  values ('team', v_team.id, v_team.unit_id, v_team.name, v_team.is_active)
  on conflict (team_id) where team_id is not null do update set
    unit_id = excluded.unit_id,
    name = excluded.name,
    is_active = excluded.is_active
  returning id into v_workspace;

  v_root := public.drive_ensure_root(v_workspace);

  insert into public.drive_permissions (
    workspace_id, folder_id, principal_type, principal_id, role, granted_by
  )
  values (v_workspace, v_root, 'team', v_team.id, 'editor', null)
  on conflict do nothing;

  return v_workspace;
end;
$$;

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
  values (v_workspace, v_root, 'unit', v_unit.id, 'editor', null)
  on conflict do nothing;

  return v_workspace;
end;
$$;

create or replace function public.drive_ensure_leadership_workspace()
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_workspace uuid;
begin
  insert into public.drive_workspaces (kind, team_id, unit_id, name, is_active)
  values ('leadership', null, null, 'Pimpinan', true)
  on conflict (kind) where kind = 'leadership' do update set
    name = 'Pimpinan',
    is_active = true
  returning id into v_workspace;

  perform public.drive_ensure_root(v_workspace);

  return v_workspace;
end;
$$;

create or replace function public.drive_sync_team_workspace()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.is_active then
    perform public.drive_ensure_workspace_for_team(new.id);
  else
    update public.drive_workspaces
    set is_active = false, name = new.name, updated_at = now()
    where team_id = new.id;
  end if;

  return new;
end;
$$;

create trigger teams_sync_drive_workspace
  after insert or update of name, unit_id, is_active on public.teams
  for each row execute function public.drive_sync_team_workspace();

create or replace function public.drive_sync_unit_workspace()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.is_active then
    perform public.drive_ensure_workspace_for_unit(new.id);
  else
    update public.drive_workspaces
    set is_active = false, name = new.name, updated_at = now()
    where kind = 'unit' and unit_id = new.id;
  end if;

  return new;
end;
$$;

create trigger units_sync_drive_workspace
  after insert or update of name, is_active on public.units
  for each row execute function public.drive_sync_unit_workspace();

-- ---------------------------------------------------------------------------
-- Operasi folder/berkas
-- ---------------------------------------------------------------------------

create or replace function public.drive_move_folder(p_folder uuid, p_parent uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_folder public.drive_folders;
  v_target public.drive_folders;
  v_source_role public.drive_role;
  v_target_role public.drive_role;
begin
  select * into v_folder from public.drive_folders where id = p_folder;
  select * into v_target from public.drive_folders where id = p_parent;

  if v_folder.id is null or v_folder.deleted_at is not null then
    raise exception 'Folder tidak ditemukan.';
  end if;

  if v_target.id is null or v_target.deleted_at is not null then
    raise exception 'Folder tujuan tidak ditemukan.';
  end if;

  if v_folder.parent_id is null then
    raise exception 'Folder akar tidak dapat dipindahkan.';
  end if;

  v_source_role := public.drive_effective_role(auth.uid(), v_folder.id, null);
  v_target_role := public.drive_effective_role(auth.uid(), v_target.id, null);

  if v_source_role not in ('owner', 'editor') then
    raise exception 'Anda tidak memiliki akses untuk memindahkan folder ini.';
  end if;

  if v_folder.workspace_id <> v_target.workspace_id then
    if v_source_role not in ('owner', 'editor')
      or v_target_role not in ('owner', 'editor') then
      raise exception 'Pemindahan lintas ruang kerja memerlukan akses editor di sumber dan tujuan.';
    end if;
  elsif v_target_role not in ('owner', 'editor', 'contributor') then
    raise exception 'Anda tidak memiliki akses tulis ke folder tujuan.';
  end if;

  if p_folder = p_parent or exists (
    select 1 from public.drive_folder_closure c
    where c.ancestor_id = p_folder and c.descendant_id = p_parent
  ) then
    raise exception 'Folder tidak dapat dipindahkan ke dalam subfoldernya sendiri.';
  end if;

  update public.drive_folders
  set parent_id = p_parent, workspace_id = v_target.workspace_id
  where id = p_folder;
end;
$$;

create or replace function public.drive_move_file(p_file uuid, p_folder uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_file public.drive_files;
  v_target public.drive_folders;
  v_source_role public.drive_role;
  v_target_role public.drive_role;
begin
  select * into v_file from public.drive_files where id = p_file;
  select * into v_target from public.drive_folders where id = p_folder;

  if v_file.id is null or v_file.deleted_at is not null then
    raise exception 'Berkas tidak ditemukan.';
  end if;

  if v_target.id is null or v_target.deleted_at is not null then
    raise exception 'Folder tujuan tidak ditemukan.';
  end if;

  v_source_role := public.drive_effective_role(auth.uid(), null, v_file.id);
  v_target_role := public.drive_effective_role(auth.uid(), v_target.id, null);

  if v_source_role not in ('owner', 'editor')
    and not (v_source_role = 'contributor' and v_file.owner_id = auth.uid()) then
    raise exception 'Anda tidak memiliki akses untuk memindahkan berkas ini.';
  end if;

  if v_file.workspace_id <> v_target.workspace_id then
    if v_source_role not in ('owner', 'editor')
      or v_target_role not in ('owner', 'editor') then
      raise exception 'Pemindahan lintas ruang kerja memerlukan akses editor di sumber dan tujuan.';
    end if;
  elsif v_target_role not in ('owner', 'editor', 'contributor') then
    raise exception 'Anda tidak memiliki akses tulis ke folder tujuan.';
  end if;

  update public.drive_files
  set folder_id = p_folder, workspace_id = v_target.workspace_id
  where id = p_file;
end;
$$;

create or replace function public.drive_soft_delete_file(
  p_file uuid,
  p_batch uuid default gen_random_uuid()
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_file public.drive_files;
  v_role public.drive_role;
begin
  select * into v_file from public.drive_files where id = p_file;

  if v_file.id is null or v_file.deleted_at is not null then
    raise exception 'Berkas tidak ditemukan.';
  end if;

  v_role := public.drive_effective_role(auth.uid(), null, v_file.id);

  if v_role not in ('owner', 'editor')
    and not (v_role = 'contributor' and v_file.owner_id = auth.uid()) then
    raise exception 'Anda tidak memiliki akses untuk menghapus berkas ini.';
  end if;

  update public.drive_files
  set deleted_at = now(), deleted_by = auth.uid(), deleted_batch_id = p_batch
  where id = p_file;

  return p_batch;
end;
$$;

create or replace function public.drive_soft_delete_folder(
  p_folder uuid,
  p_batch uuid default gen_random_uuid()
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_folder public.drive_folders;
  v_role public.drive_role;
  v_foreign_files integer;
begin
  select * into v_folder from public.drive_folders where id = p_folder;

  if v_folder.id is null or v_folder.deleted_at is not null then
    raise exception 'Folder tidak ditemukan.';
  end if;

  if v_folder.parent_id is null then
    raise exception 'Folder akar tidak dapat dihapus.';
  end if;

  v_role := public.drive_effective_role(auth.uid(), v_folder.id, null);

  if v_role not in ('owner', 'editor') then
    if v_role <> 'contributor' then
      raise exception 'Anda tidak memiliki akses untuk menghapus folder ini.';
    end if;

    select count(*) into v_foreign_files
    from public.drive_files df
    where df.folder_id in (
      select c.descendant_id
      from public.drive_folder_closure c
      where c.ancestor_id = p_folder
    )
      and df.deleted_at is null
      and df.owner_id <> auth.uid();

    if v_foreign_files > 0 or exists (
      select 1
      from public.drive_folders f
      where f.id in (
        select c.descendant_id
        from public.drive_folder_closure c
        where c.ancestor_id = p_folder
      )
        and f.id <> p_folder
        and f.deleted_at is null
        and f.created_by <> auth.uid()
    ) then
      raise exception 'Folder berisi berkas atau subfolder milik pengguna lain.';
    end if;
  end if;

  update public.drive_files
  set deleted_at = now(), deleted_by = auth.uid(), deleted_batch_id = p_batch
  where folder_id in (
    select c.descendant_id
    from public.drive_folder_closure c
    where c.ancestor_id = p_folder
  )
    and deleted_at is null;

  update public.drive_folders
  set deleted_at = now(), deleted_by = auth.uid(), deleted_batch_id = p_batch
  where id in (
    select c.descendant_id
    from public.drive_folder_closure c
    where c.ancestor_id = p_folder
  )
    and deleted_at is null;

  return p_batch;
end;
$$;

create or replace function public.drive_restore_file(p_file uuid, p_folder uuid default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_file public.drive_files;
  v_target public.drive_folders;
  v_role public.drive_role;
begin
  select * into v_file from public.drive_files where id = p_file;

  if v_file.id is null or v_file.deleted_at is null then
    raise exception 'Berkas tidak ditemukan di tempat sampah.';
  end if;

  v_target := null;

  if p_folder is not null then
    select * into v_target from public.drive_folders where id = p_folder;
  else
    select * into v_target from public.drive_folders where id = v_file.folder_id;
  end if;

  if v_target.id is null or v_target.deleted_at is not null then
    raise exception 'Pilih folder tujuan pemulihan.';
  end if;

  v_role := public.drive_effective_role(auth.uid(), v_target.id, null);

  if v_role not in ('owner', 'editor')
    and not (v_role = 'contributor' and v_file.owner_id = auth.uid()) then
    raise exception 'Anda tidak memiliki akses untuk memulihkan berkas ini.';
  end if;

  update public.drive_files
  set folder_id = v_target.id,
      workspace_id = v_target.workspace_id,
      deleted_at = null,
      deleted_by = null,
      deleted_batch_id = null
  where id = p_file;
end;
$$;

create or replace function public.drive_restore_folder(p_folder uuid, p_parent uuid default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_folder public.drive_folders;
  v_target public.drive_folders;
  v_role public.drive_role;
  v_parent uuid;
begin
  select * into v_folder from public.drive_folders where id = p_folder;

  if v_folder.id is null or v_folder.deleted_at is null then
    raise exception 'Folder tidak ditemukan di tempat sampah.';
  end if;

  v_parent := coalesce(p_parent, v_folder.parent_id);

  if v_parent is null then
    raise exception 'Pilih folder tujuan pemulihan.';
  end if;

  select * into v_target from public.drive_folders where id = v_parent;

  if v_target.id is null or v_target.deleted_at is not null then
    raise exception 'Pilih folder tujuan pemulihan.';
  end if;

  if v_parent = p_folder or exists (
    select 1 from public.drive_folder_closure c
    where c.ancestor_id = p_folder and c.descendant_id = v_parent
  ) then
    raise exception 'Folder tidak dapat dipulihkan ke dalam dirinya sendiri.';
  end if;

  v_role := public.drive_effective_role(auth.uid(), v_target.id, null);

  if v_role not in ('owner', 'editor') then
    raise exception 'Anda tidak memiliki akses untuk memulihkan folder ini.';
  end if;

  update public.drive_folders
  set parent_id = v_parent,
      workspace_id = v_target.workspace_id,
      deleted_at = null,
      deleted_by = null,
      deleted_batch_id = null
  where id = p_folder;

  update public.drive_folders
  set deleted_at = null, deleted_by = null, deleted_batch_id = null
  where deleted_batch_id = v_folder.deleted_batch_id
    and id in (
      select c.descendant_id
      from public.drive_folder_closure c
      where c.ancestor_id = p_folder
    )
    and deleted_at is not null;

  update public.drive_files
  set deleted_at = null, deleted_by = null, deleted_batch_id = null
  where deleted_batch_id = v_folder.deleted_batch_id
    and folder_id in (
      select c.descendant_id
      from public.drive_folder_closure c
      where c.ancestor_id = p_folder
    )
    and deleted_at is not null;
end;
$$;

create or replace function public.drive_set_inheritance(p_folder uuid, p_restrict boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role public.drive_role;
begin
  if not exists (
    select 1 from public.drive_folders f
    where f.id = p_folder and f.deleted_at is null
  ) then
    raise exception 'Folder tidak ditemukan.';
  end if;

  v_role := public.drive_effective_role(auth.uid(), p_folder, null);

  if v_role not in ('owner', 'editor') then
    raise exception 'Hanya pemilik atau editor yang dapat mengubah pewarisan akses.';
  end if;

  update public.drive_folders
  set inherits_permissions = not p_restrict
  where id = p_folder;
end;
$$;

create or replace function public.drive_touch_recent(p_file uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.drive_recent (user_id, file_id, opened_at)
  values (auth.uid(), p_file, now())
  on conflict (user_id, file_id) do update set opened_at = now();

  delete from public.drive_recent r
  where r.user_id = auth.uid()
    and r.file_id not in (
      select r2.file_id
      from public.drive_recent r2
      where r2.user_id = auth.uid()
      order by r2.opened_at desc
      limit 100
    );
end;
$$;

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------

alter table public.drive_workspaces enable row level security;
alter table public.drive_folders enable row level security;
alter table public.drive_folder_closure enable row level security;
alter table public.drive_files enable row level security;
alter table public.drive_file_versions enable row level security;
alter table public.drive_permissions enable row level security;
alter table public.drive_stars enable row level security;
alter table public.drive_recent enable row level security;
alter table public.task_file_links enable row level security;

-- Workspace
create policy "drive_workspaces_select"
  on public.drive_workspaces for select
  to authenticated
  using (
    exists (
      select 1
      from public.drive_folders f
      where f.workspace_id = drive_workspaces.id
        and f.parent_id is null
        and public.drive_effective_role(auth.uid(), f.id, null) is not null
    )
  );

-- Folder
create policy "drive_folders_select"
  on public.drive_folders for select
  to authenticated
  using (
    public.drive_effective_role(auth.uid(), id, null) is not null
    or (
      parent_id is not null
      and created_by = auth.uid()
      and public.drive_effective_role(auth.uid(), parent_id, null) is not null
    )
  );

create policy "drive_folders_insert"
  on public.drive_folders for insert
  to authenticated
  with check (
    parent_id is not null
    and created_by = auth.uid()
    and public.drive_role_rank(
      coalesce(public.drive_effective_role(auth.uid(), parent_id, null), 'viewer')
    ) >= 2
  );

create policy "drive_folders_update_staff"
  on public.drive_folders for update
  to authenticated
  using (
    public.drive_role_rank(
      coalesce(public.drive_effective_role(auth.uid(), id, null), 'viewer')
    ) >= 3
  )
  with check (
    parent_id is not null
    and public.drive_role_rank(
      coalesce(public.drive_effective_role(auth.uid(), id, null), 'viewer')
    ) >= 2
    and public.drive_role_rank(
      coalesce(public.drive_effective_role(auth.uid(), parent_id, null), 'viewer')
    ) >= 2
  );

create policy "drive_folders_update_contributor"
  on public.drive_folders for update
  to authenticated
  using (
    created_by = auth.uid()
    and public.drive_effective_role(auth.uid(), id, null) = 'contributor'
  )
  with check (
    parent_id is not null
    and created_by = auth.uid()
    and public.drive_role_rank(
      coalesce(public.drive_effective_role(auth.uid(), parent_id, null), 'viewer')
    ) >= 2
  );

create policy "drive_folders_delete_owner"
  on public.drive_folders for delete
  to authenticated
  using (public.drive_effective_role(auth.uid(), id, null) = 'owner');

-- Closure
create policy "drive_folder_closure_select"
  on public.drive_folder_closure for select
  to authenticated
  using (
    public.drive_effective_role(auth.uid(), descendant_id, null) is not null
  );

-- Berkas
create policy "drive_files_select"
  on public.drive_files for select
  to authenticated
  using (
    public.drive_effective_role(auth.uid(), null, id) is not null
    or (
      owner_id = auth.uid()
      and public.drive_effective_role(auth.uid(), folder_id, null) is not null
    )
  );

create policy "drive_files_insert"
  on public.drive_files for insert
  to authenticated
  with check (
    owner_id = auth.uid()
    and public.drive_role_rank(
      coalesce(public.drive_effective_role(auth.uid(), folder_id, null), 'viewer')
    ) >= 2
  );

create policy "drive_files_update_staff"
  on public.drive_files for update
  to authenticated
  using (
    public.drive_role_rank(
      coalesce(public.drive_effective_role(auth.uid(), null, id), 'viewer')
    ) >= 3
  )
  with check (
    public.drive_role_rank(
      coalesce(public.drive_effective_role(auth.uid(), folder_id, null), 'viewer')
    ) >= 2
  );

create policy "drive_files_update_contributor"
  on public.drive_files for update
  to authenticated
  using (
    owner_id = auth.uid()
    and public.drive_effective_role(auth.uid(), null, id) = 'contributor'
  )
  with check (
    owner_id = auth.uid()
    and public.drive_role_rank(
      coalesce(public.drive_effective_role(auth.uid(), folder_id, null), 'viewer')
    ) >= 2
  );

create policy "drive_files_delete_owner"
  on public.drive_files for delete
  to authenticated
  using (public.drive_effective_role(auth.uid(), null, id) = 'owner');

-- Versi
create policy "drive_file_versions_select"
  on public.drive_file_versions for select
  to authenticated
  using (public.drive_effective_role(auth.uid(), null, file_id) is not null);

create policy "drive_file_versions_insert"
  on public.drive_file_versions for insert
  to authenticated
  with check (
    uploaded_by = auth.uid()
    and public.drive_role_rank(
      coalesce(public.drive_effective_role(auth.uid(), null, file_id), 'viewer')
    ) >= 2
  );

-- Izin
create policy "drive_permissions_select"
  on public.drive_permissions for select
  to authenticated
  using (
    public.drive_effective_role(auth.uid(), folder_id, file_id) is not null
  );

create policy "drive_permissions_insert"
  on public.drive_permissions for insert
  to authenticated
  with check (
    granted_by = auth.uid()
    and public.drive_role_rank(
      coalesce(public.drive_effective_role(auth.uid(), folder_id, file_id), 'viewer')
    ) >= 3
    and (
      role <> 'owner'
      or public.drive_effective_role(auth.uid(), folder_id, file_id) = 'owner'
    )
  );

create policy "drive_permissions_update"
  on public.drive_permissions for update
  to authenticated
  using (
    public.drive_role_rank(
      coalesce(public.drive_effective_role(auth.uid(), folder_id, file_id), 'viewer')
    ) >= 3
    and (
      role <> 'owner'
      or public.drive_effective_role(auth.uid(), folder_id, file_id) = 'owner'
    )
  )
  with check (
    public.drive_role_rank(
      coalesce(public.drive_effective_role(auth.uid(), folder_id, file_id), 'viewer')
    ) >= 3
    and (
      role <> 'owner'
      or public.drive_effective_role(auth.uid(), folder_id, file_id) = 'owner'
    )
  );

create policy "drive_permissions_delete"
  on public.drive_permissions for delete
  to authenticated
  using (
    public.drive_role_rank(
      coalesce(public.drive_effective_role(auth.uid(), folder_id, file_id), 'viewer')
    ) >= 3
    and (
      role <> 'owner'
      or public.drive_effective_role(auth.uid(), folder_id, file_id) = 'owner'
    )
  );

-- Bintang dan terbaru
create policy "drive_stars_select_own"
  on public.drive_stars for select
  to authenticated
  using (user_id = auth.uid());

create policy "drive_stars_insert_own"
  on public.drive_stars for insert
  to authenticated
  with check (user_id = auth.uid());

create policy "drive_stars_delete_own"
  on public.drive_stars for delete
  to authenticated
  using (user_id = auth.uid());

create policy "drive_recent_select_own"
  on public.drive_recent for select
  to authenticated
  using (user_id = auth.uid());

create policy "drive_recent_insert_own"
  on public.drive_recent for insert
  to authenticated
  with check (user_id = auth.uid());

create policy "drive_recent_update_own"
  on public.drive_recent for update
  to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

create policy "drive_recent_delete_own"
  on public.drive_recent for delete
  to authenticated
  using (user_id = auth.uid());

-- Tautan tugas
create policy "task_file_links_select"
  on public.task_file_links for select
  to authenticated
  using (public.can_view_task(task_id));

create policy "task_file_links_insert"
  on public.task_file_links for insert
  to authenticated
  with check (
    public.can_edit_task(task_id)
    and linked_by = auth.uid()
    and public.drive_role_rank(
      coalesce(public.drive_effective_role(auth.uid(), null, file_id), 'viewer')
    ) >= 2
    and (
      not share_with_task_viewers
      or public.drive_role_rank(
        coalesce(public.drive_effective_role(auth.uid(), null, file_id), 'viewer')
      ) >= 3
    )
  );

create policy "task_file_links_update"
  on public.task_file_links for update
  to authenticated
  using (
    public.can_edit_task(task_id)
    and public.drive_role_rank(
      coalesce(public.drive_effective_role(auth.uid(), null, file_id), 'viewer')
    ) >= 2
  )
  with check (
    public.can_edit_task(task_id)
    and public.drive_role_rank(
      coalesce(public.drive_effective_role(auth.uid(), null, file_id), 'viewer')
    ) >= 2
    and (
      not share_with_task_viewers
      or public.drive_role_rank(
        coalesce(public.drive_effective_role(auth.uid(), null, file_id), 'viewer')
      ) >= 3
    )
  );

create policy "task_file_links_delete"
  on public.task_file_links for delete
  to authenticated
  using (
    public.can_edit_task(task_id)
    and public.drive_role_rank(
      coalesce(public.drive_effective_role(auth.uid(), null, file_id), 'viewer')
    ) >= 2
  );

-- ---------------------------------------------------------------------------
-- Hak akses
-- ---------------------------------------------------------------------------

grant select on public.drive_workspaces to authenticated;
-- Hapus permanen tidak diberikan ke klien: hanya lewat fungsi pembersihan
-- service-role setelah konfirmasi tugas terkait.
grant select, insert, update on public.drive_folders to authenticated;
grant select on public.drive_folder_closure to authenticated;
grant select, insert, update on public.drive_files to authenticated;
grant select, insert on public.drive_file_versions to authenticated;
grant select, insert, update, delete on public.drive_permissions to authenticated;
grant select, insert, delete on public.drive_stars to authenticated;
grant select, insert, update, delete on public.drive_recent to authenticated;
grant select, insert, update, delete on public.task_file_links to authenticated;

grant execute on function public.drive_effective_role(uuid, uuid, uuid) to authenticated;
grant execute on function public.drive_user_in_unit(uuid, uuid) to authenticated;
grant execute on function public.drive_user_can_view_task(uuid, uuid) to authenticated;
grant execute on function public.drive_move_folder(uuid, uuid) to authenticated;
grant execute on function public.drive_move_file(uuid, uuid) to authenticated;
grant execute on function public.drive_soft_delete_file(uuid, uuid) to authenticated;
grant execute on function public.drive_soft_delete_folder(uuid, uuid) to authenticated;
grant execute on function public.drive_restore_file(uuid, uuid) to authenticated;
grant execute on function public.drive_restore_folder(uuid, uuid) to authenticated;
grant execute on function public.drive_set_inheritance(uuid, boolean) to authenticated;
grant execute on function public.drive_touch_recent(uuid) to authenticated;
