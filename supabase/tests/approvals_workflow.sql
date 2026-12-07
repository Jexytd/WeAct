-- Uji alur kerja dan RLS modul Persetujuan Berjenjang.
-- Dijalankan pada database development di dalam transaksi yang selalu
-- di-rollback, sehingga tidak meninggalkan data uji.
--
--   supabase db query --remote=jcwzzbhnnogniygqcapn --yes \
--     --file supabase/tests/approvals_workflow.sql
--
-- Cakupan: alur dua tahap penuh, penolakan bukan penyetuju, catatan wajib,
-- kirim ulang dari tahap 1, unit tanpa pimpinan, penyetuju sama dengan pengaju,
-- penyetujuan ganda, aksi yang tidak dapat diubah, privasi lintas unit, dan
-- pembekuan penyetuju setelah pengajuan dikirim.

begin;

create temp table test_ids (
  key text primary key,
  id uuid not null
) on commit drop;

grant select on test_ids to authenticated;

insert into test_ids (key, id) values
  ('unit_a', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1'),
  ('unit_b', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2'),
  ('unit_c', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3'),
  ('unit_d', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4'),
  ('admin', '11111111-1111-4111-8111-111111111111'),
  ('manager_b', '22222222-2222-4222-8222-222222222221'),
  ('requester_b', '33333333-3333-4333-8333-333333333331'),
  ('outsider_a', '44444444-4444-4444-8444-444444444441'),
  ('self_requester', '55555555-5555-4555-8555-555555555551'),
  ('solo_a', '66666666-6666-4666-8666-666666666661'),
  ('manager_d', '77777777-7777-4777-8777-777777777771'),
  ('requester_d', '88888888-8888-4888-8888-888888888881'),
  ('flow_full', 'ffffffff-ffff-4fff-8fff-fffffffff101'),
  ('flow_self', 'ffffffff-ffff-4fff-8fff-fffffffff102'),
  ('flow_missing', 'ffffffff-ffff-4fff-8fff-fffffffff103'),
  ('flow_direct', 'ffffffff-ffff-4fff-8fff-fffffffff104'),
  ('flow_unit_a', 'ffffffff-ffff-4fff-8fff-fffffffff105'),
  ('req_full', '99999999-9999-4999-8999-999999999901'),
  ('req_revision', '99999999-9999-4999-8999-999999999902'),
  ('req_missing', '99999999-9999-4999-8999-999999999903'),
  ('req_self', '99999999-9999-4999-8999-999999999904'),
  ('req_stale', '99999999-9999-4999-8999-999999999905'),
  ('req_freeze', '99999999-9999-4999-8999-999999999906'),
  ('req_wrong_unit', '99999999-9999-4999-8999-999999999907');

-- ---------------------------------------------------------------------------
-- Pembantu: pastikan sebuah pernyataan gagal dengan pesan tertentu
-- ---------------------------------------------------------------------------

create or replace function public._test_expect_error(
  p_sql text,
  p_expected text
)
returns void
language plpgsql
as $helper$
begin
  begin
    execute p_sql;
  exception
    when others then
      if position(p_expected in sqlerrm) = 0 then
        raise exception 'TEST_GAGAL: pesan "%" tidak memuat "%".', sqlerrm, p_expected;
      end if;
      return;
  end;

  raise exception 'TEST_GAGAL: pernyataan berhasil padahal harus gagal: %', p_sql;
end;
$helper$;

grant execute on function public._test_expect_error(text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Persiapan data
-- ---------------------------------------------------------------------------

insert into public.units (id, code, name, short_name, parent_id)
values
  (
    (select id from test_ids where key = 'unit_a'),
    'TEST-APPROVAL-UNIT-A',
    'Unit Uji Utama',
    'Uji A',
    null
  ),
  (
    (select id from test_ids where key = 'unit_b'),
    'TEST-APPROVAL-UNIT-B',
    'Unit Uji Cabang',
    'Uji B',
    (select id from test_ids where key = 'unit_a')
  ),
  (
    (select id from test_ids where key = 'unit_c'),
    'TEST-APPROVAL-UNIT-C',
    'Unit Uji Mandiri',
    'Uji C',
    null
  ),
  (
    (select id from test_ids where key = 'unit_d'),
    'TEST-APPROVAL-UNIT-D',
    'Unit Uji Beku',
    'Uji D',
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
    'authenticated', 'authenticated', 'admin.persetujuan@weact.test', '',
    now(),
    jsonb_build_object(
      'provider', 'email',
      'providers', jsonb_build_array('email'),
      'weact_role', 'kepala_kantor',
      'weact_unit_id', (select id from test_ids where key = 'unit_a')
    ),
    jsonb_build_object('full_name', 'Admin Persetujuan'),
    now(), now()
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    (select id from test_ids where key = 'manager_b'),
    'authenticated', 'authenticated', 'pimpinan.uji.b@weact.test', '',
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
    (select id from test_ids where key = 'requester_b'),
    'authenticated', 'authenticated', 'pengaju.uji.b@weact.test', '',
    now(),
    jsonb_build_object(
      'provider', 'email',
      'providers', jsonb_build_array('email'),
      'weact_role', 'staf',
      'weact_unit_id', (select id from test_ids where key = 'unit_b')
    ),
    jsonb_build_object('full_name', 'Pengaju Unit B'),
    now(), now()
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    (select id from test_ids where key = 'outsider_a'),
    'authenticated', 'authenticated', 'staf.luar.uji@weact.test', '',
    now(),
    jsonb_build_object(
      'provider', 'email',
      'providers', jsonb_build_array('email'),
      'weact_role', 'staf',
      'weact_unit_id', (select id from test_ids where key = 'unit_a')
    ),
    jsonb_build_object('full_name', 'Staf Unit Lain'),
    now(), now()
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    (select id from test_ids where key = 'self_requester'),
    'authenticated', 'authenticated', 'pengaju.mandiri@weact.test', '',
    now(),
    jsonb_build_object(
      'provider', 'email',
      'providers', jsonb_build_array('email'),
      'weact_role', 'kepala_bagian',
      'weact_unit_id', (select id from test_ids where key = 'unit_c')
    ),
    jsonb_build_object('full_name', 'Pengaju Mandiri'),
    now(), now()
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    (select id from test_ids where key = 'solo_a'),
    'authenticated', 'authenticated', 'staf.tanpa.pimpinan@weact.test', '',
    now(),
    jsonb_build_object(
      'provider', 'email',
      'providers', jsonb_build_array('email'),
      'weact_role', 'staf',
      'weact_unit_id', (select id from test_ids where key = 'unit_a')
    ),
    jsonb_build_object('full_name', 'Staf Tanpa Pimpinan'),
    now(), now()
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    (select id from test_ids where key = 'manager_d'),
    'authenticated', 'authenticated', 'pimpinan.uji.d@weact.test', '',
    now(),
    jsonb_build_object(
      'provider', 'email',
      'providers', jsonb_build_array('email'),
      'weact_role', 'kepala_bagian',
      'weact_unit_id', (select id from test_ids where key = 'unit_d')
    ),
    jsonb_build_object('full_name', 'Pimpinan Unit D'),
    now(), now()
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    (select id from test_ids where key = 'requester_d'),
    'authenticated', 'authenticated', 'pengaju.uji.d@weact.test', '',
    now(),
    jsonb_build_object(
      'provider', 'email',
      'providers', jsonb_build_array('email'),
      'weact_role', 'staf',
      'weact_unit_id', (select id from test_ids where key = 'unit_d')
    ),
    jsonb_build_object('full_name', 'Pengaju Unit D'),
    now(), now()
  );

-- Alur uji dibuat langsung sebagai pemilik database karena klien hanya boleh
-- membaca alur.
insert into public.approval_flows (id, name, description, subject_type, is_active)
values
  (
    (select id from test_ids where key = 'flow_full'),
    'Persetujuan Dua Tahap',
    'Atasan langsung lalu pimpinan unit induk.',
    'general',
    true
  ),
  (
    (select id from test_ids where key = 'flow_self'),
    'Persetujuan Mandiri',
    'Penyetuju pertama adalah pengaju sendiri.',
    'general',
    true
  ),
  (
    (select id from test_ids where key = 'flow_missing'),
    'Persetujuan Tanpa Pimpinan',
    'Pimpinan unit induk yang tidak tersedia.',
    'general',
    true
  ),
  (
    (select id from test_ids where key = 'flow_direct'),
    'Persetujuan Atasan Beku',
    'Atasan langsung untuk uji pembekuan penyetuju.',
    'general',
    true
  );

insert into public.approval_flows (
  id, name, description, subject_type, unit_id, is_active
)
values (
  (select id from test_ids where key = 'flow_unit_a'),
  'Persetujuan Khusus Unit A',
  'Hanya berlaku untuk pengajuan Unit Uji Utama.',
  'general',
  (select id from test_ids where key = 'unit_a'),
  true
);

insert into public.approval_flow_steps (
  flow_id, step_order, name, approver_type, specific_user_id
)
values
  (
    (select id from test_ids where key = 'flow_full'),
    1,
    'Persetujuan Atasan Langsung',
    'direct_manager',
    null
  ),
  (
    (select id from test_ids where key = 'flow_full'),
    2,
    'Persetujuan Unit Induk',
    'parent_unit_manager',
    null
  ),
  (
    (select id from test_ids where key = 'flow_self'),
    1,
    'Persetujuan Pengaju',
    'specific_user',
    (select id from test_ids where key = 'self_requester')
  ),
  (
    (select id from test_ids where key = 'flow_self'),
    2,
    'Persetujuan Pimpinan',
    'specific_user',
    (select id from test_ids where key = 'manager_b')
  ),
  (
    (select id from test_ids where key = 'flow_missing'),
    1,
    'Persetujuan Unit Induk',
    'parent_unit_manager',
    null
  ),
  (
    (select id from test_ids where key = 'flow_direct'),
    1,
    'Persetujuan Atasan Langsung',
    'direct_manager',
    null
  ),
  (
    (select id from test_ids where key = 'flow_unit_a'),
    1,
    'Persetujuan Atasan Langsung',
    'direct_manager',
    null
  );

-- Preferensi notifikasi dimatikan sebelum pengajuan revisi dikirim.
insert into public.notification_preferences (user_id, type, in_app, email)
values (
  (select id from test_ids where key = 'manager_b'),
  'approval_requested',
  false,
  false
);

-- ---------------------------------------------------------------------------
-- Skenario: pengaju membuat draf, kode otomatis, lalu mengirim pengajuan
-- ---------------------------------------------------------------------------

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'requester_b'),
    'role', 'authenticated'
  )::text,
  true
);
set local role authenticated;

insert into public.approval_requests (
  id, flow_id, flow_name, title, description, subject_type,
  requester_id, unit_id
)
values
  (
    (select id from test_ids where key = 'req_full'),
    (select id from test_ids where key = 'flow_full'),
    'Persetujuan Dua Tahap',
    'Pengajuan dua tahap',
    'Menguji alur persetujuan penuh.',
    'general',
    (select id from test_ids where key = 'requester_b'),
    (select id from test_ids where key = 'unit_b')
  ),
  (
    (select id from test_ids where key = 'req_revision'),
    (select id from test_ids where key = 'flow_full'),
    'Persetujuan Dua Tahap',
    'Pengajuan yang akan direvisi',
    'Menguji pengembalian dan kirim ulang.',
    'general',
    (select id from test_ids where key = 'requester_b'),
    (select id from test_ids where key = 'unit_b')
  ),
  (
    (select id from test_ids where key = 'req_stale'),
    (select id from test_ids where key = 'flow_full'),
    'Persetujuan Dua Tahap',
    'Pengajuan penyetujuan ganda',
    'Menguji penyetujuan kedua pada tahap yang sudah maju.',
    'general',
    (select id from test_ids where key = 'requester_b'),
    (select id from test_ids where key = 'unit_b')
  );

do $do$
declare
  v_code text;
begin
  select code into v_code
  from public.approval_requests
  where id = (select id from test_ids where key = 'req_full');

  if v_code !~ '^PRS-[0-9]{4}-[0-9]{6}$' then
    raise exception 'TEST_GAGAL: kode pengajuan tidak sesuai pola: %', v_code;
  end if;
end;
$do$;

select public.submit_approval(
  (select id from test_ids where key = 'req_revision')
);
select set_config('weact.approval_transition', 'off', true);

reset role;

do $do$
declare
  v_count integer;
begin
  select count(*) into v_count
  from public.notifications
  where user_id = (select id from test_ids where key = 'manager_b')
    and type = 'approval_requested'
    and approval_request_id = (select id from test_ids where key = 'req_revision');

  if v_count <> 0 then
    raise exception 'TEST_GAGAL: preferensi notifikasi tidak dihormati.';
  end if;
end;
$do$;

delete from public.notification_preferences
where user_id = (select id from test_ids where key = 'manager_b')
  and type = 'approval_requested';

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'requester_b'),
    'role', 'authenticated'
  )::text,
  true
);
set local role authenticated;

