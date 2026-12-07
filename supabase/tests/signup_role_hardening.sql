-- Uji hotfix eskalasi peran pada pendaftaran.
--
-- Fokus:
--   1. role/role_id/unit_id/position_id di raw_user_meta_data diabaikan.
--   2. Peran/unit/jabatan hanya dibaca dari raw_app_meta_data.
--   3. auth.updateUser({ data: ... }) tidak mengubah profil.
--   4. Pengguna biasa tidak dapat mengubah peran/unit/jabatan/status/email
--      sendiri, tetapi masih dapat mengganti nama tampilan.
--   5. service_role tetap dapat memperbaiki profil.
--
-- Dijalankan pada database development di dalam transaksi yang selalu
-- di-rollback, sehingga tidak meninggalkan data uji.
--
--   npx supabase db query --remote=jcwzzbhnnogniygqcapn --yes \
--     --file supabase/tests/signup_role_hardening.sql

begin;

-- Tabel biasa (bukan TEMP) agar tetap terbaca setelah SET ROLE berganti.
-- Seluruh transaksi di-rollback, jadi tabel ini tidak tertinggal.
create table public.signup_role_hardening_ids (
  key text primary key,
  id uuid not null
);

grant select on public.signup_role_hardening_ids to authenticated, service_role;

insert into public.signup_role_hardening_ids (key, id) values
  ('unit_a', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1'),
  ('unit_b', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2'),
  ('position_a', 'cccccccc-cccc-4ccc-8ccc-ccccccccccc3'),
  ('admin', '11111111-1111-4111-8111-111111111111'),
  ('signup_role', '22222222-2222-4222-8222-222222222222'),
  ('signup_role_key', '33333333-3333-4333-8333-333333333333'),
  ('signup_scope', '44444444-4444-4444-8444-444444444444'),
  ('signup_app', '55555555-5555-4555-8555-555555555555'),
  ('signup_invalid', '66666666-6666-4666-8666-666666666666'),
  ('signup_long', '77777777-7777-4777-8777-777777777777');

insert into public.units (id, code, name, short_name)
values
  ((select id from public.signup_role_hardening_ids where key = 'unit_a'), 'TEST-UNIT-A', 'Unit Uji A', 'Uji A'),
  ((select id from public.signup_role_hardening_ids where key = 'unit_b'), 'TEST-UNIT-B', 'Unit Uji B', 'Uji B');

insert into public.positions (id, code, title, unit_id)
values (
  (select id from public.signup_role_hardening_ids where key = 'position_a'),
  'TEST-POSITION-A',
  'Staf Uji',
  (select id from public.signup_role_hardening_ids where key = 'unit_a')
);

-- Admin sah: peran berasal dari app_metadata.
insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
  created_at, updated_at
)
values (
  '00000000-0000-0000-0000-000000000000',
  (select id from public.signup_role_hardening_ids where key = 'admin'),
  'authenticated', 'authenticated', 'admin.signup@weact.test', '',
  now(),
  '{"provider":"email","providers":["email"],"weact_role":"kepala_kantor"}',
  '{"full_name":"Admin Signup"}',
  now(), now()
);

-- 1. role di user metadata harus diabaikan.
insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
  created_at, updated_at
)
values (
  '00000000-0000-0000-0000-000000000000',
  (select id from public.signup_role_hardening_ids where key = 'signup_role'),
  'authenticated', 'authenticated', 'penyusup.role@weact.test', '',
  now(),
  '{"provider":"email","providers":["email"]}',
  '{"full_name":"Penyusup Peran","role":"kepala_kantor"}',
  now(), now()
);

-- 2. role_id di user metadata harus diabaikan (kolom role_id tidak wajib ada
--    pada skema ini; yang diuji adalah peran efektifnya).
insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
  created_at, updated_at
)
values (
  '00000000-0000-0000-0000-000000000000',
  (select id from public.signup_role_hardening_ids where key = 'signup_role_key'),
  'authenticated', 'authenticated', 'penyusup.roleid@weact.test', '',
  now(),
  '{"provider":"email","providers":["email"]}',
  jsonb_build_object(
    'full_name', 'Penyusup Role Id',
    'role', 'kepala_kantor',
    'role_id', (select id from public.signup_role_hardening_ids where key = 'admin')
  ),
  now(), now()
);

