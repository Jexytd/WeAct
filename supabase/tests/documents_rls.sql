-- Uji akses dokumen: metadata, versi, folder, tempat sampah, tautan tugas,
-- notifikasi, dan objek penyimpanan langsung.
-- Dijalankan pada database development di dalam transaksi yang selalu
-- di-rollback, sehingga tidak meninggalkan data uji.
--
--   supabase db query --remote=jcwzzbhnnogniygqcapn --yes \
--     --file supabase/tests/documents_rls.sql

begin;

create temp table test_ids (
  key text primary key,
  id uuid not null
) on commit drop;

grant select on test_ids to authenticated;

insert into test_ids (key, id) values
  ('unit_a', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1'),
  ('unit_a_sub', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2'),
  ('unit_b', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1'),
  ('position_a', 'cccccccc-cccc-4ccc-8ccc-ccccccccccc1'),
  ('admin', '11111111-1111-4111-8111-111111111111'),
  ('leader', '22222222-2222-4222-8222-222222222221'),
  ('staff_a', '33333333-3333-4333-8333-333333333331'),
  ('peer_a', '33333333-3333-4333-8333-333333333332'),
  ('staff_sub', '44444444-4444-4444-8444-444444444441'),
  ('staff_b', '55555555-5555-4555-8555-555555555551'),
  ('pic', '66666666-6666-4666-8666-666666666661'),
  ('folder_a', 'dddddddd-dddd-4ddd-8ddd-ddddddddddd1'),
  ('folder_a_empty', 'dddddddd-dddd-4ddd-8ddd-ddddddddddd2'),
  ('folder_a_child', 'dddddddd-dddd-4ddd-8ddd-ddddddddddd3'),
  ('folder_sub', 'dddddddd-dddd-4ddd-8ddd-ddddddddddd4'),
  ('folder_b', 'dddddddd-dddd-4ddd-8ddd-ddddddddddd5'),
  ('doc_a', 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1'),
  ('doc_b', 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee2'),
  ('doc_sub', 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee3'),
  ('task', 'ffffffff-ffff-4fff-8fff-fffffffffff1');

-- ---------------------------------------------------------------------------
-- Persiapan
-- ---------------------------------------------------------------------------

insert into public.units (id, code, name, short_name, parent_id)
values
  (
    (select id from test_ids where key = 'unit_a'),
    'TEST-DOKUMEN-UNIT-A',
    'Unit Dokumen A',
    'Dok A',
    null
  ),
  (
    (select id from test_ids where key = 'unit_a_sub'),
    'TEST-DOKUMEN-UNIT-A-SUB',
    'Subbagian Dokumen A',
    'Sub A',
    (select id from test_ids where key = 'unit_a')
  ),
  (
    (select id from test_ids where key = 'unit_b'),
    'TEST-DOKUMEN-UNIT-B',
    'Unit Dokumen B',
    'Dok B',
    null
  );

insert into public.positions (id, code, title, unit_id)
values (
  (select id from test_ids where key = 'position_a'),
  'TEST-DOKUMEN-POSITION-A',
  'Staf Dokumen',
  (select id from test_ids where key = 'unit_a')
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
    'authenticated', 'authenticated', 'admin.dokumen@weact.test', '',
    now(),
    jsonb_build_object(
      'provider', 'email',
      'providers', jsonb_build_array('email'),
      'weact_role', 'kepala_kantor',
      'weact_unit_id', (select id from test_ids where key = 'unit_a')
    ),
    jsonb_build_object('full_name', 'Admin Dokumen'),
    now(), now()
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    (select id from test_ids where key = 'leader'),
    'authenticated', 'authenticated', 'pimpinan.dokumen@weact.test', '',
    now(),
    jsonb_build_object(
      'provider', 'email',
      'providers', jsonb_build_array('email'),
      'weact_role', 'kepala_bagian',
      'weact_unit_id', (select id from test_ids where key = 'unit_a')
    ),
    jsonb_build_object('full_name', 'Pimpinan A'),
    now(), now()
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    (select id from test_ids where key = 'staff_a'),
    'authenticated', 'authenticated', 'staf.a.dokumen@weact.test', '',
    now(),
    jsonb_build_object(
      'provider', 'email',
      'providers', jsonb_build_array('email'),
      'weact_role', 'staf',
      'weact_unit_id', (select id from test_ids where key = 'unit_a'),
      'weact_position_id', (select id from test_ids where key = 'position_a')
    ),
    jsonb_build_object('full_name', 'Staf A'),
    now(), now()
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    (select id from test_ids where key = 'peer_a'),
    'authenticated', 'authenticated', 'rekan.a.dokumen@weact.test', '',
    now(),
    jsonb_build_object(
      'provider', 'email',
      'providers', jsonb_build_array('email'),
      'weact_role', 'staf',
      'weact_unit_id', (select id from test_ids where key = 'unit_a')
    ),
    jsonb_build_object('full_name', 'Rekan A'),
    now(), now()
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    (select id from test_ids where key = 'staff_sub'),
    'authenticated', 'authenticated', 'staf.sub.dokumen@weact.test', '',
    now(),
    jsonb_build_object(
      'provider', 'email',
      'providers', jsonb_build_array('email'),
      'weact_role', 'staf',
      'weact_unit_id', (select id from test_ids where key = 'unit_a_sub')
    ),
    jsonb_build_object('full_name', 'Staf Sub'),
    now(), now()
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    (select id from test_ids where key = 'staff_b'),
    'authenticated', 'authenticated', 'staf.b.dokumen@weact.test', '',
    now(),
    jsonb_build_object(
      'provider', 'email',
      'providers', jsonb_build_array('email'),
      'weact_role', 'staf',
      'weact_unit_id', (select id from test_ids where key = 'unit_b')
    ),
    jsonb_build_object('full_name', 'Staf B'),
    now(), now()
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    (select id from test_ids where key = 'pic'),
    'authenticated', 'authenticated', 'pelaksana.dokumen@weact.test', '',
    now(),
    jsonb_build_object(
      'provider', 'email',
      'providers', jsonb_build_array('email'),
      'weact_role', 'staf',
      'weact_unit_id', (select id from test_ids where key = 'unit_a')
    ),
    jsonb_build_object('full_name', 'Pelaksana Tugas'),
    now(), now()
  );

-- Tujuh profil uji mendapat delapan belas preferensi bawaan (15 lama + 3 Drive).
do $$
begin
  if (
    select count(*) from public.notification_preferences
    where user_id in (
      select id from test_ids
      where key in ('admin', 'leader', 'staff_a', 'peer_a', 'staff_sub', 'staff_b', 'pic')
    )
  ) <> 126 then
    raise exception 'Preferensi bawaan dokumen tidak lengkap untuk profil uji.';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Folder: pimpinan membuat folder untuk unit sendiri dan turunannya
-- ---------------------------------------------------------------------------

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'leader'),
    'role', 'authenticated'
  )::text,
  true
);
set local role authenticated;

insert into public.doc_folders (id, unit_id, parent_id, name, created_by)
values
  (
    (select id from test_ids where key = 'folder_a'),
    (select id from test_ids where key = 'unit_a'),
    null,
    'Keuangan',
    (select id from test_ids where key = 'leader')
  ),
  (
    (select id from test_ids where key = 'folder_a_empty'),
    (select id from test_ids where key = 'unit_a'),
    null,
    'Arsip Kosong',
    (select id from test_ids where key = 'leader')
  ),
  (
    (select id from test_ids where key = 'folder_a_child'),
    (select id from test_ids where key = 'unit_a'),
    (select id from test_ids where key = 'folder_a'),
    'Anggaran',
    (select id from test_ids where key = 'leader')
  ),
  (
    (select id from test_ids where key = 'folder_sub'),
    (select id from test_ids where key = 'unit_a_sub'),
    null,
    'Berkas Sub',
    (select id from test_ids where key = 'leader')
  );

reset role;

-- Staf tidak boleh membuat folder.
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
    insert into public.doc_folders (unit_id, name, created_by)
    values (
      (select id from test_ids where key = 'unit_a'),
      'Folder Staf',
      (select id from test_ids where key = 'staff_a')
    );
    raise exception 'TEST_GAGAL: staf dapat membuat folder.';
  exception
    when insufficient_privilege then null;
  end;
end $$;

reset role;

-- Pimpinan unit A tidak boleh membuat folder di unit B.
select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'leader'),
    'role', 'authenticated'
  )::text,
  true
);
set local role authenticated;

