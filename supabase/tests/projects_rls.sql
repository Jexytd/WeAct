-- Uji akses proyek: batas baca proyek/milestone/tugas proyek, anggota lintas
-- unit, pengamat, milestone lintas proyek, dan pelaksana bukan anggota.
-- Dijalankan pada database development di dalam transaksi yang selalu
-- di-rollback, sehingga tidak meninggalkan data uji.
--
--   supabase db query --remote=jcwzzbhnnogniygqcapn --yes \
--     --file supabase/tests/projects_rls.sql

begin;

create temp table test_ids (
  key text primary key,
  id uuid not null
) on commit drop;

grant select on test_ids to authenticated;

insert into test_ids (key, id) values
  ('unit_a', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'),
  ('unit_b', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'),
  ('admin', '11111111-1111-4111-8111-111111111111'),
  ('leader_a', '22222222-2222-4222-8222-222222222221'),
  ('staff_a', '33333333-3333-4333-8333-333333333331'),
  ('staff_a2', '33333333-3333-4333-8333-333333333332'),
  ('leader_b', '44444444-4444-4444-8444-444444444441'),
  ('member_b', '55555555-5555-4555-8555-555555555551'),
  ('viewer_b', '55555555-5555-4555-8555-555555555552'),
  ('outsider_b', '55555555-5555-4555-8555-555555555553'),
  ('project_a', 'dddddddd-dddd-4ddd-8ddd-ddddddddddd1'),
  ('project_b', 'dddddddd-dddd-4ddd-8ddd-ddddddddddd2'),
  ('milestone_a', 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1'),
  ('milestone_b', 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee2'),
  ('task_a', 'ffffffff-ffff-4fff-8fff-fffffffffff1'),
  ('task_a2', 'ffffffff-ffff-4fff-8fff-fffffffffff2'),
  ('task_a3', 'ffffffff-ffff-4fff-8fff-fffffffffff3');

-- ---------------------------------------------------------------------------
-- Persiapan data
-- ---------------------------------------------------------------------------

insert into public.units (id, code, name, short_name, parent_id)
values
  (
    (select id from test_ids where key = 'unit_a'),
    'TEST-PROYEK-UNIT-A',
    'Unit Proyek A',
    'Prj A',
    null
  ),
  (
    (select id from test_ids where key = 'unit_b'),
    'TEST-PROYEK-UNIT-B',
    'Unit Proyek B',
    'Prj B',
    null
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
    'authenticated', 'authenticated', 'admin.proyek@weact.test', '',
    now(),
    jsonb_build_object(
      'provider', 'email',
      'providers', jsonb_build_array('email'),
      'weact_role', 'kepala_kantor',
      'weact_unit_id', (select id from test_ids where key = 'unit_a')
    ),
    jsonb_build_object('full_name', 'Admin Proyek'),
    now(), now()
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    (select id from test_ids where key = 'leader_a'),
    'authenticated', 'authenticated', 'pimpinan.proyek.a@weact.test', '',
    now(),
    jsonb_build_object(
      'provider', 'email',
      'providers', jsonb_build_array('email'),
      'weact_role', 'kepala_bagian',
      'weact_unit_id', (select id from test_ids where key = 'unit_a')
    ),
    jsonb_build_object('full_name', 'Pimpinan Proyek A'),
    now(), now()
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    (select id from test_ids where key = 'staff_a'),
    'authenticated', 'authenticated', 'ketua.proyek.a@weact.test', '',
    now(),
    jsonb_build_object(
      'provider', 'email',
      'providers', jsonb_build_array('email'),
      'weact_role', 'staf',
      'weact_unit_id', (select id from test_ids where key = 'unit_a')
    ),
    jsonb_build_object('full_name', 'Ketua Proyek A'),
    now(), now()
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    (select id from test_ids where key = 'staff_a2'),
    'authenticated', 'authenticated', 'staf.proyek.a@weact.test', '',
    now(),
    jsonb_build_object(
      'provider', 'email',
      'providers', jsonb_build_array('email'),
      'weact_role', 'staf',
      'weact_unit_id', (select id from test_ids where key = 'unit_a')
    ),
    jsonb_build_object('full_name', 'Staf Proyek A'),
    now(), now()
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    (select id from test_ids where key = 'leader_b'),
    'authenticated', 'authenticated', 'pimpinan.proyek.b@weact.test', '',
    now(),
    jsonb_build_object(
      'provider', 'email',
      'providers', jsonb_build_array('email'),
      'weact_role', 'kepala_bagian',
      'weact_unit_id', (select id from test_ids where key = 'unit_b')
    ),
    jsonb_build_object('full_name', 'Pimpinan Proyek B'),
    now(), now()
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    (select id from test_ids where key = 'member_b'),
    'authenticated', 'authenticated', 'anggota.proyek.b@weact.test', '',
    now(),
    jsonb_build_object(
      'provider', 'email',
      'providers', jsonb_build_array('email'),
      'weact_role', 'staf',
      'weact_unit_id', (select id from test_ids where key = 'unit_b')
    ),
    jsonb_build_object('full_name', 'Anggota Lintas Unit'),
    now(), now()
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    (select id from test_ids where key = 'viewer_b'),
    'authenticated', 'authenticated', 'pengamat.proyek.b@weact.test', '',
    now(),
    jsonb_build_object(
      'provider', 'email',
      'providers', jsonb_build_array('email'),
      'weact_role', 'staf',
      'weact_unit_id', (select id from test_ids where key = 'unit_b')
    ),
    jsonb_build_object('full_name', 'Pengamat Proyek'),
    now(), now()
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    (select id from test_ids where key = 'outsider_b'),
    'authenticated', 'authenticated', 'orang.luar.proyek@weact.test', '',
    now(),
    jsonb_build_object(
      'provider', 'email',
      'providers', jsonb_build_array('email'),
      'weact_role', 'staf',
      'weact_unit_id', (select id from test_ids where key = 'unit_b')
    ),
    jsonb_build_object('full_name', 'Orang Luar Proyek'),
    now(), now()
  );

-- Pimpinan unit A membuat proyek A dengan ketua staf A. Trigger harus
-- menambahkan ketua sebagai anggota berperan lead.
select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'leader_a'),
    'role', 'authenticated'
  )::text,
  true
);
set local role authenticated;

insert into public.projects (
  id, name, code, unit_id, lead_id, status, start_date, due_date, created_by
)
values (
  (select id from test_ids where key = 'project_a'),
  'Proyek Lintas Unit',
  'PRJTESTA',
  (select id from test_ids where key = 'unit_a'),
  (select id from test_ids where key = 'staff_a'),
  'active',
  current_date,
  current_date + 30,
  (select id from test_ids where key = 'leader_a')
);

do $$
begin
  if not exists (
    select 1
    from public.project_members
    where project_id = (select id from test_ids where key = 'project_a')
      and user_id = (select id from test_ids where key = 'staff_a')
      and role = 'lead'
  ) then
    raise exception 'TEST_GAGAL: ketua proyek tidak otomatis menjadi anggota lead.';
  end if;
end $$;

reset role;

-- Admin membuat proyek B di unit lain, lalu pimpinan B membuat milestone B.
select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'admin'),
    'role', 'authenticated'
  )::text,
  true
);
set local role authenticated;

