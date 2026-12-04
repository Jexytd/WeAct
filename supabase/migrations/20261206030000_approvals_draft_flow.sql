-- Perbaikan modul persetujuan:
-- 1. Draf/revisi boleh mengganti alur. Nama alur tetap diambil dari tabel alur,
--    bukan dari data kiriman klien.
-- 2. Validasi subjek hanya dijalankan saat subjek atau alur berubah, sehingga
--    penyetuju yang tidak punya akses ke tugas tetap dapat menyetujui.
-- 3. Isi notifikasi tetap tidak dapat diubah klien setelah kolom tautan baru.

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
    or new.subject_id is distinct from old.subject_id then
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
    or (
      old.status not in ('draft', 'revision')
      and new.flow_id is distinct from old.flow_id
    )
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