do $$
begin
  begin
    insert into public.doc_folders (unit_id, name, created_by)
    values (
      (select id from test_ids where key = 'unit_b'),
      'Folder Lintas Unit',
      (select id from test_ids where key = 'leader')
    );
    raise exception 'TEST_GAGAL: pimpinan unit A membuat folder di unit B.';
  exception
    when insufficient_privilege then null;
  end;
end $$;

-- Nama folder harus unik pada induk yang sama (tanpa membedakan huruf besar).
do $$
begin
  begin
    insert into public.doc_folders (unit_id, name, created_by)
    values (
      (select id from test_ids where key = 'unit_a'),
      'keuangan',
      (select id from test_ids where key = 'leader')
    );
    raise exception 'TEST_GAGAL: nama folder ganda diterima.';
  exception
    when unique_violation then null;
  end;
end $$;

reset role;

-- Admin membuat folder unit B.
select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'admin'),
    'role', 'authenticated'
  )::text,
  true
);
set local role authenticated;

insert into public.doc_folders (id, unit_id, name, created_by)
values (
  (select id from test_ids where key = 'folder_b'),
  (select id from test_ids where key = 'unit_b'),
  'Dokumen B',
  (select id from test_ids where key = 'admin')
);

reset role;

-- ---------------------------------------------------------------------------
-- Dokumen: unggah hanya anggota unit, baca termasuk unit induk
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