select public.submit_approval(
  (select id from test_ids where key = 'req_full')
);
select set_config('weact.approval_transition', 'off', true);

select public.submit_approval(
  (select id from test_ids where key = 'req_stale')
);
select set_config('weact.approval_transition', 'off', true);

do $do$
declare
  v_request public.approval_requests;
  v_step_1 public.approval_request_steps;
  v_step_2 public.approval_request_steps;
begin
  select * into v_request
  from public.approval_requests
  where id = (select id from test_ids where key = 'req_full');

  if v_request.status <> 'pending' or v_request.current_step_order <> 1 then
    raise exception 'TEST_GAGAL: pengajuan tidak masuk tahap pertama (% / %).',
      v_request.status, v_request.current_step_order;
  end if;

  if v_request.flow_name <> 'Persetujuan Dua Tahap' then
    raise exception 'TEST_GAGAL: nama alur tidak dibekukan: %', v_request.flow_name;
  end if;

  select * into v_step_1
  from public.approval_request_steps
  where request_id = v_request.id and step_order = 1;

  select * into v_step_2
  from public.approval_request_steps
  where request_id = v_request.id and step_order = 2;

  if v_step_1.status <> 'pending'
    or v_step_1.approver_id <> (select id from test_ids where key = 'manager_b')
    or v_step_1.approver_position is null then
    raise exception 'TEST_GAGAL: penyetuju tahap 1 tidak sesuai.';
  end if;

  if v_step_2.status <> 'waiting'
    or v_step_2.approver_id <> (select id from test_ids where key = 'admin') then
    raise exception 'TEST_GAGAL: penyetuju tahap 2 tidak sesuai.';
  end if;

  if (
    select count(*)
    from public.approval_actions
    where request_id = v_request.id and action = 'submitted'
  ) <> 1 then
    raise exception 'TEST_GAGAL: aksi pengiriman tidak tercatat tepat satu kali.';
  end if;
