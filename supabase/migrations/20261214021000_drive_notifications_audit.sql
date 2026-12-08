-- Notifikasi dan audit untuk WeAct Drive.

-- ---------------------------------------------------------------------------
-- Tautan notifikasi ke berkas/folder Drive
-- ---------------------------------------------------------------------------

alter table public.notifications
  add column if not exists drive_file_id uuid
    references public.drive_files (id) on delete set null,
  add column if not exists drive_folder_id uuid
    references public.drive_folders (id) on delete set null;

create index if not exists notifications_drive_file_idx
  on public.notifications (drive_file_id);
create index if not exists notifications_drive_folder_idx
  on public.notifications (drive_folder_id);

-- ---------------------------------------------------------------------------
-- Preferensi pengguna
-- ---------------------------------------------------------------------------

create or replace function public.drive_seed_notification_preferences()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.notification_preferences (user_id, type)
  select new.id, t.type
  from (
    values
      ('drive_access_granted'::public.notification_type),
      ('drive_access_requested'::public.notification_type),
      ('drive_file_permanently_deleted'::public.notification_type)
  ) as t(type)
  on conflict do nothing;

  return new;
end;
$$;

create trigger profiles_seed_drive_notification_preferences
  after insert on public.profiles
  for each row execute function public.drive_seed_notification_preferences();

insert into public.notification_preferences (user_id, type)
select p.id, t.type
from public.profiles p
cross join (
  values
    ('drive_access_granted'::public.notification_type),
    ('drive_access_requested'::public.notification_type),
    ('drive_file_permanently_deleted'::public.notification_type)
) as t(type)
on conflict do nothing;

-- ---------------------------------------------------------------------------
-- Notifikasi pemberian akses
-- ---------------------------------------------------------------------------

create or replace function public.notify_drive_access_granted()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text;
  v_actor text;
  v_title text;
begin
  if coalesce(current_setting('weact.drive_migration', true), '') = 'on' then
    return new;
  end if;

  if new.granted_by is null then
    return new;
  end if;

  if new.file_id is not null then
    select df.name into v_name
    from public.drive_files df
    where df.id = new.file_id;
  else
    select f.name into v_name
    from public.drive_folders f
    where f.id = new.folder_id;
  end if;

  v_actor := public.notification_actor_name(new.granted_by);
  v_title := v_actor || ' membagikan akses';

  with recursive unit_tree as (
    select u.id
    from public.units u
    where new.principal_type = 'unit' and u.id = new.principal_id
    union all
    select child.id
    from public.units child
    join unit_tree parent on child.parent_id = parent.id
  ),
  recipients as (
    select new.principal_id as user_id
    where new.principal_type = 'user'
    union
    select m.user_id
    from public.org_memberships m
    where new.principal_type = 'team'
      and m.team_id = new.principal_id
      and m.start_date <= current_date
      and (m.end_date is null or m.end_date >= current_date)
    union
    select m.user_id
    from public.org_memberships m
    where new.principal_type = 'unit'
      and m.unit_id in (select id from unit_tree)
      and m.start_date <= current_date
      and (m.end_date is null or m.end_date >= current_date)
    union
    select p.id
    from public.profiles p
    where new.principal_type = 'organization' and p.is_active
  )
  insert into public.notifications (
    user_id, type, actor_id, title, body, drive_file_id, drive_folder_id
  )
  select distinct
    r.user_id,
    'drive_access_granted'::public.notification_type,
    new.granted_by,
    v_title,
    left(
      coalesce(v_name, 'Berkas Drive') || ' · ' ||
      case new.role
        when 'owner' then 'Pemilik'
        when 'editor' then 'Editor'
        when 'contributor' then 'Kontributor'
        else 'Penglihat'
      end,
      300
    ),
    new.file_id,
    new.folder_id
  from recipients r
  where r.user_id is not null
    and r.user_id <> new.granted_by;

  return new;
end;
$$;

create trigger drive_permissions_notify_granted
  after insert on public.drive_permissions
  for each row execute function public.notify_drive_access_granted();

-- ---------------------------------------------------------------------------
-- Permintaan akses
-- ---------------------------------------------------------------------------

create or replace function public.drive_request_access(
  p_file uuid,
  p_task uuid default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_file public.drive_files;
  v_actor text;
begin
  if auth.uid() is null then
    raise exception 'Anda harus masuk terlebih dahulu.';
  end if;

  select * into v_file
  from public.drive_files
  where id = p_file and deleted_at is null;

  if not found then
    raise exception 'Berkas tidak ditemukan.';
  end if;

  if public.drive_effective_role(auth.uid(), null, p_file) is not null then
    raise exception 'Anda sudah memiliki akses ke berkas ini.';
  end if;

  v_actor := public.notification_actor_name(auth.uid());

  insert into public.notifications (
    user_id, type, task_id, actor_id, title, body, drive_file_id
  )
  values (
    v_file.owner_id,
    'drive_access_requested'::public.notification_type,
    p_task,
    auth.uid(),
    v_actor || ' meminta akses',
    left(v_file.name || ' · minta pemilik membagikan berkas ini.', 300),
    p_file
  );
end;
$$;

grant execute on function public.drive_request_access(uuid, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Notifikasi hapus permanen
-- ---------------------------------------------------------------------------

create or replace function public.notify_drive_file_permanently_deleted()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.notifications (
    user_id, type, task_id, actor_id, title, body
  )
  select distinct
    r.user_id,
    'drive_file_permanently_deleted'::public.notification_type,
    l.task_id,
    auth.uid(),
    'Lampiran tugas dihapus permanen',
    left(old.name || ' dihapus permanen dari WeAct Drive.', 300)
  from public.task_file_links l
  cross join lateral (
    select t.creator_id as user_id
    from public.tasks t
    where t.id = l.task_id
    union
    select t.assignee_id
    from public.tasks t
    where t.id = l.task_id
    union
    select tc.profile_id
    from public.task_collaborators tc
    where tc.task_id = l.task_id
  ) r
  where l.file_id = old.id
    and r.user_id is not null
    and r.user_id is distinct from auth.uid();

  return old;
end;
$$;

create trigger drive_files_notify_permanent_delete
  before delete on public.drive_files
  for each row execute function public.notify_drive_file_permanently_deleted();

-- ---------------------------------------------------------------------------
-- Audit: unit untuk entitas Drive
-- ---------------------------------------------------------------------------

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
    when 'task_collaborators', 'task_documents', 'task_file_links' then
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

do $$
declare
  v_pairs text[][] := array[
    array['drive_workspaces', 'drive_workspace'],
    array['drive_folders', 'drive_folder'],
    array['drive_files', 'drive_file'],
    array['drive_file_versions', 'drive_file_version'],
    array['drive_permissions', 'drive_permission'],
    array['task_file_links', 'task_file_link']
  ];
  i integer;
begin
  for i in 1 .. array_length(v_pairs, 1) loop
    execute format(
      'drop trigger if exists audit_row_change on public.%I',
      v_pairs[i][1]
    );
    execute format(
      'create trigger audit_row_change after insert or update or delete on public.%I for each row execute function public.audit_row_change(%L)',
      v_pairs[i][1],
      v_pairs[i][2]
    );
  end loop;
end;
$$;
