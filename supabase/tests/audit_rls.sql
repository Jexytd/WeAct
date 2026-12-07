-- Uji jejak audit: trigger otomatis, imutabilitas, rantai hash, redaksi
-- surat rahasia, RLS auditor per unit, dan riwayat perubahan pengguna biasa.
-- Dijalankan pada database development di dalam transaksi yang selalu
-- di-rollback, sehingga tidak meninggalkan data uji.
--
--   supabase db query --remote=jcwzzbhnnogniygqcapn --yes \
--     --file supabase/tests/audit_rls.sql

begin;

create temp table test_ids (
  key text primary key,
  id uuid not null
) on commit drop;

create temp table test_audit (
  key text primary key,
  id bigint not null
) on commit drop;

grant select on test_ids to authenticated;
grant select on test_audit to authenticated;

insert into test_ids (key, id) values
  ('unit_a', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1'),
  ('unit_a_sub', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2'),
  ('unit_b', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1'),
  ('admin', '11111111-1111-4111-8111-111111111111'),
  ('auditor_global', '22222222-2222-4222-8222-222222222222'),
  ('auditor_a', '33333333-3333-4333-8333-333333333333'),
  ('staff_a', '44444444-4444-4444-8444-444444444444'),
  ('staff_b', '55555555-5555-4555-8555-555555555555'),
  ('task_a', 'ffffffff-ffff-4fff-8fff-fffffffffff1'),
  ('task_b', 'ffffffff-ffff-4fff-8fff-fffffffffff2'),
  ('task_delete', 'ffffffff-ffff-4fff-8fff-fffffffffff3'),
  ('letter', 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1');

-- ---------------------------------------------------------------------------
-- Persiapan
-- ---------------------------------------------------------------------------

insert into public.units (id, code, name, short_name, parent_id)
values
  (
    (select id from test_ids where key = 'unit_a'),
    'TEST-AUDIT-UNIT-A',
    'Unit Audit A',
    'Audit A',
    null
  ),
  (
    (select id from test_ids where key = 'unit_a_sub'),
    'TEST-AUDIT-UNIT-A-SUB',
    'Subbagian Audit A',
    'Audit A Sub',
    (select id from test_ids where key = 'unit_a')
  ),
  (
    (select id from test_ids where key = 'unit_b'),
    'TEST-AUDIT-UNIT-B',
    'Unit Audit B',
    'Audit B',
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
    'authenticated', 'authenticated', 'admin.audit@weact.test', '',
    now(),
    jsonb_build_object(
      'provider', 'email',
      'providers', jsonb_build_array('email'),
      'weact_role', 'kepala_kantor',
      'weact_unit_id', (select id from test_ids where key = 'unit_a')
    ),
    jsonb_build_object('full_name', 'Admin Audit'),
    now(), now()
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    (select id from test_ids where key = 'auditor_global'),
    'authenticated', 'authenticated', 'auditor.global@weact.test', '',
    now(),
    jsonb_build_object(
      'provider', 'email',
      'providers', jsonb_build_array('email'),
      'weact_role', 'staf',
      'weact_unit_id', (select id from test_ids where key = 'unit_a')
    ),
    jsonb_build_object('full_name', 'Auditor Global'),
    now(), now()
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    (select id from test_ids where key = 'auditor_a'),
    'authenticated', 'authenticated', 'auditor.a@weact.test', '',
    now(),
    jsonb_build_object(
      'provider', 'email',
      'providers', jsonb_build_array('email'),
      'weact_role', 'staf',
      'weact_unit_id', (select id from test_ids where key = 'unit_a')
    ),
    jsonb_build_object('full_name', 'Auditor Unit A'),
    now(), now()
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    (select id from test_ids where key = 'staff_a'),
    'authenticated', 'authenticated', 'staf.audit.a@weact.test', '',
    now(),
    jsonb_build_object(
      'provider', 'email',
      'providers', jsonb_build_array('email'),
      'weact_role', 'staf',
      'weact_unit_id', (select id from test_ids where key = 'unit_a')
    ),
    jsonb_build_object('full_name', 'Staf Audit A'),
    now(), now()
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    (select id from test_ids where key = 'staff_b'),
    'authenticated', 'authenticated', 'staf.audit.b@weact.test', '',
    now(),
    jsonb_build_object(
      'provider', 'email',
      'providers', jsonb_build_array('email'),
      'weact_role', 'staf',
      'weact_unit_id', (select id from test_ids where key = 'unit_b')
    ),
    jsonb_build_object('full_name', 'Staf Audit B'),
    now(), now()
  );

-- Penampung audit: auditor global dan auditor unit A.
insert into public.audit_viewers (user_id, scope_unit_id, created_by)
values
  (
    (select id from test_ids where key = 'auditor_global'),
    null,
    (select id from test_ids where key = 'admin')
  ),
  (
    (select id from test_ids where key = 'auditor_a'),
    (select id from test_ids where key = 'unit_a'),
    (select id from test_ids where key = 'admin')
  );

-- Pengajuan untuk uji akses berkas lampiran.
insert into public.approval_flows (id, name, subject_type, is_active)
values (
  'dddddddd-dddd-4ddd-8ddd-ddddddddddd1',
  'Alur Audit',
  'general',
  true
);

insert into public.approval_requests (
  id, flow_id, flow_name, title, subject_type,
  requester_id, unit_id, status
)
values (
  'dddddddd-dddd-4ddd-8ddd-ddddddddddd2',
  'dddddddd-dddd-4ddd-8ddd-ddddddddddd1',
  'Alur Audit',
  'Pengajuan Uji Audit',
  'general',
  (select id from test_ids where key = 'staff_a'),
  (select id from test_ids where key = 'unit_a'),
  'draft'
);

-- ---------------------------------------------------------------------------
-- Trigger otomatis: create, update, delete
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

insert into public.tasks (
  id, title, unit_id, creator_id, status, priority, progress
)
values (
  (select id from test_ids where key = 'task_a'),
  'Tugas Audit A',
  (select id from test_ids where key = 'unit_a'),
  (select id from test_ids where key = 'admin'),
  'todo',
  'normal',
  0
);

update public.tasks
set title = 'Tugas Audit A Diubah'
where id = (select id from test_ids where key = 'task_a');

-- Hanya kolom teknis: tidak boleh menambah baris audit.
update public.tasks
set board_position = 42
where id = (select id from test_ids where key = 'task_a');

reset role;

insert into test_audit (key, id)
select 'task_update', al.id
from public.audit_logs al
where al.entity_type = 'task'
  and al.entity_id = (select id from test_ids where key = 'task_a')::text
  and al.action = 'update'
order by al.id desc
limit 1;

do $$
declare
  v_create public.audit_logs%rowtype;
  v_update public.audit_logs%rowtype;
  v_technical integer;
begin
  select * into v_create
  from public.audit_logs
  where entity_type = 'task'
    and entity_id = (select id from test_ids where key = 'task_a')::text
    and action = 'create'
  order by id
  limit 1;

  if v_create.id is null then
    raise exception 'Audit create tugas tidak ditemukan.';
  end if;

  if v_create.new_values ->> 'title' <> 'Tugas Audit A'
    or v_create.old_values is not null
  then
    raise exception 'Nilai create tugas tidak sesuai.';
  end if;

  select * into v_update
  from public.audit_logs
  where id = (select id from test_audit where key = 'task_update');

  if v_update.old_values ->> 'title' <> 'Tugas Audit A'
    or v_update.new_values ->> 'title' <> 'Tugas Audit A Diubah'
  then
    raise exception 'Nilai lama/baru update tugas tidak sesuai.';
  end if;

  if v_update.changed_fields is null
    or not ('title' = any (v_update.changed_fields))
  then
    raise exception 'changed_fields update tugas tidak memuat title.';
  end if;

  select count(*) into v_technical
  from public.audit_logs
  where entity_type = 'task'
    and entity_id = (select id from test_ids where key = 'task_a')::text
    and action = 'update'
    and 'board_position' = any (coalesce(changed_fields, '{}'))
    and id > v_update.id;

  if v_technical <> 0 then
    raise exception 'Perubahan board_position ikut tercatat.';
  end if;

  if (
    select count(*)
    from public.audit_logs
    where entity_type = 'task'
      and entity_id = (select id from test_ids where key = 'task_a')::text
      and action = 'update'
  ) <> 1 then
    raise exception 'Update teknis menambah baris audit.';
  end if;
end $$;

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'admin'),
    'role', 'authenticated'
  )::text,
  true
);
set local role authenticated;

insert into public.tasks (
  id, title, unit_id, creator_id, status, priority, progress
)
values (
  (select id from test_ids where key = 'task_delete'),
  'Tugas Audit Hapus',
  (select id from test_ids where key = 'unit_a'),
  (select id from test_ids where key = 'admin'),
  'todo',
  'normal',
  0
);

delete from public.tasks
where id = (select id from test_ids where key = 'task_delete');

reset role;

do $$
declare
  v_delete public.audit_logs%rowtype;
begin
  select * into v_delete
  from public.audit_logs
  where entity_type = 'task'
    and entity_id = (select id from test_ids where key = 'task_delete')::text
    and action = 'delete'
  order by id desc
  limit 1;

  if v_delete.id is null then
    raise exception 'Audit delete tugas tidak ditemukan.';
  end if;

  if v_delete.old_values ->> 'title' <> 'Tugas Audit Hapus'
    or v_delete.new_values is not null
  then
    raise exception 'Nilai delete tugas tidak sesuai.';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Klien tidak boleh menulis langsung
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
begin
  begin
    insert into public.audit_logs (action, entity_type, row_hash)
    values ('create', 'task', 'palsu');
    raise exception 'INSERT audit_logs seharusnya ditolak.';
  exception
    when insufficient_privilege then null;
  end;

  begin
    update public.audit_logs set actor_name = 'palsu' where id = 1;
    raise exception 'UPDATE audit_logs seharusnya ditolak.';
  exception
    when insufficient_privilege then null;
  end;

  begin
    delete from public.audit_logs where id = 1;
    raise exception 'DELETE audit_logs seharusnya ditolak.';
  exception
    when insufficient_privilege then null;
  end;
end $$;

reset role;

-- service_role juga tidak boleh mengubah atau menghapus.
select set_config(
  'request.jwt.claims',
  jsonb_build_object('role', 'service_role')::text,
  true
);
set local role service_role;

do $$
begin
  begin
    update public.audit_logs set actor_name = 'palsu' where id = 1;
    raise exception 'UPDATE audit_logs oleh service_role seharusnya ditolak.';
  exception
    when insufficient_privilege then null;
  end;

  begin
    delete from public.audit_logs where id = 1;
    raise exception 'DELETE audit_logs oleh service_role seharusnya ditolak.';
  exception
    when insufficient_privilege then null;
  end;
end $$;

reset role;

-- Trigger penjaga tetap menolak walau pemilik tabel mencoba mengubah.
do $$
declare
  v_caught boolean := false;
begin
  begin
    update public.audit_logs set actor_name = 'tamper' where id = 1;
  exception
    when others then
      v_caught := true;
      if sqlerrm <> 'Catatan audit tidak dapat diubah atau dihapus' then
        raise;
      end if;
  end;

  if not v_caught then
    raise exception 'Trigger imutabilitas tidak menolak update.';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Rantai hash: valid, lalu terdeteksi rusak setelah tamper paksa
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
  v_valid boolean;
begin
  select is_valid into v_valid from public.verify_audit_chain();

  if not coalesce(v_valid, false) then
    raise exception 'Rantai audit awal seharusnya valid.';
  end if;
end $$;

reset role;

alter table public.audit_logs disable trigger audit_logs_no_update;

update public.audit_logs
set old_values = '{"tampered": true}'::jsonb
where id = (select id from test_audit where key = 'task_update');

alter table public.audit_logs enable trigger audit_logs_no_update;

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
  v_valid boolean;
  v_first bigint;
begin
  select is_valid, first_broken_id
  into v_valid, v_first
  from public.verify_audit_chain();

  if coalesce(v_valid, true) then
    raise exception 'Rantai audit rusak tidak terdeteksi.';
  end if;

  if v_first is distinct from (select id from test_audit where key = 'task_update') then
    raise exception 'first_broken_id tidak menunjuk baris yang diubah.';
  end if;
end $$;

reset role;

-- ---------------------------------------------------------------------------
-- Surat rahasia: redaksi dan penyembunyian dari auditor unit
-- ---------------------------------------------------------------------------

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'staff_a'),
    'role', 'authenticated'
  )::text,
  true
);