end;
$do$;

reset role;

do $do$
declare
  v_count integer;
begin
  select count(*) into v_count
  from public.notifications
  where user_id = (select id from test_ids where key = 'manager_b')
    and type = 'approval_requested'
    and approval_request_id = (select id from test_ids where key = 'req_full');

  if v_count <> 1 then
    raise exception 'TEST_GAGAL: notifikasi penyetuju tahap 1 tidak dibuat (%).', v_count;
  end if;
end;
$do$;

-- ---------------------------------------------------------------------------
-- Skenario: privasi lintas unit dan penolakan oleh bukan penyetuju
-- ---------------------------------------------------------------------------

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'outsider_a'),
    'role', 'authenticated'
  )::text,
  true
);
set local role authenticated;

do $do$
declare
  v_count integer;
begin
  select count(*) into v_count
  from public.approval_requests
  where id = (select id from test_ids where key = 'req_full');

  if v_count <> 0 then
    raise exception 'TEST_GAGAL: staf lintas unit dapat membaca pengajuan.';
  end if;

  select count(*) into v_count
  from public.approval_request_steps
  where request_id = (select id from test_ids where key = 'req_full');

  if v_count <> 0 then
    raise exception 'TEST_GAGAL: staf lintas unit dapat membaca tahap pengajuan.';
  end if;

  select count(*) into v_count
  from public.approval_actions
  where request_id = (select id from test_ids where key = 'req_full');

  if v_count <> 0 then
    raise exception 'TEST_GAGAL: staf lintas unit dapat membaca riwayat pengajuan.';
  end if;

  if public.can_view_approval_request(
    (select id from test_ids where key = 'req_full')
  ) then
    raise exception 'TEST_GAGAL: can_view_approval_request membocorkan pengajuan.';
  end if;
