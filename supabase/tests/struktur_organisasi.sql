-- ---------------------------------------------------------------------------
-- Uji struktur organisasi: seed idempoten, validasi Unit/Tim/Jabatan/
-- Keanggotaan, sinkronisasi profil, akses tugas dan disposisi, persetujuan,
-- serta penolakan tulis dari klien.
--
-- Dijalankan pada database development di dalam transaksi yang selalu
-- di-rollback sehingga tidak meninggalkan data uji.
--
--   supabase db query --remote=jcwzzbhnnogniygqcapn --yes \
--     --file supabase/tests/struktur_organisasi.sql
-- ---------------------------------------------------------------------------

begin;

create temp table test_ids (
  key text primary key,
  id uuid not null
) on commit drop;

grant select on test_ids to authenticated;

insert into test_ids (key, id) values
  ('admin', 'f0000000-0000-4000-8000-000000000001'),
  ('kepala', 'f0000000-0000-4000-8000-000000000002'),
  ('plt', 'f0000000-0000-4000-8000-000000000003'),
  ('ketua_a', 'f0000000-0000-4000-8000-000000000004'),
  ('ketua_b', 'f0000000-0000-4000-8000-000000000005'),
  ('ketua_unit', 'f0000000-0000-4000-8000-000000000006'),
  ('anggota_a', 'f0000000-0000-4000-8000-000000000007'),
  ('anggota_b', 'f0000000-0000-4000-8000-000000000008'),
  ('magang', 'f0000000-0000-4000-8000-000000000009'),
  ('ketua_a2', 'f0000000-0000-4000-8000-000000000010'),
  ('outsider', 'f0000000-0000-4000-8000-000000000011'),
  ('staf_c', 'f0000000-0000-4000-8000-000000000012'),
  ('chief_c', 'f0000000-0000-4000-8000-000000000013'),
  ('unit_a', 'a0000000-0000-4000-8000-000000000001'),
  ('unit_b', 'a0000000-0000-4000-8000-000000000002'),
  ('unit_c', 'a0000000-0000-4000-8000-000000000003'),
  ('team_a', 'b0000000-0000-4000-8000-000000000001'),
  ('team_b', 'b0000000-0000-4000-8000-000000000002'),
  ('pos_kepala', 'c0000000-0000-4000-8000-000000000001'),
  ('pos_plt', 'c0000000-0000-4000-8000-000000000002'),
  ('pos_ketua_unit', 'c0000000-0000-4000-8000-000000000003'),
  ('pos_anggota_unit', 'c0000000-0000-4000-8000-000000000004'),
  ('pos_ketua_tim', 'c0000000-0000-4000-8000-000000000005'),
  ('pos_anggota_tim', 'c0000000-0000-4000-8000-000000000006'),
  ('pos_nonaktif', 'c0000000-0000-4000-8000-000000000007'),
  ('flow', 'd0000000-0000-4000-8000-000000000001'),
  ('step_direct', 'd1000000-0000-4000-8000-000000000001'),
  ('step_team', 'd1000000-0000-4000-8000-000000000002'),
  ('step_org', 'd1000000-0000-4000-8000-000000000003'),
  ('letter_a', 'e0000000-0000-4000-8000-000000000001'),
  ('letter_plt', 'e0000000-0000-4000-8000-000000000002'),
  ('instruction', 'e1000000-0000-4000-8000-000000000001'),
  ('task_a', 'e2000000-0000-4000-8000-000000000001'),
  ('task_b', 'e2000000-0000-4000-8000-000000000002');

-- Mulai dari keadaan tanpa keanggotaan agar aturan keunikan deterministik.
-- Seluruh perubahan di dalam transaksi ini di-rollback.
delete from public.org_memberships;

-- ---------------------------------------------------------------------------
-- Seed idempoten
-- ---------------------------------------------------------------------------

do $$
declare
  v_units integer;
  v_teams integer;
  v_positions integer;
