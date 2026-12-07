-- ---------------------------------------------------------------------------
-- Akses modul untuk struktur Unit/Tim/Jabatan/Keanggotaan
--
-- File ini menambahkan tim pada tugas, mengganti fungsi akses tugas dan
-- disposisi, serta memasang audit untuk teams/org_memberships. Nilai enum
-- persetujuan baru ditambahkan di sini dan baru dipakai pada migrasi
-- berikutnya agar aman dalam satu transaksi.
-- ---------------------------------------------------------------------------

alter type public.approval_approver_type add value if not exists 'team_leader';
alter type public.approval_approver_type add value if not exists 'org_leader';

-- ---------------------------------------------------------------------------
-- Tugas: tim dan kesesuaian unit
-- ---------------------------------------------------------------------------

alter table public.tasks
  add column if not exists team_id uuid references public.teams (id) on delete set null;

create index if not exists tasks_team_idx on public.tasks (team_id);

create or replace function public.set_task_team_unit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_team public.teams;
begin
  if new.team_id is null then
    return new;
  end if;

  select * into v_team
  from public.teams t
  where t.id = new.team_id;

  if not found then
    raise exception 'Tim tidak ditemukan.';
  end if;

  if not v_team.is_active then
    raise exception 'Tim sudah nonaktif.';
  end if;

  new.unit_id := v_team.unit_id;
  return new;
end;
$$;

drop trigger if exists tasks_set_team_unit on public.tasks;
create trigger tasks_set_team_unit
  before insert or update of team_id, unit_id on public.tasks
  for each row execute function public.set_task_team_unit();

revoke all on function public.set_task_team_unit() from public, anon;

-- ---------------------------------------------------------------------------
-- Fungsi akses tugas
-- ---------------------------------------------------------------------------

create or replace function public.can_create_tasks()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_leader()
    or public.is_org_leader(auth.uid())
    or exists (select 1 from public.led_unit_ids(auth.uid()) as u)
    or exists (select 1 from public.led_team_ids(auth.uid()) as t);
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
    or public.is_org_leader(auth.uid())
    or exists (
      select 1
      from public.profiles p
      where p.id = target_profile
        and p.is_active
        and (
          public.can_access_unit(p.unit_id)
          or exists (
            select 1
            from public.active_memberships(target_profile) m
            where m.unit_id in (
                select u from public.led_unit_ids(auth.uid()) as u
              )
              or m.team_id in (
                select t from public.led_team_ids(auth.uid()) as t
              )
          )
        )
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
        or public.is_org_leader(auth.uid())
        or t.creator_id = auth.uid()
        or t.assignee_id = auth.uid()
        or public.can_access_unit(t.unit_id)
        or (t.team_id is not null and public.is_team_member(auth.uid(), t.team_id))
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
        or public.is_org_leader(auth.uid())
        or t.creator_id = auth.uid()
        or t.assignee_id = auth.uid()
        or (t.project_id is not null and public.can_edit_project_tasks(t.project_id))
        or (public.is_leader() and public.can_access_unit(t.unit_id))
        or (t.unit_id in (select u from public.led_unit_ids(auth.uid()) as u))
        or (t.team_id is not null and t.team_id in (
          select tm from public.led_team_ids(auth.uid()) as tm
        ))
        or exists (
          select 1
          from public.task_collaborators tc
          where tc.task_id = t.id and tc.profile_id = auth.uid()
        )
      )
  );
$$;

