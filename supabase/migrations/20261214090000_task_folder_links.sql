-- Tautkan tugas ke folder WeAct Drive.
--
-- Tautan hanya referensi: tugas menyimpan folder_id beserta snapshot nama.
-- Folder yang di-rename memperbarui snapshot; folder yang dipindahkan tetap
-- tertaut karena id tidak berubah; folder yang dihapus permanen menyisakan
-- tombstone (folder_id null + nama terakhir).
--
-- Ringkasan status, breadcrumb, dan hitungan isi dihitung di server lewat satu
-- RPC agar klien tidak perlu menanyakan setiap folder satu per satu.

-- ---------------------------------------------------------------------------
-- Tabel
-- ---------------------------------------------------------------------------

create table public.task_folder_links (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.tasks (id) on delete cascade,
  folder_id uuid references public.drive_folders (id) on delete set null,
  folder_name_snapshot text,
  linked_by uuid references public.profiles (id) on delete set null,
  linked_at timestamptz not null default now(),
  unique (task_id, folder_id)
);

create index task_folder_links_folder_idx
  on public.task_folder_links (folder_id);
create index task_folder_links_task_idx
  on public.task_folder_links (task_id, linked_at);

alter table public.task_folder_links enable row level security;

create policy "task_folder_links_select"
  on public.task_folder_links for select
  to authenticated
  using (public.can_view_task(task_id));

create policy "task_folder_links_insert"
  on public.task_folder_links for insert
  to authenticated
  with check (
    public.can_edit_task(task_id)
    and linked_by = auth.uid()
    and folder_id is not null
    and exists (
      select 1
      from public.drive_folders f
      where f.id = folder_id
        and f.deleted_at is null
    )
    and public.drive_effective_role(auth.uid(), folder_id, null) is not null
  );

create policy "task_folder_links_delete"
  on public.task_folder_links for delete
  to authenticated
  using (
    public.can_edit_task(task_id)
    and (
      folder_id is null
      or public.drive_effective_role(auth.uid(), folder_id, null) is not null
    )
  );

grant select, insert, delete on public.task_folder_links to authenticated;

-- ---------------------------------------------------------------------------
-- Snapshot nama folder
-- ---------------------------------------------------------------------------

create or replace function public.task_folder_link_snapshot_name()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.folder_id is not null
    and (
      tg_op = 'INSERT'
      or new.folder_id is distinct from old.folder_id
      or new.folder_name_snapshot is null
    ) then
    select f.name into new.folder_name_snapshot
    from public.drive_folders f
    where f.id = new.folder_id;
  end if;

  return new;
end;
$$;

create trigger task_folder_links_snapshot_name
  before insert or update on public.task_folder_links
  for each row execute function public.task_folder_link_snapshot_name();

-- Nama terakhir mengikuti folder sebelum dihapus permanen.
create or replace function public.drive_folder_sync_task_link_name()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.name is distinct from old.name then
    update public.task_folder_links
    set folder_name_snapshot = new.name
    where folder_id = new.id;
  end if;

  return null;
end;
$$;

create trigger drive_folders_sync_task_link_name
  after update of name on public.drive_folders
  for each row execute function public.drive_folder_sync_task_link_name();

-- ---------------------------------------------------------------------------
-- Aktivitas tugas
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
      'folder_unlink'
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
    values (v_task_id, auth.uid(), 'folder_link', null, v_name);
  elsif tg_op = 'DELETE' then
    insert into public.task_activity (task_id, actor_id, type, old_value, new_value)
    values (v_task_id, auth.uid(), 'folder_unlink', v_name, null);
  end if;

  return coalesce(new, old);
end;
$$;

create trigger task_folder_links_log_activity
  after insert or delete on public.task_folder_links
  for each row execute function public.log_task_folder_link_activity();

-- ---------------------------------------------------------------------------
-- Audit
-- ---------------------------------------------------------------------------

alter table public.audit_logs
  drop constraint if exists audit_logs_action_check;