begin
  select count(*) into v_units
  from public.units
  where code in ('PIMPINAN', 'UMUM', 'MAGANG', 'TEKNIS');

  if v_units <> 4 then
    raise exception 'TEST_GAGAL: unit seed harus 4, ditemukan %.', v_units;
  end if;

  select count(*) into v_teams
  from public.teams t
  join public.units u on u.id = t.unit_id
  where u.code = 'TEKNIS'
    and t.code in (
      'PTI', 'NERWILIS-UKP', 'PSS', 'SOSIAL', 'MLM',
      'DISTRIBUSI', 'PRODUKSI', 'SENSUS', 'DISEMINASI', 'PKMR'
    );

  if v_teams <> 10 then
    raise exception 'TEST_GAGAL: tim seed harus 10, ditemukan %.', v_teams;
  end if;

  select count(*) into v_positions
  from public.positions
  where code in (
    'KEPALA', 'PLT-KEPALA', 'KETUA-UMUM', 'ANGGOTA-UMUM',
    'MAGANG', 'KETUA-TIM', 'ANGGOTA-TIM'
  )
    and is_active;

  if v_positions <> 7 then
    raise exception 'TEST_GAGAL: jabatan seed aktif harus 7, ditemukan %.', v_positions;
  end if;

  -- Jalankan ulang seed: seluruh baris harus tetap sama (idempoten).
  insert into public.units (code, name, short_name, parent_id, sort_order, is_active)
  values
    ('PIMPINAN', 'Pimpinan', 'Pimpinan', null, 10, true),
    ('UMUM', 'Subbagian Umum / Tata Usaha', 'Umum/TU', null, 20, true),
    ('MAGANG', 'Mahasiswa Magang', 'Magang', null, 30, true),
    ('TEKNIS', 'Tim Teknis', 'Teknis', null, 40, true)
  on conflict (code) do nothing;

  insert into public.teams (unit_id, code, name, short_name, sort_order, is_active)
  select u.id, seed.code, seed.name, seed.short_name, seed.sort_order, true
  from public.units u
  cross join (values
    ('PTI', 'Tim Kerja Pengolahan dan Teknologi Informasi', 'PTI', 10),
    ('NERWILIS-UKP', 'Tim Kerja Nerwilis dan Tim Kerja UKP', 'Nerwilis/UKP', 20),
    ('PSS', 'Tim Pembinaan Statistik Sektoral', 'PSS', 30),
    ('SOSIAL', 'Tim Kerja Statistik Sosial', 'Sosial', 40),
    ('MLM', 'Tim Kerja Manajemen Lapangan dan Mitra', 'MLM', 50),
    ('DISTRIBUSI', 'Tim Kerja Statistik Distribusi', 'Distribusi', 60),
    ('PRODUKSI', 'Tim Kerja Statistik Produksi', 'Produksi', 70),
    ('SENSUS', 'Tim Kerja Sensus dan Pengembangan Survei', 'Sensus', 80),
    ('DISEMINASI', 'Tim Kerja Diseminasi Statistik dan Hubungan Masyarakat', 'Diseminasi', 90),
    ('PKMR', 'Tim Kerja Penjaminan Kualitas dan Manajemen Risiko', 'PKMR', 100)
  ) as seed(code, name, short_name, sort_order)
  where u.code = 'TEKNIS'
  on conflict (code) do nothing;

  insert into public.positions (
    code, title, scope, is_leader, is_acting, default_role, sort_order, is_active
  )
  values
    ('KEPALA', 'Kepala BPS Kabupaten Bangka', 'organization', true, false, 'kepala_kantor', 10, true),
    ('PLT-KEPALA', 'Plt. Kepala BPS Kabupaten Bangka', 'organization', true, true, 'kepala_kantor', 20, true),
    ('KETUA-UMUM', 'Ketua Subbagian Umum/TU', 'unit', true, false, 'ketua_tim', 30, true),
    ('ANGGOTA-UMUM', 'Anggota Subbagian Umum/TU', 'unit', false, false, 'staf', 40, true),
    ('MAGANG', 'Mahasiswa Magang', 'unit', false, false, 'staf', 50, true),
    ('KETUA-TIM', 'Ketua Tim Kerja', 'team', true, false, 'ketua_tim', 60, true),
    ('ANGGOTA-TIM', 'Anggota Tim Kerja', 'team', false, false, 'staf', 70, true)
  on conflict (code) do nothing;

  select count(*) into v_units
  from public.units
  where code in ('PIMPINAN', 'UMUM', 'MAGANG', 'TEKNIS');

  select count(*) into v_teams
  from public.teams t
  join public.units u on u.id = t.unit_id
  where u.code = 'TEKNIS'
    and t.code in (
      'PTI', 'NERWILIS-UKP', 'PSS', 'SOSIAL', 'MLM',
      'DISTRIBUSI', 'PRODUKSI', 'SENSUS', 'DISEMINASI', 'PKMR'
    );

  select count(*) into v_positions
  from public.positions
  where code in (
    'KEPALA', 'PLT-KEPALA', 'KETUA-UMUM', 'ANGGOTA-UMUM',
    'MAGANG', 'KETUA-TIM', 'ANGGOTA-TIM'
  )
    and is_active;

  if v_units <> 4 or v_teams <> 10 or v_positions <> 7 then
    raise exception 'TEST_GAGAL: seed kedua mengubah jumlah baris (%/%/%).',
      v_units, v_teams, v_positions;
  end if;

  if exists (
    select 1
    from public.units
    where code in ('PIMPINAN', 'UMUM', 'MAGANG', 'TEKNIS')
      and parent_id is not null
  ) then
    raise exception 'TEST_GAGAL: unit seed harus berada di puncak.';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Data uji
-- ---------------------------------------------------------------------------

insert into public.units (id, code, name, short_name, parent_id, sort_order, is_active)
values
  ((select id from test_ids where key = 'unit_a'), 'UJI-A', 'Unit Uji A', 'Uji A', null, 501, true),
  ((select id from test_ids where key = 'unit_b'), 'UJI-B', 'Unit Uji B', 'Uji B', null, 502, true),
  ((select id from test_ids where key = 'unit_c'), 'UJI-C', 'Unit Uji C', 'Uji C', null, 503, true);

insert into public.teams (id, unit_id, code, name, short_name, sort_order, is_active)
values
  (
    (select id from test_ids where key = 'team_a'),
    (select id from test_ids where key = 'unit_a'),
    'UJI-TA', 'Tim Uji A', 'Uji A', 10, true
  ),
  (
    (select id from test_ids where key = 'team_b'),
    (select id from test_ids where key = 'unit_b'),
    'UJI-TB', 'Tim Uji B', 'Uji B', 10, true
  );

