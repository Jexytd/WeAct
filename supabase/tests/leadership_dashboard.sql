-- Uji Dashboard Pimpinan: cakupan peran/unit, definisi metrik, proyek
-- berisiko, hari kerja, penyamaran surat Rahasia, siklus completed_at,
-- kesamaan angka kartu dengan daftar drill-down, dan jejak audit ekspor.
-- Dijalankan pada database development di dalam transaksi yang selalu
-- di-rollback, sehingga tidak meninggalkan data uji.
--
--   supabase db query --remote=jcwzzbhnnogniygqcapn --yes \
--     --file supabase/tests/leadership_dashboard.sql
--
-- Seluruh tanggal dihitung relatif terhadap hari ini di Asia/Jakarta agar
-- pengujian tidak bergantung pada tanggal saat dijalankan.

begin;

create temp table test_ids (
  key text primary key,
  id uuid not null
) on commit drop;

create temp table test_dates (
  key text primary key,
  value date not null
) on commit drop;

grant select on test_ids to authenticated;
grant select on test_dates to authenticated;

insert into test_dates (key, value) values
  ('today', (now() at time zone 'Asia/Jakarta')::date),
  ('period_start', (now() at time zone 'Asia/Jakarta')::date - 30),
  ('period_end', (now() at time zone 'Asia/Jakarta')::date);

