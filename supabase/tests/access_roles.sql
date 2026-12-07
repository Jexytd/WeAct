-- Uji peran akses: seed sistem, sinkronisasi label/level, proteksi peran
-- sistem, batas RLS (hanya Kepala Kantor), dan pengamanan Kepala Kantor
-- terakhir saat level sebuah peran diubah.
-- Dijalankan pada database development di dalam transaksi yang selalu
-- di-rollback, sehingga tidak meninggalkan data uji.
--
--   supabase db query --remote=jcwzzbhnnogniygqcapn --yes \
--     --file supabase/tests/access_roles.sql

begin;

create temp table test_ids (
  key text primary key,
  id uuid not null
) on commit drop;

grant select on test_ids to authenticated;

insert into test_ids (key, id) values
  ('admin', '11111111-1111-4111-8111-111111111111'),
  ('wakil', '22222222-2222-4222-8222-222222222222'),
  ('staff', '33333333-3333-4333-8333-333333333333'),
  ('custom_staff', 'c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c001'),
  ('custom_admin', 'c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c002'),
  ('fake_system', 'c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c003');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
  created_at, updated_at
)
values
  (
    '00000000-0000-0000-0000-000000000000',
    (select id from test_ids where key = 'admin'),
    'authenticated', 'authenticated', 'admin.peran@weact.test', '',
    now(),
    '{"provider":"email","providers":["email"]}'::jsonb
      || jsonb_build_object('weact_role', 'kepala_kantor'),
    jsonb_build_object(
      'full_name', 'Admin Peran Uji'
    ),
    now(), now()
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    (select id from test_ids where key = 'wakil'),
    'authenticated', 'authenticated', 'wakil.peran@weact.test', '',
    now(),
    '{"provider":"email","providers":["email"]}'::jsonb
      || jsonb_build_object('weact_role', 'wakil_kepala'),
    jsonb_build_object(
      'full_name', 'Wakil Peran Uji'
    ),
    now(), now()
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    (select id from test_ids where key = 'staff'),
    'authenticated', 'authenticated', 'staf.peran@weact.test', '',
    now(),
    '{"provider":"email","providers":["email"]}'::jsonb
      || jsonb_build_object('weact_role', 'staf'),
    jsonb_build_object(
      'full_name', 'Staf Peran Uji'
    ),
    now(), now()
  );

-- ---------------------------------------------------------------------------
-- Seed sistem dan pemetaan awal profil
-- ---------------------------------------------------------------------------

do $$
declare
  v_system integer;
  v_missing integer;
  v_mismatch integer;
begin
  select count(*) into v_system from public.roles where is_system;
  if v_system <> 6 then
    raise exception 'TEST_GAGAL: peran sistem harus berjumlah 6, ditemukan %.', v_system;
  end if;

  if exists (
    select 1
    from public.roles r
    group by r.base_role
    having count(*) filter (where r.is_system) <> 1
  ) then
    raise exception 'TEST_GAGAL: setiap level akses harus memiliki tepat satu peran sistem.';
  end if;

  select count(*) into v_missing
  from public.profiles
  where role_id is null;

  if v_missing > 0 then
    raise exception 'TEST_GAGAL: % profil tidak memiliki role_id.', v_missing;
  end if;

  select count(*) into v_mismatch
  from public.profiles p
  join public.roles r on r.id = p.role_id
  where r.base_role <> p.role;

  if v_mismatch > 0 then
    raise exception 'TEST_GAGAL: % profil memiliki level akses yang tidak cocok dengan perannya.', v_mismatch;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Kepala Kantor dapat menambah peran, tetapi tidak dapat menambah peran sistem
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

insert into public.roles (id, name, description, base_role, sort_order)
values (
  (select id from test_ids where key = 'custom_staff'),
  'Bendahara Uji',
  'Mengelola keuangan uji.',
  'staf',
  90
);

insert into public.roles (id, name, description, base_role, sort_order)
values (
  (select id from test_ids where key = 'custom_admin'),
  'Admin Cadangan Uji',
  'Peran admin untuk uji pemeliharaan admin terakhir.',
  'kepala_kantor',
  91
);

do $$
declare
  v_blocked boolean := false;