insert into public.documents (id, folder_id, title, description, created_by)
values (
  (select id from test_ids where key = 'doc_a'),
  (select id from test_ids where key = 'folder_a'),
  'Dokumen A',
  'Berkas uji unit A.',
  (select id from test_ids where key = 'staff_a')
);

do $$
begin
  begin
    insert into public.documents (folder_id, title, created_by)
    values (
      (select id from test_ids where key = 'folder_b'),
      'Dokumen Lintas Unit',
      (select id from test_ids where key = 'staff_a')
    );
    raise exception 'TEST_GAGAL: staf unit A mengunggah ke folder unit B.';
  exception
    when insufficient_privilege then null;
  end;
end $$;

reset role;

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'staff_sub'),
    'role', 'authenticated'
  )::text,
  true
);
set local role authenticated;

insert into public.documents (id, folder_id, title, created_by)
values (
  (select id from test_ids where key = 'doc_sub'),
  (select id from test_ids where key = 'folder_sub'),
  'Dokumen Sub',
  (select id from test_ids where key = 'staff_sub')
);

do $$
begin
  begin
    insert into public.documents (folder_id, title, created_by)
    values (
      (select id from test_ids where key = 'folder_a'),
      'Dokumen Naik ke Induk',
      (select id from test_ids where key = 'staff_sub')
    );
    raise exception 'TEST_GAGAL: staf subbagian mengunggah ke unit induk.';
  exception
    when insufficient_privilege then null;
  end;
end $$;

-- Staf subbagian tidak boleh melihat dokumen unit induk.
do $$
begin
  if exists (
    select 1 from public.documents
    where id = (select id from test_ids where key = 'doc_a')
  ) then
    raise exception 'TEST_GAGAL: staf subbagian melihat dokumen unit induk.';
  end if;
end $$;

reset role;

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'staff_b'),
    'role', 'authenticated'
  )::text,
  true
);
set local role authenticated;

insert into public.documents (id, folder_id, title, created_by)
values (
  (select id from test_ids where key = 'doc_b'),
  (select id from test_ids where key = 'folder_b'),
  'Dokumen B',
  (select id from test_ids where key = 'staff_b')
);

-- Staf unit B tidak boleh melihat dokumen, folder, atau versi unit A.
do $$
begin
  if exists (
    select 1 from public.documents
    where id = (select id from test_ids where key = 'doc_a')
  ) then
    raise exception 'TEST_GAGAL: staf unit B melihat dokumen unit A.';
  end if;

  if exists (
    select 1 from public.doc_folders
    where id = (select id from test_ids where key = 'folder_a')
  ) then
    raise exception 'TEST_GAGAL: staf unit B melihat folder unit A.';
  end if;
end $$;

reset role;

-- Staf unit A melihat dokumen unit sendiri dan dokumen turunannya.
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
  if not exists (
    select 1 from public.documents
    where id = (select id from test_ids where key = 'doc_a')
  ) then
    raise exception 'TEST_GAGAL: staf unit A tidak melihat dokumen unitnya.';
  end if;

  if not exists (
    select 1 from public.documents
    where id = (select id from test_ids where key = 'doc_sub')
  ) then
    raise exception 'TEST_GAGAL: staf unit A tidak melihat dokumen unit turunan.';
  end if;

  if exists (
    select 1 from public.documents
    where id = (select id from test_ids where key = 'doc_b')
  ) then
    raise exception 'TEST_GAGAL: staf unit A melihat dokumen unit B.';
  end if;
