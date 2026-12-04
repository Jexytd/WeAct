-- Kirim ulang setelah revisi dicatat sebagai aksi resubmitted.
-- Nilai enum ditambahkan pada migrasi 20261208010000.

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
  v_action public.approval_action_kind := 'submitted';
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

  if v_request.status = 'revision' then
    v_action := 'resubmitted';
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
      v_action,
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
    v_action,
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