end;
$do$;

select public._test_expect_error(
  format(
    'select public.reject_step(%L::uuid, 1::smallint, %L)',
    (select id from test_ids where key = 'req_full'),
    'Catatan yang cukup panjang'
  ),
  'Anda bukan penyetuju tahap ini.'
);

reset role;

-- Penyetuju dan pengaju tetap dapat membaca pengajuan.
select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'manager_b'),
    'role', 'authenticated'
  )::text,
  true
);
set local role authenticated;

do $do$
declare
  v_count integer;
begin
  select count(*) into v_count
  from public.approval_requests
  where id = (select id from test_ids where key = 'req_full');

  if v_count <> 1 then
    raise exception 'TEST_GAGAL: penyetuju tidak dapat membaca pengajuan.';
  end if;
end;
$do$;

-- Catatan penolakan minimal 10 karakter dan catatan pengembalian wajib diisi.
select public._test_expect_error(
  format(
    'select public.reject_step(%L::uuid, 1::smallint, %L)',
    (select id from test_ids where key = 'req_full'),
    'pendek'
  ),
  'Catatan penolakan minimal 10 karakter.'
);

select public._test_expect_error(
  format(
    'select public.return_step(%L::uuid, 1::smallint, %L)',
    (select id from test_ids where key = 'req_full'),
    '   '
  ),
  'Catatan pengembalian wajib diisi.'
);

-- ---------------------------------------------------------------------------
-- Skenario: alur dua tahap penuh
-- ---------------------------------------------------------------------------

select public.approve_step(
  (select id from test_ids where key = 'req_full'),
  1::smallint,
  'Setuju, lanjutkan ke tahap berikutnya.'
);
select set_config('weact.approval_transition', 'off', true);

reset role;

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'admin'),
    'role', 'authenticated'
  )::text,
  true
);
set local role authenticated;

select public.approve_step(
  (select id from test_ids where key = 'req_full'),
  2::smallint,
  'Disetujui.'
);
select set_config('weact.approval_transition', 'off', true);

do $do$
declare
  v_request public.approval_requests;
  v_actions integer;
begin
  select * into v_request
  from public.approval_requests
  where id = (select id from test_ids where key = 'req_full');

  if v_request.status <> 'approved'
    or v_request.current_step_order is not null
    or v_request.completed_at is null then
    raise exception 'TEST_GAGAL: pengajuan dua tahap tidak selesai dengan benar.';
  end if;

  if (
    select count(*)
    from public.approval_request_steps
    where request_id = v_request.id and status = 'approved'
  ) <> 2 then
    raise exception 'TEST_GAGAL: kedua tahap seharusnya disetujui.';
  end if;

  select count(*) into v_actions
  from public.approval_actions
  where request_id = v_request.id;

  if v_actions <> 3 then
    raise exception 'TEST_GAGAL: riwayat aksi seharusnya 3 baris, ditemukan %.', v_actions;
  end if;
end;
$do$;

reset role;

do $do$
declare
  v_count integer;
