-- Seed performa Dashboard Pimpinan.
--
-- JANGAN PERNAH dijalankan pada database produksi. Skrip ini membuat 20.000
-- tugas, 200 proyek, 2.000 pengajuan, dan 3.000 disposisi di dalam satu
-- transaksi, mengukur keenam fungsi dashboard, lalu rollback. Tidak ada data
-- yang tersisa setelah skrip selesai.
--
-- Pengaman: skrip menolak berjalan bila tabel penanda berikut belum dibuat.
-- Buat penanda secara sadar pada database development:
--
--   npx supabase db query --remote=jcwzzbhnnogniygqcapn --yes \
--     "create table public._leadership_perf_seed(id int);"
--
-- Setelah skrip selesai, penanda dihapus otomatis. Untuk menjalankan ulang,
-- buat penanda lagi.
--
--   npx supabase db query --remote=jcwzzbhnnogniygqcapn --yes \
--     --file supabase/tests/leadership_performance_seed.sql

do $$
begin
  if to_regclass('public._leadership_perf_seed') is null then
    raise exception
      'Tabel penanda public._leadership_perf_seed tidak ada. Seed performa hanya untuk database development.';
  end if;
end $$;

begin;

-- Klaim administrator agar seluruh fungsi dashboard dapat diukur pada
-- cakupan terluas (seluruh instansi).
select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', '39c1e61f-05fa-4950-8530-b919e974c36d',
    'role', 'authenticated'
  )::text,
  true
);

-- Mematikan trigger pengguna selama pengisian data agar seed cepat dan tidak
-- membanjiri audit_logs/notifikasi. Semua perubahan di-rollback.
alter table public.tasks disable trigger user;
alter table public.projects disable trigger user;
alter table public.approval_requests disable trigger user;
alter table public.approval_request_steps disable trigger user;
alter table public.dispositions disable trigger user;
alter table public.disposition_recipients disable trigger user;
alter table public.incoming_letters disable trigger user;
alter table public.incoming_letter_contents disable trigger user;

-- ---------------------------------------------------------------------------
-- Unit: satu induk dengan sepuluh sub-unit
-- ---------------------------------------------------------------------------

insert into public.units (id, code, name, short_name, parent_id, sort_order)
values (
  '99999999-0000-4000-8000-000000000001',
  'TEST-PERF-ROOT',
  'Unit Performa',
  'Performa',
  null,
  90
);

insert into public.units (id, code, name, short_name, parent_id, sort_order)
select
  ('99999999-0000-4000-8000-0000000001' || lpad(g::text, 2, '0'))::uuid,
  'TEST-PERF-' || lpad(g::text, 2, '0'),
  'Sub Unit Performa ' || g,
  'Performa ' || g,
  '99999999-0000-4000-8000-000000000001',
  g
from generate_series(1, 10) as g;

create temp table perf_units as
select
  id,
  row_number() over (order by sort_order) as n
from public.units
where parent_id = '99999999-0000-4000-8000-000000000001';

-- ---------------------------------------------------------------------------
-- Dua belas pegawai tersebar di sepuluh sub-unit
-- ---------------------------------------------------------------------------

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
  created_at, updated_at
)
select
  '00000000-0000-0000-0000-000000000000',
  ('99999999-1111-4000-8000-0000000000' || lpad(g::text, 2, '0'))::uuid,
  'authenticated',
  'authenticated',
  'perf' || lpad(g::text, 2, '0') || '@weact.test',
  '',
  now(),
    jsonb_build_object(
      'provider', 'email',
      'providers', jsonb_build_array('email'),
      'weact_role', 'staf',
      'weact_unit_id', (select id from perf_units where n = ((g - 1) % 10) + 1)
    ),
    jsonb_build_object('full_name', 'Pegawai Performa ' || g),
  now(),
  now()
from generate_series(1, 12) as g;

create temp table perf_profiles as
select
  p.id,
  p.unit_id,
  row_number() over (order by p.email) as n
from public.profiles p
where p.email like 'perf%@weact.test';

-- ---------------------------------------------------------------------------
-- 200 proyek aktif: 100 lewat tenggat, 100 masih berjalan
-- ---------------------------------------------------------------------------

insert into public.projects (
  id, name, code, unit_id, lead_id, status, start_date, due_date, created_by
)
select
  gen_random_uuid(),
  'Proyek Performa ' || g,
  'PERF-' || lpad(g::text, 3, '0'),
  u.id,
  p.id,
  'active',
  d.due_date - 120,
  d.due_date,
  p.id