insert into test_ids (key, id) values
  -- Unit
  ('unit_a', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1'),
  ('unit_a_sub', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2'),
  ('unit_b', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3'),
  ('unit_project', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4'),
  ('unit_zero', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa5'),
  ('unit_lifecycle', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa6'),
  -- Pengguna
  ('admin', '11111111-1111-4111-8111-111111111111'),
  ('manager_a', '22222222-2222-4222-8222-222222222221'),
  ('staff_a', '33333333-3333-4333-8333-333333333331'),
  ('manager_b', '44444444-4444-4444-8444-444444444441'),
  ('approver_a', '55555555-5555-4555-8555-555555555551'),
  -- Proyek
  ('project_late', 'dddddddd-dddd-4ddd-8ddd-ddddddddddd1'),
  ('project_behind', 'dddddddd-dddd-4ddd-8ddd-ddddddddddd2'),
  ('project_safe', 'dddddddd-dddd-4ddd-8ddd-ddddddddddd3'),
  ('project_cancelled', 'dddddddd-dddd-4ddd-8ddd-ddddddddddd4'),
  -- Persetujuan
  ('flow_a', 'cccccccc-cccc-4ccc-8ccc-ccccccccccc1'),
  ('request_a', 'cccccccc-cccc-4ccc-8ccc-ccccccccccc2'),
  -- Disposisi
  ('letter_secret', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1'),
  ('letter_normal', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2'),
  ('disposition_secret', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb3'),
  ('disposition_normal', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb4'),
  -- Tugas siklus completed_at
  ('task_lifecycle', 'ffffffff-ffff-4fff-8fff-fffffffffff1');

-- ---------------------------------------------------------------------------
-- Persiapan data
-- ---------------------------------------------------------------------------

insert into public.units (id, code, name, short_name, parent_id, sort_order)
values
  (
    (select id from test_ids where key = 'unit_a'),
    'TEST-LEADERSHIP-UNIT-A',
    'Unit Uji Utama',
    'Uji Utama',
    null,
    1
  ),
  (
    (select id from test_ids where key = 'unit_a_sub'),
    'TEST-LEADERSHIP-UNIT-A-SUB',
    'Sub Unit Uji',
    'Sub Uji',
    (select id from test_ids where key = 'unit_a'),
    1
  ),
  (
    (select id from test_ids where key = 'unit_b'),
    'TEST-LEADERSHIP-UNIT-B',
    'Unit Uji Lain',
    'Uji Lain',
    null,
    2
  ),
  (
    (select id from test_ids where key = 'unit_project'),
    'TEST-LEADERSHIP-UNIT-PROJECT',
    'Unit Uji Proyek',
    'Uji Proyek',
    null,
    3
  ),
  (
    (select id from test_ids where key = 'unit_zero'),
    'TEST-LEADERSHIP-UNIT-ZERO',
    'Unit Uji Kosong',
    'Uji Kosong',
    null,
    4
  ),
  (
    (select id from test_ids where key = 'unit_lifecycle'),
    'TEST-LEADERSHIP-UNIT-LIFECYCLE',
    'Unit Uji Siklus',
    'Uji Siklus',
    null,
    5
  );

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
  created_at, updated_at
)
values
  (
    '00000000-0000-0000-0000-000000000000',
    (select id from test_ids where key = 'admin'),
    'authenticated', 'authenticated', 'admin.pimpinan@weact.test', '',
    now(),
    jsonb_build_object(
      'provider', 'email',
      'providers', jsonb_build_array('email'),
      'weact_role', 'kepala_kantor',
      'weact_unit_id', (select id from test_ids where key = 'unit_a')
    ),
    jsonb_build_object('full_name', 'Admin Pimpinan'),
    now(), now()
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    (select id from test_ids where key = 'manager_a'),
    'authenticated', 'authenticated', 'pimpinan.a@weact.test', '',
    now(),
    jsonb_build_object(
      'provider', 'email',
      'providers', jsonb_build_array('email'),
      'weact_role', 'kepala_bagian',
      'weact_unit_id', (select id from test_ids where key = 'unit_a')
    ),
    jsonb_build_object('full_name', 'Pimpinan Unit A'),
    now(), now()
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    (select id from test_ids where key = 'staff_a'),
    'authenticated', 'authenticated', 'staf.a@weact.test', '',
    now(),
    jsonb_build_object(
      'provider', 'email',
      'providers', jsonb_build_array('email'),
      'weact_role', 'staf',
      'weact_unit_id', (select id from test_ids where key = 'unit_a_sub')
    ),
    jsonb_build_object('full_name', 'Staf Unit A'),
    now(), now()
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    (select id from test_ids where key = 'manager_b'),
    'authenticated', 'authenticated', 'pimpinan.b@weact.test', '',
    now(),
    jsonb_build_object(
      'provider', 'email',
      'providers', jsonb_build_array('email'),
      'weact_role', 'kepala_bagian',
      'weact_unit_id', (select id from test_ids where key = 'unit_b')
    ),
    jsonb_build_object('full_name', 'Pimpinan Unit B'),
    now(), now()
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    (select id from test_ids where key = 'approver_a'),
    'authenticated', 'authenticated', 'penyetuju.a@weact.test', '',
    now(),
    jsonb_build_object(
      'provider', 'email',
      'providers', jsonb_build_array('email'),
      'weact_role', 'ketua_tim',
      'weact_unit_id', (select id from test_ids where key = 'unit_a_sub')
    ),
    jsonb_build_object('full_name', 'Penyetuju Unit A'),
    now(), now()
  );

-- Tugas unit A: dua tugas selesai di periode (satu tepat waktu, satu
-- terlambat), satu selesai tanpa completed_at, satu dibatalkan, dua tugas
-- aktif (satu terlambat), dan satu selesai di periode sebelumnya.
insert into public.tasks (
  title, unit_id, creator_id, assignee_id, status,
  start_date, due_date, completed_at
)
values
  (
    'Selesai tepat waktu',
    (select id from test_ids where key = 'unit_a_sub'),
    (select id from test_ids where key = 'manager_a'),
    (select id from test_ids where key = 'staff_a'),
    'done',
    (select value from test_dates where key = 'today') - 20,
    (select value from test_dates where key = 'today') - 3,
    (
      (select value from test_dates where key = 'today') - 5
      + time '10:00'
    ) at time zone 'Asia/Jakarta'
  ),
  (
    'Selesai terlambat',
    (select id from test_ids where key = 'unit_a_sub'),
    (select id from test_ids where key = 'manager_a'),
    (select id from test_ids where key = 'staff_a'),
    'done',
    (select value from test_dates where key = 'today') - 20,
    (select value from test_dates where key = 'today') - 10,
    (
      (select value from test_dates where key = 'today') - 4
      + time '10:00'
    ) at time zone 'Asia/Jakarta'
  ),
  (
    'Selesai tanpa jejak waktu',
    (select id from test_ids where key = 'unit_a_sub'),
    (select id from test_ids where key = 'manager_a'),
    (select id from test_ids where key = 'staff_a'),
    'done',
    (select value from test_dates where key = 'today') - 20,
    (select value from test_dates where key = 'today') - 2,
    null
  ),
  (
    'Dibatalkan',
    (select id from test_ids where key = 'unit_a_sub'),
    (select id from test_ids where key = 'manager_a'),
    (select id from test_ids where key = 'staff_a'),
    'cancelled',
    (select value from test_dates where key = 'today') - 20,
    (select value from test_dates where key = 'today') - 5,
    null
  ),
  (
    'Aktif terlambat',
    (select id from test_ids where key = 'unit_a_sub'),
    (select id from test_ids where key = 'manager_a'),
    (select id from test_ids where key = 'staff_a'),
    'todo',
    (select value from test_dates where key = 'today') - 10,
    (select value from test_dates where key = 'today') - 1,
    null
  ),
  (
    'Aktif akan datang',
    (select id from test_ids where key = 'unit_a_sub'),
    (select id from test_ids where key = 'manager_a'),
    (select id from test_ids where key = 'staff_a'),
    'in_progress',
    (select value from test_dates where key = 'today') - 2,
    (select value from test_dates where key = 'today') + 5,
    null
  ),
  (
    'Selesai periode sebelumnya',
    (select id from test_ids where key = 'unit_a_sub'),
    (select id from test_ids where key = 'manager_a'),
    (select id from test_ids where key = 'staff_a'),
    'done',
    (select value from test_dates where key = 'today') - 45,
    (select value from test_dates where key = 'today') - 38,
    (
      (select value from test_dates where key = 'today') - 40
      + time '10:00'
    ) at time zone 'Asia/Jakarta'
  );

-- Tugas lama yang selesai tanpa jejak waktu: trigger penyelesaian mengisi
-- completed_at saat insert, lalu dikosongkan lagi untuk mensimulasikan data
-- historis yang tidak memiliki jejak audit.
update public.tasks
set completed_at = null
where unit_id = (select id from test_ids where key = 'unit_a_sub')
  and title = 'Selesai tanpa jejak waktu';

-- Proyek berisiko: lewat tenggat, progres tertinggal, aman, dan proyek
-- dengan tugas dibatalkan yang harus dikecualikan dari progres.
insert into public.projects (
  id, name, code, unit_id, lead_id, status, start_date, due_date
)
values
  (
    (select id from test_ids where key = 'project_late'),
    'Proyek Lewat Tenggat',
    'UJI-LATE',
    (select id from test_ids where key = 'unit_project'),
    (select id from test_ids where key = 'manager_a'),
    'active',
    (select value from test_dates where key = 'today') - 20,
    (select value from test_dates where key = 'today') - 5
  ),
  (
    (select id from test_ids where key = 'project_behind'),
    'Proyek Progres Tertinggal',
    'UJI-BEHIND',
    (select id from test_ids where key = 'unit_project'),
    (select id from test_ids where key = 'manager_a'),
    'active',
    (select value from test_dates where key = 'today') - 40,
    (select value from test_dates where key = 'today') + 40
  ),
  (
    (select id from test_ids where key = 'project_safe'),
    'Proyek Aman',
    'UJI-SAFE',
    (select id from test_ids where key = 'unit_project'),
    (select id from test_ids where key = 'manager_a'),
    'active',
    (select value from test_dates where key = 'today') - 40,
    (select value from test_dates where key = 'today') + 40
  ),
  (
    (select id from test_ids where key = 'project_cancelled'),
    'Proyek dengan Tugas Dibatalkan',
    'UJI-CANCEL',
    (select id from test_ids where key = 'unit_project'),
    (select id from test_ids where key = 'manager_a'),
    'active',
    (select value from test_dates where key = 'today') - 80,
    (select value from test_dates where key = 'today') + 20
  );

-- Proyek lewat tenggat: 1 dari 2 tugas selesai (progres 50%).
insert into public.tasks (
  title, unit_id, creator_id, status, start_date, due_date,
  project_id, completed_at
)
values
  (
    'Proyek lewat - selesai',
    (select id from test_ids where key = 'unit_project'),
    (select id from test_ids where key = 'manager_a'),
    'done',
    (select value from test_dates where key = 'today') - 20,
    (select value from test_dates where key = 'today') - 5,
    (select id from test_ids where key = 'project_late'),
    (
      (select value from test_dates where key = 'today') - 6
      + time '09:00'
    ) at time zone 'Asia/Jakarta'
  ),
  (
    'Proyek lewat - aktif',
    (select id from test_ids where key = 'unit_project'),
    (select id from test_ids where key = 'manager_a'),
    'todo',
    (select value from test_dates where key = 'today') - 20,
    (select value from test_dates where key = 'today') - 5,
    (select id from test_ids where key = 'project_late'),
    null
  );

-- Proyek tertinggal: 4 tugas, belum ada yang selesai (progres 0%).
insert into public.tasks (
  title, unit_id, creator_id, status, start_date, due_date, project_id
)
select
  'Proyek tertinggal - ' || g,
  (select id from test_ids where key = 'unit_project'),
  (select id from test_ids where key = 'manager_a'),
  'todo',
  (select value from test_dates where key = 'today') - 40,
  (select value from test_dates where key = 'today') + 40,
  (select id from test_ids where key = 'project_behind')
from generate_series(1, 4) as g;

-- Proyek aman: 3 dari 4 tugas selesai (progres 75%).
insert into public.tasks (
  title, unit_id, creator_id, status, start_date, due_date,
  project_id, completed_at
)
select
  'Proyek aman - ' || g,
  (select id from test_ids where key = 'unit_project'),
  (select id from test_ids where key = 'manager_a'),
  case when g <= 3 then 'done'::public.task_status else 'todo'::public.task_status end,
  (select value from test_dates where key = 'today') - 40,
  (select value from test_dates where key = 'today') + 40,
  (select id from test_ids where key = 'project_safe'),
  case
    when g <= 3 then (
      (select value from test_dates where key = 'today') - 1
      + time '09:00'
    ) at time zone 'Asia/Jakarta'
    else null
  end
from generate_series(1, 4) as g;

-- Proyek dengan 5 tugas selesai dan 5 dibatalkan: progres harus 100%,
-- bukan 50%, karena tugas dibatalkan tidak masuk penyebut.
insert into public.tasks (
  title, unit_id, creator_id, status, start_date, due_date,
  project_id, completed_at
)
select
  'Proyek batal - ' || g,
  (select id from test_ids where key = 'unit_project'),
  (select id from test_ids where key = 'manager_a'),
  case when g <= 5 then 'done'::public.task_status else 'cancelled'::public.task_status end,
  (select value from test_dates where key = 'today') - 80,
  (select value from test_dates where key = 'today') + 20,
  (select id from test_ids where key = 'project_cancelled'),
  case
    when g <= 5 then (
      (select value from test_dates where key = 'today') - 1
      + time '09:00'
    ) at time zone 'Asia/Jakarta'
    else null
  end
from generate_series(1, 10) as g;

-- Pengajuan tertunda: tahap aktif sudah menunggu lebih dari tiga hari kerja.
insert into public.approval_flows (id, name, description, subject_type, is_active)
values (
  (select id from test_ids where key = 'flow_a'),
  'Alur Uji Pimpinan',
  'Alur untuk pengujian dashboard.',
  'general',
  true
);

insert into public.approval_requests (
  id, flow_id, flow_name, title, subject_type, requester_id, unit_id,
  status, current_step_order, submitted_at
)
values (
  (select id from test_ids where key = 'request_a'),
  (select id from test_ids where key = 'flow_a'),
  'Alur Uji Pimpinan',
  'Pengajuan Tertunda Uji',
  'general',
  (select id from test_ids where key = 'staff_a'),
  (select id from test_ids where key = 'unit_a_sub'),
  'pending',
  1,
  (
    (select value from test_dates where key = 'today') - 10
    + time '08:00'
  ) at time zone 'Asia/Jakarta'
);

insert into public.approval_request_steps (
  request_id, step_order, name, approver_type, approver_id,
  status, activated_at
)
values (
  (select id from test_ids where key = 'request_a'),
  1,
  'Persetujuan Penyetuju Unit A',
  'specific_user',
  (select id from test_ids where key = 'approver_a'),
  'pending',
  (
    (select value from test_dates where key = 'today') - 10
    + time '09:00'
  ) at time zone 'Asia/Jakarta'
);

-- Dua surat dengan disposisi lewat tenggat: satu Rahasia, satu biasa.
insert into public.incoming_letters (
  id, letter_number, letter_date, received_date, sender,
  classification, status, destination_unit_id,
  first_addressee_id, registrar_id
)
values
  (
    (select id from test_ids where key = 'letter_secret'),
    'UJI-RAHASIA-001',
    (select value from test_dates where key = 'today') - 10,
    (select value from test_dates where key = 'today') - 10,
    'Pengirim Uji',
    'rahasia',
    'registered',
    (select id from test_ids where key = 'unit_a_sub'),
    (select id from test_ids where key = 'manager_a'),
    (select id from test_ids where key = 'manager_a')
  ),
  (
    (select id from test_ids where key = 'letter_normal'),
    'UJI-BIASA-001',
    (select value from test_dates where key = 'today') - 10,
    (select value from test_dates where key = 'today') - 10,
    'Pengirim Uji',
    'biasa',
    'registered',
    (select id from test_ids where key = 'unit_a_sub'),
    (select id from test_ids where key = 'manager_a'),
    (select id from test_ids where key = 'manager_a')
  );

insert into public.incoming_letter_contents (letter_id, subject)
values
  (
    (select id from test_ids where key = 'letter_secret'),
    'SUBJEK RAHASIA UJI'
  ),
  (
    (select id from test_ids where key = 'letter_normal'),
    'SUBJEK BIASA UJI'
  );

insert into public.dispositions (
  id, letter_id, giver_id, note, due_date, status
)
values
  (
    (select id from test_ids where key = 'disposition_secret'),
    (select id from test_ids where key = 'letter_secret'),
    (select id from test_ids where key = 'manager_a'),
    'Tindak lanjuti surat rahasia.',
    (select value from test_dates where key = 'today') - 2,
    'active'
  ),
  (
    (select id from test_ids where key = 'disposition_normal'),
    (select id from test_ids where key = 'letter_normal'),
    (select id from test_ids where key = 'manager_a'),
    'Tindak lanjuti surat biasa.',
    (select value from test_dates where key = 'today') - 2,
    'active'
  );

insert into public.disposition_recipients (disposition_id, recipient_id)
values
  (
    (select id from test_ids where key = 'disposition_secret'),
    (select id from test_ids where key = 'staff_a')
  ),
  (
    (select id from test_ids where key = 'disposition_normal'),
    (select id from test_ids where key = 'staff_a')
  );

-- ---------------------------------------------------------------------------
-- Hari kerja hanya menghitung Senin-Jumat
-- ---------------------------------------------------------------------------

do $$
declare
  v_value integer;
begin
  v_value := public.leadership_business_days(
    date '2026-12-04',
    date '2026-12-07'
  );
  if v_value <> 1 then
    raise exception 'TEST_GAGAL: Jumat ke Senin harus 1 hari kerja, hasil %.', v_value;
  end if;

  v_value := public.leadership_business_days(
    date '2026-12-04',
    date '2026-12-08'
  );
  if v_value <> 2 then
    raise exception 'TEST_GAGAL: Jumat ke Selasa harus 2 hari kerja, hasil %.', v_value;
  end if;

  v_value := public.leadership_business_days(
    date '2026-12-05',
    date '2026-12-07'
  );
  if v_value <> 1 then
    raise exception 'TEST_GAGAL: Sabtu ke Senin harus 1 hari kerja, hasil %.', v_value;
  end if;

  v_value := public.leadership_business_days(
    date '2026-12-07',
    date '2026-12-07'
  );
  if v_value <> 0 then
    raise exception 'TEST_GAGAL: hari yang sama harus 0 hari kerja, hasil %.', v_value;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Manager A boleh membaca unit sendiri dan sub-unit, ditolak untuk unit B
-- ---------------------------------------------------------------------------

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'manager_a'),
    'role', 'authenticated'
  )::text,
  true
);
set local role authenticated;

do $$
declare
  v_function text;
  v_count bigint;
  v_start date := (select value from test_dates where key = 'period_start');
  v_end date := (select value from test_dates where key = 'period_end');
  v_sub uuid := (select id from test_ids where key = 'unit_a_sub');
  v_other uuid := (select id from test_ids where key = 'unit_b');
  v_functions text[] := array[
    'leadership_summary',
    'leadership_trend',
    'leadership_workload',
    'leadership_units',
    'leadership_projects_at_risk',
    'leadership_bottlenecks'
  ];
begin
  foreach v_function in array v_functions loop
    execute format(
      'select count(*) from public.%I($1, $2, $3, $4)',
      v_function
    )
    into v_count
    using v_sub, true, v_start, v_end;
  end loop;

  -- Panggilan untuk unit di luar cakupan harus ditolak.
  foreach v_function in array v_functions loop
    begin
      execute format(
        'select count(*) from public.%I($1, $2, $3, $4)',
        v_function
      )
      into v_count
      using v_other, true, v_start, v_end;

      raise exception
        'TEST_GAGAL: manager A dapat memanggil % untuk unit B.',
        v_function;
    exception
      when others then
        if sqlerrm <> 'Unit di luar cakupan Anda.' then
          raise;
        end if;
    end;
  end loop;
end $$;

reset role;

-- ---------------------------------------------------------------------------
-- Staf biasa ditolak oleh semua fungsi dashboard dan ekspor
-- ---------------------------------------------------------------------------

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'staff_a'),
    'role', 'authenticated'
  )::text,
  true
);
set local role authenticated;

do $$
declare
  v_function text;
  v_count bigint;
  v_start date := (select value from test_dates where key = 'period_start');
  v_end date := (select value from test_dates where key = 'period_end');
  v_sub uuid := (select id from test_ids where key = 'unit_a_sub');
  v_functions text[] := array[
    'leadership_summary',
    'leadership_trend',
    'leadership_workload',
    'leadership_units',
    'leadership_projects_at_risk',
    'leadership_bottlenecks'
  ];
begin
  foreach v_function in array v_functions loop
    begin
      execute format(
        'select count(*) from public.%I($1, $2, $3, $4)',
        v_function
      )
      into v_count
      using v_sub, true, v_start, v_end;

      raise exception
        'TEST_GAGAL: staf dapat memanggil %.',
        v_function;
    exception
      when others then
        if sqlerrm <> 'Anda tidak memiliki akses ke Dashboard Pimpinan.' then
          raise;
        end if;
    end;
  end loop;

  begin
    perform public.leadership_log_export(
      'ringkasan', v_sub, true, v_start, v_end
    );
    raise exception 'TEST_GAGAL: staf dapat mencatat ekspor dashboard.';
  exception
    when others then
      if sqlerrm <> 'Anda tidak memiliki akses ke Dashboard Pimpinan.' then
        raise;
      end if;
  end;
end $$;

reset role;

-- Fungsi dashboard memeriksa peran lewat klaim JWT, jadi klaim administrator
-- dipasang kembali sebelum pengujian angka dijalankan sebagai postgres.
select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'admin'),
    'role', 'authenticated'
  )::text,
  true
);