insert into public.positions (
  id, code, title, scope, is_leader, is_acting, default_role, sort_order, is_active
)
values
  (
    (select id from test_ids where key = 'pos_kepala'),
    'UJI-KEPALA', 'Kepala Uji', 'organization', true, false, 'kepala_kantor', 10, true
  ),
  (
    (select id from test_ids where key = 'pos_plt'),
    'UJI-PLT', 'Plt. Kepala Uji', 'organization', true, true, 'kepala_kantor', 20, true
  ),
  (
    (select id from test_ids where key = 'pos_ketua_unit'),
    'UJI-KETUA-UNIT', 'Ketua Unit Uji', 'unit', true, false, 'ketua_tim', 30, true
  ),
  (
    (select id from test_ids where key = 'pos_anggota_unit'),
    'UJI-ANGGOTA-UNIT', 'Anggota Unit Uji', 'unit', false, false, 'staf', 40, true
  ),
  (
    (select id from test_ids where key = 'pos_ketua_tim'),
    'UJI-KETUA-TIM', 'Ketua Tim Uji', 'team', true, false, 'ketua_tim', 50, true
  ),
  (
    (select id from test_ids where key = 'pos_anggota_tim'),
    'UJI-ANGGOTA-TIM', 'Anggota Tim Uji', 'team', false, false, 'staf', 60, true
  ),
  (
    (select id from test_ids where key = 'pos_nonaktif'),
    'UJI-NONAKTIF', 'Jabatan Nonaktif Uji', 'unit', false, false, 'staf', 70, false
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
    'authenticated', 'authenticated', 'admin.struktur@weact.test', '',
    now(),
    jsonb_build_object(
      'provider', 'email', 'providers', jsonb_build_array('email'),
      'weact_role', 'kepala_kantor'
    ),
    jsonb_build_object('full_name', 'Admin Struktur Uji'),
    now(), now()
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    (select id from test_ids where key = 'kepala'),
    'authenticated', 'authenticated', 'kepala.struktur@weact.test', '',
    now(),
    jsonb_build_object(
      'provider', 'email', 'providers', jsonb_build_array('email'),
      'weact_role', 'kepala_kantor'
    ),
    jsonb_build_object('full_name', 'Kepala Struktur Uji'),
    now(), now()
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    (select id from test_ids where key = 'plt'),
    'authenticated', 'authenticated', 'plt.struktur@weact.test', '',
    now(),
    jsonb_build_object(
      'provider', 'email', 'providers', jsonb_build_array('email'),
      'weact_role', 'staf'
    ),
    jsonb_build_object('full_name', 'Plt. Struktur Uji'),
    now(), now()
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    (select id from test_ids where key = 'ketua_a'),
    'authenticated', 'authenticated', 'ketua.a@weact.test', '',
    now(),
    jsonb_build_object(
      'provider', 'email', 'providers', jsonb_build_array('email'),
      'weact_role', 'staf'
    ),
    jsonb_build_object('full_name', 'Ketua Tim A Uji'),
    now(), now()
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    (select id from test_ids where key = 'ketua_b'),
    'authenticated', 'authenticated', 'ketua.b@weact.test', '',
    now(),
    jsonb_build_object(
      'provider', 'email', 'providers', jsonb_build_array('email'),
      'weact_role', 'staf'
    ),
    jsonb_build_object('full_name', 'Ketua Tim B Uji'),
    now(), now()
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    (select id from test_ids where key = 'ketua_unit'),
    'authenticated', 'authenticated', 'ketua.unit@weact.test', '',
    now(),
    jsonb_build_object(
      'provider', 'email', 'providers', jsonb_build_array('email'),
      'weact_role', 'staf'
    ),
    jsonb_build_object('full_name', 'Ketua Unit A Uji'),
    now(), now()
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    (select id from test_ids where key = 'anggota_a'),
    'authenticated', 'authenticated', 'anggota.a@weact.test', '',
    now(),
    jsonb_build_object(
      'provider', 'email', 'providers', jsonb_build_array('email'),
      'weact_role', 'staf'
    ),
    jsonb_build_object('full_name', 'Anggota Tim A Uji'),
    now(), now()
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    (select id from test_ids where key = 'anggota_b'),
    'authenticated', 'authenticated', 'anggota.b@weact.test', '',
    now(),
    jsonb_build_object(
      'provider', 'email', 'providers', jsonb_build_array('email'),
      'weact_role', 'staf'
    ),
    jsonb_build_object('full_name', 'Anggota Tim B Uji'),
    now(), now()
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    (select id from test_ids where key = 'magang'),
    'authenticated', 'authenticated', 'magang.struktur@weact.test', '',
    now(),
    jsonb_build_object(
      'provider', 'email', 'providers', jsonb_build_array('email'),
      'weact_role', 'staf'
    ),
    jsonb_build_object('full_name', 'Mahasiswa Magang Uji'),
    now(), now()
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    (select id from test_ids where key = 'ketua_a2'),
    'authenticated', 'authenticated', 'ketua.a2@weact.test', '',
    now(),
    jsonb_build_object(
      'provider', 'email', 'providers', jsonb_build_array('email'),
      'weact_role', 'staf'
    ),
    jsonb_build_object('full_name', 'Ketua Tim A Baru Uji'),
    now(), now()
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    (select id from test_ids where key = 'outsider'),
    'authenticated', 'authenticated', 'luar.struktur@weact.test', '',
    now(),
    jsonb_build_object(
      'provider', 'email', 'providers', jsonb_build_array('email'),
      'weact_role', 'staf'
    ),
    jsonb_build_object('full_name', 'Pihak Luar Uji'),
    now(), now()
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    (select id from test_ids where key = 'staf_c'),
    'authenticated', 'authenticated', 'staf.c@weact.test', '',
    now(),
    jsonb_build_object(
      'provider', 'email', 'providers', jsonb_build_array('email'),
      'weact_role', 'staf'
    ),
    jsonb_build_object('full_name', 'Staf Unit C Uji'),
    now(), now()
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    (select id from test_ids where key = 'chief_c'),
    'authenticated', 'authenticated', 'pimpinan.c@weact.test', '',
    now(),
    jsonb_build_object(
      'provider', 'email', 'providers', jsonb_build_array('email'),
      'weact_role', 'kepala_bagian'
    ),
    jsonb_build_object('full_name', 'Pimpinan Unit C Uji'),
    now(), now()
  );

do $$
declare
  v_count integer;
begin
  select count(*) into v_count
  from public.profiles
  where id in (select id from test_ids where key not like 'unit_%' and key not like 'team_%' and key not like 'pos_%' and key not like 'step_%' and key not like 'letter_%' and key not like 'task_%' and key not in ('flow', 'instruction'));

  if v_count <> 13 then
    raise exception 'TEST_GAGAL: profil uji harus 13, ditemukan %.', v_count;
  end if;
end $$;