insert into public.incoming_letters (
  id, agenda_number, letter_number, letter_date, received_date,
  sender, classification, status, destination_unit_id,
  first_addressee_id, registrar_id
)
values (
  (select id from test_ids where key = 'letter'),
  'AUDIT-001',
  '001/AUDIT/2026',
  current_date,
  current_date,
  'Pengirim Rahasia',
  'rahasia',
  'registered',
  (select id from test_ids where key = 'unit_a'),
  (select id from test_ids where key = 'staff_a'),
  (select id from test_ids where key = 'admin')
);

insert into public.incoming_letter_contents (letter_id, subject, summary)
values (
  (select id from test_ids where key = 'letter'),
  'Subjek Sangat Rahasia',
  'Ringkasan Sangat Rahasia'
);

do $$
declare
  v_letter public.audit_logs%rowtype;
  v_content public.audit_logs%rowtype;
begin
  select * into v_letter
  from public.audit_logs
  where entity_type = 'incoming_letter'
    and entity_id = (select id from test_ids where key = 'letter')::text
    and action = 'create'
  order by id desc
  limit 1;

  if not coalesce(v_letter.is_sensitive, false) then
    raise exception 'Surat rahasia tidak ditandai sensitif.';
  end if;

  if v_letter.old_values is not null or v_letter.new_values is not null then
    raise exception 'Surat rahasia masih menyimpan nilai baris.';
  end if;

  select * into v_content
  from public.audit_logs
  where entity_type = 'incoming_letter_content'
    and entity_id = (select id from test_ids where key = 'letter')::text
    and action = 'create'
  order by id desc
  limit 1;

  if not coalesce(v_content.is_sensitive, false) then
    raise exception 'Isi surat rahasia tidak ditandai sensitif.';
  end if;

  if v_content.new_values ->> 'subject' <> '[rahasia]'
    or v_content.new_values ->> 'summary' <> '[rahasia]'
  then
    raise exception 'Subjek/ringkasan surat rahasia tidak diredaksi.';
  end if;