-- ---------------------------------------------------------------------------
-- Angka kartu sesuai definisi dan sesuai hitungan langsung (drill-down)
-- ---------------------------------------------------------------------------

do $$
declare
  v_summary record;
  v_start date := (select value from test_dates where key = 'period_start');
  v_end date := (select value from test_dates where key = 'period_end');
  v_today date := (select value from test_dates where key = 'today');
  v_sub uuid := (select id from test_ids where key = 'unit_a_sub');
  v_count bigint;
begin
  select * into v_summary
  from public.leadership_summary(v_sub, true, v_start, v_end);

  if v_summary.active_tasks <> 2 then
    raise exception 'TEST_GAGAL: tugas aktif harus 2, hasil %.', v_summary.active_tasks;
  end if;

  if v_summary.overdue_tasks <> 1 then
    raise exception 'TEST_GAGAL: tugas terlambat harus 1, hasil %.', v_summary.overdue_tasks;
  end if;

  if v_summary.completed_period <> 2 then
    raise exception 'TEST_GAGAL: selesai periode harus 2, hasil %.', v_summary.completed_period;
  end if;

  if v_summary.on_time_period <> 1 then
    raise exception 'TEST_GAGAL: tepat waktu harus 1, hasil %.', v_summary.on_time_period;
  end if;

  if v_summary.on_time_rate <> 50.0 then
    raise exception 'TEST_GAGAL: tingkat tepat waktu harus 50,0, hasil %.', v_summary.on_time_rate;
  end if;

  if v_summary.prev_completed <> 1 or v_summary.prev_on_time <> 1
    or v_summary.prev_on_time_rate <> 100.0 then
    raise exception 'TEST_GAGAL: metrik periode sebelumnya tidak sesuai.';
  end if;

  if v_summary.done_missing_completion <> 1 then
    raise exception 'TEST_GAGAL: tugas selesai tanpa waktu harus 1, hasil %.', v_summary.done_missing_completion;
  end if;

  if v_summary.completion_data_since <> v_today - 40 then
    raise exception 'TEST_GAGAL: data penyelesaian sejak % tidak sesuai.', v_summary.completion_data_since;
  end if;

  if v_summary.pending_approvals <> 1 then
    raise exception 'TEST_GAGAL: pengajuan tertunda harus 1, hasil %.', v_summary.pending_approvals;
  end if;

  if v_summary.overdue_dispositions <> 2 then
    raise exception 'TEST_GAGAL: disposisi lewat batas harus 2, hasil %.', v_summary.overdue_dispositions;
  end if;

  -- Kartu "Tugas aktif" dan "Tugas terlambat" harus sama dengan jumlah baris
  -- yang akan tampil pada daftar drill-down dengan saringan yang sama.
  select count(*) into v_count
  from public.tasks t
  where t.unit_id = v_sub
    and t.status in ('todo', 'in_progress');
  if v_summary.active_tasks <> v_count then
    raise exception 'TEST_GAGAL: kartu aktif % <> drill-down %.', v_summary.active_tasks, v_count;
  end if;

  select count(*) into v_count
  from public.tasks t
  where t.unit_id = v_sub
    and t.status in ('todo', 'in_progress')
    and t.due_date < v_today;
  if v_summary.overdue_tasks <> v_count then
    raise exception 'TEST_GAGAL: kartu terlambat % <> drill-down %.', v_summary.overdue_tasks, v_count;
  end if;

  select count(*) into v_count
  from public.tasks t
  where t.unit_id = v_sub
    and t.status = 'done'
    and t.completed_at is not null
    and (t.completed_at at time zone 'Asia/Jakarta')::date
      between v_start and v_end;
  if v_summary.completed_period <> v_count then
    raise exception 'TEST_GAGAL: kartu selesai % <> drill-down %.', v_summary.completed_period, v_count;
  end if;

  select count(*) into v_count
  from public.tasks t
  where t.unit_id = v_sub
    and t.status = 'done'
    and t.completed_at is not null
    and (t.completed_at at time zone 'Asia/Jakarta')::date
      between v_start and v_end
    and (t.completed_at at time zone 'Asia/Jakarta')::date <= t.due_date;
  if v_summary.on_time_period <> v_count then
    raise exception 'TEST_GAGAL: kartu tepat waktu % <> drill-down %.', v_summary.on_time_period, v_count;
  end if;

  -- Tugas dibatalkan tidak boleh ikut dihitung sebagai aktif atau terlambat.
  select count(*) into v_count
  from public.tasks t
  where t.unit_id = v_sub
    and t.status = 'cancelled';
  if v_count <> 1 then
    raise exception 'TEST_GAGAL: data uji tugas dibatalkan tidak ditemukan.';
  end if;