-- Profil lama tanpa keanggotaan: unit diisi langsung (turunan lama).
update public.profiles
set unit_id = (select id from test_ids where key = 'unit_c')
where id in (
  (select id from test_ids where key = 'staf_c'),
  (select id from test_ids where key = 'chief_c')
);

create or replace function public.test_org_expect_error(
  p_sql text,
  p_expected text
)
returns void
language plpgsql
as $$
begin
  begin
    execute p_sql;
    raise exception 'TEST_GAGAL: perintah tidak ditolak: %', p_sql;
  exception
    when others then
      if sqlerrm like 'TEST_GAGAL:%' then
        raise;
      end if;

      if position(p_expected in sqlerrm) = 0 then
        raise exception 'TEST_GAGAL: galat "%" tidak memuat "%".',
          sqlerrm, p_expected;
      end if;
  end;
end;
$$;

grant execute on function public.test_org_expect_error(text, text)
  to authenticated;

-- ---------------------------------------------------------------------------
-- Validasi scope jabatan dan keanggotaan
-- ---------------------------------------------------------------------------

do $$
declare
  v_unit_a uuid := (select id from test_ids where key = 'unit_a');
  v_unit_b uuid := (select id from test_ids where key = 'unit_b');
  v_team_a uuid := (select id from test_ids where key = 'team_a');
  v_ketua_unit uuid := (select id from test_ids where key = 'pos_ketua_unit');
  v_anggota_tim uuid := (select id from test_ids where key = 'pos_anggota_tim');
  v_kepala uuid := (select id from test_ids where key = 'pos_kepala');
  v_magang_pos uuid := (
    select id from public.positions where code = 'MAGANG'
  );
  v_nonaktif uuid := (select id from test_ids where key = 'pos_nonaktif');
  v_user uuid := (select id from test_ids where key = 'anggota_b');
  v_magang uuid := (select id from test_ids where key = 'magang');
  v_unit uuid;
begin
  perform public.test_org_expect_error(
    format(
      'insert into public.org_memberships (user_id, unit_id, team_id, position_id, start_date) values (%L, %L, null, %L, current_date)',
      v_user, v_unit_a, v_kepala
    ),
    'tidak boleh terikat unit atau tim'
  );

  perform public.test_org_expect_error(
    format(
      'insert into public.org_memberships (user_id, unit_id, team_id, position_id, start_date) values (%L, null, null, %L, current_date)',
      v_user, v_ketua_unit
    ),
    'Jabatan unit wajib memiliki unit'
  );

  perform public.test_org_expect_error(
    format(
      'insert into public.org_memberships (user_id, unit_id, team_id, position_id, start_date) values (%L, %L, %L, %L, current_date)',
      v_user, v_unit_a, v_team_a, v_ketua_unit
    ),
    'Jabatan unit tidak boleh memiliki tim'
  );

  perform public.test_org_expect_error(
    format(
      'insert into public.org_memberships (user_id, unit_id, team_id, position_id, start_date) values (%L, null, null, %L, current_date)',
      v_user, v_anggota_tim
    ),
    'Jabatan tim wajib memiliki tim'
  );

  perform public.test_org_expect_error(
    format(
      'insert into public.org_memberships (user_id, unit_id, team_id, position_id, start_date) values (%L, %L, %L, %L, current_date)',
      v_user, v_unit_b, v_team_a, v_anggota_tim
    ),
    'Unit keanggotaan harus sama dengan unit tim'
  );

  perform public.test_org_expect_error(
    format(
      'insert into public.org_memberships (user_id, unit_id, team_id, position_id, start_date) values (%L, %L, null, %L, current_date)',
      v_magang, v_unit_a, v_magang_pos
    ),
    'Keanggotaan mahasiswa magang wajib memiliki tanggal selesai'
  );

  perform public.test_org_expect_error(
    format(
      'insert into public.org_memberships (user_id, unit_id, team_id, position_id, start_date) values (%L, %L, null, %L, current_date)',
      v_user, v_unit_a, v_nonaktif
    ),
    'Jabatan sudah nonaktif'
  );

  -- Jabatan tim: unit diturunkan dari tim saat kolom unit dikosongkan.
  insert into public.org_memberships (
    user_id, unit_id, team_id, position_id, start_date
  )
  values (v_user, null, v_team_a, v_anggota_tim, current_date - 2)
  returning unit_id into v_unit;

  if v_unit is distinct from v_unit_a then
    raise exception 'TEST_GAGAL: unit keanggotaan tim tidak diturunkan dari tim.';
  end if;

  delete from public.org_memberships
  where user_id = v_user and team_id = v_team_a;
end $$;

-- ---------------------------------------------------------------------------
-- Pemimpin tim: satu aktif, pergantian lewat RPC dalam satu transaksi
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
  v_admin uuid := (select id from test_ids where key = 'admin');
  v_team_a uuid := (select id from test_ids where key = 'team_a');
  v_ketua_a uuid := (select id from test_ids where key = 'ketua_a');
  v_ketua_a2 uuid := (select id from test_ids where key = 'ketua_a2');
  v_pos uuid := (select id from test_ids where key = 'pos_ketua_tim');
  v_id uuid;
  v_end date;