insert into public.projects (
  id, name, code, unit_id, lead_id, status, start_date, due_date, created_by
)
values (
  (select id from test_ids where key = 'project_b'),
  'Proyek Unit B',
  'PRJTESTB',
  (select id from test_ids where key = 'unit_b'),
  (select id from test_ids where key = 'leader_b'),
  'planning',
  current_date,
  current_date + 20,
  (select id from test_ids where key = 'admin')
);

reset role;

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'staff_a'),
    'role', 'authenticated'
  )::text,
  true
);
set local role authenticated;

insert into public.milestones (id, project_id, title, due_date, created_by)
values (
  (select id from test_ids where key = 'milestone_a'),
  (select id from test_ids where key = 'project_a'),
  'Milestone Proyek A',
  current_date + 10,
  (select id from test_ids where key = 'staff_a')
);

insert into public.project_members (project_id, user_id, role, added_by)
values
  (
    (select id from test_ids where key = 'project_a'),
    (select id from test_ids where key = 'member_b'),
    'member',
    (select id from test_ids where key = 'staff_a')
  ),
  (
    (select id from test_ids where key = 'project_a'),
    (select id from test_ids where key = 'viewer_b'),
    'viewer',
    (select id from test_ids where key = 'staff_a')
  );

insert into public.tasks (
  id, title, unit_id, creator_id, assignee_id, project_id, milestone_id
)
values
  (
    (select id from test_ids where key = 'task_a'),
    'Tugas untuk anggota lintas unit',
    (select id from test_ids where key = 'unit_a'),
    (select id from test_ids where key = 'staff_a'),
    (select id from test_ids where key = 'member_b'),
    (select id from test_ids where key = 'project_a'),
    (select id from test_ids where key = 'milestone_a')
  ),
  (
    (select id from test_ids where key = 'task_a2'),
    'Tugas yang diubah anggota lintas unit',
    (select id from test_ids where key = 'unit_a'),
    (select id from test_ids where key = 'staff_a'),
    (select id from test_ids where key = 'staff_a'),
    (select id from test_ids where key = 'project_a'),
    (select id from test_ids where key = 'milestone_a')
  );

