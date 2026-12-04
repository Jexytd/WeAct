-- Penyelarasan modul persetujuan dengan spesifikasi:
-- 1. Pengajuan tanpa subjek memakai nilai 'general' (bukan 'none').
-- 2. Deskripsi pengajuan wajib terisi (default string kosong).
-- 3. Versi dokumen yang diajukan dibekukan pada subject_version_id.
-- 4. Alur bawaan "Persetujuan Umum" memiliki dua tahap.
-- 5. Penyetuju dapat membaca subjek tugas/proyek/dokumen selama pengajuan ada.

-- ---------------------------------------------------------------------------
-- 1. Kolom versi dokumen dan deskripsi wajib
-- ---------------------------------------------------------------------------

alter table public.approval_requests
  add column if not exists subject_version_id uuid
    references public.document_versions (id) on delete set null;

create index if not exists approval_requests_subject_version_idx
  on public.approval_requests (subject_version_id)
  where subject_version_id is not null;

update public.approval_requests
set description = ''
where description is null;

alter table public.approval_requests
  alter column description set default '',
  alter column description set not null;

-- ---------------------------------------------------------------------------
-- 2. Snapshot subjek: validasi dan bekukan versi dokumen
--    (dipasang sebelum data 'none' diubah agar trigger menerima 'general')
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
    and new.subject_version_id is not distinct from old.subject_version_id
    and new.flow_id is not distinct from old.flow_id then
    new.title := btrim(new.title);
    new.flow_name := old.flow_name;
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

  new.flow_name := v_flow.name;

  if tg_op = 'INSERT'
    or new.subject_type is distinct from old.subject_type
    or new.subject_id is distinct from old.subject_id
    or new.subject_version_id is distinct from old.subject_version_id then
    if new.subject_type = 'general' then
      new.subject_id := null;
      new.subject_version_id := null;
      new.subject_label := null;
    elsif new.subject_type = 'task' then
      select t.title into v_label
      from public.tasks t
      where t.id = new.subject_id
        and public.can_view_task(t.id);

      if v_label is null then
        raise exception 'Tugas yang diajukan tidak ditemukan atau tidak dapat Anda akses.';
      end if;

      new.subject_version_id := null;
      new.subject_label := v_label;
    elsif new.subject_type = 'project' then
      select pr.name into v_label
      from public.projects pr
      where pr.id = new.subject_id
        and public.can_view_project(pr.id);

      if v_label is null then
        raise exception 'Proyek yang diajukan tidak ditemukan atau tidak dapat Anda akses.';
      end if;

      new.subject_version_id := null;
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

      if new.subject_version_id is null then
        select d.current_version_id into new.subject_version_id
        from public.documents d
        where d.id = new.subject_id;
      elsif not exists (
        select 1
        from public.document_versions dv
        where dv.id = new.subject_version_id
          and dv.document_id = new.subject_id
      ) then
        raise exception 'Versi dokumen yang diajukan tidak ditemukan.';
      end if;

      new.subject_label := v_label;
    else
      raise exception 'Jenis subjek pengajuan tidak valid.';
    end if;
  end if;

  new.title := btrim(new.title);

  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. Nilai subjek mandiri: 'none' -> 'general'
-- ---------------------------------------------------------------------------

alter table public.approval_requests
  drop constraint if exists approval_requests_subject_type_check,
  drop constraint if exists approval_requests_subject_check;

update public.approval_requests
set subject_type = 'general'
where subject_type = 'none';

alter table public.approval_requests
  alter column subject_type set default 'general';

alter table public.approval_requests
  add constraint approval_requests_subject_type_check
    check (subject_type in ('general', 'task', 'project', 'document')),
  add constraint approval_requests_subject_check
    check (
      (
        subject_type = 'general'
        and subject_id is null
        and subject_version_id is null
        and subject_label is null
      )
      or (
        subject_type = 'task'
        and subject_id is not null
        and subject_version_id is null
      )
      or (
        subject_type = 'project'
        and subject_id is not null
        and subject_version_id is null
      )
      or (
        subject_type = 'document'
        and subject_id is not null
      )
    );

-- ---------------------------------------------------------------------------
-- 4. Alur bawaan dua tahap
-- ---------------------------------------------------------------------------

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
  values
    (v_flow, 1, 'Persetujuan Atasan Langsung', 'direct_manager'),
    (v_flow, 2, 'Persetujuan Pimpinan Unit Induk', 'parent_unit_manager');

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

-- Instalasi baru yang dibuat migrasi sebelumnya masih memakai satu tahap.
-- Lengkapi hanya alur yang belum pernah dipakai agar riwayat tetap utuh.
do $$
declare
  v_flow uuid;
begin
  select f.id into v_flow
  from public.approval_flows f
  where f.name = 'Persetujuan Umum'
    and f.subject_type = 'general'
    and f.is_active
    and not exists (
      select 1 from public.approval_requests r where r.flow_id = f.id
    )
    and (
      select count(*) from public.approval_flow_steps s where s.flow_id = f.id
    ) = 1
    and not exists (
      select 1 from public.approval_flow_steps s
      where s.flow_id = f.id and s.step_order = 2
    )
  limit 1;

  if v_flow is not null then
    insert into public.approval_flow_steps (
      flow_id, step_order, name, approver_type
    )
    values (
      v_flow, 2, 'Persetujuan Pimpinan Unit Induk', 'parent_unit_manager'
    );
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 5. Akses baca subjek bagi penyetuju
-- ---------------------------------------------------------------------------

create or replace function public.can_read_approval_subject(
  p_subject_type text,
  p_subject_id uuid,
  p_subject_version_id uuid default null
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.approval_request_steps s
    join public.approval_requests r on r.id = s.request_id
    where s.approver_id = auth.uid()
      and r.subject_type = p_subject_type
      and r.subject_id = p_subject_id
      and (
        p_subject_version_id is null
        or r.subject_version_id is null
        or r.subject_version_id = p_subject_version_id
      )
  );
$$;

revoke all on function public.can_read_approval_subject(text, uuid, uuid)
  from public, anon;
grant execute on function public.can_read_approval_subject(text, uuid, uuid)
  to authenticated;

drop policy if exists "tasks_select_approval_approver" on public.tasks;
create policy "tasks_select_approval_approver"
  on public.tasks for select
  to authenticated
  using (public.can_read_approval_subject('task', id, null));

drop policy if exists "projects_select_approval_approver" on public.projects;
create policy "projects_select_approval_approver"
  on public.projects for select
  to authenticated
  using (public.can_read_approval_subject('project', id, null));

drop policy if exists "documents_select_approval_approver" on public.documents;
create policy "documents_select_approval_approver"
  on public.documents for select
  to authenticated
  using (public.can_read_approval_subject('document', id, null));

drop policy if exists "document_versions_select_approval_approver"
  on public.document_versions;
create policy "document_versions_select_approval_approver"
  on public.document_versions for select
  to authenticated
  using (public.can_read_approval_subject('document', document_id, id));