begin
  select count(*) into v_count
  from public.notifications
  where user_id = (select id from test_ids where key = 'requester_b')
    and type = 'approval_completed'
    and approval_request_id = (select id from test_ids where key = 'req_full');

  if v_count <> 1 then
    raise exception 'TEST_GAGAL: pengaju tidak menerima notifikasi selesai.';
  end if;
end;
$do$;

-- ---------------------------------------------------------------------------
-- Skenario: penyetujuan ganda pada tahap yang sudah maju
-- ---------------------------------------------------------------------------

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'manager_b'),
    'role', 'authenticated'
  )::text,
  true
);
set local role authenticated;

select public.approve_step(
  (select id from test_ids where key = 'req_stale'),
  1::smallint,
  'Tahap pertama disetujui.'
);
select set_config('weact.approval_transition', 'off', true);

select public._test_expect_error(
  format(
    'select public.approve_step(%L::uuid, 1::smallint, null)',
    (select id from test_ids where key = 'req_stale')
  ),
  'Tahap ini tidak sedang menunggu persetujuan.'
);

reset role;

-- ---------------------------------------------------------------------------
-- Skenario: pengembalian untuk revisi lalu kirim ulang dari tahap 1
-- ---------------------------------------------------------------------------

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'manager_b'),
    'role', 'authenticated'
  )::text,
  true
);
set local role authenticated;

select public.approve_step(
  (select id from test_ids where key = 'req_revision'),
  1::smallint,
  'Tahap pertama disetujui.'
);
select set_config('weact.approval_transition', 'off', true);

reset role;

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'admin'),
    'role', 'authenticated'
  )::text,
  true
);
set local role authenticated;

select public.return_step(
  (select id from test_ids where key = 'req_revision'),
  2::smallint,
  'Perbaiki ringkasan dan lampiran.'
);
select set_config('weact.approval_transition', 'off', true);

reset role;

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'requester_b'),
    'role', 'authenticated'
  )::text,
  true
);
set local role authenticated;

do $do$
declare
  v_status public.approval_status;
begin
  select status into v_status
  from public.approval_requests
  where id = (select id from test_ids where key = 'req_revision');

  if v_status <> 'revision' then
    raise exception 'TEST_GAGAL: pengembalian tidak menghasilkan status revisi: %', v_status;
  end if;
end;
$do$;

update public.approval_requests
set title = 'Pengajuan yang akan direvisi (versi 2)'
where id = (select id from test_ids where key = 'req_revision');

do $do$
declare
  v_title text;
begin
  select title into v_title
  from public.approval_requests
  where id = (select id from test_ids where key = 'req_revision');

  if v_title <> 'Pengajuan yang akan direvisi (versi 2)' then
    raise exception 'TEST_GAGAL: pengaju tidak dapat mengubah draf revisi.';
  end if;
end;
$do$;

-- Klien tidak boleh mengubah status secara langsung.
select public._test_expect_error(
  format(
    'update public.approval_requests set status = %L where id = %L',
    'approved',
    (select id from test_ids where key = 'req_revision')
  ),
  'Status pengajuan hanya dapat diubah melalui alur persetujuan.'
);

select public.submit_approval(
  (select id from test_ids where key = 'req_revision')
);
select set_config('weact.approval_transition', 'off', true);

do $do$
declare
  v_request public.approval_requests;
  v_step_1 public.approval_request_steps;
  v_step_2 public.approval_request_steps;
begin
  select * into v_request
  from public.approval_requests
  where id = (select id from test_ids where key = 'req_revision');

  if v_request.status <> 'pending' or v_request.current_step_order <> 1 then
    raise exception 'TEST_GAGAL: kirim ulang tidak memulai dari tahap 1.';
  end if;

  select * into v_step_1
  from public.approval_request_steps
  where request_id = v_request.id and step_order = 1;

  select * into v_step_2
  from public.approval_request_steps
  where request_id = v_request.id and step_order = 2;

  if v_step_1.status <> 'pending'
    or v_step_1.approver_id <> (select id from test_ids where key = 'manager_b') then
    raise exception 'TEST_GAGAL: tahap 1 tidak diaktifkan kembali untuk atasan.';
  end if;

  if v_step_2.status <> 'waiting' then
    raise exception 'TEST_GAGAL: tahap 2 seharusnya kembali menunggu.';
  end if;

  if (
    select count(*)
    from public.approval_actions
    where request_id = v_request.id
      and action in ('submitted', 'resubmitted', 'approved', 'returned')
  ) <> 4 then
    raise exception 'TEST_GAGAL: riwayat aksi setelah kirim ulang tidak lengkap.';
  end if;

  if not exists (
    select 1
    from public.approval_actions
    where request_id = v_request.id and action = 'resubmitted'
  ) then
    raise exception 'TEST_GAGAL: kirim ulang tidak tercatat sebagai resubmitted.';
  end if;
end;
$do$;

reset role;

-- ---------------------------------------------------------------------------
-- Skenario: unit tanpa pimpinan gagal dikirim dengan pesan jelas
-- ---------------------------------------------------------------------------

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'solo_a'),
    'role', 'authenticated'
  )::text,
  true
);
set local role authenticated;