end $$;

reset role;

-- Admin melihat seluruh unit.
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
begin
  if (
    select count(*) from public.documents
    where id in (
      select id from test_ids where key in ('doc_a', 'doc_b', 'doc_sub')
    )
  ) <> 3 then
    raise exception 'TEST_GAGAL: admin tidak melihat seluruh dokumen.';
  end if;
end $$;

reset role;

-- ---------------------------------------------------------------------------
-- Versi: nomor otomatis, versi terkini, validasi jalur, hak unggah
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

insert into public.document_versions (
  document_id, version_number, file_path, file_name, size, mime_type, uploaded_by
)
values (
  (select id from test_ids where key = 'doc_a'),
  99,
  (select id from test_ids where key = 'unit_a')::text
    || '/' || (select id from test_ids where key = 'doc_a')::text
    || '/v1_dokumen-a.pdf',
  'dokumen-a.pdf',
  1024,
  'application/pdf',
  (select id from test_ids where key = 'staff_a')
);

reset role;

do $$
begin
  if (
    select version_number from public.document_versions
    where document_id = (select id from test_ids where key = 'doc_a')
  ) <> 1 then
    raise exception 'TEST_GAGAL: nomor versi tidak diberikan oleh trigger.';
  end if;

  if (
    select current_version_id from public.documents
    where id = (select id from test_ids where key = 'doc_a')
  ) is null then
    raise exception 'TEST_GAGAL: versi terkini tidak diperbarui.';
  end if;
end $$;

-- Staf unit A tidak boleh mengunggah versi dokumen unit subbagian.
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
    insert into public.document_versions (
      document_id, file_path, file_name, size, mime_type, uploaded_by
    )
    values (
      (select id from test_ids where key = 'doc_sub'),
      (select id from test_ids where key = 'unit_a_sub')::text
        || '/' || (select id from test_ids where key = 'doc_sub')::text
        || '/v1_dokumen-sub.pdf',
      'dokumen-sub.pdf',
      1024,
      'application/pdf',
      (select id from test_ids where key = 'staff_a')
    );
    raise exception 'TEST_GAGAL: staf unit induk mengunggah versi dokumen subbagian.';
  exception
    when insufficient_privilege then null;
  end;
end $$;

-- Jalur berkas harus sesuai unit dan dokumen.
do $$
begin
  begin
    insert into public.document_versions (
      document_id, file_path, file_name, size, mime_type, uploaded_by
    )
    values (
      (select id from test_ids where key = 'doc_a'),
      (select id from test_ids where key = 'unit_b')::text
        || '/' || (select id from test_ids where key = 'doc_a')::text
        || '/v2_salah.pdf',
      'salah.pdf',
      1024,
      'application/pdf',
      (select id from test_ids where key = 'staff_a')
    );
    raise exception 'TEST_GAGAL: jalur berkas lintas unit diterima.';
  exception
    when raise_exception then
      if sqlerrm like 'TEST_GAGAL:%' then
        raise;
      end if;
  end;
end $$;

-- Pengunggah tidak boleh dipalsukan.
do $$
begin
  begin
    insert into public.document_versions (
      document_id, file_path, file_name, size, mime_type, uploaded_by
    )
    values (
      (select id from test_ids where key = 'doc_a'),
      (select id from test_ids where key = 'unit_a')::text
        || '/' || (select id from test_ids where key = 'doc_a')::text
        || '/v2_palsu.pdf',
      'palsu.pdf',
      1024,
      'application/pdf',
      (select id from test_ids where key = 'admin')
    );
    raise exception 'TEST_GAGAL: pengunggah versi dapat dipalsukan.';
  exception
    when insufficient_privilege then null;
  end;
end $$;

reset role;

-- Staf subbagian mengunggah versi dokumennya sendiri; admin di unit lain boleh.
select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'staff_sub'),
    'role', 'authenticated'
  )::text,
  true
);
set local role authenticated;