end $$;

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'auditor_a'),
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
  from public.audit_logs
  where entity_type in ('incoming_letter', 'incoming_letter_content')
    and entity_id = (select id from test_ids where key = 'letter')::text;

  if v_count <> 0 then
    raise exception 'Auditor unit melihat surat rahasia.';
  end if;
end $$;

reset role;

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'auditor_global'),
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
  from public.audit_logs
  where entity_type = 'incoming_letter'
    and entity_id = (select id from test_ids where key = 'letter')::text;

  if v_count = 0 then
    raise exception 'Auditor global tidak dapat melihat surat rahasia.';
  end if;
end $$;

reset role;

-- ---------------------------------------------------------------------------
-- Auditor unit A tidak melihat data unit B
-- ---------------------------------------------------------------------------

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'staff_b'),
    'role', 'authenticated'
  )::text,
  true
);

insert into public.tasks (
  id, title, unit_id, creator_id, status, priority, progress
)
values (
  (select id from test_ids where key = 'task_b'),
  'Tugas Audit B',
  (select id from test_ids where key = 'unit_b'),
  (select id from test_ids where key = 'staff_b'),
  'todo',
  'normal',
  0
);

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'auditor_a'),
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
  from public.audit_logs
  where entity_type = 'task'
    and entity_id = (select id from test_ids where key = 'task_b')::text;

  if v_count <> 0 then
    raise exception 'Auditor unit A melihat tugas unit B.';
  end if;