insert into public.approval_requests (
  id, flow_id, flow_name, title, description, subject_type,
  requester_id, unit_id
)
values (
  (select id from test_ids where key = 'req_missing'),
  (select id from test_ids where key = 'flow_missing'),
  'Persetujuan Tanpa Pimpinan',
  'Pengajuan tanpa pimpinan',
  '',
  'general',
  (select id from test_ids where key = 'solo_a'),
  (select id from test_ids where key = 'unit_a')
);

select public._test_expect_error(
  format(
    'select public.submit_approval(%L::uuid)',
    (select id from test_ids where key = 'req_missing')
  ),
  'Tahap ''Persetujuan Unit Induk'' tidak memiliki penyetuju. Hubungi admin.'
);

do $do$
declare
  v_status public.approval_status;
begin
  select status into v_status
  from public.approval_requests
  where id = (select id from test_ids where key = 'req_missing');

  if v_status <> 'draft' then
    raise exception 'TEST_GAGAL: pengajuan gagal kirim seharusnya tetap draf: %', v_status;
  end if;

  if exists (
    select 1
    from public.approval_request_steps
    where request_id = (select id from test_ids where key = 'req_missing')
  ) then
    raise exception 'TEST_GAGAL: tahap dibuat padahal penyetuju tidak ada.';
  end if;
end;
$do$;

reset role;

-- ---------------------------------------------------------------------------
-- Skenario: penyetuju sama dengan pengaju dilewati dengan catatan
-- ---------------------------------------------------------------------------

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'self_requester'),
    'role', 'authenticated'
  )::text,
  true
);
set local role authenticated;

insert into public.approval_requests (
  id, flow_id, flow_name, title, description, subject_type,
  requester_id, unit_id
)
values (
  (select id from test_ids where key = 'req_self'),
  (select id from test_ids where key = 'flow_self'),
  'Persetujuan Mandiri',
  'Pengajuan oleh penyetuju sendiri',
  '',
  'general',
  (select id from test_ids where key = 'self_requester'),
  (select id from test_ids where key = 'unit_c')
);

select public.submit_approval(
  (select id from test_ids where key = 'req_self')
);
select set_config('weact.approval_transition', 'off', true);

do $do$
declare
  v_request public.approval_requests;
  v_skipped public.approval_request_steps;
  v_next public.approval_request_steps;
begin
  select * into v_request
  from public.approval_requests
  where id = (select id from test_ids where key = 'req_self');

  if v_request.status <> 'pending' or v_request.current_step_order <> 2 then
    raise exception 'TEST_GAGAL: tahap mandiri tidak dilewati dengan benar.';
  end if;

  select * into v_skipped
  from public.approval_request_steps
  where request_id = v_request.id and step_order = 1;

  if v_skipped.status <> 'skipped'
    or v_skipped.note <> 'Dilewati: pengaju adalah penyetuju' then
    raise exception 'TEST_GAGAL: tahap pengaju sendiri tidak ditandai dilewati.';
  end if;

  select * into v_next
  from public.approval_request_steps
  where request_id = v_request.id and step_order = 2;

  if v_next.status <> 'pending'
    or v_next.approver_id <> (select id from test_ids where key = 'manager_b') then
    raise exception 'TEST_GAGAL: tahap berikutnya tidak aktif setelah tahap dilewati.';
  end if;

  if not exists (
    select 1
    from public.approval_actions
    where request_id = v_request.id and action = 'skipped'
  ) then
    raise exception 'TEST_GAGAL: aksi pelewatan tidak tercatat di riwayat.';
  end if;
end;
$do$;

reset role;

do $do$
declare
  v_count integer;
begin
  select count(*) into v_count
  from public.notifications
  where user_id = (select id from test_ids where key = 'self_requester')
    and type = 'approval_requested'
    and approval_request_id = (select id from test_ids where key = 'req_self');

  if v_count <> 0 then
    raise exception 'TEST_GAGAL: pengaju menerima notifikasi untuk tahapnya sendiri.';
  end if;
end;
$do$;

-- ---------------------------------------------------------------------------
-- Skenario: penyetuju dibekukan setelah pengajuan dikirim
-- ---------------------------------------------------------------------------

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'requester_d'),
    'role', 'authenticated'
  )::text,
  true
);
set local role authenticated;

insert into public.approval_requests (
  id, flow_id, flow_name, title, description, subject_type,
  requester_id, unit_id
)
values (
  (select id from test_ids where key = 'req_freeze'),
  (select id from test_ids where key = 'flow_direct'),
  'Persetujuan Atasan Beku',
  'Pengajuan pembekuan penyetuju',
  '',
  'general',
  (select id from test_ids where key = 'requester_d'),
  (select id from test_ids where key = 'unit_d')
);

select public.submit_approval(
  (select id from test_ids where key = 'req_freeze')
);
select set_config('weact.approval_transition', 'off', true);

do $do$
declare
  v_approver uuid;