alter table public.audit_logs
  add constraint audit_logs_action_check
  check (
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
      'integrity_check',
      'access_request'
    )
  );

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
         'projects', 'doc_folders', 'approval_flows', 'approval_requests',
         'teams' then
      return (p_row ->> 'unit_id')::uuid;
    when 'org_memberships' then
      v_unit := (p_row ->> 'unit_id')::uuid;

      if v_unit is null and (p_row ->> 'team_id') is not null then
        select t.unit_id into v_unit
        from public.teams t
        where t.id = (p_row ->> 'team_id')::uuid;
      end if;

      return v_unit;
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
    when 'task_collaborators', 'task_documents', 'task_file_links',
         'task_folder_links' then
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
    when 'drive_workspaces' then
      return (p_row ->> 'unit_id')::uuid;
    when 'drive_folders', 'drive_files', 'drive_permissions' then
      select w.unit_id into v_unit
      from public.drive_workspaces w
      where w.id = (p_row ->> 'workspace_id')::uuid;
      return v_unit;
    when 'drive_file_versions' then
      select w.unit_id into v_unit
      from public.drive_files df
      join public.drive_workspaces w on w.id = df.workspace_id
      where df.id = (p_row ->> 'file_id')::uuid;
      return v_unit;
    else
      return null;
  end case;
end;
$$;

drop trigger if exists audit_row_change on public.task_folder_links;

create trigger audit_row_change
  after insert or update or delete on public.task_folder_links
  for each row execute function public.audit_row_change('task_folder_link');

-- ---------------------------------------------------------------------------
-- Ringkasan tautan folder untuk satu tugas
-- ---------------------------------------------------------------------------