-- 3. unit_id/position_id di user metadata harus diabaikan.
insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
  created_at, updated_at
)
values (
  '00000000-0000-0000-0000-000000000000',
  (select id from public.signup_role_hardening_ids where key = 'signup_scope'),
  'authenticated', 'authenticated', 'penyusup.scope@weact.test', '',
  now(),
  '{"provider":"email","providers":["email"]}',
  jsonb_build_object(
    'full_name', 'Penyusup Unit',
    'unit_id', (select id from public.signup_role_hardening_ids where key = 'unit_a'),
    'position_id', (select id from public.signup_role_hardening_ids where key = 'position_a')
  ),
  now(), now()
);

-- 4. app_metadata dengan kunci bernamespace harus dipercaya.
insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
  created_at, updated_at
)
values (
  '00000000-0000-0000-0000-000000000000',
  (select id from public.signup_role_hardening_ids where key = 'signup_app'),
  'authenticated', 'authenticated', 'admin.app@weact.test', '',
  now(),
  jsonb_build_object(
    'provider', 'email',
    'providers', jsonb_build_array('email'),
    'weact_role', 'kepala_bagian',
    'weact_unit_id', (select id from public.signup_role_hardening_ids where key = 'unit_a'),
    'weact_position_id', (select id from public.signup_role_hardening_ids where key = 'position_a')
  ),
  '{"full_name":"Admin App Metadata"}',
  now(), now()
);

-- 5. Nilai app_metadata yang tidak valid harus jatuh ke staf.
insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
  created_at, updated_at
)
values (
  '00000000-0000-0000-0000-000000000000',
  (select id from public.signup_role_hardening_ids where key = 'signup_invalid'),
  'authenticated', 'authenticated', 'invalid.app@weact.test', '',
  now(),
  '{"provider":"email","providers":["email"],"weact_role":"super_admin"}',
  '{"full_name":"App Tidak Valid"}',
  now(), now()
);

-- 6. Nama tampilan panjang dipotong dan dirapikan.
insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
  created_at, updated_at
)
values (
  '00000000-0000-0000-0000-000000000000',
  (select id from public.signup_role_hardening_ids where key = 'signup_long'),
  'authenticated', 'authenticated', 'nama.panjang@weact.test', '',
  now(),
  '{"provider":"email","providers":["email"]}',
  jsonb_build_object(
    'full_name', '  ' || repeat('Nama Panjang ', 20) || E'\nbaris kedua  '
  ),
  now(), now()
);

-- ---------------------------------------------------------------------------
-- Asersi
-- ---------------------------------------------------------------------------

do $$
declare
  v_profile public.profiles%rowtype;
begin
  select * into v_profile
  from public.profiles
  where id = (select id from public.signup_role_hardening_ids where key = 'signup_role');

  if not found then
    raise exception 'Profil signup_role tidak dibuat.';
  end if;

  if v_profile.role <> 'staf' then
    raise exception 'role dari user metadata diterima: %', v_profile.role;
  end if;

  select * into v_profile
  from public.profiles
  where id = (select id from public.signup_role_hardening_ids where key = 'signup_role_key');

  if v_profile.role <> 'staf' then
    raise exception 'role_id dari user metadata menaikkan peran: %', v_profile.role;
  end if;

  select * into v_profile
  from public.profiles
  where id = (select id from public.signup_role_hardening_ids where key = 'signup_scope');

  if v_profile.unit_id is not null or v_profile.position_id is not null then
    raise exception 'unit_id/position_id dari user metadata diterima.';
  end if;

  select * into v_profile
  from public.profiles
  where id = (select id from public.signup_role_hardening_ids where key = 'signup_app');

  if v_profile.role <> 'kepala_bagian'
    or v_profile.unit_id is distinct from (select id from public.signup_role_hardening_ids where key = 'unit_a')
    or v_profile.position_id is distinct from (select id from public.signup_role_hardening_ids where key = 'position_a') then
    raise exception 'app_metadata yang sah tidak diterapkan dengan benar.';
  end if;

  select * into v_profile
  from public.profiles
  where id = (select id from public.signup_role_hardening_ids where key = 'signup_invalid');

  if v_profile.role <> 'staf' then
    raise exception 'app_metadata tidak valid tidak jatuh ke staf: %', v_profile.role;
  end if;

  select * into v_profile
  from public.profiles
  where id = (select id from public.signup_role_hardening_ids where key = 'signup_long');

  if length(v_profile.full_name) <> 120 then
    raise exception 'Nama panjang tidak dipotong 120 karakter: %', length(v_profile.full_name);
  end if;

  if v_profile.full_name like '%' || chr(10) || '%'
    or v_profile.full_name like '%' || chr(13) || '%'
    or v_profile.full_name like '%' || chr(9) || '%' then
    raise exception 'Nama tampilan masih mengandung karakter baris baru.';
  end if;