insert into public.document_versions (
  document_id, file_path, file_name, size, mime_type, uploaded_by
)
values (
  (select id from test_ids where key = 'doc_sub'),
  (select id from test_ids where key = 'unit_a_sub')::text
    || '/' || (select id from test_ids where key = 'doc_sub')::text
    || '/v1_dokumen-sub.pdf',
  'dokumen-sub.pdf',
  2048,
  'application/pdf',
  (select id from test_ids where key = 'staff_sub')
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

insert into public.document_versions (
  document_id, file_path, file_name, size, mime_type, uploaded_by
)
values (
  (select id from test_ids where key = 'doc_b'),
  (select id from test_ids where key = 'unit_b')::text
    || '/' || (select id from test_ids where key = 'doc_b')::text
    || '/v1_dokumen-b.pdf',
  'dokumen-b.pdf',
  4096,
  'application/pdf',
  (select id from test_ids where key = 'admin')
);

reset role;

-- ---------------------------------------------------------------------------
-- Penyimpanan langsung: path unit/dokumen diperiksa oleh RLS storage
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

insert into storage.objects (bucket_id, name, owner, metadata)
values (
  'documents',
  (select id from test_ids where key = 'unit_a')::text
    || '/' || (select id from test_ids where key = 'doc_a')::text
    || '/v1_dokumen-a.pdf',
  (select id from test_ids where key = 'staff_a'),
  '{}'::jsonb
);

-- Staf unit A tidak boleh mengunggah objek untuk dokumen unit B.
do $$
begin
  begin
    insert into storage.objects (bucket_id, name, owner, metadata)
    values (
      'documents',
      (select id from test_ids where key = 'unit_b')::text
        || '/' || (select id from test_ids where key = 'doc_b')::text
        || '/v1_palsu.pdf',
      (select id from test_ids where key = 'staff_a'),
      '{}'::jsonb
    );
    raise exception 'TEST_GAGAL: staf unit A menulis objek dokumen unit B.';
  exception
    when insufficient_privilege then null;
  end;
end $$;

reset role;

-- Staf unit B tidak melihat objek unit A.
select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'staff_b'),
    'role', 'authenticated'
  )::text,
  true
);
set local role authenticated;

do $$
begin
  if exists (
    select 1 from storage.objects
    where bucket_id = 'documents'
      and name like (select id from test_ids where key = 'unit_a')::text || '/%'
  ) then
    raise exception 'TEST_GAGAL: staf unit B melihat objek penyimpanan unit A.';
  end if;
end $$;

reset role;

-- Pimpinan unit A boleh melihat objek unit subbagian, tetapi tidak boleh
-- mengunggah ke sana.
select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'leader'),
    'role', 'authenticated'
  )::text,
  true
);
set local role authenticated;

do $$
begin
  if not exists (
    select 1 from storage.objects
    where bucket_id = 'documents'
      and name = (select id from test_ids where key = 'unit_a')::text
        || '/' || (select id from test_ids where key = 'doc_a')::text
        || '/v1_dokumen-a.pdf'
  ) then
    raise exception 'TEST_GAGAL: pimpinan tidak melihat objek unit sendiri.';
  end if;

  begin
    insert into storage.objects (bucket_id, name, owner, metadata)
    values (
      'documents',
      (select id from test_ids where key = 'unit_a_sub')::text
        || '/' || (select id from test_ids where key = 'doc_sub')::text
        || '/v2_pimpinan.pdf',
      (select id from test_ids where key = 'leader'),
      '{}'::jsonb
    );
    raise exception 'TEST_GAGAL: pimpinan unit induk mengunggah objek subbagian.';
  exception
    when insufficient_privilege then null;
  end;
end $$;

-- Staf unit A (pembuat dokumen) tidak boleh menghapus objek permanen.
-- GUC ini hanya membuka proteksi trigger storage agar RLS yang diuji.
do $$
begin
  perform set_config('storage.allow_delete_query', 'true', true);

  delete from storage.objects
  where bucket_id = 'documents'
    and name = (select id from test_ids where key = 'unit_a')::text
      || '/' || (select id from test_ids where key = 'doc_a')::text
      || '/v1_dokumen-a.pdf';

  if found then
    raise exception 'TEST_GAGAL: pembuat dokumen menghapus objek penyimpanan.';
  end if;
end $$;

reset role;

-- Admin boleh menghapus objek permanen.
select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'admin'),
    'role', 'authenticated'
  )::text,
  true
);
set local role authenticated;