-- Pelaksana hanya boleh mengubah status/progres. Ketua tim dan pimpinan
-- organisasi berbasis keanggotaan boleh mengubah seluruh isi tugas.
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
    or public.is_org_leader(auth.uid())
    or old.creator_id = auth.uid()
    or (public.is_leader() and public.can_access_unit(old.unit_id))
    or old.unit_id in (select u from public.led_unit_ids(auth.uid()) as u)
    or (old.team_id is not null and old.team_id in (
      select t from public.led_team_ids(auth.uid()) as t
    )) then
    return new;
  end if;

  if new.title is distinct from old.title
    or new.description is distinct from old.description
    or new.unit_id is distinct from old.unit_id
    or new.team_id is distinct from old.team_id
    or new.assignee_id is distinct from old.assignee_id
    or new.creator_id is distinct from old.creator_id
    or new.priority is distinct from old.priority
    or new.start_date is distinct from old.start_date
    or new.due_date is distinct from old.due_date
    or new.parent_task_id is distinct from old.parent_task_id
    or new.project_id is distinct from old.project_id
    or new.milestone_id is distinct from old.milestone_id then
    raise exception 'Pelaksana hanya dapat mengubah status dan progres tugas.';
  end if;

  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- RLS tugas
-- ---------------------------------------------------------------------------