begin
  v_id := public.save_org_membership(
    v_ketua_a, null, v_team_a, v_pos, false,
    current_date - 10, null, 'Ketua tim uji', false
  );

  perform public.test_org_expect_error(
    format(
      'insert into public.org_memberships (user_id, unit_id, team_id, position_id, start_date) values (%L, null, %L, %L, current_date)',
      v_ketua_a2, v_team_a, v_pos
    ),
    'Tim ini sudah memiliki ketua aktif'
  );

  perform public.test_org_expect_error(
    format(
      'select public.save_org_membership(%L, null, %L, %L, false, %L::date, null, ''Ganti ketua'', false)',
      v_ketua_a2, v_team_a, v_pos, current_date
    ),
    'sudah terisi'
  );

  perform public.test_org_expect_error(
    format(
      'select public.save_org_membership(%L, null, %L, %L, false, %L::date, null, ''Ganti ketua'', true)',
      v_ketua_a2, v_team_a, v_pos, current_date - 10
    ),
    'Tanggal mulai harus setelah tanggal mulai pemimpin saat ini'
  );

  perform public.save_org_membership(
    v_ketua_a2, null, v_team_a, v_pos, true,
    current_date, null, 'Menggantikan ketua tim', true
  );

  select end_date into v_end
  from public.org_memberships
  where id = v_id;

  if v_end is distinct from current_date - 1 then
    raise exception 'TEST_GAGAL: ketua lama harus berakhir sehari sebelum ketua baru (%).', v_end;
  end if;

  if public.team_leader_id(v_team_a) <> v_ketua_a2 then
    raise exception 'TEST_GAGAL: ketua tim baru tidak aktif.';
  end if;
end $$;

reset role;

-- ---------------------------------------------------------------------------
-- Pimpinan organisasi: Kepala dan Plt. tidak boleh aktif bersamaan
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
  v_kepala uuid := (select id from test_ids where key = 'kepala');
  v_plt uuid := (select id from test_ids where key = 'plt');
  v_pos_kepala uuid := (select id from test_ids where key = 'pos_kepala');
  v_pos_plt uuid := (select id from test_ids where key = 'pos_plt');
  v_user uuid := (select id from test_ids where key = 'ketua_b');
  v_id uuid;
  v_end date;
begin
  perform public.save_org_membership(
    v_kepala, null, null, v_pos_kepala, false,
    current_date - 10, null, 'Kepala definitif uji', false
  );

  perform public.test_org_expect_error(
    format(
      'insert into public.org_memberships (user_id, unit_id, team_id, position_id, start_date, end_date) values (%L, null, null, %L, current_date, current_date + 10)',
      v_plt, v_pos_plt
    ),
    'Sudah ada pimpinan organisasi aktif'
  );

  perform public.test_org_expect_error(
    format(
      'select public.save_org_membership(%L, null, null, %L, false, %L::date, %L::date, ''Plt'', false)',
      v_plt, v_pos_plt, current_date - 5, current_date + 30
    ),
    'sudah terisi'
  );

  -- Plt. wajib memiliki tanggal selesai.
  perform public.test_org_expect_error(
    format(
      'select public.save_org_membership(%L, null, null, %L, false, %L::date, null, ''Plt tanpa akhir'', true)',
      v_user, v_pos_plt, current_date - 5
    ),
    'wajib memiliki tanggal selesai'
  );

  perform public.save_org_membership(
    v_plt, null, null, v_pos_plt, false,
    current_date - 5, current_date + 30, 'Plt. menggantikan Kepala', true
  );

  if not public.is_org_leader(v_plt) then
    raise exception 'TEST_GAGAL: Plt. seharusnya menjadi pimpinan organisasi aktif.';
  end if;

  if public.is_org_leader(v_kepala) then
    raise exception 'TEST_GAGAL: Kepala definitif seharusnya sudah berakhir.';
  end if;

  select end_date into v_end
  from public.org_memberships
  where user_id = v_kepala and position_id = v_pos_kepala;

  if v_end is distinct from current_date - 6 then
    raise exception 'TEST_GAGAL: Kepala harus berakhir sehari sebelum Plt. (%).', v_end;
  end if;
end $$;

reset role;

-- ---------------------------------------------------------------------------
-- Keanggotaan utama, keanggotaan ganda, dan sinkronisasi profil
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
  v_anggota_a uuid := (select id from test_ids where key = 'anggota_a');
  v_ketua_unit uuid := (select id from test_ids where key = 'ketua_unit');
  v_ketua_b uuid := (select id from test_ids where key = 'ketua_b');
  v_unit_a uuid := (select id from test_ids where key = 'unit_a');
  v_team_a uuid := (select id from test_ids where key = 'team_a');
  v_team_b uuid := (select id from test_ids where key = 'team_b');
  v_pos_ketua_unit uuid := (select id from test_ids where key = 'pos_ketua_unit');
  v_pos_anggota_unit uuid := (select id from test_ids where key = 'pos_anggota_unit');
  v_pos_ketua_tim uuid := (select id from test_ids where key = 'pos_ketua_tim');
  v_pos_anggota_tim uuid := (select id from test_ids where key = 'pos_anggota_tim');
begin
  perform public.save_org_membership(
    v_ketua_unit, v_unit_a, null, v_pos_ketua_unit, false,
    current_date - 20, null, 'Ketua unit uji', false
  );

  perform public.save_org_membership(
    v_ketua_b, null, v_team_b, v_pos_ketua_tim, false,
    current_date - 10, null, 'Ketua tim B uji', false
  );

  perform public.save_org_membership(
    v_anggota_a, null, v_team_a, v_pos_anggota_tim, true,
    current_date - 5, null, 'Anggota utama tim A', false
  );

  perform public.test_org_expect_error(
    format(
      'insert into public.org_memberships (user_id, unit_id, team_id, position_id, is_primary, start_date) values (%L, %L, null, %L, true, %L::date)',
      v_anggota_a, v_unit_a, v_pos_anggota_unit, current_date - 4
    ),
    'Pegawai sudah memiliki keanggotaan utama aktif'
  );

  perform public.test_org_expect_error(
    format(
      'insert into public.org_memberships (user_id, unit_id, team_id, position_id, start_date) values (%L, %L, %L, %L, current_date - 1)',
      v_anggota_a, v_unit_a, v_team_a, v_pos_anggota_tim
    ),
    'keanggotaan aktif yang sama'
  );
end $$;

reset role;

