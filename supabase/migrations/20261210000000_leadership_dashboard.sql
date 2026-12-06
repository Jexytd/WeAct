-- Dashboard Pimpinan: agregat lintas unit untuk admin dan pimpinan unit.
--
-- Semua fungsi agregat adalah SECURITY DEFINER dan memvalidasi cakupan
-- pemanggil di awal. Manager hanya boleh memilih unit miliknya atau unit
-- turunannya; admin/wakil kepala melihat seluruh instansi.
--
-- Definisi metrik dijaga sama dengan UI dan ekspor:
--   * tugas aktif   : status todo atau in_progress
--   * terlambat     : aktif dan due_date < hari ini (zona Asia/Jakarta)
--   * selesai       : status done dan completed_at di dalam periode
--   * tepat waktu   : selesai di periode dan tanggal selesai <= due_date
--   * proyek risiko : active dan (due_date lewat atau progres < waktu - 20)
--   * pengajuan     : pending dan tahap aktif > 3 hari kerja
--   * disposisi     : penerima belum done dan due_date < hari ini

create or replace function public.unit_descendants(target uuid)
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  with recursive tree as (
    select u.id
    from public.units u
    where u.id = target
    union all
    select child.id
    from public.units child
    join tree parent on child.parent_id = parent.id
  )
  select id from tree;
$$;

create or replace function public.leadership_today()
returns date
language sql
stable
security definer
set search_path = ''
as $$
  select (now() at time zone 'Asia/Jakarta')::date;
$$;

-- Jumlah hari kerja (Senin-Jumat) setelah from_date sampai to_date.
-- Contoh: Jumat -> Senin = 1, bukan 3 hari kalender.
create or replace function public.leadership_business_days(
  from_date date,
  to_date date
)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(count(*), 0)::integer
  from generate_series(from_date + 1, to_date, interval '1 day') as day
  where extract(isodow from day) between 1 and 5;
$$;

-- Unit yang boleh dibaca untuk satu permintaan dashboard.
-- p_unit_id null berarti seluruh cakupan: semua unit untuk admin/wakil,
-- subtree unit sendiri untuk manager.
create or replace function public.leadership_scope_units(
  p_unit_id uuid,
  p_include_children boolean
)
returns setof uuid
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_unit uuid := p_unit_id;
begin
  if not public.is_leader() then
    raise exception 'Anda tidak memiliki akses ke Dashboard Pimpinan.';
  end if;

  if v_unit is null then
    if public.sees_all() then
      return query select u.id from public.units u;
    end if;

    v_unit := public.my_unit_id();

    if v_unit is null then
      raise exception 'Unit pengguna belum diatur.';
    end if;

    return query
    select descendants.id
    from public.unit_descendants(v_unit) as descendants(id);
  end if;

  if not public.sees_all() and not public.can_access_unit(v_unit) then
    raise exception 'Unit di luar cakupan Anda.';
  end if;

  if p_include_children then
    return query
    select descendants.id
    from public.unit_descendants(v_unit) as descendants(id);
  end if;

  return query select v_unit;
end;
$$;

-- Pengajuan pending yang tahap aktifnya sudah lebih dari tiga hari kerja.
create or replace function public.leadership_pending_approvals(
  p_unit_id uuid,
  p_include_children boolean
)
returns table (
  request_id uuid,
  unit_id uuid,
  approver_id uuid,
  approver_name text,
  activated_at timestamptz,
  waiting_days integer
)
language sql
stable
security definer
set search_path = public
as $$
  select
    r.id,
    r.unit_id,
    s.approver_id,
    p.full_name,
    s.activated_at,
    public.leadership_business_days(
      (s.activated_at at time zone 'Asia/Jakarta')::date,
      public.leadership_today()
    ) as waiting_days
  from public.approval_requests r
  join public.approval_request_steps s
    on s.request_id = r.id
   and s.step_order = r.current_step_order
   and s.status = 'pending'
  left join public.profiles p on p.id = s.approver_id
  where r.status = 'pending'
    and s.activated_at is not null
    and r.unit_id in (
      select scope.id
      from public.leadership_scope_units(p_unit_id, p_include_children) as scope(id)
    )
    and public.leadership_business_days(
      (s.activated_at at time zone 'Asia/Jakarta')::date,
      public.leadership_today()
    ) > 3;