-- Admin boleh menghapus objek permanen. Perintah dijalankan di dalam blok agar
-- status FOUND dapat diperiksa.
do $$
begin
  perform set_config('storage.allow_delete_query', 'true', true);

  delete from storage.objects
  where bucket_id = 'documents'
    and name = (select id from test_ids where key = 'unit_a')::text
      || '/' || (select id from test_ids where key = 'doc_a')::text
      || '/v1_dokumen-a.pdf';

  if not found then
    raise exception 'TEST_GAGAL: admin tidak dapat menghapus objek penyimpanan.';
  end if;
end $$;

reset role;

-- ---------------------------------------------------------------------------
-- Ubah, pindahkan, hapus sementara, dan pulihkan
-- ---------------------------------------------------------------------------

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'peer_a'),
    'role', 'authenticated'
  )::text,
  true
);
set local role authenticated;

do $$
begin
  update public.documents
  set title = 'Diubah Rekan'
  where id = (select id from test_ids where key = 'doc_a');

  if found then
    raise exception 'TEST_GAGAL: rekan mengubah dokumen orang lain.';
  end if;

  update public.documents
  set deleted_at = now()
  where id = (select id from test_ids where key = 'doc_a');

  if found then
    raise exception 'TEST_GAGAL: rekan menghapus dokumen orang lain.';
  end if;
end $$;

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

do $$
begin
  update public.documents
  set title = 'Dokumen A Diperbarui'
  where id = (select id from test_ids where key = 'doc_a');

  if not found then
    raise exception 'TEST_GAGAL: pembuat tidak dapat mengubah judul dokumen.';
  end if;

  update public.documents
  set deleted_at = now()
  where id = (select id from test_ids where key = 'doc_a');

  if not found then
    raise exception 'TEST_GAGAL: pembuat tidak dapat menghapus dokumen.';
  end if;
end $$;

-- Dokumen terhapus tidak dapat menerima versi baru. Trigger dan RLS sama-sama
-- menolak; keduanya diterima sebagai kegagalan yang benar.
do $$
begin
  begin
    insert into public.document_versions (
      document_id, file_path, file_name, size, mime_type, uploaded_by
    )
    values (
      (select id from test_ids where key = 'doc_a'),
      (select id from test_ids where key = 'unit_a')::text
        || '/' || (select id from test_ids where key = 'doc_a')::text
        || '/v2_terhapus.pdf',
      'terhapus.pdf',
      1024,
      'application/pdf',
      (select id from test_ids where key = 'staff_a')
    );
    raise exception 'TEST_GAGAL: dokumen terhapus menerima versi baru.';
  exception
    when others then
      if sqlerrm like 'TEST_GAGAL:%' then
        raise;
      end if;
  end;
end $$;

do $$
begin
  update public.documents
  set deleted_at = null
  where id = (select id from test_ids where key = 'doc_a');

  if not found then
    raise exception 'TEST_GAGAL: pembuat tidak dapat memulihkan dokumen.';
  end if;
end $$;

-- Hapus permanen bukan hak pengguna terautentikasi, termasuk admin.
do $$
begin
  delete from public.documents
  where id = (select id from test_ids where key = 'doc_a');

  if found then
    raise exception 'TEST_GAGAL: pengguna terautentikasi menghapus permanen.';
  end if;

  if not exists (
    select 1 from public.documents
    where id = (select id from test_ids where key = 'doc_a')
  ) then
    raise exception 'TEST_GAGAL: dokumen hilang setelah hapus ditolak.';
  end if;
end $$;

reset role;

-- Hapus permanen oleh admin tetap ditolak di tingkat tabel; pembersihan
-- permanen dilakukan server dengan service role setelah memeriksa peran.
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
begin
  delete from public.documents
  where id = (select id from test_ids where key = 'doc_a');

  if found then
    raise exception 'TEST_GAGAL: admin menghapus permanen lewat tabel.';
  end if;

  if not exists (
    select 1 from public.documents
    where id = (select id from test_ids where key = 'doc_a')
  ) then
    raise exception 'TEST_GAGAL: dokumen hilang setelah hapus admin ditolak.';
  end if;
end $$;

reset role;

-- Admin tidak boleh memindahkan dokumen ke unit lain.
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
begin
  begin
    update public.documents
    set folder_id = (select id from test_ids where key = 'folder_b')
    where id = (select id from test_ids where key = 'doc_a');
    raise exception 'TEST_GAGAL: dokumen dipindahkan ke unit lain.';
  exception
    when raise_exception then
      if sqlerrm like 'TEST_GAGAL:%' then
        raise;
      end if;
  end;