from generate_series(1, 200) as g
join perf_units u on u.n = ((g - 1) % 10) + 1
join perf_profiles p on p.n = ((g - 1) % 12) + 1
cross join lateral (
  select case
    when g <= 100
      then (now() at time zone 'Asia/Jakarta')::date - (g % 60) - 1
    else (now() at time zone 'Asia/Jakarta')::date + (g % 120) + 10
  end as due_date
) d;

create temp table perf_projects as
select
  id,
  row_number() over (order by code) as n
from public.projects
where code like 'PERF-%';

-- ---------------------------------------------------------------------------
-- 20.000 tugas: 60% selesai, 25% todo, 10% in_progress, 5% dibatalkan
-- ---------------------------------------------------------------------------

with numbered as (
  select g
  from generate_series(1, 20000) as g
),
classified as (
  select
    g,
    case
      when g % 20 < 12 then 'done'::public.task_status
      when g % 20 < 17 then 'todo'::public.task_status
      when g % 20 < 19 then 'in_progress'::public.task_status
      else 'cancelled'::public.task_status
    end as status
  from numbered
),
dated as (
  select
    g,
    status,
    case
      when status = 'done'
        then (now() at time zone 'Asia/Jakarta')::date - (g % 400) + 5
      when status in ('todo', 'in_progress')
        then (now() at time zone 'Asia/Jakarta')::date + ((g % 41) - 20)
      else (now() at time zone 'Asia/Jakarta')::date - (g % 100)
    end as due_date
  from classified
)
insert into public.tasks (
  title, unit_id, creator_id, assignee_id, status, priority, progress,
  start_date, due_date, completed_at, project_id, board_position
)
select
  'Tugas performa ' || d.g,
  p.unit_id,
  p.id,
  p.id,
  d.status,
  'normal',
  case
    when d.status = 'done' then 100
    when d.status = 'in_progress' then 50
    when d.status = 'cancelled' then null
    else 0
  end,
  d.due_date - 14,
  d.due_date,
  case
    when d.status = 'done' then (
      d.due_date - case when d.g % 2 = 0 then 2 else -3 end
      + time '10:00'
    ) at time zone 'Asia/Jakarta'
    else null
  end,
  case
    when d.g <= 12000 then (select id from perf_projects where n = ((d.g - 1) % 200) + 1)
    else null
  end,
  0
from dated d
join perf_profiles p on p.n = ((d.g - 1) % 12) + 1;

-- ---------------------------------------------------------------------------
-- 2.000 pengajuan pending dengan tahap aktif yang menua
-- ---------------------------------------------------------------------------

insert into public.approval_flows (
  id, name, description, subject_type, is_active, created_by
)
values (
  '99999999-2222-4000-8000-000000000001',
  'Alur Performa',
  'Alur untuk pengukuran performa dashboard.',
  'general',
  true,
  (select id from perf_profiles where n = 1)
);

insert into public.approval_requests (
  flow_id, flow_name, title, requester_id, unit_id,
  status, current_step_order, submitted_at
)
select
  '99999999-2222-4000-8000-000000000001',
  'Alur Performa',
  'Pengajuan performa ' || g,
  p.id,
  p.unit_id,
  'pending',
  1,
  now() - ((g % 30) || ' days')::interval
from generate_series(1, 2000) as g
join perf_profiles p on p.n = ((g - 1) % 12) + 1;

create temp table perf_requests as
select
  id,
  substring(title from '[0-9]+$')::integer as n
from public.approval_requests
where title like 'Pengajuan performa %';

insert into public.approval_request_steps (
  request_id, step_order, name, approver_type, approver_id,
  approver_unit_id, status, activated_at
)
select
  r.id,
  1,
  'Persetujuan Performa',
  'specific_user',
  p.id,
  p.unit_id,
  'pending',
  now() - (((r.n % 20) + 1) || ' days')::interval
from perf_requests r
join perf_profiles p on p.n = ((r.n - 1) % 12) + 1;

-- ---------------------------------------------------------------------------
-- 3.000 disposisi dengan 3.000 surat; sebagian besar lewat tenggat
-- ---------------------------------------------------------------------------

insert into public.incoming_letters (
  letter_number, letter_date, received_date, sender,
  classification, status, destination_unit_id,
  first_addressee_id, registrar_id
)
select
  'PERF-' || lpad(g::text, 4, '0'),
  (now() at time zone 'Asia/Jakarta')::date - (g % 30),
  (now() at time zone 'Asia/Jakarta')::date - (g % 30),
  'Pengirim Performa',
  (array['biasa', 'penting', 'segera', 'rahasia'])[(g % 4) + 1]::public.letter_classification,
  'in_disposition',
  p.unit_id,
  p.id,
  p.id