reset role;

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'leader_b'),
    'role', 'authenticated'
  )::text,
  true
);
set local role authenticated;

insert into public.milestones (id, project_id, title, due_date, created_by)
values (
  (select id from test_ids where key = 'milestone_b'),
  (select id from test_ids where key = 'project_b'),
  'Milestone Proyek B',
  current_date + 5,
  (select id from test_ids where key = 'leader_b')
);

reset role;

-- Tugas tanpa proyek tetap hanya terlihat oleh unitnya.
select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'leader_a'),
    'role', 'authenticated'
  )::text,
  true
);
set local role authenticated;

insert into public.tasks (id, title, unit_id, creator_id, assignee_id)
values (
  (select id from test_ids where key = 'task_a3'),
  'Tugas tanpa proyek',
  (select id from test_ids where key = 'unit_a'),
  (select id from test_ids where key = 'leader_a'),
  (select id from test_ids where key = 'staff_a')
);

reset role;

-- ---------------------------------------------------------------------------
-- Orang luar unit B tidak dapat membaca proyek, milestone, atau tugas proyek
-- ---------------------------------------------------------------------------

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'outsider_b'),
    'role', 'authenticated'
  )::text,
  true
);
set local role authenticated;

do $$
declare
  v_count integer;
begin
  select count(*) into v_count
  from public.projects
  where id = (select id from test_ids where key = 'project_a');

  if v_count <> 0 then
    raise exception 'TEST_GAGAL: orang luar dapat membaca proyek.';
  end if;

  select count(*) into v_count
  from public.milestones
  where id = (select id from test_ids where key = 'milestone_a');

  if v_count <> 0 then
    raise exception 'TEST_GAGAL: orang luar dapat membaca milestone.';
  end if;

  select count(*) into v_count
  from public.tasks
  where id = (select id from test_ids where key = 'task_a');

  if v_count <> 0 then
    raise exception 'TEST_GAGAL: orang luar dapat membaca tugas proyek.';
  end if;

  select count(*) into v_count
  from public.tasks
  where id = (select id from test_ids where key = 'task_a3');

  if v_count <> 0 then
    raise exception 'TEST_GAGAL: orang luar dapat membaca tugas tanpa proyek.';
  end if;
end $$;

do $$
declare
  v_rows integer;
begin
  update public.tasks
  set status = 'in_progress'
  where id = (select id from test_ids where key = 'task_a');

  get diagnostics v_rows = row_count;
  if v_rows <> 0 then
    raise exception 'TEST_GAGAL: orang luar dapat mengubah tugas proyek.';
  end if;
end $$;

reset role;

-- ---------------------------------------------------------------------------
-- Pengamat lintas unit dapat membaca, tetapi tidak dapat mengubah status
-- ---------------------------------------------------------------------------

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'viewer_b'),
    'role', 'authenticated'
  )::text,
  true
);
set local role authenticated;

do $$
declare
  v_count integer;
begin
  select count(*) into v_count
  from public.projects
  where id = (select id from test_ids where key = 'project_a');

  if v_count <> 1 then
    raise exception 'TEST_GAGAL: pengamat tidak dapat membaca proyek.';
  end if;

  select count(*) into v_count
  from public.milestones
  where id = (select id from test_ids where key = 'milestone_a');

  if v_count <> 1 then
    raise exception 'TEST_GAGAL: pengamat tidak dapat membaca milestone.';
  end if;
end $$;

do $$
declare
  v_rows integer;