end $$;

-- Penyebut nol harus menghasilkan tingkat tepat waktu null.
do $$
declare
  v_summary record;
begin
  select * into v_summary
  from public.leadership_summary(
    (select id from test_ids where key = 'unit_zero'),
    true,
    (select value from test_dates where key = 'period_start'),
    (select value from test_dates where key = 'period_end')
  );

  if v_summary.completed_period <> 0 then
    raise exception 'TEST_GAGAL: unit kosong tidak boleh punya tugas selesai.';
  end if;

  if v_summary.on_time_rate is not null then
    raise exception 'TEST_GAGAL: penyebut nol harus menghasilkan null, hasil %.', v_summary.on_time_rate;
  end if;

  if v_summary.prev_on_time_rate is not null then
    raise exception 'TEST_GAGAL: penyebut nol periode sebelumnya harus null.';
  end if;
end $$;

-- Sub-unit harus ikut hanya ketika include_children benar.
do $$
declare
  v_with_children record;
  v_without_children record;
begin
  select * into v_with_children
  from public.leadership_summary(
    (select id from test_ids where key = 'unit_a'),
    true,
    (select value from test_dates where key = 'period_start'),
    (select value from test_dates where key = 'period_end')
  );

  select * into v_without_children
  from public.leadership_summary(
    (select id from test_ids where key = 'unit_a'),
    false,
    (select value from test_dates where key = 'period_start'),
    (select value from test_dates where key = 'period_end')
  );

  if v_with_children.active_tasks <> 2 then
    raise exception 'TEST_GAGAL: ringkasan induk dengan sub-unit harus 2 tugas aktif.';
  end if;

  if v_without_children.active_tasks <> 0 then
    raise exception 'TEST_GAGAL: ringkasan induk tanpa sub-unit harus 0 tugas aktif.';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Tren, beban kerja, dan perbandingan unit