from generate_series(1, 3000) as g
join perf_profiles p on p.n = ((g - 1) % 12) + 1;

create temp table perf_letters as
select
  id,
  row_number() over (order by letter_number) as n
from public.incoming_letters
where letter_number like 'PERF-%';

insert into public.incoming_letter_contents (letter_id, subject, summary)
select
  id,
  'Perihal performa ' || n,
  'Ringkasan performa ' || n
from perf_letters;

insert into public.dispositions (
  letter_id, giver_id, note, due_date, status
)
select
  l.id,
  p.id,
  'Tindak lanjut performa ' || l.n,
  (now() at time zone 'Asia/Jakarta')::date - (l.n % 15)::integer,
  'active'
from perf_letters l
join perf_profiles p on p.n = ((l.n - 1) % 12) + 1;

insert into public.disposition_recipients (
  disposition_id, recipient_id, status, read_at
)
select
  d.id,
  p.id,
  case
    when l.n % 3 = 0 then 'done'::public.disposition_recipient_status
    else 'unread'::public.disposition_recipient_status
  end,
  case
    when l.n % 3 = 0 then now() - interval '1 day'
    else null
  end
from public.dispositions d
join perf_letters l on l.id = d.letter_id
join perf_profiles p on p.n = ((l.n - 1) % 12) + 1;

-- ---------------------------------------------------------------------------
-- Statistik planner dan pengukuran
-- ---------------------------------------------------------------------------

analyze public.tasks;
analyze public.projects;
analyze public.approval_requests;
analyze public.approval_request_steps;
analyze public.dispositions;
analyze public.disposition_recipients;
analyze public.incoming_letters;
analyze public.incoming_letter_contents;
analyze public.profiles;

create temp table perf_results (
  fn text,
  execution_ms numeric,
  planning_ms numeric,
  rows bigint
);

create temp table perf_report (
  id bigserial primary key,
  bagian text,
  isi text
);

do $$
declare
  v_fn text;
  v_sql text;
  v_plan json;
  v_start date := (now() at time zone 'Asia/Jakarta')::date - 30;
  v_end date := (now() at time zone 'Asia/Jakarta')::date;
  v_unit uuid := '99999999-0000-4000-8000-000000000001';
  v_sub_unit uuid := (select id from perf_units where n = 1);
  v_functions text[] := array[
    'leadership_summary',
    'leadership_trend',
    'leadership_workload',
    'leadership_units',
    'leadership_projects_at_risk',
    'leadership_bottlenecks'
  ];
  v_line text;