end $$;

reset role;

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'auditor_global'),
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
  from public.audit_logs
  where entity_type = 'task'
    and entity_id = (select id from test_ids where key = 'task_b')::text;

  if v_count = 0 then
    raise exception 'Auditor global tidak dapat melihat tugas unit B.';
  end if;
end $$;

reset role;

-- ---------------------------------------------------------------------------
-- Pengguna biasa: tanpa halaman audit, tetapi punya riwayat data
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
  v_count integer;
  v_history integer;
  v_result text;
begin
  select count(*) into v_count from public.audit_logs;

  if v_count <> 0 then
    raise exception 'Pengguna biasa dapat membaca tabel audit.';
  end if;

  select count(*) into v_history
  from public.entity_history(
    'task',
    (select id from test_ids where key = 'task_a')::text
  );

  if v_history = 0 then
    raise exception 'Riwayat tugas pengguna biasa kosong.';
  end if;

  select pg_get_function_result(
    'public.entity_history(text, text, integer, integer)'::regprocedure
  )
  into v_result;

  if v_result like '%ip_address%' or v_result like '%user_agent%' then
    raise exception 'entity_history membocorkan ip_address/user_agent.';
  end if;
end $$;

reset role;

-- ---------------------------------------------------------------------------
-- Perubahan peran dan peristiwa eksplisit
-- ---------------------------------------------------------------------------

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'admin'),
    'role', 'authenticated'
  )::text,
  true
);

update public.profiles
set role = 'ketua_tim'
where id = (select id from test_ids where key = 'staff_a');

do $$
begin
  if not exists (
    select 1
    from public.audit_logs
    where entity_type = 'profile'
      and entity_id = (select id from test_ids where key = 'staff_a')::text
      and action = 'role_change'
      and 'role' = any (coalesce(changed_fields, '{}'))
  ) then
    raise exception 'Perubahan peran tidak tercatat sebagai role_change.';
  end if;