begin
  begin
    insert into public.roles (id, name, base_role, is_system)
    values (
      (select id from test_ids where key = 'fake_system'),
      'Sistem Palsu Uji',
      'staf',
      true
    );
  exception
    when insufficient_privilege then
      v_blocked := true;
  end;

  if not v_blocked then
    raise exception 'TEST_GAGAL: klien dapat menambah peran sistem.';
  end if;
end $$;

reset role;

-- ---------------------------------------------------------------------------
-- Wakil Kepala tidak dapat menulis katalog peran
-- ---------------------------------------------------------------------------

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'wakil'),
    'role', 'authenticated'
  )::text,
  true
);
set local role authenticated;

do $$
declare
  v_blocked boolean := false;
begin
  begin
    insert into public.roles (name, base_role)
    values ('Peran Wakil Uji', 'staf');
  exception
    when insufficient_privilege then
      v_blocked := true;
  end;

  if not v_blocked then
    raise exception 'TEST_GAGAL: Wakil Kepala dapat menambah peran.';
  end if;
end $$;

update public.roles
set description = 'Diubah oleh Wakil.'
where id = (select id from test_ids where key = 'custom_staff');

delete from public.roles
where id = (select id from test_ids where key = 'custom_staff');

reset role;

do $$
begin
  if not exists (
    select 1
    from public.roles
    where id = (select id from test_ids where key = 'custom_staff')
      and description = 'Mengelola keuangan uji.'
  ) then
    raise exception 'TEST_GAGAL: Wakil Kepala dapat mengubah atau menghapus peran.';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Peran buatan tersambung ke profil dan level aksesnya mengikuti base_role
-- ---------------------------------------------------------------------------

-- Penulisan profil oleh administrator kini dilakukan server action dengan
-- service role setelah guard, sehingga penyiapan data uji berjalan sebagai
-- pemilik sesi (bukan `authenticated` yang hanya memiliki SELECT).
reset role;

update public.profiles
set role_id = (select id from test_ids where key = 'custom_staff')
where id = (select id from test_ids where key = 'staff');

reset role;

do $$
begin
  if not exists (
    select 1
    from public.profiles
    where id = (select id from test_ids where key = 'staff')
      and role = 'staf'
      and role_id = (select id from test_ids where key = 'custom_staff')
  ) then
    raise exception 'TEST_GAGAL: peran buatan tidak tersimpan pada profil.';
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

update public.roles
set base_role = 'kepala_bagian'
where id = (select id from test_ids where key = 'custom_staff');

reset role;

do $$
begin
  if not exists (
    select 1
    from public.profiles
    where id = (select id from test_ids where key = 'staff')
      and role = 'kepala_bagian'
      and role_id = (select id from test_ids where key = 'custom_staff')
  ) then
    raise exception 'TEST_GAGAL: perubahan base_role tidak diikuti profil pemegangnya.';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Pengguna biasa tidak dapat mengubah peran sendiri
-- ---------------------------------------------------------------------------

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'staff'),
    'role', 'authenticated'
  )::text,
  true
);
set local role authenticated;

do $$
declare
  v_blocked boolean := false;
begin
  begin
    update public.profiles
    set role_id = (
      select id
      from public.roles
      where is_system
        and base_role = 'kepala_kantor'
    )
    where id = (select id from test_ids where key = 'staff');
  exception
    when insufficient_privilege then
      -- Hotfix mencabut UPDATE profiles dari authenticated; penulisan hanya
      -- lewat service role di server action setelah guard.
      v_blocked := true;
  end;

  if not v_blocked then
    raise exception 'TEST_GAGAL: pengguna biasa dapat mengubah peran sendiri.';
  end if;
end $$;

reset role;

do $$
begin
  if not exists (
    select 1
    from public.profiles
    where id = (select id from test_ids where key = 'staff')
      and role = 'kepala_bagian'
      and role_id = (select id from test_ids where key = 'custom_staff')
  ) then
    raise exception 'TEST_GAGAL: percobaan perubahan peran sendiri mengubah data.';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Peran sistem tidak dapat diubah namanya atau dihapus
-- ---------------------------------------------------------------------------

do $$
declare
  v_blocked boolean := false;
begin
  begin
    update public.roles
    set name = 'Staf Diubah'
    where is_system
      and base_role = 'staf';
  exception
    when others then
      if sqlerrm not like '%Nama dan level akses peran sistem%' then
        raise exception 'TEST_GAGAL: pesan proteksi peran sistem tidak sesuai: %', sqlerrm;
      end if;
      v_blocked := true;
  end;

  if not v_blocked then
    raise exception 'TEST_GAGAL: nama peran sistem dapat diubah.';
  end if;