-- ---------------------------------------------------------------------------

do $$
declare
  v_completed bigint;
  v_on_time bigint;
begin
  select coalesce(sum(completed), 0), coalesce(sum(on_time), 0)
  into v_completed, v_on_time
  from public.leadership_trend(
    (select id from test_ids where key = 'unit_a_sub'),
    true,
    (select value from test_dates where key = 'period_start'),
    (select value from test_dates where key = 'period_end')
  );

  -- Tren selalu menampilkan 12 minggu terakhir, sehingga tugas yang selesai
  -- sebelum awal periode (40 hari lalu) tetap ikut terhitung.
  if v_completed <> 3 or v_on_time <> 2 then
    raise exception 'TEST_GAGAL: tren harus 3 selesai dan 2 tepat waktu, hasil % / %.',
      v_completed, v_on_time;
  end if;
end $$;

do $$
declare
  v_row record;
  v_rows integer := 0;
  v_staff_active bigint;
  v_staff_overdue bigint;
  v_staff_due bigint;
  v_staff_dispositions bigint;
  v_approver_active bigint;
begin
  for v_row in
    select *
    from public.leadership_workload(
      (select id from test_ids where key = 'unit_a_sub'),
      true,
      (select value from test_dates where key = 'period_start'),
      (select value from test_dates where key = 'period_end')
    )
  loop
    v_rows := v_rows + 1;

    if v_row.profile_id = (select id from test_ids where key = 'staff_a') then
      v_staff_active := v_row.active_tasks;
      v_staff_overdue := v_row.overdue_tasks;
      v_staff_due := v_row.due_7d;
      v_staff_dispositions := v_row.open_dispositions;
    elsif v_row.profile_id = (select id from test_ids where key = 'approver_a') then
      v_approver_active := v_row.active_tasks;
    end if;
  end loop;

  if v_rows <> 2 then
    raise exception 'TEST_GAGAL: beban kerja harus memuat 2 pegawai, hasil %.', v_rows;
  end if;

  if v_staff_active <> 2 or v_staff_overdue <> 1
    or v_staff_due <> 1 or v_staff_dispositions <> 2 then
    raise exception 'TEST_GAGAL: beban kerja staf tidak sesuai.';
  end if;

  -- Pegawai tanpa tugas tetap tampil.
  if v_approver_active <> 0 then
    raise exception 'TEST_GAGAL: pegawai tanpa tugas harus tetap tampil dengan 0 tugas.';
  end if;