do $$
declare
  v_anggota_a uuid := (select id from test_ids where key = 'anggota_a');
  v_unit_a uuid := (select id from test_ids where key = 'unit_a');
  v_team_a uuid := (select id from test_ids where key = 'team_a');
  v_team_b uuid := (select id from test_ids where key = 'team_b');
  v_pos_anggota_tim uuid := (select id from test_ids where key = 'pos_anggota_tim');
  v_membership uuid;
begin
  select m.id into v_membership
  from public.org_memberships m
  where m.user_id = v_anggota_a
    and m.team_id = v_team_a
    and m.is_primary;

  if v_membership is null then
    raise exception 'TEST_GAGAL: keanggotaan utama anggota A tidak ditemukan.';
  end if;

  if (
    select unit_id from public.profiles where id = v_anggota_a
  ) is distinct from v_unit_a then
    raise exception 'TEST_GAGAL: profiles.unit_id tidak tersinkron dari keanggotaan utama.';
  end if;

  if (
    select position_id from public.profiles where id = v_anggota_a
  ) is distinct from v_pos_anggota_tim then
    raise exception 'TEST_GAGAL: profiles.position_id tidak tersinkron dari keanggotaan utama.';
  end if;

  -- Keanggotaan kedua pada tim lain (bukan utama).
  insert into public.org_memberships (
    user_id, unit_id, team_id, position_id, is_primary, start_date
  )
  values (v_anggota_a, null, v_team_b, v_pos_anggota_tim, false, current_date - 3);

  if not public.is_team_member(v_anggota_a, v_team_a)
    or not public.is_team_member(v_anggota_a, v_team_b) then
    raise exception 'TEST_GAGAL: anggota dua tim tidak dikenali pada kedua tim.';
  end if;

  if (select count(*) from public.active_memberships(v_anggota_a)) <> 2 then
    raise exception 'TEST_GAGAL: keanggotaan aktif anggota A harus 2.';
  end if;

  update public.org_memberships
  set is_primary = false
  where id = v_membership;

  if (
    select unit_id from public.profiles where id = v_anggota_a
  ) is not null then
    raise exception 'TEST_GAGAL: profil harus kosong saat tidak ada keanggotaan utama aktif.';
  end if;

  update public.org_memberships
  set is_primary = true
  where id = v_membership;

  if (
    select unit_id from public.profiles where id = v_anggota_a
  ) is distinct from v_unit_a then
    raise exception 'TEST_GAGAL: profil tidak kembali tersinkron setelah keanggotaan utama dipulihkan.';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Akses tugas: anggota dua tim, penolakan pihak luar, dan RLS tulis
-- ---------------------------------------------------------------------------

insert into public.tasks (id, title, unit_id, team_id, creator_id)
values
  (
    (select id from test_ids where key = 'task_a'),
    'Tugas uji tim A',
    (select id from test_ids where key = 'unit_a'),
    (select id from test_ids where key = 'team_a'),
    (select id from test_ids where key = 'admin')
  ),
  (
    (select id from test_ids where key = 'task_b'),
    'Tugas uji tim B',
    (select id from test_ids where key = 'unit_b'),
    (select id from test_ids where key = 'team_b'),
    (select id from test_ids where key = 'admin')
  );

do $$
begin
  if (
    select count(*)
    from public.tasks
    where id in (
      (select id from test_ids where key = 'task_a'),
      (select id from test_ids where key = 'task_b')
    )
  ) <> 2 then
    raise exception 'TEST_GAGAL: tugas uji tidak terbentuk.';
  end if;
end $$;

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'anggota_a'),
    'role', 'authenticated'
  )::text,
  true
);
set local role authenticated;

do $$
declare
  v_task_a uuid := (select id from test_ids where key = 'task_a');
  v_task_b uuid := (select id from test_ids where key = 'task_b');
  v_count integer;
begin
  if not public.can_view_task(v_task_a) or not public.can_view_task(v_task_b) then
    raise exception 'TEST_GAGAL: anggota dua tim harus dapat melihat tugas kedua tim.';
  end if;

  select count(*) into v_count
  from public.tasks
  where id in (v_task_a, v_task_b);

  if v_count <> 2 then
    raise exception 'TEST_GAGAL: RLS tugas seharusnya menampilkan 2 baris, ditemukan %.', v_count;
  end if;
end $$;

reset role;

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'outsider'),
    'role', 'authenticated'
  )::text,
  true
);
set local role authenticated;

do $$
declare
  v_task_a uuid := (select id from test_ids where key = 'task_a');
  v_count integer;
begin
  if public.can_view_task(v_task_a) then
    raise exception 'TEST_GAGAL: pihak luar tim tidak boleh melihat tugas tim.';
  end if;

  select count(*) into v_count
  from public.tasks
  where id = v_task_a;

  if v_count <> 0 then
    raise exception 'TEST_GAGAL: RLS tugas membocorkan baris kepada pihak luar.';
  end if;
end $$;

reset role;

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'ketua_a2'),
    'role', 'authenticated'
  )::text,
  true
);
set local role authenticated;

do $$
declare
  v_ketua_a2 uuid := (select id from test_ids where key = 'ketua_a2');
  v_anggota_a uuid := (select id from test_ids where key = 'anggota_a');
  v_anggota_b uuid := (select id from test_ids where key = 'anggota_b');
  v_unit_a uuid := (select id from test_ids where key = 'unit_a');
  v_team_a uuid := (select id from test_ids where key = 'team_a');
  v_count integer;
begin
  perform public.test_org_expect_error(
    format(
      'insert into public.tasks (title, unit_id, team_id, creator_id, assignee_id) values (''Tugas pelaksana luar tim'', %L, %L, %L, %L)',
      v_unit_a, v_team_a, v_ketua_a2, v_anggota_b
    ),
    'row-level security'
  );

  insert into public.tasks (title, unit_id, team_id, creator_id, assignee_id)
  values ('Tugas ketua tim', v_unit_a, v_team_a, v_ketua_a2, v_anggota_a);

  select count(*) into v_count
  from public.tasks
  where creator_id = v_ketua_a2;

  if v_count <> 1 then
    raise exception 'TEST_GAGAL: ketua tim gagal menugaskan anggota timnya.';
  end if;