end $$;

do $$
declare
  v_blocked boolean := false;
begin
  begin
    delete from public.roles
    where is_system
      and base_role = 'staf';
  exception
    when others then
      if sqlerrm not like '%Peran sistem tidak dapat dihapus%' then
        raise exception 'TEST_GAGAL: pesan hapus peran sistem tidak sesuai: %', sqlerrm;
      end if;
      v_blocked := true;
  end;

  if not v_blocked then
    raise exception 'TEST_GAGAL: peran sistem dapat dihapus.';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Peran yang masih dipakai tidak dapat dihapus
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
  v_blocked boolean := false;
begin
  begin
    delete from public.roles
    where id = (select id from test_ids where key = 'custom_staff');
  exception
    when foreign_key_violation then
      v_blocked := true;
  end;

  if not v_blocked then
    raise exception 'TEST_GAGAL: peran yang masih dipakai dapat dihapus.';
  end if;
end $$;

-- Penyiapan data uji: lepaskan peran buatan dari profil staf sebagai pemilik
-- sesi, karena authenticated tidak lagi memiliki UPDATE pada profiles.
reset role;

update public.profiles
set role_id = (
  select id
  from public.roles
  where is_system
    and base_role = 'staf'
)
where id = (select id from test_ids where key = 'staff');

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

delete from public.roles
where id = (select id from test_ids where key = 'custom_staff');

reset role;

do $$
begin
  if exists (
    select 1
    from public.roles
    where id = (select id from test_ids where key = 'custom_staff')
  ) then
    raise exception 'TEST_GAGAL: peran yang tidak dipakai gagal dihapus.';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Mengubah base_role peran yang dipegang satu-satunya Kepala Kantor aktif
-- harus ditolak oleh trigger protect_last_admin.
-- ---------------------------------------------------------------------------

-- Penyiapan data uji: ubah role_id Wakil sebagai pemilik sesi. Perubahan ini
-- dijalankan server action dengan service role setelah guard.
reset role;

update public.profiles
set role_id = (select id from test_ids where key = 'custom_admin')
where id = (select id from test_ids where key = 'wakil');

reset role;

-- Wakil kini berlevel Kepala Kantor. Nonaktifkan seluruh Kepala Kantor aktif
-- lain agar Wakil menjadi satu-satunya pemegang level tersebut.
do $$
declare
  r record;
begin
  for r in
    select p.id
    from public.profiles p
    where p.role = 'kepala_kantor'
      and p.is_active
      and p.id <> (select id from test_ids where key = 'wakil')
  loop
    update public.profiles
    set is_active = false
    where id = r.id;
  end loop;
end $$;

do $$
begin
  if exists (
    select 1
    from public.profiles
    where role = 'kepala_kantor'
      and is_active
      and id <> (select id from test_ids where key = 'wakil')
  ) then
    raise exception 'TEST_GAGAL: masih ada Kepala Kantor aktif lain saat uji.';
  end if;
end $$;

do $$
declare
  v_blocked boolean := false;
begin
  begin
    update public.roles
    set base_role = 'staf'
    where id = (select id from test_ids where key = 'custom_admin');
  exception
    when others then
      if sqlerrm not like '%Minimal satu Kepala Kantor aktif harus tetap ada%' then
        raise exception 'TEST_GAGAL: pesan proteksi admin terakhir tidak sesuai: %', sqlerrm;
      end if;
      v_blocked := true;
  end;

  if not v_blocked then
    raise exception 'TEST_GAGAL: level peran satu-satunya Kepala Kantor aktif dapat diturunkan.';
  end if;
end $$;

do $$
begin
  if not exists (
    select 1
    from public.roles
    where id = (select id from test_ids where key = 'custom_admin')
      and base_role = 'kepala_kantor'
  ) then
    raise exception 'TEST_GAGAL: base_role berubah meski ditolak.';
  end if;

  if not exists (
    select 1
    from public.profiles
    where id = (select id from test_ids where key = 'wakil')
      and role = 'kepala_kantor'
      and role_id = (select id from test_ids where key = 'custom_admin')
  ) then
    raise exception 'TEST_GAGAL: profil Kepala Kantor terakhir ikut berubah.';
  end if;
end $$;

select 'access_roles: lulus' as result;

rollback;