end $$;

do $$
declare
  v_unit record;
  v_summary record;
  v_rows integer := 0;
begin
  for v_unit in
    select *
    from public.leadership_units(
      (select id from test_ids where key = 'unit_a'),
      false,
      (select value from test_dates where key = 'period_start'),
      (select value from test_dates where key = 'period_end')
    )
  loop
    v_rows := v_rows + 1;

    if v_unit.unit_id <> (select id from test_ids where key = 'unit_a_sub') then
      raise exception 'TEST_GAGAL: perbandingan unit mengembalikan unit yang salah.';
    end if;

    select * into v_summary
    from public.leadership_summary(
      v_unit.unit_id,
      false,
      (select value from test_dates where key = 'period_start'),
      (select value from test_dates where key = 'period_end')
    );

    if v_unit.active_tasks <> v_summary.active_tasks
      or v_unit.overdue_tasks <> v_summary.overdue_tasks
      or v_unit.completed_period <> v_summary.completed_period
      or v_unit.on_time_period <> v_summary.on_time_period
      or v_unit.on_time_rate is distinct from v_summary.on_time_rate
      or v_unit.projects_at_risk <> v_summary.projects_at_risk
      or v_unit.pending_approvals <> v_summary.pending_approvals
      or v_unit.overdue_dispositions <> v_summary.overdue_dispositions then
      raise exception 'TEST_GAGAL: angka perbandingan unit tidak sama dengan ringkasan.';
    end if;
  end loop;

  if v_rows <> 1 then
    raise exception 'TEST_GAGAL: perbandingan unit harus 1 baris, hasil %.', v_rows;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Proyek berisiko: lewat tenggat, progres tertinggal, aman, dan pembatalan