begin
  update public.tasks
  set status = 'in_progress'
  where id = (select id from test_ids where key = 'task_a');

  get diagnostics v_rows = row_count;
  if v_rows <> 0 then
    raise exception 'TEST_GAGAL: pengamat dapat mengubah status tugas.';
  end if;
end $$;

reset role;

-- ---------------------------------------------------------------------------
-- Anggota lintas unit dapat membaca dan mengubah tugas proyek
-- ---------------------------------------------------------------------------

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'member_b'),
    'role', 'authenticated'
  )::text,
  true
);
set local role authenticated;

do $$
declare
  v_count integer;
begin
  select count(*) into v_count
  from public.projects
  where id = (select id from test_ids where key = 'project_a');

  if v_count <> 1 then
    raise exception 'TEST_GAGAL: anggota lintas unit tidak dapat membaca proyek.';
  end if;

  select count(*) into v_count
  from public.milestones
  where id = (select id from test_ids where key = 'milestone_a');

  if v_count <> 1 then
    raise exception 'TEST_GAGAL: anggota lintas unit tidak dapat membaca milestone.';
  end if;

  select count(*) into v_count
  from public.tasks
  where id = (select id from test_ids where key = 'task_a2');

  if v_count <> 1 then
    raise exception 'TEST_GAGAL: anggota lintas unit tidak dapat membaca tugas proyek.';
  end if;
end $$;

do $$
declare
  v_rows integer;
begin
  update public.tasks
  set status = 'in_progress'
  where id = (select id from test_ids where key = 'task_a2');

  get diagnostics v_rows = row_count;
  if v_rows <> 1 then
    raise exception 'TEST_GAGAL: anggota lintas unit tidak dapat mengubah status tugas.';
  end if;
end $$;

reset role;

-- ---------------------------------------------------------------------------
-- Milestone dari proyek lain dan pelaksana bukan anggota harus ditolak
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
  v_message text;
begin
  begin
    insert into public.tasks (
      title, unit_id, creator_id, assignee_id, project_id, milestone_id
    )
    values (
      'Tugas milestone lintas proyek',
      (select id from test_ids where key = 'unit_a'),
      (select id from test_ids where key = 'staff_a'),
      (select id from test_ids where key = 'staff_a'),
      (select id from test_ids where key = 'project_a'),
      (select id from test_ids where key = 'milestone_b')
    );
    raise exception 'TEST_GAGAL: milestone proyek lain diterima.';
  exception
    when raise_exception then
      get stacked diagnostics v_message = message_text;
      if v_message not like '%Milestone harus berasal dari proyek tugas yang sama.%' then
        raise exception 'TEST_GAGAL: pesan milestone lintas proyek tidak sesuai: %', v_message;
      end if;
  end;

  begin
    insert into public.tasks (
      title, unit_id, creator_id, assignee_id, project_id
    )
    values (
      'Tugas pelaksana bukan anggota',
      (select id from test_ids where key = 'unit_a'),
      (select id from test_ids where key = 'staff_a'),
      (select id from test_ids where key = 'outsider_b'),
      (select id from test_ids where key = 'project_a')
    );
    raise exception 'TEST_GAGAL: pelaksana bukan anggota diterima.';
  exception
    when raise_exception then
      get stacked diagnostics v_message = message_text;
      if v_message not like '%Pelaksana tugas harus menjadi anggota proyek.%' then
        raise exception 'TEST_GAGAL: pesan pelaksana bukan anggota tidak sesuai: %', v_message;
      end if;
  end;
end $$;

reset role;

-- ---------------------------------------------------------------------------
-- Ketua terakhir tidak dapat dikeluarkan
-- ---------------------------------------------------------------------------

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'leader_b'),
    'role', 'authenticated'
  )::text,
  true
);
set local role authenticated;

do $$
declare
  v_message text;
begin
  begin
    delete from public.project_members
    where project_id = (select id from test_ids where key = 'project_b')
      and user_id = (select id from test_ids where key = 'leader_b');
    raise exception 'TEST_GAGAL: ketua proyek terakhir dapat dikeluarkan.';
  exception
    when raise_exception then
      get stacked diagnostics v_message = message_text;
      if v_message not like '%Ganti ketua proyek sebelum mengeluarkan anggota ini.%' then
        raise exception 'TEST_GAGAL: pesan ketua terakhir tidak sesuai: %', v_message;
      end if;
  end;
end $$;

reset role;

rollback;