begin
  select approver_id into v_approver
  from public.approval_request_steps
  where request_id = (select id from test_ids where key = 'req_freeze')
    and step_order = 1;

  if v_approver <> (select id from test_ids where key = 'manager_d') then
    raise exception 'TEST_GAGAL: penyetuju awal bukan pimpinan unit D.';
  end if;
end;
$do$;

reset role;

-- Peran pimpinan unit D diturunkan setelah pengajuan dikirim.
update public.profiles
set role = 'staf'
where id = (select id from test_ids where key = 'manager_d');

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'requester_d'),
    'role', 'authenticated'
  )::text,
  true
);
set local role authenticated;

do $do$
declare
  v_approver uuid;
begin
  select approver_id into v_approver
  from public.preview_approval_flow(
    (select id from test_ids where key = 'flow_direct'),
    'general',
    null
  );

  if v_approver is not null then
    raise exception 'TEST_GAGAL: pratinjau seharusnya tidak menemukan pimpinan baru.';
  end if;

  select approver_id into v_approver
  from public.approval_request_steps
  where request_id = (select id from test_ids where key = 'req_freeze')
    and step_order = 1;

  if v_approver <> (select id from test_ids where key = 'manager_d') then
    raise exception 'TEST_GAGAL: penyetuju berubah setelah pengajuan dikirim.';
  end if;
end;
$do$;

reset role;

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'manager_d'),
    'role', 'authenticated'
  )::text,
  true
);
set local role authenticated;

select public.approve_step(
  (select id from test_ids where key = 'req_freeze'),
  1::smallint,
  'Disetujui oleh penyetuju yang dibekukan.'
);
select set_config('weact.approval_transition', 'off', true);

do $do$
declare
  v_status public.approval_status;
  v_actor uuid;
begin
  select status into v_status
  from public.approval_requests
  where id = (select id from test_ids where key = 'req_freeze');

  if v_status <> 'approved' then
    raise exception 'TEST_GAGAL: penyetuju beku gagal menyetujui: %', v_status;
  end if;

  select actor_id into v_actor
  from public.approval_actions
  where request_id = (select id from test_ids where key = 'req_freeze')
    and action = 'approved';

  if v_actor <> (select id from test_ids where key = 'manager_d') then
    raise exception 'TEST_GAGAL: aksi penyetujuan tidak dicatat untuk penyetuju beku.';
  end if;
end;
$do$;

reset role;

-- ---------------------------------------------------------------------------
-- Skenario: aksi bersifat append-only
-- ---------------------------------------------------------------------------

do $do$
begin
  if has_table_privilege('authenticated', 'public.approval_actions', 'UPDATE') then
    raise exception 'TEST_GAGAL: authenticated memiliki hak UPDATE pada aksi.';
  end if;

  if has_table_privilege('authenticated', 'public.approval_actions', 'DELETE') then
    raise exception 'TEST_GAGAL: authenticated memiliki hak DELETE pada aksi.';
  end if;

  if has_table_privilege('authenticated', 'public.approval_actions', 'INSERT') then
    raise exception 'TEST_GAGAL: authenticated dapat menambah aksi secara langsung.';
  end if;
end;
$do$;

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'requester_b'),
    'role', 'authenticated'
  )::text,
  true
);
set local role authenticated;

select public._test_expect_error(
  format(
    'update public.approval_actions set note = %L where request_id = %L',
    'diubah',
    (select id from test_ids where key = 'req_full')
  ),
  'permission denied'
);

select public._test_expect_error(
  format(
    'delete from public.approval_actions where request_id = %L',
    (select id from test_ids where key = 'req_full')
  ),
  'permission denied'
);

select public._test_expect_error(
  format(
    'insert into public.approval_actions (request_id, action) values (%L, %L)',
    (select id from test_ids where key = 'req_full'),
    'approved'
  ),
  'permission denied'
);

reset role;

-- ---------------------------------------------------------------------------
-- Skenario: aturan pengelolaan alur
-- ---------------------------------------------------------------------------

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'outsider_a'),
    'role', 'authenticated'
  )::text,
  true
);
set local role authenticated;

select public._test_expect_error(
  format(
    'select public.save_approval_flow(null, %L, %L, %L, %L::jsonb, null)',
    'Alur Tidak Sah',
    '',
    'general',
    '[{"name":"Tahap","approver_type":"direct_manager"}]'
  ),
  'Hanya admin yang dapat mengubah alur persetujuan.'
);

select public._test_expect_error(
  format(
    'insert into public.approval_flows (name) values (%L)',
    'Alur dari Klien'
  ),
  'permission denied'
);

reset role;

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'admin'),
    'role', 'authenticated'
  )::text,
  true
);
set local role authenticated;

select public._test_expect_error(
  format(
    'select public.delete_approval_flow(%L::uuid)',
    (select id from test_ids where key = 'flow_full')
  ),
  'Alur yang sudah dipakai tidak dapat dihapus.'
);

do $do$
declare
  v_saved uuid;
  v_duplicated boolean;