end $$;

-- Pindah dalam unit yang sama diizinkan.
update public.documents
set folder_id = (select id from test_ids where key = 'folder_a_empty')
where id = (select id from test_ids where key = 'doc_a');

update public.documents
set folder_id = (select id from test_ids where key = 'folder_a')
where id = (select id from test_ids where key = 'doc_a');

reset role;

-- ---------------------------------------------------------------------------
-- Tautan tugas dan notifikasi versi dokumen
-- ---------------------------------------------------------------------------

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'leader'),
    'role', 'authenticated'
  )::text,
  true
);
set local role authenticated;

insert into public.tasks (
  id, title, unit_id, creator_id, assignee_id,
  status, priority, start_date, due_date
)
values (
  (select id from test_ids where key = 'task'),
  'Tugas dengan dokumen',
  (select id from test_ids where key = 'unit_a'),
  (select id from test_ids where key = 'leader'),
  (select id from test_ids where key = 'pic'),
  'todo', 'normal', current_date, current_date + 7
);

insert into public.task_documents (task_id, document_id)
values (
  (select id from test_ids where key = 'task'),
  (select id from test_ids where key = 'doc_a')
);

reset role;

-- Staf unit A boleh melihat tautan, tetapi tidak boleh menautkan.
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
  if not exists (
    select 1 from public.task_documents
    where task_id = (select id from test_ids where key = 'task')
      and document_id = (select id from test_ids where key = 'doc_a')
  ) then
    raise exception 'TEST_GAGAL: anggota unit tidak melihat tautan dokumen.';
  end if;

  begin
    insert into public.task_documents (task_id, document_id)
    values (
      (select id from test_ids where key = 'task'),
      (select id from test_ids where key = 'doc_sub')
    );
    raise exception 'TEST_GAGAL: staf menautkan dokumen tanpa hak ubah tugas.';
  exception
    when insufficient_privilege then null;
  end;
end $$;

reset role;

-- Staf unit B tidak melihat tautan tugas unit A.
select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'staff_b'),
    'role', 'authenticated'
  )::text,
  true
);
set local role authenticated;

do $$
begin
  if exists (
    select 1 from public.task_documents
    where task_id = (select id from test_ids where key = 'task')
  ) then
    raise exception 'TEST_GAGAL: staf unit B melihat tautan tugas unit A.';
  end if;
end $$;

reset role;

-- Versi kedua memicu notifikasi document_updated untuk pelaksana tugas.
select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'staff_a'),
    'role', 'authenticated'
  )::text,
  true
);
set local role authenticated;

insert into public.document_versions (
  document_id, file_path, file_name, size, mime_type, uploaded_by, note
)
values (
  (select id from test_ids where key = 'doc_a'),
  (select id from test_ids where key = 'unit_a')::text
    || '/' || (select id from test_ids where key = 'doc_a')::text
    || '/v2_dokumen-a.pdf',
  'dokumen-a.pdf',
  1536,
  'application/pdf',
  (select id from test_ids where key = 'staff_a'),
  'Revisi angka'
);

reset role;

do $$
begin
  if not exists (
    select 1 from public.notifications
    where user_id = (select id from test_ids where key = 'pic')
      and task_id = (select id from test_ids where key = 'task')
      and type = 'document_updated'
      and actor_id = (select id from test_ids where key = 'staff_a')
      and title = 'Staf A memperbarui dokumen'
      and body = 'Dokumen A Diperbarui · v2'
  ) then
    raise exception 'TEST_GAGAL: notifikasi versi dokumen tidak dibuat.';
  end if;

  if (
    select count(*) from public.document_versions
    where document_id = (select id from test_ids where key = 'doc_a')
  ) <> 2 then
    raise exception 'TEST_GAGAL: versi lama tidak dipertahankan.';
  end if;
end $$;

-- Preferensi aplikasi dimatikan: tidak ada notifikasi baru.
update public.notification_preferences
set in_app = false
where user_id = (select id from test_ids where key = 'pic')
  and type = 'document_updated';

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'staff_a'),
    'role', 'authenticated'
  )::text,
  true
);
set local role authenticated;