end $$;

reset role;

-- ---------------------------------------------------------------------------
-- Disposisi: penerima harus berada dalam cakupan kepemimpinan
-- ---------------------------------------------------------------------------

insert into public.incoming_letters (
  id, letter_number, letter_date, received_date, sender,
  classification, status, destination_unit_id, first_addressee_id, registrar_id
)
values
  (
    (select id from test_ids where key = 'letter_a'),
    'UJI-001/2026', current_date - 3, current_date - 2, 'Kantor Uji',
    'biasa', 'registered',
    (select id from test_ids where key = 'unit_a'),
    (select id from test_ids where key = 'ketua_a2'),
    (select id from test_ids where key = 'admin')
  ),
  (
    (select id from test_ids where key = 'letter_plt'),
    'UJI-002/2026', current_date - 3, current_date - 2, 'Kantor Uji',
    'biasa', 'registered',
    (select id from test_ids where key = 'unit_a'),
    (select id from test_ids where key = 'plt'),
    (select id from test_ids where key = 'admin')
  );

insert into public.disposition_instructions (id, name, sort_order, is_active)
values (
  (select id from test_ids where key = 'instruction'),
  'Tindak lanjuti uji struktur', 999, true
);

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'ketua_a2'),
    'role', 'authenticated'
  )::text,
  true
);
set local role authenticated;

do $$
declare
  v_letter uuid := (select id from test_ids where key = 'letter_a');
  v_instruction uuid := (select id from test_ids where key = 'instruction');
  v_anggota_a uuid := (select id from test_ids where key = 'anggota_a');
  v_anggota_b uuid := (select id from test_ids where key = 'anggota_b');
  v_id uuid;
begin
  perform public.test_org_expect_error(
    format(
      'select public.create_disposition(%L, null, ''Teruskan ke luar tim'', %L::date, array[%L::uuid], array[%L::uuid])',
      v_letter, current_date + 1, v_instruction, v_anggota_b
    ),
    'di luar cakupan kepemimpinan'
  );

  v_id := public.create_disposition(
    v_letter, null, 'Teruskan ke anggota tim', current_date + 1,
    array[v_instruction], array[v_anggota_a]
  );

  if v_id is null then
    raise exception 'TEST_GAGAL: ketua tim gagal mendisposisikan ke anggota timnya.';
  end if;
end $$;

reset role;

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'outsider'),
    'role', 'authenticated'
  )::text,
  true
);
set local role authenticated;

do $$
declare
  v_letter uuid := (select id from test_ids where key = 'letter_a');
  v_instruction uuid := (select id from test_ids where key = 'instruction');
  v_anggota_b uuid := (select id from test_ids where key = 'anggota_b');
begin
  perform public.test_org_expect_error(
    format(
      'select public.create_disposition(%L, null, ''Bukan pemimpin'', %L::date, array[%L::uuid], array[%L::uuid])',
      v_letter, current_date + 1, v_instruction, v_anggota_b
    ),
    'tidak memiliki cakupan kepemimpinan'
  );
end $$;

reset role;

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'plt'),
    'role', 'authenticated'
  )::text,
  true
);
set local role authenticated;

do $$
declare
  v_letter uuid := (select id from test_ids where key = 'letter_plt');
  v_instruction uuid := (select id from test_ids where key = 'instruction');
  v_anggota_b uuid := (select id from test_ids where key = 'anggota_b');
  v_id uuid;
begin
  v_id := public.create_disposition(
    v_letter, null, 'Pimpinan organisasi mendisposisikan', current_date + 1,
    array[v_instruction], array[v_anggota_b]
  );

  if v_id is null then
    raise exception 'TEST_GAGAL: pimpinan organisasi gagal mendisposisikan lintas tim.';
  end if;
end $$;

reset role;

-- ---------------------------------------------------------------------------
-- Persetujuan: ketua tim, pimpinan organisasi, dan fallback atasan
-- ---------------------------------------------------------------------------

insert into public.approval_flows (id, name, subject_type, is_active, created_by)
values (
  (select id from test_ids where key = 'flow'),
  'Alur Uji Struktur Organisasi', 'general', true,
  (select id from test_ids where key = 'admin')
);

insert into public.approval_flow_steps (
  id, flow_id, step_order, name, approver_type
)
values
  (
    (select id from test_ids where key = 'step_direct'),
    (select id from test_ids where key = 'flow'),
    1, 'Atasan Langsung', 'direct_manager'
  ),
  (
    (select id from test_ids where key = 'step_team'),
    (select id from test_ids where key = 'flow'),
    2, 'Ketua Tim', 'team_leader'
  ),
  (
    (select id from test_ids where key = 'step_org'),
    (select id from test_ids where key = 'flow'),
    3, 'Pimpinan Organisasi', 'org_leader'
  );

do $$
declare
  v_step_direct uuid := (select id from test_ids where key = 'step_direct');
  v_step_team uuid := (select id from test_ids where key = 'step_team');
  v_step_org uuid := (select id from test_ids where key = 'step_org');
  v_ketua_a2 uuid := (select id from test_ids where key = 'ketua_a2');
  v_ketua_b uuid := (select id from test_ids where key = 'ketua_b');
  v_ketua_unit uuid := (select id from test_ids where key = 'ketua_unit');
  v_anggota_a uuid := (select id from test_ids where key = 'anggota_a');
  v_plt uuid := (select id from test_ids where key = 'plt');
  v_task_b uuid := (select id from test_ids where key = 'task_b');
  v_approver uuid;