begin
  foreach v_fn in array v_functions loop
    v_sql := format(
      'explain (analyze, buffers, format json) select * from public.%I($1, $2, $3, $4)',
      v_fn
    );

    if v_fn = 'leadership_units' then
      execute v_sql into v_plan using v_unit, false, v_start, v_end;
    else
      execute v_sql into v_plan using v_unit, true, v_start, v_end;
    end if;

    insert into perf_results (fn, execution_ms, planning_ms, rows)
    values (
      v_fn,
      (v_plan->0->>'Execution Time')::numeric,
      (v_plan->0->>'Planning Time')::numeric,
      (v_plan->0->'Plan'->>'Actual Rows')::bigint
    );
  end loop;

  insert into perf_report (bagian, isi)
  select
    'waktu',
    format(
      '%s: %s ms, %s baris',
      fn,
      round(execution_ms, 2),
      rows
    )
  from perf_results
  order by execution_ms desc;

  -- Rencana lengkap fungsi terberat (perbandingan unit: sepuluh sub-unit,
  -- masing-masing memanggil leadership_summary).
  for v_line in execute
    'explain (analyze, buffers, format text)
     select * from public.leadership_units($1, $2, $3, $4)'
    using v_unit, false, v_start, v_end
  loop
    insert into perf_report (bagian, isi) values ('rencana', v_line);
  end loop;

  -- Rencana internal: agregat tugas seluruh subtree, pekerjaan terbesar yang
  -- dijalankan leadership_summary di dalam leadership_units.
  for v_line in execute $q$
    explain (analyze, buffers, format text)
    select
      count(*) filter (where t.status in ('todo', 'in_progress')),
      count(*) filter (
        where t.status in ('todo', 'in_progress')
          and t.due_date < (now() at time zone 'Asia/Jakarta')::date
      ),
      count(*) filter (
        where t.status = 'done'
          and t.completed_at is not null
          and (t.completed_at at time zone 'Asia/Jakarta')::date
            between $2 and $3
      ),
      count(*) filter (
        where t.status = 'done'
          and t.completed_at is not null
          and (t.completed_at at time zone 'Asia/Jakarta')::date
            between $2 and $3
          and (t.completed_at at time zone 'Asia/Jakarta')::date <= t.due_date
      ),
      count(*) filter (where t.status = 'done' and t.completed_at is null),
      min((t.completed_at at time zone 'Asia/Jakarta')::date)
        filter (where t.completed_at is not null)
    from public.tasks t
    where t.unit_id in (
      select scope.id
      from public.leadership_scope_units($1, true) as scope(id)
    )
      and t.status <> 'cancelled'
  $q$ using v_unit, v_start, v_end
  loop
    insert into perf_report (bagian, isi) values ('rencana-tugas', v_line);
  end loop;

  -- Rencana internal: pengajuan tertunda.
  for v_line in execute $q$
    explain (analyze, buffers, format text)
    select r.id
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
        from public.leadership_scope_units($1, true) as scope(id)
      )
      and public.leadership_business_days(
        (s.activated_at at time zone 'Asia/Jakarta')::date,
        (now() at time zone 'Asia/Jakarta')::date
      ) > 3
  $q$ using v_unit
  loop
    insert into perf_report (bagian, isi) values ('rencana-pengajuan', v_line);
  end loop;

  -- Rencana internal: disposisi lewat batas.
  for v_line in execute $q$
    explain (analyze, buffers, format text)
    select l.id
    from public.dispositions d
    join public.incoming_letters l on l.id = d.letter_id
    join public.disposition_recipients dr
      on dr.disposition_id = d.id
     and dr.status <> 'done'
    where d.status = 'active'
      and d.due_date < (now() at time zone 'Asia/Jakarta')::date
      and l.destination_unit_id in (
        select scope.id
        from public.leadership_scope_units($1, true) as scope(id)
      )
  $q$ using v_unit
  loop
    insert into perf_report (bagian, isi) values ('rencana-disposisi', v_line);
  end loop;

  -- Rencana internal: agregat tugas satu sub-unit. Cakupan sempit harus
  -- memakai index (unit_id, ...), bukan seq scan.
  for v_line in execute $q$
    explain (analyze, buffers, format text)
    select
      count(*) filter (where t.status in ('todo', 'in_progress')),
      count(*) filter (
        where t.status in ('todo', 'in_progress')
          and t.due_date < (now() at time zone 'Asia/Jakarta')::date
      ),
      count(*) filter (
        where t.status = 'done'
          and t.completed_at is not null
          and (t.completed_at at time zone 'Asia/Jakarta')::date
            between $2 and $3
      )
    from public.tasks t
    where t.unit_id in (
      select scope.id
      from public.leadership_scope_units($1, false) as scope(id)
    )
      and t.status <> 'cancelled'
  $q$ using v_sub_unit, v_start, v_end
  loop
    insert into perf_report (bagian, isi) values ('rencana-tugas-unit', v_line);
  end loop;

  -- Rencana internal: tren 12 minggu. Rentang sempit harus memakai index
  -- completed_at.
  for v_line in execute $q$
    explain (analyze, buffers, format text)
    with weeks as (
      select generate_series(
        date_trunc('week', $2::timestamp) - interval '11 weeks',
        date_trunc('week', $2::timestamp),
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
          from public.leadership_scope_units($1, true) as scope(id)
        )
        and t.status = 'done'
        and t.completed_at is not null
        and (t.completed_at at time zone 'Asia/Jakarta')::date
          >= (select min(bucket_start) from weeks)
        and (t.completed_at at time zone 'Asia/Jakarta')::date <= $2
      group by 1
    )
    select w.bucket_start, coalesce(c.completed, 0), coalesce(c.on_time, 0)
    from weeks w
    left join completed c on c.bucket_start = w.bucket_start
    order by w.bucket_start
  $q$ using v_unit, v_end
  loop
    insert into perf_report (bagian, isi) values ('rencana-tren', v_line);
  end loop;

  -- Rencana internal: hitung proyek aktif untuk satu unit. Cakupan sempit
  -- harus memakai index (unit_id, status, due_date).
  for v_line in execute $q$
    explain (analyze, buffers, format text)
    select count(*)
    from public.projects p
    where p.unit_id in (
        select scope.id
        from public.leadership_scope_units($1, false) as scope(id)
      )
      and p.status = 'active'
      and p.archived_at is null
  $q$ using v_sub_unit
  loop
    insert into perf_report (bagian, isi) values ('rencana-proyek', v_line);
  end loop;
end $$;

select bagian, isi
from perf_report
order by id;

rollback;

drop table if exists public._leadership_perf_seed;