end $$;

-- 7. Mengubah user metadata setelah akun ada tidak boleh mengubah profil.
update auth.users
set raw_user_meta_data = raw_user_meta_data || '{"role":"kepala_kantor","unit_id":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1"}'
where id = (select id from public.signup_role_hardening_ids where key = 'signup_role');

do $$
begin
  if (
    select role
    from public.profiles
    where id = (select id from public.signup_role_hardening_ids where key = 'signup_role')
  ) <> 'staf' then
    raise exception 'auth.updateUser metadata mengubah peran profil.';
  end if;
end $$;

-- 8. Sebagai pengguna biasa: kolom otorisasi ditolak, nama sendiri boleh.
select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id::text from public.signup_role_hardening_ids where key = 'signup_role'),
    'role', 'authenticated'
  )::text,
  true
);

set local role authenticated;

do $$
declare
  v_target uuid := (select id from public.signup_role_hardening_ids where key = 'signup_role');
  v_admin uuid := (select id from public.signup_role_hardening_ids where key = 'admin');
  v_unit uuid := (select id from public.signup_role_hardening_ids where key = 'unit_b');
  v_position uuid := (select id from public.signup_role_hardening_ids where key = 'position_a');
  v_rows integer;
begin
  begin
    update public.profiles set role = 'kepala_kantor' where id = v_target;
    raise exception 'Pengguna biasa dapat mengubah peran sendiri.';
  exception when insufficient_privilege then null;
  end;

  begin
    update public.profiles set unit_id = v_unit where id = v_target;
    raise exception 'Pengguna biasa dapat mengubah unit sendiri.';
  exception when insufficient_privilege then null;
  end;

  begin
    update public.profiles set position_id = v_position where id = v_target;
    raise exception 'Pengguna biasa dapat mengubah jabatan sendiri.';
  exception when insufficient_privilege then null;
  end;

  begin
    update public.profiles set is_active = false where id = v_target;
    raise exception 'Pengguna biasa dapat mengubah status aktif sendiri.';
  exception when insufficient_privilege then null;
  end;

  begin
    update public.profiles set email = 'pindah@weact.test' where id = v_target;
    raise exception 'Pengguna biasa dapat mengubah email sendiri.';
  exception when insufficient_privilege then null;
  end;

  begin
    update public.profiles set full_name = 'Nama Sendiri Baru' where id = v_target;
  exception when others then
    raise exception 'Nama sendiri tidak dapat diubah: %', sqlerrm;
  end;

  update public.profiles set full_name = 'Nama Orang Lain' where id = v_admin;
  get diagnostics v_rows = row_count;

  if v_rows > 0 then
    raise exception 'Pengguna biasa dapat mengubah profil pengguna lain.';
  end if;
end $$;

reset role;

do $$
begin
  if (
    select full_name
    from public.profiles
    where id = (select id from public.signup_role_hardening_ids where key = 'signup_role')
  ) <> 'Nama Sendiri Baru' then
    raise exception 'Perubahan nama sendiri tidak tersimpan.';
  end if;
end $$;

-- 9. service_role tetap dapat memperbaiki profil tanpa sesi pengguna.
select set_config('request.jwt.claims', '', true);
set local role service_role;

update public.profiles
set
  role = 'kepala_bagian',
  unit_id = (select id from public.signup_role_hardening_ids where key = 'unit_b'),
  position_id = null
where id = (select id from public.signup_role_hardening_ids where key = 'signup_role');

reset role;

do $$
begin
  if (
    select role
    from public.profiles
    where id = (select id from public.signup_role_hardening_ids where key = 'signup_role')
  ) <> 'kepala_bagian' then
    raise exception 'service_role tidak dapat memperbaiki peran profil.';
  end if;
end $$;

-- 10. anon tidak memiliki akses tabel maupun EXECUTE di schema public.
do $$
begin
  if exists (
    select 1
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relkind in ('r', 'p', 'v', 'm', 'f')
      and (
        has_table_privilege('anon', c.oid, 'select')
        or has_table_privilege('anon', c.oid, 'insert')
        or has_table_privilege('anon', c.oid, 'update')
        or has_table_privilege('anon', c.oid, 'delete')
        or has_table_privilege('anon', c.oid, 'truncate')
      )
  ) then
    raise exception 'anon masih memiliki akses tabel di schema public.';
  end if;

  if exists (
    select 1
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and has_function_privilege('anon', p.oid, 'execute')
  ) then
    raise exception 'anon masih dapat mengeksekusi fungsi public.';
  end if;
end $$;

select 'signup_role_hardening: lulus' as result;

rollback;