$$;

-- Penerima disposisi yang belum selesai dan sudah lewat tenggat.
-- Perihal surat Rahasia selalu null.
create or replace function public.leadership_overdue_dispositions(
  p_unit_id uuid,
  p_include_children boolean
)
returns table (
  letter_id uuid,
  disposition_id uuid,
  recipient_id uuid,
  recipient_name text,
  agenda_number text,
  subject text,
  classification public.letter_classification,
  due_date date,
  days_overdue integer
)
language sql
stable
security definer
set search_path = public
as $$
  select
    l.id,
    d.id,
    dr.recipient_id,
    p.full_name,
    l.agenda_number,
    case
      when l.classification = 'rahasia' then null
      else c.subject
    end,
    l.classification,
    d.due_date,
    (public.leadership_today() - d.due_date)::integer
  from public.dispositions d
  join public.incoming_letters l on l.id = d.letter_id
  join public.disposition_recipients dr
    on dr.disposition_id = d.id
   and dr.status <> 'done'
  left join public.profiles p on p.id = dr.recipient_id
  left join public.incoming_letter_contents c on c.letter_id = l.id
  where d.status = 'active'
    and d.due_date < public.leadership_today()
    and l.destination_unit_id in (
      select scope.id
      from public.leadership_scope_units(p_unit_id, p_include_children) as scope(id)
    );
$$;