begin
  select approver_id into v_approver
  from public.resolve_approval_step(v_step_direct, v_anggota_a)
  limit 1;

  if v_approver is distinct from v_ketua_a2 then
    raise exception 'TEST_GAGAL: atasan langsung anggota tim harus ketua timnya.';
  end if;

  select approver_id into v_approver
  from public.resolve_approval_step(v_step_team, v_anggota_a)
  limit 1;

  if v_approver is distinct from v_ketua_a2 then
    raise exception 'TEST_GAGAL: penyetuju ketua tim tidak sesuai.';
  end if;

  select approver_id into v_approver
  from public.resolve_approval_step(v_step_team, v_anggota_a, 'task', v_task_b)
  limit 1;

  if v_approver is distinct from v_ketua_b then
    raise exception 'TEST_GAGAL: penyetuju team_leader harus ketua tim objek tugas.';
  end if;

  select approver_id into v_approver
  from public.resolve_approval_step(v_step_org, v_anggota_a)
  limit 1;

  if v_approver is distinct from v_plt then
    raise exception 'TEST_GAGAL: penyetuju org_leader harus Plt. aktif.';
  end if;

  if public.approval_direct_manager(v_ketua_a2) <> v_ketua_unit then
    raise exception 'TEST_GAGAL: atasan ketua tim harus ketua unit.';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Plt. berakhir lewat end_date dan fallback approver tanpa keanggotaan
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
  v_plt uuid := (select id from test_ids where key = 'plt');
  v_pos_plt uuid := (select id from test_ids where key = 'pos_plt');
  v_membership uuid;
  v_ketua_a uuid := (select id from test_ids where key = 'ketua_a');
begin
  select id into v_membership
  from public.org_memberships
  where user_id = v_plt
    and position_id = v_pos_plt
    and (end_date is null or end_date >= current_date);

  if v_membership is null then
    raise exception 'TEST_GAGAL: keanggotaan Plt. aktif tidak ditemukan.';
  end if;

  perform public.end_org_membership(v_membership, current_date - 1);

  if public.is_org_leader(v_plt) then
    raise exception 'TEST_GAGAL: Plt. seharusnya tidak aktif setelah end_date.';
  end if;

  perform public.test_org_expect_error(
    format(
      'select public.end_org_membership(%L, %L::date)',
      v_membership, current_date - 1
    ),
    'sudah berakhir'
  );

  select id into v_membership
  from public.org_memberships
  where user_id = v_ketua_a
    and end_date is not null
  limit 1;

  perform public.test_org_expect_error(
    format(
      'select public.end_org_membership(%L, %L::date)',
      v_membership, current_date
    ),
    'sudah berakhir'
  );
end $$;

reset role;

do $$
declare
  v_step_org uuid := (select id from test_ids where key = 'step_org');
  v_ketua_unit uuid := (select id from test_ids where key = 'ketua_unit');
  v_staf_c uuid := (select id from test_ids where key = 'staf_c');
  v_chief_c uuid := (select id from test_ids where key = 'chief_c');
  v_approver uuid;
  v_count integer;
begin
  select count(*) into v_count
  from public.resolve_approval_step(v_step_org, v_staf_c);

  if v_count <> 0 then
    raise exception 'TEST_GAGAL: org_leader tanpa pimpinan aktif harus kosong.';
  end if;

  v_approver := public.approval_direct_manager(v_ketua_unit);

  if v_approver is not null then
    raise exception 'TEST_GAGAL: atasan ketua unit tanpa pimpinan organisasi seharusnya kosong.';
  end if;

  -- Fallback lama: peringkat peran pada unit yang sama.
  v_approver := public.approval_direct_manager(v_staf_c);

  if v_approver is distinct from v_chief_c then
    raise exception 'TEST_GAGAL: fallback atasan tanpa keanggotaan tidak memakai peringkat peran.';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Larangan tulis klien
-- ---------------------------------------------------------------------------

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'outsider'),
    'role', 'authenticated'
  )::text,
  true
);
set local role authenticated;

do $$
declare
  v_unit_a uuid := (select id from test_ids where key = 'unit_a');
  v_user uuid := (select id from test_ids where key = 'outsider');
begin
  perform public.test_org_expect_error(
    format(
      'insert into public.teams (unit_id, code, name) values (%L, ''UJI-ILEGAL'', ''Tim Ilegal'')',
      v_unit_a
    ),
    'row-level security'
  );

  perform public.test_org_expect_error(
    format(
      'insert into public.org_memberships (user_id, unit_id, position_id, start_date) values (%L, %L, %L, current_date)',
      v_user, v_unit_a, (select id from test_ids where key = 'pos_anggota_unit')
    ),
    'row-level security'
  );

  perform public.test_org_expect_error(
    'update public.profiles set unit_id = null where id = auth.uid()',
    'permission denied'
  );
end $$;

reset role;

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'ketua_a2'),
    'role', 'authenticated'
  )::text,
  true
);
set local role authenticated;

do $$
begin
  perform public.test_org_expect_error(
    format(
      'insert into public.teams (unit_id, code, name) values (%L, ''UJI-ILEGAL2'', ''Tim Ilegal 2'')',
      (select id from test_ids where key = 'unit_a')
    ),
    'row-level security'
  );
end $$;

reset role;

-- Trigger audit untuk tabel baru harus terpasang.
do $$
declare
  v_missing integer;
begin
  select count(*) into v_missing
  from (
    values ('teams'), ('positions'), ('org_memberships')
  ) as required(table_name)
  where not exists (
    select 1
    from pg_trigger tg
    join pg_class c on c.oid = tg.tgrelid
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relname = required.table_name
      and tg.tgname = 'audit_row_change'
      and not tg.tgisinternal
  );

  if v_missing <> 0 then
    raise exception 'TEST_GAGAL: % tabel baru belum memiliki trigger audit.', v_missing;
  end if;
end $$;

rollback;