-- ---------------------------------------------------------------------------

do $$
declare
  v_late record;
  v_behind record;
  v_rows integer := 0;
  v_row record;
begin
  for v_row in
    select *
    from public.leadership_projects_at_risk(
      (select id from test_ids where key = 'unit_project'),
      true,
      (select value from test_dates where key = 'period_start'),
      (select value from test_dates where key = 'period_end')
    )
  loop
    v_rows := v_rows + 1;

    if v_row.project_id = (select id from test_ids where key = 'project_late') then
      v_late := v_row;
    elsif v_row.project_id = (select id from test_ids where key = 'project_behind') then
      v_behind := v_row;
    else
      raise exception 'TEST_GAGAL: proyek % tidak boleh berisiko.', v_row.name;
    end if;
  end loop;

  if v_rows <> 2 then
    raise exception 'TEST_GAGAL: proyek berisiko harus 2, hasil %.', v_rows;
  end if;

  if v_late.reason <> 'lewat_tenggat'
    or v_late.progress_percent <> 50.0
    or v_late.elapsed_percent <> 100.0
    or v_late.remaining_days <> -5 then
    raise exception 'TEST_GAGAL: proyek lewat tenggat tidak sesuai.';
  end if;

  if v_behind.reason <> 'progres_tertinggal'
    or v_behind.progress_percent <> 0.0
    or v_behind.elapsed_percent <> 50.0
    or v_behind.remaining_days <> 40 then
    raise exception 'TEST_GAGAL: proyek progres tertinggal tidak sesuai.';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Surat Rahasia: perihal tidak pernah keluar dari fungsi dashboard
-- ---------------------------------------------------------------------------

do $$
declare
  v_row record;
  v_found_secret boolean := false;
  v_found_normal boolean := false;
begin
  for v_row in
    select *
    from public.leadership_overdue_dispositions(
      (select id from test_ids where key = 'unit_a_sub'),
      true
    )
  loop
    if v_row.classification = 'rahasia' then
      if v_row.subject is not null then
        raise exception 'TEST_GAGAL: perihal surat Rahasia tidak boleh dikembalikan.';
      end if;
      if (v_row.*)::text like '%SUBJEK RAHASIA UJI%' then
        raise exception 'TEST_GAGAL: teks Rahasia bocor pada keluaran disposisi.';
      end if;
      v_found_secret := true;
    elsif v_row.letter_id = (select id from test_ids where key = 'letter_normal') then
      if v_row.subject <> 'SUBJEK BIASA UJI' then
        raise exception 'TEST_GAGAL: perihal surat biasa harus dikembalikan.';
      end if;
      v_found_normal := true;
    end if;
  end loop;

  if not v_found_secret or not v_found_normal then
    raise exception 'TEST_GAGAL: data uji disposisi tidak lengkap.';
  end if;
end $$;

do $$
declare
  v_row record;
  v_found_secret boolean := false;
  v_found_normal boolean := false;
begin
  for v_row in
    select *
    from public.leadership_bottlenecks(
      (select id from test_ids where key = 'unit_a_sub'),
      true,
      (select value from test_dates where key = 'period_start'),
      (select value from test_dates where key = 'period_end')
    )
  loop
    if (v_row.*)::text like '%SUBJEK RAHASIA UJI%' then
      raise exception 'TEST_GAGAL: teks Rahasia bocor pada hambatan.';
    end if;

    if v_row.kind = 'disposition'
      and v_row.ref_id = (select id from test_ids where key = 'letter_secret') then
      if not v_row.is_sensitive or v_row.subject is not null then
        raise exception 'TEST_GAGAL: hambatan Rahasia harus disamarkan.';
      end if;
      v_found_secret := true;
    elsif v_row.kind = 'disposition'
      and v_row.ref_id = (select id from test_ids where key = 'letter_normal') then
      if v_row.is_sensitive or v_row.subject <> 'SUBJEK BIASA UJI' then
        raise exception 'TEST_GAGAL: hambatan surat biasa tidak sesuai.';
      end if;
      v_found_normal := true;
    end if;
  end loop;

  if not v_found_secret or not v_found_normal then
    raise exception 'TEST_GAGAL: hambatan disposisi tidak lengkap.';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Siklus completed_at: terisi saat selesai, kosong saat dibuka kembali