drop policy if exists "tasks_select_visible" on public.tasks;
create policy "tasks_select_visible"
  on public.tasks for select
  to authenticated
  using (
    public.sees_all()
    or public.is_org_leader(auth.uid())
    or creator_id = auth.uid()
    or assignee_id = auth.uid()
    or public.can_access_unit(unit_id)
    or (team_id is not null and public.is_team_member(auth.uid(), team_id))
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
        and (
          public.can_access_unit(unit_id)
          or (team_id is not null and team_id in (
            select t from public.led_team_ids(auth.uid()) as t
          ))
        )
        and (
          assignee_id is null
          or (
            public.can_assign_to(assignee_id)
            and (
              team_id is null
              or public.is_team_member(assignee_id, team_id)
              or public.sees_all()
              or public.is_org_leader(auth.uid())
              or public.is_leader()
            )
          )
        )
      )
      or (
        project_id is not null
        and public.can_edit_project_tasks(project_id)
        and (
          assignee_id is null
          or public.is_project_member(project_id, assignee_id, false)
        )
        and (
          assignee_id is null
          or team_id is null
          or public.is_team_member(assignee_id, team_id)
          or public.sees_all()
          or public.is_org_leader(auth.uid())
          or public.is_leader()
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
      or public.is_org_leader(auth.uid())
      or creator_id = auth.uid()
      or assignee_id = auth.uid()
      or (project_id is not null and public.can_edit_project_tasks(project_id))
      or (public.is_leader() and public.can_access_unit(unit_id))
      or unit_id in (select u from public.led_unit_ids(auth.uid()) as u)
      or (team_id is not null and team_id in (
        select t from public.led_team_ids(auth.uid()) as t
      ))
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
        and (
          public.can_access_unit(unit_id)
          or (team_id is not null and team_id in (
            select t from public.led_team_ids(auth.uid()) as t
          ))
        )
        and (assignee_id is null or public.can_assign_to(assignee_id))
        and (
          assignee_id is null
          or team_id is null
          or public.is_team_member(assignee_id, team_id)
          or public.sees_all()
          or public.is_org_leader(auth.uid())
          or public.is_leader()
        )
      )
      or (
        project_id is not null
        and public.can_edit_project_tasks(project_id)
        and (
          assignee_id is null
          or public.is_project_member(project_id, assignee_id, false)
        )
        and (
          assignee_id is null
          or team_id is null
          or public.is_team_member(assignee_id, team_id)
          or public.sees_all()
          or public.is_org_leader(auth.uid())
          or public.is_leader()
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
    or public.is_org_leader(auth.uid())
    or creator_id = auth.uid()
    or (public.is_leader() and public.can_access_unit(unit_id))
    or unit_id in (select u from public.led_unit_ids(auth.uid()) as u)
    or (team_id is not null and team_id in (
      select t from public.led_team_ids(auth.uid()) as t
    ))
    or (project_id is not null and public.can_manage_project(project_id))
  );

-- ---------------------------------------------------------------------------
-- Disposisi: penerima harus berada dalam cakupan kepemimpinan pemberi
-- ---------------------------------------------------------------------------

create or replace function public.create_disposition(
  p_letter uuid,
  p_parent_recipient uuid,
  p_note text,
  p_due_date date,
  p_instruction_ids uuid[],
  p_recipient_ids uuid[]
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_letter public.incoming_letters;
  v_parent public.dispositions;
  v_parent_id uuid;
  v_parent_recipient public.disposition_recipients;
  v_disposition public.dispositions;
  v_profile public.profiles;
  v_recipient uuid;
  v_recipients uuid[];
  v_instruction uuid;
  v_instructions uuid[];
  v_subject text;
  v_title text;
  v_is_org_leader boolean;
  v_has_membership boolean;
  v_has_legacy_scope boolean;
begin
  if auth.uid() is null then
    raise exception 'Anda harus masuk terlebih dahulu.';
  end if;

  select * into v_letter
  from public.incoming_letters l
  where l.id = p_letter;

  if not found then
    raise exception 'Surat tidak ditemukan.';
  end if;

  if v_letter.status not in ('registered', 'in_disposition') then
    raise exception 'Surat ini sudah selesai atau diarsipkan.';
  end if;

  if p_note is null or char_length(btrim(p_note)) not between 1 and 5000 then
    raise exception 'Arahan disposisi wajib diisi maksimal 5000 karakter.';
  end if;

  if p_due_date is null then
    raise exception 'Batas waktu disposisi wajib diisi.';
  end if;

  v_is_org_leader := public.is_org_leader(auth.uid());
  v_has_membership := exists (
    select 1 from public.active_memberships(auth.uid())
  );
  v_has_legacy_scope := exists (
    select 1
    from public.profiles p
    where p.id = auth.uid()
      and (p.unit_id is not null or p.position_id is not null)
  );

  -- Pengguna model keanggotaan hanya boleh mendisposisikan bila pemimpin.
  -- Profil lama yang sudah punya unit/jabatan tetapi belum punya keanggotaan
  -- tetap memakai aturan lama sampai keanggotaan diisi; profil tanpa keduanya
  -- diperlakukan sebagai pihak luar.
  if v_has_membership then
    if not (
      public.is_admin()
      or v_is_org_leader
      or exists (select 1 from public.led_unit_ids(auth.uid()) as u)
      or exists (select 1 from public.led_team_ids(auth.uid()) as t)
    ) then
      raise exception 'Anda tidak memiliki cakupan kepemimpinan untuk mendisposisikan surat.';
    end if;
  elsif not v_has_legacy_scope then
    raise exception 'Anda tidak memiliki cakupan kepemimpinan untuk mendisposisikan surat.';
  end if;

  if p_parent_recipient is null then
    -- Posisi akar: hanya penerima surat pertama.
    if v_letter.first_addressee_id <> auth.uid() then
      raise exception 'Hanya penerima surat yang dapat mendisposisikan surat ini.';
    end if;
  else
    -- Posisi turunan: baris penerima harus milik pengguna sendiri.
    select * into v_parent_recipient
    from public.disposition_recipients r
    where r.id = p_parent_recipient
      and r.recipient_id = auth.uid();

    if not found then
      raise exception 'Hanya penerima disposisi induk yang dapat meneruskan.';
    end if;

    select * into v_parent
    from public.dispositions d
    where d.id = v_parent_recipient.disposition_id
      and d.letter_id = v_letter.id;

    if not found then
      raise exception 'Disposisi induk tidak ditemukan pada surat ini.';
    end if;

    v_parent_id := v_parent.id;

    if v_parent.status <> 'active' then
      raise exception 'Disposisi induk sudah selesai.';
    end if;

    if v_parent_recipient.status = 'done' then
      raise exception 'Anda sudah menyelesaikan disposisi induk ini.';
    end if;

    if v_parent_recipient.status = 'forwarded' then
      raise exception 'Anda sudah meneruskan disposisi induk ini.';
    end if;

    if p_due_date > v_parent.due_date then
      raise exception 'Batas waktu disposisi turunan tidak boleh melebihi induk.';
    end if;
  end if;

  select array_agg(distinct x)
  into v_recipients
  from unnest(p_recipient_ids) x
  where x is not null;

  if coalesce(array_length(v_recipients, 1), 0) = 0 then
    raise exception 'Pilih minimal satu penerima disposisi.';
  end if;

  foreach v_recipient in array v_recipients loop
    select * into v_profile
    from public.profiles p
    where p.id = v_recipient
      and p.is_active;

    if not found then
      raise exception 'Penerima disposisi tidak ditemukan atau tidak aktif.';
    end if;

    if v_recipient = auth.uid() then
      raise exception 'Tidak dapat mendisposisikan kepada diri sendiri.';
    end if;

    if v_has_membership then
      if not (
        public.is_admin()
        or v_is_org_leader
        or v_recipient in (
          select s.id
          from public.leadership_scope_user_ids(auth.uid()) as s(id)
        )
      ) then
        raise exception 'Penerima disposisi berada di luar cakupan kepemimpinan Anda.';
      end if;
    elsif not (public.is_admin() or public.can_access_unit(v_profile.unit_id)) then
      raise exception 'Penerima disposisi berada di luar unit Anda.';
    end if;
  end loop;

  select array_agg(distinct x)
  into v_instructions
  from unnest(p_instruction_ids) x
  where x is not null;

  if coalesce(array_length(v_instructions, 1), 0) = 0 then
    raise exception 'Pilih minimal satu instruksi disposisi.';
  end if;

  foreach v_instruction in array v_instructions loop
    if not exists (
      select 1
      from public.disposition_instructions i
      where i.id = v_instruction
        and i.is_active
    ) then
      raise exception 'Instruksi disposisi tidak valid atau sudah nonaktif.';
    end if;
  end loop;

  select c.subject into v_subject
  from public.incoming_letter_contents c
  where c.letter_id = v_letter.id;

  v_subject := coalesce(v_subject, v_letter.agenda_number);

  insert into public.dispositions (
    letter_id, parent_id, giver_id, note, due_date
  )
  values (
    v_letter.id,
    v_parent_id,
    auth.uid(),
    btrim(p_note),
    p_due_date
  )
  returning * into v_disposition;

  foreach v_instruction in array v_instructions loop
    insert into public.disposition_instruction_links (disposition_id, instruction_id)
    values (v_disposition.id, v_instruction);
  end loop;

  foreach v_recipient in array v_recipients loop
    insert into public.disposition_recipients (disposition_id, recipient_id)
    values (v_disposition.id, v_recipient);
  end loop;

  if v_letter.status = 'registered' then
    update public.incoming_letters
    set status = 'in_disposition'
    where id = v_letter.id;
  end if;

  insert into public.disposition_events (
    letter_id, disposition_id, actor_id, type, note
  )
  values (
    v_letter.id,
    v_disposition.id,
    auth.uid(),
    'disposition_created',
    left(btrim(p_note), 500)
  );

  if p_parent_recipient is not null then
    update public.disposition_recipients
    set status = 'forwarded'
    where id = v_parent_recipient.id;

    insert into public.disposition_events (
      letter_id, disposition_id, actor_id, type, note
    )
    values (
      v_letter.id,
      v_parent_id,
      auth.uid(),
      'forwarded',
      'Diteruskan melalui disposisi baru.'
    );
  end if;

  v_title := case
    when v_letter.classification = 'segera' then 'Segera — '
    else ''
  end || 'Disposisi baru: ' || v_subject;

  foreach v_recipient in array v_recipients loop
    perform public.create_disposition_notification(
      v_recipient,
      'disposition_received'::public.notification_type,
      v_letter.id,
      v_disposition.id,
      auth.uid(),
      v_title,
      v_letter.agenda_number || ' dari ' || v_letter.sender || '. ' || left(btrim(p_note), 180)
    );
  end loop;

  return v_disposition.id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Audit teams dan org_memberships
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

do $$
declare
  v_pairs text[][] := array[
    array['teams', 'team'],
    array['org_memberships', 'org_membership']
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