create or replace function public.task_folder_link_summary(p_task uuid)
returns table (
  link_id uuid,
  folder_id uuid,
  folder_name text,
  status text,
  workspace_id uuid,
  workspace_name text,
  workspace_kind public.drive_workspace_kind,
  parent_id uuid,
  breadcrumb jsonb,
  subfolder_count integer,
  document_count integer,
  updated_at timestamptz,
  owner_name text,
  role public.drive_role,
  linked_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'Anda harus masuk terlebih dahulu.';
  end if;

  if not public.can_view_task(p_task) then
    raise exception 'Tugas tidak ditemukan atau tidak dapat diakses.';
  end if;

  return query
  with links as (
    select
      l.id,
      l.folder_id,
      l.folder_name_snapshot,
      l.linked_at
    from public.task_folder_links l
    where l.task_id = p_task
  ),
  base as (
    select
      l.id as link_id,
      l.folder_id,
      l.folder_name_snapshot,
      l.linked_at,
      f.name as live_name,
      f.deleted_at,
      f.parent_id,
      f.workspace_id,
      f.updated_at as folder_updated_at,
      w.name as workspace_name,
      w.kind as workspace_kind,
      case
        when l.folder_id is not null
          and f.id is not null
          and f.deleted_at is null
        then public.drive_effective_role(auth.uid(), l.folder_id, null)
      end as role
    from links l
    left join public.drive_folders f on f.id = l.folder_id
    left join public.drive_workspaces w on w.id = f.workspace_id
  )
  select
    b.link_id,
    b.folder_id,
    coalesce(b.live_name, b.folder_name_snapshot, 'Folder tanpa nama') as folder_name,
    case
      when b.folder_id is null then 'dihapus'
      when b.deleted_at is not null then 'di_sampah'
      when b.role is null then 'akses_diperlukan'
      else 'tersedia'
    end as status,
    case when b.role is not null then b.workspace_id end,
    case when b.role is not null then b.workspace_name end,
    case when b.role is not null then b.workspace_kind end,
    case when b.role is not null then b.parent_id end,
    case
      when b.role is not null then (
        select jsonb_agg(
          jsonb_build_object('id', a.id, 'name', a.name)
          order by c.depth desc
        )
        from public.drive_folder_closure c
        join public.drive_folders a on a.id = c.ancestor_id
        where c.descendant_id = b.folder_id
          and c.depth > 0
          and public.drive_effective_role(auth.uid(), a.id, null) is not null
      )
    end as breadcrumb,
    case
      when b.role is not null and b.deleted_at is null
      then agg.subfolder_count
    end as subfolder_count,
    case
      when b.role is not null and b.deleted_at is null
      then agg.document_count
    end as document_count,
    case
      when b.role is not null and b.deleted_at is null then agg.updated_at
      when b.role is not null then b.folder_updated_at
    end as updated_at,
    case
      when b.folder_id is not null and b.deleted_at is null and b.role is null
      then owner.owner_name
    end as owner_name,
    b.role,
    b.linked_at
  from base b
  left join lateral (
    select
      count(distinct d.id) filter (
        where d.id <> b.folder_id
          and d.deleted_at is null
          and public.drive_effective_role(auth.uid(), d.id, null) is not null
      )::integer as subfolder_count,
      count(distinct fi.id) filter (
        where fi.deleted_at is null
          and public.drive_effective_role(auth.uid(), null, fi.id) is not null
      )::integer as document_count,
      greatest(
        b.folder_updated_at,
        max(d.updated_at) filter (
          where d.id <> b.folder_id
            and d.deleted_at is null
            and public.drive_effective_role(auth.uid(), d.id, null) is not null
        ),
        max(fi.updated_at) filter (
          where fi.deleted_at is null
            and public.drive_effective_role(auth.uid(), null, fi.id) is not null
        )
      ) as updated_at
    from public.drive_folder_closure c
    join public.drive_folders d on d.id = c.descendant_id
    left join public.drive_files fi on fi.folder_id = c.descendant_id
    where c.ancestor_id = b.folder_id
      and b.role is not null
      and b.deleted_at is null
  ) agg on true
  left join lateral (
    select coalesce(o.owner_name, o.position_title) as owner_name
    from public.drive_workspace_owner(b.workspace_id) o
    limit 1
  ) owner on b.role is null and b.deleted_at is null
  order by b.linked_at asc, b.link_id asc;
end;
$$;

revoke all on function public.task_folder_link_summary(uuid) from public;
grant execute on function public.task_folder_link_summary(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Tugas yang memakai folder (panel Drive)
-- ---------------------------------------------------------------------------

create or replace function public.drive_folder_linked_tasks(p_folder uuid)
returns table (
  task_id uuid,
  task_title text,
  task_status public.task_status,
  linked_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'Anda harus masuk terlebih dahulu.';
  end if;

  if public.drive_effective_role(auth.uid(), p_folder, null) is null then
    raise exception 'Folder tidak ditemukan atau tidak dapat diakses.';
  end if;

  return query
  select
    t.id,
    t.title,
    t.status,
    min(l.linked_at) as linked_at
  from public.task_folder_links l
  join public.tasks t on t.id = l.task_id
  where l.folder_id in (
    select c.descendant_id
    from public.drive_folder_closure c
    where c.ancestor_id = p_folder
  )
    and public.can_view_task(l.task_id)
  group by t.id, t.title, t.status
  order by min(l.linked_at) asc;
end;
$$;

revoke all on function public.drive_folder_linked_tasks(uuid) from public;
grant execute on function public.drive_folder_linked_tasks(uuid) to authenticated;

create or replace function public.drive_folder_task_link_count(p_folders uuid[])
returns integer
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  if auth.uid() is null then
    raise exception 'Anda harus masuk terlebih dahulu.';
  end if;

  if p_folders is null or cardinality(p_folders) = 0 then
    return 0;
  end if;

  if exists (
    select 1
    from unnest(p_folders) as f (id)
    where public.drive_effective_role(auth.uid(), f.id, null) is null
  ) then
    raise exception 'Folder tidak ditemukan atau tidak dapat diakses.';
  end if;

  select count(distinct l.task_id)::integer
  into v_count
  from public.task_folder_links l
  where l.folder_id in (
    select c.descendant_id
    from public.drive_folder_closure c
    where c.ancestor_id = any (p_folders)
  );

  return coalesce(v_count, 0);
end;
$$;

revoke all on function public.drive_folder_task_link_count(uuid[]) from public;
grant execute on function public.drive_folder_task_link_count(uuid[]) to authenticated;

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

  select o.owner_id into v_owner
  from public.drive_workspace_owner(v_folder.workspace_id) o
  limit 1;

  v_owner := coalesce(v_owner, v_folder.created_by);
  v_actor := public.notification_actor_name(auth.uid());

  if v_owner is not null and v_owner <> auth.uid() then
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
  end if;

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

revoke all on function public.drive_request_folder_access(uuid, uuid) from public;
grant execute on function public.drive_request_folder_access(uuid, uuid) to authenticated;