insert into public.document_versions (
  document_id, file_path, file_name, size, mime_type, uploaded_by
)
values (
  (select id from test_ids where key = 'doc_a'),
  (select id from test_ids where key = 'unit_a')::text
    || '/' || (select id from test_ids where key = 'doc_a')::text
    || '/v3_dokumen-a.pdf',
  'dokumen-a.pdf',
  2048,
  'application/pdf',
  (select id from test_ids where key = 'staff_a')
);

reset role;

do $$
begin
  if (
    select count(*) from public.notifications
    where user_id = (select id from test_ids where key = 'pic')
      and type = 'document_updated'
  ) <> 1 then
    raise exception 'TEST_GAGAL: preferensi notifikasi dokumen diabaikan.';
  end if;
end $$;

-- Aktifkan lagi; pelaksana mengunggah sendiri tidak menerima notifikasi.
update public.notification_preferences
set in_app = true
where user_id = (select id from test_ids where key = 'pic')
  and type = 'document_updated';

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'pic'),
    'role', 'authenticated'
  )::text,
  true
);
set local role authenticated;

insert into public.document_versions (
  document_id, file_path, file_name, size, mime_type, uploaded_by
)
values (
  (select id from test_ids where key = 'doc_a'),
  (select id from test_ids where key = 'unit_a')::text
    || '/' || (select id from test_ids where key = 'doc_a')::text
    || '/v4_dokumen-a.pdf',
  'dokumen-a.pdf',
  2560,
  'application/pdf',
  (select id from test_ids where key = 'pic')
);

reset role;

do $$
begin
  if (
    select count(*) from public.notifications
    where user_id = (select id from test_ids where key = 'pic')
      and type = 'document_updated'
  ) <> 1 then
    raise exception 'TEST_GAGAL: pelaku menerima notifikasi versinya sendiri.';
  end if;
end $$;

-- Dokumen unit B ditautkan oleh admin, tetapi pelaksana unit A tidak berhak
-- melihatnya; judul dokumen tidak boleh bocor lewat notifikasi.
select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'admin'),
    'role', 'authenticated'
  )::text,
  true
);
set local role authenticated;

insert into public.task_documents (task_id, document_id)
values (
  (select id from test_ids where key = 'task'),
  (select id from test_ids where key = 'doc_b')
);

insert into public.document_versions (
  document_id, file_path, file_name, size, mime_type, uploaded_by
)
values (
  (select id from test_ids where key = 'doc_b'),
  (select id from test_ids where key = 'unit_b')::text
    || '/' || (select id from test_ids where key = 'doc_b')::text
    || '/v2_dokumen-b.pdf',
  'dokumen-b.pdf',
  5120,
  'application/pdf',
  (select id from test_ids where key = 'admin')
);

reset role;

do $$
begin
  if exists (
    select 1 from public.notifications
    where user_id = (select id from test_ids where key = 'pic')
      and type = 'document_updated'
      and body like 'Dokumen B%'
  ) then
    raise exception 'TEST_GAGAL: judul dokumen unit B bocor ke pelaksana.';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Hapus folder: hanya pimpinan, dan folder harus kosong
-- ---------------------------------------------------------------------------

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'leader'),
    'role', 'authenticated'
  )::text,
  true
);
set local role authenticated;

do $$
begin
  begin
    delete from public.doc_folders
    where id = (select id from test_ids where key = 'folder_a');
    raise exception 'TEST_GAGAL: folder berisi dapat dihapus.';
  exception
    when raise_exception then
      if sqlerrm like 'TEST_GAGAL:%' then
        raise;
      end if;
  end;
end $$;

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

do $$
begin
  delete from public.doc_folders
  where id = (select id from test_ids where key = 'folder_a_empty');

  if found then
    raise exception 'TEST_GAGAL: staf menghapus folder kosong.';
  end if;
end $$;

reset role;

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'leader'),
    'role', 'authenticated'
  )::text,
  true
);
set local role authenticated;

do $$
begin
  delete from public.doc_folders
  where id = (select id from test_ids where key = 'folder_a_empty');

  if not found then
    raise exception 'TEST_GAGAL: pimpinan tidak dapat menghapus folder kosong.';
  end if;
end $$;

reset role;

-- ---------------------------------------------------------------------------
-- Ringkasan
-- ---------------------------------------------------------------------------

do $$
begin
  raise notice 'Uji akses dokumen selesai tanpa kegagalan.';
end $$;

select 'lulus' as hasil;

rollback;