create or replace function public.leadership_projects_at_risk(
  p_unit_id uuid,
  p_include_children boolean,
  p_period_start date,
  p_period_end date
)
returns table (
  project_id uuid,
  name text,
  code text,
  lead_name text,
  unit_id uuid,
  unit_name text,
  progress_percent numeric,
  elapsed_percent numeric,
  due_date date,
  remaining_days integer,
  reason text
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_today date := public.leadership_today();
begin
  if p_period_start is null
    or p_period_end is null
    or p_period_start > p_period_end then
    raise exception 'Periode tidak valid.';
  end if;

  return query
  with scope as (
    select scope.id
    from public.leadership_scope_units(p_unit_id, p_include_children) as scope(id)
  ),
  project_stats as (
    select
      p.id,
      p.name,
      p.code,
      p.unit_id,
      p.start_date,
      p.due_date,
      lead.full_name as lead_name,
      u.name as unit_name,
      count(t.id) filter (where t.status <> 'cancelled') as countable_tasks,
      count(t.id) filter (where t.status = 'done') as done_tasks
    from public.projects p
    left join public.profiles lead on lead.id = p.lead_id
    left join public.units u on u.id = p.unit_id
    left join public.tasks t on t.project_id = p.id
    where p.unit_id in (select id from scope)
      and p.status = 'active'
      and p.archived_at is null
    group by
      p.id, p.name, p.code, p.unit_id, p.start_date, p.due_date,
      lead.full_name, u.name
  ),
  scored as (
    select
      ps.*,
      case
        when ps.countable_tasks = 0 then 0::numeric
        else round(ps.done_tasks * 100.0 / ps.countable_tasks, 1)
      end as progress_percent,
      case
        when v_today >= ps.due_date then 100::numeric
        when v_today <= ps.start_date then 0::numeric
        when ps.due_date = ps.start_date then 0::numeric
        else round(
          (v_today - ps.start_date) * 100.0
          / nullif(ps.due_date - ps.start_date, 0),
          1
        )
      end as elapsed_percent
    from project_stats ps
  )
  select
    s.id,
    s.name,
    s.code,
    s.lead_name,
    s.unit_id,
    s.unit_name,
    s.progress_percent,
    s.elapsed_percent,
    s.due_date,
    (s.due_date - v_today)::integer,
    case
      when s.due_date < v_today then 'lewat_tenggat'
      else 'progres_tertinggal'
    end
  from scored s
  where s.due_date < v_today
     or s.progress_percent < s.elapsed_percent - 20
  order by s.due_date asc, (s.elapsed_percent - s.progress_percent) desc;
end;
$$;

create or replace function public.leadership_summary(
  p_unit_id uuid,
  p_include_children boolean,
  p_period_start date,
  p_period_end date
)
returns table (
  active_tasks bigint,
  overdue_tasks bigint,
  completed_period bigint,
  on_time_period bigint,
  on_time_rate numeric,
  prev_completed bigint,
  prev_on_time bigint,
  prev_on_time_rate numeric,
  projects_active bigint,
  projects_at_risk bigint,
  pending_approvals bigint,
  overdue_dispositions bigint,
  done_missing_completion bigint,
  completion_data_since date
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_today date := public.leadership_today();
  v_span integer;
  v_prev_start date;
  v_prev_end date;
  v_active bigint;
  v_overdue bigint;
  v_completed bigint;
  v_on_time bigint;
  v_missing bigint;
  v_since date;
  v_prev_completed bigint;
  v_prev_on_time bigint;
  v_projects_active bigint;
  v_projects_at_risk bigint;
  v_pending bigint;
  v_dispositions bigint;
begin
  if p_period_start is null
    or p_period_end is null
    or p_period_start > p_period_end then
    raise exception 'Periode tidak valid.';
  end if;

  v_span := (p_period_end - p_period_start) + 1;
  v_prev_start := p_period_start - v_span;
  v_prev_end := p_period_start - 1;

  select
    count(*) filter (where t.status in ('todo', 'in_progress')),
    count(*) filter (
      where t.status in ('todo', 'in_progress')
        and t.due_date < v_today
    ),
    count(*) filter (
      where t.status = 'done'
        and t.completed_at is not null
        and (t.completed_at at time zone 'Asia/Jakarta')::date
          between p_period_start and p_period_end
    ),
    count(*) filter (
      where t.status = 'done'
        and t.completed_at is not null
        and (t.completed_at at time zone 'Asia/Jakarta')::date
          between p_period_start and p_period_end
        and (t.completed_at at time zone 'Asia/Jakarta')::date <= t.due_date
    ),
    count(*) filter (where t.status = 'done' and t.completed_at is null),
    min((t.completed_at at time zone 'Asia/Jakarta')::date)
      filter (where t.completed_at is not null)
  into
    v_active,
    v_overdue,
    v_completed,
    v_on_time,
    v_missing,
    v_since
  from public.tasks t
  where t.unit_id in (
      select scope.id
      from public.leadership_scope_units(p_unit_id, p_include_children) as scope(id)
    )
    and t.status <> 'cancelled';

  select
    count(*) filter (
      where t.status = 'done'
        and t.completed_at is not null
        and (t.completed_at at time zone 'Asia/Jakarta')::date
          between v_prev_start and v_prev_end
    ),
    count(*) filter (
      where t.status = 'done'
        and t.completed_at is not null
        and (t.completed_at at time zone 'Asia/Jakarta')::date
          between v_prev_start and v_prev_end
        and (t.completed_at at time zone 'Asia/Jakarta')::date <= t.due_date
    )
  into v_prev_completed, v_prev_on_time
  from public.tasks t
  where t.unit_id in (
      select scope.id
      from public.leadership_scope_units(p_unit_id, p_include_children) as scope(id)
    )
    and t.status = 'done';

  select count(*)
  into v_projects_active
  from public.projects p
  where p.unit_id in (
      select scope.id
      from public.leadership_scope_units(p_unit_id, p_include_children) as scope(id)
    )
    and p.status = 'active'
    and p.archived_at is null;

  select count(*)
  into v_projects_at_risk
  from public.leadership_projects_at_risk(
    p_unit_id,
    p_include_children,
    p_period_start,
    p_period_end
  );

  select count(*)
  into v_pending
  from public.leadership_pending_approvals(
    p_unit_id,
    p_include_children
  );

  select count(distinct letter_id)
  into v_dispositions
  from public.leadership_overdue_dispositions(
    p_unit_id,
    p_include_children
  );

  return query
  select
    v_active,
    v_overdue,
    v_completed,
    v_on_time,
    case
      when v_completed = 0 then null
      else round(v_on_time * 100.0 / v_completed, 1)
    end,
    v_prev_completed,
    v_prev_on_time,
    case
      when v_prev_completed = 0 then null
      else round(v_prev_on_time * 100.0 / v_prev_completed, 1)
    end,
    v_projects_active,
    v_projects_at_risk,
    v_pending,
    v_dispositions,
    v_missing,
    v_since;
end;
$$;

create or replace function public.leadership_trend(
  p_unit_id uuid,
  p_include_children boolean,
  p_period_start date,
  p_period_end date
)
returns table (
  bucket_start date,
  completed bigint,
  on_time bigint
)
language plpgsql
stable
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  v_span integer;
  v_use_months boolean;
  v_first date;
  v_trend_end date;
begin
  if p_period_start is null
    or p_period_end is null
    or p_period_start > p_period_end then
    raise exception 'Periode tidak valid.';
  end if;

  v_span := (p_period_end - p_period_start) + 1;
  v_use_months := v_span >= 300;
  v_trend_end := least(p_period_end, public.leadership_today());

  if v_use_months then
    v_first := date_trunc('month', p_period_start)::date;

    return query
    with months as (
      select (v_first + (n || ' month')::interval)::date as bucket_start
      from generate_series(0, 11) as n
    ),
    completed as (
      select
        date_trunc(
          'month',
          (t.completed_at at time zone 'Asia/Jakarta')
        )::date as bucket_start,
        count(*) as completed,
        count(*) filter (
          where (t.completed_at at time zone 'Asia/Jakarta')::date
            <= t.due_date
        ) as on_time
      from public.tasks t
      where t.unit_id in (
          select scope.id
          from public.leadership_scope_units(p_unit_id, p_include_children) as scope(id)
        )
        and t.status = 'done'
        and t.completed_at is not null
        and (t.completed_at at time zone 'Asia/Jakarta')::date >= v_first
        and (t.completed_at at time zone 'Asia/Jakarta')::date
          < (v_first + interval '12 months')::date
      group by 1
    )
    select m.bucket_start, coalesce(c.completed, 0), coalesce(c.on_time, 0)
    from months m
    left join completed c on c.bucket_start = m.bucket_start
    order by m.bucket_start;
  else
    return query
    with weeks as (
      select generate_series(
        date_trunc('week', v_trend_end::timestamp) - interval '11 weeks',
        date_trunc('week', v_trend_end::timestamp),
        interval '1 week'
      )::date as bucket_start
    ),
    completed as (
      select
        date_trunc(
          'week',
          (t.completed_at at time zone 'Asia/Jakarta')
        )::date as bucket_start,
        count(*) as completed,
        count(*) filter (
          where (t.completed_at at time zone 'Asia/Jakarta')::date
            <= t.due_date
        ) as on_time
      from public.tasks t
      where t.unit_id in (
          select scope.id
          from public.leadership_scope_units(p_unit_id, p_include_children) as scope(id)
        )
        and t.status = 'done'
        and t.completed_at is not null
        and (t.completed_at at time zone 'Asia/Jakarta')::date >= (
          select min(bucket_start) from weeks
        )
        and (t.completed_at at time zone 'Asia/Jakarta')::date <= v_trend_end
      group by 1
    )
    select w.bucket_start, coalesce(c.completed, 0), coalesce(c.on_time, 0)
    from weeks w
    left join completed c on c.bucket_start = w.bucket_start
    order by w.bucket_start;
  end if;
end;
$$;

create or replace function public.leadership_workload(
  p_unit_id uuid,
  p_include_children boolean,
  p_period_start date,
  p_period_end date
)
returns table (
  profile_id uuid,
  full_name text,
  position_name text,
  role public.app_role,
  active_tasks bigint,
  overdue_tasks bigint,
  due_7d bigint,
  open_dispositions bigint
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_today date := public.leadership_today();
begin
  if p_period_start is null
    or p_period_end is null
    or p_period_start > p_period_end then
    raise exception 'Periode tidak valid.';
  end if;

  return query
  with scope as (
    select scope.id
    from public.leadership_scope_units(p_unit_id, p_include_children) as scope(id)
  ),
  people as (
    select p.id, p.full_name, p.role, p.position_id
    from public.profiles p
    where p.is_active
      and p.unit_id in (select id from scope)
  )
  select
    p.id,
    p.full_name,
    pos.title,
    p.role,
    count(t.id) filter (where t.status in ('todo', 'in_progress')),
    count(t.id) filter (
      where t.status in ('todo', 'in_progress')
        and t.due_date < v_today
    ),
    count(t.id) filter (
      where t.status in ('todo', 'in_progress')
        and t.due_date between v_today and v_today + 7
    ),
    (
      select count(*)
      from public.disposition_recipients dr
      join public.dispositions d on d.id = dr.disposition_id
      join public.incoming_letters l on l.id = d.letter_id
      where dr.recipient_id = p.id
        and dr.status <> 'done'
        and d.status = 'active'
        and l.destination_unit_id in (select id from scope)
    )
  from people p
  left join public.positions pos on pos.id = p.position_id
  left join public.tasks t
    on t.assignee_id = p.id
   and t.unit_id in (select id from scope)
  group by p.id, p.full_name, p.role, p.position_id, pos.title
  order by
    count(t.id) filter (where t.status in ('todo', 'in_progress')) desc,
    p.full_name;
end;
$$;

create or replace function public.leadership_units(
  p_unit_id uuid,
  p_include_children boolean,
  p_period_start date,
  p_period_end date
)
returns table (
  unit_id uuid,
  unit_name text,
  active_tasks bigint,
  overdue_tasks bigint,
  completed_period bigint,
  on_time_period bigint,
  on_time_rate numeric,
  projects_at_risk bigint,
  pending_approvals bigint,
  overdue_dispositions bigint
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_parent uuid := p_unit_id;
begin
  if p_period_start is null
    or p_period_end is null
    or p_period_start > p_period_end then
    raise exception 'Periode tidak valid.';
  end if;

  if not public.is_leader() then
    raise exception 'Anda tidak memiliki akses ke Dashboard Pimpinan.';
  end if;

  if v_parent is null then
    if public.sees_all() then
      return query
      select
        u.id,
        u.name,
        s.active_tasks,
        s.overdue_tasks,
        s.completed_period,
        s.on_time_period,
        s.on_time_rate,
        s.projects_at_risk,
        s.pending_approvals,
        s.overdue_dispositions
      from public.units u
      cross join lateral public.leadership_summary(
        u.id,
        p_include_children,
        p_period_start,
        p_period_end
      ) s
      where u.parent_id is null
      order by u.sort_order, u.name;

      return;
    end if;

    v_parent := public.my_unit_id();
  end if;

  if v_parent is null then
    raise exception 'Unit pengguna belum diatur.';
  end if;

  -- Validasi cakupan sebelum membaca anak unit.
  perform 1
  from public.leadership_scope_units(v_parent, false);

  return query
  select
    u.id,
    u.name,
    s.active_tasks,
    s.overdue_tasks,
    s.completed_period,
    s.on_time_period,
    s.on_time_rate,
    s.projects_at_risk,
    s.pending_approvals,
    s.overdue_dispositions
  from public.units u
  cross join lateral public.leadership_summary(
    u.id,
    p_include_children,
    p_period_start,
    p_period_end
  ) s
  where u.parent_id = v_parent
  order by u.sort_order, u.name;
end;
$$;

create or replace function public.leadership_bottlenecks(
  p_unit_id uuid,
  p_include_children boolean,
  p_period_start date,
  p_period_end date
)
returns table (
  kind text,
  ref_id uuid,
  name text,
  context text,
  subject text,
  item_count bigint,
  oldest_days integer,
  is_sensitive boolean
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if p_period_start is null
    or p_period_end is null
    or p_period_start > p_period_end then
    raise exception 'Periode tidak valid.';
  end if;

  return query
  with approvers as (
    select
      'approver'::text as kind,
      pa.approver_id as ref_id,
      coalesce(pa.approver_name, 'Penyetuju') as name,
      coalesce(u.name, 'Tanpa unit') as context,
      null::text as subject,
      count(*) as item_count,
      max(pa.waiting_days) as oldest_days,
      false as is_sensitive
    from public.leadership_pending_approvals(
      p_unit_id,
      p_include_children
    ) pa
    left join public.profiles p on p.id = pa.approver_id
    left join public.units u on u.id = p.unit_id
    group by pa.approver_id, pa.approver_name, u.name
    order by count(*) desc, max(pa.waiting_days) desc
    limit 5
  ),
  overdue as (
    select
      'disposition'::text as kind,
      od.letter_id as ref_id,
      od.agenda_number as name,
      coalesce(od.recipient_name, 'Penerima') as context,
      od.subject,
      1::bigint as item_count,
      od.days_overdue as oldest_days,
      (od.classification = 'rahasia') as is_sensitive
    from public.leadership_overdue_dispositions(
      p_unit_id,
      p_include_children
    ) od
    order by od.days_overdue desc, od.agenda_number
    limit 5
  )
  select * from approvers
  union all
  select * from overdue;
end;
$$;

-- Catat ekspor CSV dashboard ke audit_logs sebagai action 'export'.
-- Dipanggil oleh route server setelah CSV berhasil disusun, sehingga angka
-- yang diekspor dan catatan audit merujuk pada permintaan yang sama.
create or replace function public.leadership_log_export(
  p_section text,
  p_unit_id uuid,
  p_include_children boolean,
  p_period_start date,
  p_period_end date
)
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  v_section text := lower(coalesce(p_section, ''));
  v_unit uuid := p_unit_id;
begin
  if v_section not in ('ringkasan', 'perbandingan-unit', 'beban-kerja', 'proyek-risiko') then
    raise exception 'Bagian ekspor tidak dikenal.';
  end if;

  if p_period_start is null
    or p_period_end is null
    or p_period_start > p_period_end then
    raise exception 'Periode tidak valid.';
  end if;

  -- Memvalidasi peran dan cakupan unit sebelum menulis jejak audit.
  perform 1
  from public.leadership_scope_units(p_unit_id, p_include_children);

  if v_unit is null then
    v_unit := public.my_unit_id();
  end if;

  return public.audit_append(
    'export',
    'dashboard',
    v_section,
    v_unit,
    false,
    null,
    null,
    jsonb_build_object(
      'section', v_section,
      'unit_id', p_unit_id,
      'include_children', p_include_children,
      'period_start', p_period_start,
      'period_end', p_period_end
    ),
    null,
    null,
    null,
    null,
    null
  );
end;
$$;

comment on function public.leadership_log_export(text, uuid, boolean, date, date)
  is 'Mencatat ekspor CSV Dashboard Pimpinan ke audit_logs.';

revoke all on function public.leadership_log_export(text, uuid, boolean, date, date)
  from public, anon;
grant execute on function public.leadership_log_export(text, uuid, boolean, date, date)
  to authenticated;

-- Backfill completed_at dari audit_logs lalu task_status_history.
-- Tugas yang tetap tidak punya jejak penyelesaian dibiarkan null dan
-- dikecualikan dari metrik tepat waktu (UI menampilkan catatan kecil).
with audit_done as (
  select
    (a.entity_id)::uuid as task_id,
    a.occurred_at as done_at
  from public.audit_logs a
  where a.entity_type = 'task'
    and a.action in ('create', 'update')
    and a.new_values->>'status' = 'done'
    and a.entity_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  order by a.occurred_at desc
),
latest_audit as (
  select distinct on (task_id) task_id, done_at
  from audit_done
  order by task_id, done_at desc
),
history_done as (
  select h.task_id, h.created_at as done_at
  from public.task_status_history h
  where h.to_status = 'done'
  order by h.created_at desc
),
latest_history as (
  select distinct on (task_id) task_id, done_at
  from history_done
  order by task_id, done_at desc
),
candidates as (
  select task_id, done_at from latest_audit
  union all
  select h.task_id, h.done_at
  from latest_history h
  where not exists (
    select 1 from latest_audit a where a.task_id = h.task_id
  )
)
update public.tasks t
set completed_at = c.done_at
from candidates c
where t.id = c.task_id
  and t.status = 'done'
  and t.completed_at is null;

-- Index pendukung dashboard. Setiap index dijelaskan di laporan.
create index if not exists tasks_unit_status_due_idx
  on public.tasks (unit_id, status, due_date);

create index if not exists tasks_unit_assignee_status_idx
  on public.tasks (unit_id, assignee_id, status, due_date);

create index if not exists tasks_completed_at_idx
  on public.tasks (completed_at)
  where completed_at is not null;

create index if not exists tasks_unit_completed_idx
  on public.tasks (unit_id, completed_at)
  where completed_at is not null;

create index if not exists projects_unit_status_due_idx
  on public.projects (unit_id, status, due_date);

create index if not exists approval_requests_unit_status_idx
  on public.approval_requests (unit_id, status, current_step_order);

create index if not exists approval_steps_status_activated_idx
  on public.approval_request_steps (status, activated_at);

create index if not exists incoming_letters_unit_classification_idx
  on public.incoming_letters (destination_unit_id, classification);

comment on function public.leadership_summary(uuid, boolean, date, date)
  is 'Ringkasan metrik Dashboard Pimpinan; memvalidasi cakupan pemanggil.';
comment on function public.leadership_trend(uuid, boolean, date, date)
  is 'Tren 12 minggu atau 12 bulan Dashboard Pimpinan.';
comment on function public.leadership_workload(uuid, boolean, date, date)
  is 'Beban kerja pegawai per unit Dashboard Pimpinan.';
comment on function public.leadership_units(uuid, boolean, date, date)
  is 'Perbandingan sub-unit Dashboard Pimpinan.';
comment on function public.leadership_projects_at_risk(uuid, boolean, date, date)
  is 'Proyek aktif yang lewat tenggat atau progres tertinggal.';
comment on function public.leadership_bottlenecks(uuid, boolean, date, date)
  is 'Antrean penyetuju dan disposisi lewat batas.';

-- Hanya enam fungsi agregat yang boleh dipanggil klien. Fungsi bantu tetap
-- internal agar pohon unit dan perhitungan hari kerja tidak menjadi API publik.
revoke all on function public.unit_descendants(uuid)
  from public, anon, authenticated, service_role;
revoke all on function public.leadership_today()
  from public, anon, authenticated, service_role;
revoke all on function public.leadership_business_days(date, date)
  from public, anon, authenticated, service_role;
revoke all on function public.leadership_scope_units(uuid, boolean)
  from public, anon, authenticated, service_role;
revoke all on function public.leadership_pending_approvals(uuid, boolean)
  from public, anon, authenticated, service_role;
revoke all on function public.leadership_overdue_dispositions(uuid, boolean)
  from public, anon, authenticated, service_role;

revoke all on function public.leadership_summary(uuid, boolean, date, date)
  from public, anon;
revoke all on function public.leadership_trend(uuid, boolean, date, date)
  from public, anon;
revoke all on function public.leadership_workload(uuid, boolean, date, date)
  from public, anon;
revoke all on function public.leadership_units(uuid, boolean, date, date)
  from public, anon;
revoke all on function public.leadership_projects_at_risk(uuid, boolean, date, date)
  from public, anon;
revoke all on function public.leadership_bottlenecks(uuid, boolean, date, date)
  from public, anon;

grant execute on function public.leadership_summary(uuid, boolean, date, date)
  to authenticated;
grant execute on function public.leadership_trend(uuid, boolean, date, date)
  to authenticated;
grant execute on function public.leadership_workload(uuid, boolean, date, date)
  to authenticated;

grant execute on function public.leadership_units(uuid, boolean, date, date)
  to authenticated;
grant execute on function public.leadership_projects_at_risk(uuid, boolean, date, date)
  to authenticated;
grant execute on function public.leadership_bottlenecks(uuid, boolean, date, date)
  to authenticated;