begin
  select saved_flow_id, duplicated
  into v_saved, v_duplicated
  from public.save_approval_flow(
    (select id from test_ids where key = 'flow_full'),
    'Persetujuan Dua Tahap v2',
    'Versi baru setelah alur dipakai.',
    'general',
    jsonb_build_array(
      jsonb_build_object(
        'name', 'Persetujuan Atasan Langsung',
        'approver_type', 'specific_user',
        'specific_user_id', (select id from test_ids where key = 'manager_b')
      )
    ),
    (select id from test_ids where key = 'unit_b')
  );

  if not v_duplicated then
    raise exception 'TEST_GAGAL: alur terpakai seharusnya diduplikasi.';
  end if;

  if v_saved = (select id from test_ids where key = 'flow_full') then
    raise exception 'TEST_GAGAL: alur terpakai tidak boleh diubah di tempat.';
  end if;

  if (
    select is_active from public.approval_flows
    where id = (select id from test_ids where key = 'flow_full')
  ) then
    raise exception 'TEST_GAGAL: alur lama seharusnya dinonaktifkan.';
  end if;

  if not (
    select is_active from public.approval_flows where id = v_saved
  ) then
    raise exception 'TEST_GAGAL: alur baru seharusnya aktif.';
  end if;

  if (
    select count(*) from public.approval_flow_steps where flow_id = v_saved
  ) <> 1 then
    raise exception 'TEST_GAGAL: tahap alur baru tidak tersimpan.';
  end if;

  if (
    select unit_id from public.approval_flows where id = v_saved
  ) <> (select id from test_ids where key = 'unit_b') then
    raise exception 'TEST_GAGAL: cakupan unit alur baru tidak tersimpan.';
  end if;

  if (
    select flow_name from public.approval_requests
    where id = (select id from test_ids where key = 'req_full')
  ) <> 'Persetujuan Dua Tahap' then
    raise exception 'TEST_GAGAL: nama alur pada pengajuan lama ikut berubah.';
  end if;
end;
$do$;

reset role;

-- ---------------------------------------------------------------------------
-- Skenario: alur khusus unit tidak dapat dipakai unit lain
-- ---------------------------------------------------------------------------

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'requester_b'),
    'role', 'authenticated'
  )::text,
  true
);
set local role authenticated;

insert into public.approval_requests (
  id, flow_id, flow_name, title, description, subject_type,
  requester_id, unit_id
)
values (
  (select id from test_ids where key = 'req_wrong_unit'),
  (select id from test_ids where key = 'flow_unit_a'),
  'Persetujuan Khusus Unit A',
  'Pengajuan dari unit lain',
  'Menguji cakupan unit alur.',
  'general',
  (select id from test_ids where key = 'requester_b'),
  (select id from test_ids where key = 'unit_b')
);

select public._test_expect_error(
  format(
    'select public.submit_approval(%L)',
    (select id from test_ids where key = 'req_wrong_unit')
  ),
  'Alur persetujuan tidak berlaku untuk unit pengajuan.'
);

reset role;

-- ---------------------------------------------------------------------------
-- Skenario: pengingat satu kali per tahap setelah dua hari kerja
-- ---------------------------------------------------------------------------

update public.approval_request_steps
set activated_at = now() - interval '6 days'
where request_id = (select id from test_ids where key = 'req_stale')
  and step_order = 2;

select public.generate_approval_reminders();
select public.generate_approval_reminders();

do $do$
declare
  v_count integer;
begin
  select count(*) into v_count
  from public.notifications
  where user_id = (select id from test_ids where key = 'admin')
    and type = 'approval_reminder'
    and approval_request_id = (select id from test_ids where key = 'req_stale');

  if v_count <> 1 then
    raise exception 'TEST_GAGAL: pengingat tidak dibuat tepat satu kali (%).', v_count;
  end if;
end;
$do$;

-- ---------------------------------------------------------------------------
-- Skenario: draf dapat dibuat lewat INSERT ... RETURNING (PostgREST)
-- ---------------------------------------------------------------------------

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'requester_b'),
    'role', 'authenticated'
  )::text,
  true
);
set local role authenticated;

do $do$
declare
  v_id uuid;
begin
  insert into public.approval_requests (
    flow_id, flow_name, title, description, subject_type,
    requester_id, unit_id
  )
  values (
    (select id from test_ids where key = 'flow_direct'),
    'Persetujuan Atasan Beku',
    'Draf dengan returning',
    '',
    'general',
    (select id from test_ids where key = 'requester_b'),
    (select id from test_ids where key = 'unit_b')
  )
  returning id into v_id;

  if v_id is null then
    raise exception 'TEST_GAGAL: INSERT ... RETURNING tidak mengembalikan id.';
  end if;

  if not exists (
    select 1 from public.approval_requests where id = v_id
  ) then
    raise exception 'TEST_GAGAL: draf baru tidak dapat dibaca oleh pengaju.';
  end if;
end;
$do$;

reset role;

rollback;