-- ---------------------------------------------------------------------------

do $$
declare
  v_task uuid := (select id from test_ids where key = 'task_lifecycle');
  v_completed timestamptz;
  v_history integer;
begin
  insert into public.tasks (
    id, title, unit_id, creator_id, status, start_date, due_date
  )
  values (
    v_task,
    'Tugas siklus penyelesaian',
    (select id from test_ids where key = 'unit_lifecycle'),
    (select id from test_ids where key = 'manager_a'),
    'todo',
    (select value from test_dates where key = 'today') - 2,
    (select value from test_dates where key = 'today') + 2
  );

  update public.tasks
  set status = 'done'
  where id = v_task;

  select completed_at into v_completed
  from public.tasks
  where id = v_task;

  if v_completed is null then
    raise exception 'TEST_GAGAL: completed_at harus terisi saat tugas selesai.';
  end if;

  update public.tasks
  set status = 'in_progress'
  where id = v_task;

  select completed_at into v_completed
  from public.tasks
  where id = v_task;

  if v_completed is not null then
    raise exception 'TEST_GAGAL: completed_at harus kosong saat tugas dibuka kembali.';
  end if;

  select count(*) into v_history
  from public.task_status_history
  where task_id = v_task;

  if v_history <> 3 then
    raise exception 'TEST_GAGAL: riwayat status harus 3 baris, hasil %.', v_history;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Ekspor: tercatat di audit_logs, ditolak untuk unit di luar cakupan
-- ---------------------------------------------------------------------------

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'manager_a'),
    'role', 'authenticated'
  )::text,
  true
);
set local role authenticated;

do $$
declare
  v_audit_id bigint;
  v_start date := (select value from test_dates where key = 'period_start');
  v_end date := (select value from test_dates where key = 'period_end');
  v_sub uuid := (select id from test_ids where key = 'unit_a_sub');
begin
  v_audit_id := public.leadership_log_export(
    'ringkasan', v_sub, true, v_start, v_end
  );

  if v_audit_id is null then
    raise exception 'TEST_GAGAL: ekspor tidak mengembalikan id audit.';
  end if;

  begin
    perform public.leadership_log_export(
      'tidak-dikenal', v_sub, true, v_start, v_end
    );
    raise exception 'TEST_GAGAL: bagian ekspor tidak dikenal harus ditolak.';
  exception
    when others then
      if sqlerrm <> 'Bagian ekspor tidak dikenal.' then
        raise;
      end if;
  end;

  begin
    perform public.leadership_log_export(
      'ringkasan',
      (select id from test_ids where key = 'unit_b'),
      true,
      v_start,
      v_end
    );
    raise exception 'TEST_GAGAL: ekspor unit di luar cakupan harus ditolak.';
  exception
    when others then
      if sqlerrm <> 'Unit di luar cakupan Anda.' then
        raise;
      end if;
  end;
end $$;

reset role;

do $$
declare
  v_export record;
  v_count integer;
begin
  select * into v_export
  from public.audit_logs
  where action = 'export'
    and entity_type = 'dashboard'
    and entity_id = 'ringkasan'
    and actor_id = (select id from test_ids where key = 'manager_a')
  order by id desc
  limit 1;

  if not found then
    raise exception 'TEST_GAGAL: ekspor dashboard tidak tercatat di audit_logs.';
  end if;

  if v_export.unit_id <> (select id from test_ids where key = 'unit_a_sub') then
    raise exception 'TEST_GAGAL: unit pada catatan ekspor tidak sesuai.';
  end if;

  if v_export.new_values ->> 'period_start'
      <> (select value from test_dates where key = 'period_start')::text
    or v_export.new_values ->> 'period_end'
      <> (select value from test_dates where key = 'period_end')::text then
    raise exception 'TEST_GAGAL: periode pada catatan ekspor tidak sesuai.';
  end if;

  select count(*) into v_count
  from public.audit_logs
  where action = 'export'
    and entity_type = 'dashboard'
    and entity_id = 'ringkasan'
    and actor_id = (select id from test_ids where key = 'manager_a')
    and unit_id = (select id from test_ids where key = 'unit_b');

  if v_count <> 0 then
    raise exception 'TEST_GAGAL: ekspor unit di luar cakupan tetap tercatat.';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Administrator dapat membaca seluruh instansi dan unit tanpa data
-- ---------------------------------------------------------------------------

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'admin'),
    'role', 'authenticated'
  )::text,
  true
);
set local role authenticated;

do $$
declare
  v_summary record;
begin
  select * into v_summary
  from public.leadership_summary(
    null,
    true,
    (select value from test_dates where key = 'period_start'),
    (select value from test_dates where key = 'period_end')
  );

  if v_summary.active_tasks < 2 then
    raise exception 'TEST_GAGAL: administrator harus melihat tugas dari seluruh instansi.';
  end if;
end $$;

reset role;

select 'TEST_LULUS: seluruh pengujian Dashboard Pimpinan berhasil.' as hasil;

rollback;