end $$;

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'staff_a'),
    'role', 'authenticated'
  )::text,
  true
);
set local role authenticated;

select public.log_event(
  'file_access',
  'task',
  (select id from test_ids where key = 'task_a')::text,
  (select id from test_ids where key = 'unit_a'),
  false,
  null,
  null,
  null
);

select public.log_event(
  'export',
  'audit_logs',
  null,
  null,
  false,
  null,
  null,
  null
);

select public.log_event(
  'login',
  'auth',
  null,
  null,
  false,
  null,
  null,
  null
);

select public.log_event(
  'logout',
  'auth',
  null,
  null,
  false,
  null,
  null,
  null
);

select public.log_event(
  p_action => 'file_access',
  p_entity_type => 'incoming_letter',
  p_entity_id => (select id from test_ids where key = 'letter')::text,
  p_unit_id => (select id from test_ids where key = 'unit_a'),
  p_is_sensitive => true,
  p_changed_fields => array['file_access'],
  p_new_values => jsonb_build_object('file_name', 'rahasia.pdf')
);

select public.log_event(
  p_action => 'file_access',
  p_entity_type => 'approval_request',
  p_entity_id => 'dddddddd-dddd-4ddd-8ddd-ddddddddddd2',
  p_unit_id => (select id from test_ids where key = 'unit_a'),
  p_changed_fields => array['file_access'],
  p_new_values => jsonb_build_object(
    'attachment_id', 'dddddddd-dddd-4ddd-8ddd-ddddddddddd3',
    'file_name', 'lampiran.pdf'
  )
);

reset role;

do $$
begin
  if not exists (
    select 1 from public.audit_logs
    where action = 'file_access'
      and entity_type = 'task'
      and entity_id = (select id from test_ids where key = 'task_a')::text
      and actor_id = (select id from test_ids where key = 'staff_a')
  ) then
    raise exception 'Akses berkas tidak tercatat.';
  end if;

  if not exists (
    select 1 from public.audit_logs
    where action = 'export'
      and entity_type = 'audit_logs'
  ) then
    raise exception 'Ekspor tidak tercatat.';
  end if;

  if not exists (
    select 1 from public.audit_logs
    where action = 'login'
      and entity_type = 'auth'
      and actor_id = (select id from test_ids where key = 'staff_a')
  ) then
    raise exception 'Login tidak tercatat.';
  end if;

  if not exists (
    select 1 from public.audit_logs
    where action = 'logout'
      and entity_type = 'auth'
      and actor_id = (select id from test_ids where key = 'staff_a')
  ) then
    raise exception 'Logout tidak tercatat.';
  end if;

  if not exists (
    select 1 from public.audit_logs
    where action = 'file_access'
      and entity_type = 'incoming_letter'
      and entity_id = (select id from test_ids where key = 'letter')::text
      and is_sensitive
      and actor_id = (select id from test_ids where key = 'staff_a')
  ) then
    raise exception 'Akses berkas surat tidak tercatat.';
  end if;

  if not exists (
    select 1 from public.audit_logs
    where action = 'file_access'
      and entity_type = 'approval_request'
      and entity_id = 'dddddddd-dddd-4ddd-8ddd-ddddddddddd2'
      and actor_id = (select id from test_ids where key = 'staff_a')
  ) then
    raise exception 'Akses lampiran persetujuan tidak tercatat.';
  end if;
end $$;

-- Auditor unit tidak melihat catatan akses berkas surat rahasia.
select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'auditor_a'),
    'role', 'authenticated'
  )::text,
  true
);
set local role authenticated;

do $$
begin
  if exists (
    select 1 from public.audit_logs
    where action = 'file_access'
      and entity_type = 'incoming_letter'
      and entity_id = (select id from test_ids where key = 'letter')::text
  ) then
    raise exception 'Auditor unit melihat akses berkas surat rahasia.';
  end if;
end $$;

reset role;

-- Login gagal dicatat lewat service_role tanpa sesi pengguna.
select set_config(
  'request.jwt.claims',
  jsonb_build_object('role', 'service_role')::text,
  true
);
set local role service_role;

select public.log_event(
  'login_failed',
  'auth',
  null,
  null,
  false,
  null,
  null,
  null,
  null,
  'gagal@weact.test'
);

reset role;

do $$
begin
  if not exists (
    select 1 from public.audit_logs
    where action = 'login_failed'
      and actor_id is null
      and actor_name = 'gagal@weact.test'
  ) then
    raise exception 'Login gagal tidak tercatat.';
  end if;
end $$;

rollback;
