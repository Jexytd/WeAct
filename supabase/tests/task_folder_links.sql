-- Uji tautan tugas ke folder WeAct Drive: RLS, ringkasan status, snapshot
-- rename, pindah, tempat sampah, pemulihan, hapus permanen, hitungan isi,
-- panel tugas folder, permintaan akses, audit, dan aktivitas.
--
-- Dijalankan pada database development di dalam transaksi yang selalu
-- di-rollback:
--
--   npx supabase db query --remote=jcwzzbhnnogniygqcapn --yes \
--     --file supabase/tests/task_folder_links.sql

begin;

create temp table test_ids (
  key text primary key,
  id uuid not null
) on commit drop;

grant select, insert on test_ids to authenticated;

insert into test_ids (key, id) values
  ('unit_a', 'e0000000-0000-4000-8000-0000000000a1'),
  ('unit_b', 'e0000000-0000-4000-8000-0000000000b1'),
  ('pos_unit_leader', 'e0000000-0000-4000-8000-0000000000c1'),
  ('pos_unit_staff', 'e0000000-0000-4000-8000-0000000000c2'),
  ('pos_unit_staff_b', 'e0000000-0000-4000-8000-0000000000c3'),
  ('leader_a', 'e0000000-0000-4000-8000-000000000001'),
  ('staff_a', 'e0000000-0000-4000-8000-000000000002'),
  ('staff_a2', 'e0000000-0000-4000-8000-000000000003'),
  ('staff_b', 'e0000000-0000-4000-8000-000000000004'),
  ('outsider', 'e0000000-0000-4000-8000-000000000005'),
  ('task_a', 'e1000000-0000-4000-8000-000000000001'),
  ('task_c', 'e1000000-0000-4000-8000-000000000003'),
  ('folder_shared', 'e2000000-0000-4000-8000-000000000001'),
  ('folder_visible_child', 'e2000000-0000-4000-8000-000000000002'),
  ('folder_hidden_child', 'e2000000-0000-4000-8000-000000000003'),
  ('folder_private', 'e2000000-0000-4000-8000-000000000004'),
  ('folder_target', 'e2000000-0000-4000-8000-000000000005'),
  ('folder_second', 'e2000000-0000-4000-8000-000000000006'),
  ('file_visible', 'e3000000-0000-4000-8000-000000000001'),
  ('file_hidden', 'e3000000-0000-4000-8000-000000000002');

-- ---------------------------------------------------------------------------
-- Persiapan: unit, jabatan, pengguna, tugas
-- ---------------------------------------------------------------------------

insert into public.units (id, code, name, short_name, parent_id)
values
  (
    (select id from test_ids where key = 'unit_a'),
    'TEST-TFL-UNIT-A',
    'Unit Tautan Folder A',
    'TFL A',
    null
  ),
  (
    (select id from test_ids where key = 'unit_b'),
    'TEST-TFL-UNIT-B',
    'Unit Tautan Folder B',
    'TFL B',
    null
  );

insert into public.positions (id, code, title, unit_id, scope, is_leader)
values
  (
    (select id from test_ids where key = 'pos_unit_leader'),
    'TEST-TFL-UNIT-LEADER',
    'Pemimpin Unit Tautan A',
    (select id from test_ids where key = 'unit_a'),
    'unit',
    true
  ),
  (
    (select id from test_ids where key = 'pos_unit_staff'),
    'TEST-TFL-UNIT-STAFF',
    'Staf Unit Tautan A',
    (select id from test_ids where key = 'unit_a'),
    'unit',
    false
  ),
  (
    (select id from test_ids where key = 'pos_unit_staff_b'),
    'TEST-TFL-UNIT-STAFF-B',
    'Staf Unit Tautan B',
    (select id from test_ids where key = 'unit_b'),
    'unit',
    false
  );

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
  created_at, updated_at
)
values
  (
    '00000000-0000-0000-0000-000000000000',
    (select id from test_ids where key = 'leader_a'),
    'authenticated', 'authenticated', 'pemimpin.tfl@weact.test', '',
    now(),
    jsonb_build_object(
      'provider', 'email',
      'providers', jsonb_build_array('email'),
      'weact_role', 'kepala_bagian',
      'weact_unit_id', (select id from test_ids where key = 'unit_a')
    ),
    jsonb_build_object('full_name', 'Pemimpin TFL A'),
    now(), now()
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    (select id from test_ids where key = 'staff_a'),
    'authenticated', 'authenticated', 'staf.tfl@weact.test', '',
    now(),
    jsonb_build_object(
      'provider', 'email',
      'providers', jsonb_build_array('email'),
      'weact_role', 'staf',
      'weact_unit_id', (select id from test_ids where key = 'unit_a')
    ),
    jsonb_build_object('full_name', 'Staf TFL A'),
    now(), now()
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    (select id from test_ids where key = 'staff_a2'),
    'authenticated', 'authenticated', 'staf2.tfl@weact.test', '',
    now(),
    jsonb_build_object(
      'provider', 'email',
      'providers', jsonb_build_array('email'),
      'weact_role', 'staf',
      'weact_unit_id', (select id from test_ids where key = 'unit_a')
    ),
    jsonb_build_object('full_name', 'Staf TFL A2'),
    now(), now()
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    (select id from test_ids where key = 'staff_b'),
    'authenticated', 'authenticated', 'staf.b.tfl@weact.test', '',
    now(),
    jsonb_build_object(
      'provider', 'email',
      'providers', jsonb_build_array('email'),
      'weact_role', 'staf',
      'weact_unit_id', (select id from test_ids where key = 'unit_b')
    ),
    jsonb_build_object('full_name', 'Staf TFL B'),
    now(), now()
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    (select id from test_ids where key = 'outsider'),
    'authenticated', 'authenticated', 'orang.luar.tfl@weact.test', '',
    now(),
    jsonb_build_object(
      'provider', 'email',
      'providers', jsonb_build_array('email'),
      'weact_role', 'staf',
      'weact_unit_id', (select id from test_ids where key = 'unit_b')
    ),
    jsonb_build_object('full_name', 'Orang Luar TFL'),
    now(), now()
  );

insert into public.org_memberships (
  user_id, unit_id, team_id, position_id, is_primary, start_date
)
values
  (
    (select id from test_ids where key = 'leader_a'),
    (select id from test_ids where key = 'unit_a'),
    null,
    (select id from test_ids where key = 'pos_unit_leader'),
    true,
    current_date
  ),
  (
    (select id from test_ids where key = 'staff_a'),
    (select id from test_ids where key = 'unit_a'),
    null,
    (select id from test_ids where key = 'pos_unit_staff'),
    true,
    current_date
  ),
  (
    (select id from test_ids where key = 'staff_a2'),
    (select id from test_ids where key = 'unit_a'),
    null,
    (select id from test_ids where key = 'pos_unit_staff'),
    false,
    current_date
  ),
  (
    (select id from test_ids where key = 'staff_b'),
    (select id from test_ids where key = 'unit_b'),
    null,
    (select id from test_ids where key = 'pos_unit_staff_b'),
    true,
    current_date
  ),
  (
    (select id from test_ids where key = 'outsider'),
    (select id from test_ids where key = 'unit_b'),
    null,
    (select id from test_ids where key = 'pos_unit_staff_b'),
    true,
    current_date
  );

insert into public.tasks (id, title, unit_id, creator_id, assignee_id)
values
  (
    (select id from test_ids where key = 'task_a'),
    'Tugas Tautan Folder A',
    (select id from test_ids where key = 'unit_a'),
    (select id from test_ids where key = 'leader_a'),
    (select id from test_ids where key = 'staff_a')
  ),
  (
    (select id from test_ids where key = 'task_c'),
    'Tugas Tautan Tersembunyi',
    (select id from test_ids where key = 'unit_a'),
    (select id from test_ids where key = 'leader_a'),
    (select id from test_ids where key = 'leader_a')
  );

-- staff_b dapat mengubah task_a lewat kolaborasi, tetapi tetap tanpa akses
-- folder sampai izin viewer diberikan nanti.
insert into public.task_collaborators (task_id, profile_id, added_by)
values (
  (select id from test_ids where key = 'task_a'),
  (select id from test_ids where key = 'staff_b'),
  (select id from test_ids where key = 'leader_a')
);

insert into test_ids (key, id)
select 'workspace_a', w.id
from public.drive_workspaces w
where w.kind = 'unit'
  and w.unit_id = (select id from test_ids where key = 'unit_a');

insert into test_ids (key, id)
select 'workspace_b', w.id
from public.drive_workspaces w
where w.kind = 'unit'
  and w.unit_id = (select id from test_ids where key = 'unit_b');

insert into test_ids (key, id)
select 'root_a', f.id
from public.drive_folders f
where f.workspace_id = (select id from test_ids where key = 'workspace_a')
  and f.parent_id is null;

-- ---------------------------------------------------------------------------
-- Folder dan berkas
-- ---------------------------------------------------------------------------

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'leader_a'),
    'role', 'authenticated'
  )::text,
  true
);
set local role authenticated;

insert into public.drive_folders (
  id, workspace_id, parent_id, name, created_by, inherits_permissions
)
values
  (
    (select id from test_ids where key = 'folder_shared'),
    (select id from test_ids where key = 'workspace_a'),
    (select id from test_ids where key = 'root_a'),
    'Folder Bersama',
    (select id from test_ids where key = 'leader_a'),
    true
  ),
  (
    (select id from test_ids where key = 'folder_private'),
    (select id from test_ids where key = 'workspace_a'),
    (select id from test_ids where key = 'root_a'),
    'Folder Privat',
    (select id from test_ids where key = 'leader_a'),
    false
  ),
  (
    (select id from test_ids where key = 'folder_target'),
    (select id from test_ids where key = 'workspace_a'),
    (select id from test_ids where key = 'root_a'),
    'Folder Tujuan',
    (select id from test_ids where key = 'leader_a'),
    true
  ),
  (
    (select id from test_ids where key = 'folder_second'),
    (select id from test_ids where key = 'workspace_a'),
    (select id from test_ids where key = 'root_a'),
    'Folder Kedua',
    (select id from test_ids where key = 'leader_a'),
    false
  );

insert into public.drive_folders (
  id, workspace_id, parent_id, name, created_by, inherits_permissions
)
values
  (
    (select id from test_ids where key = 'folder_visible_child'),
    (select id from test_ids where key = 'workspace_a'),
    (select id from test_ids where key = 'folder_shared'),
    'Sub Terlihat',
    (select id from test_ids where key = 'leader_a'),
    true
  ),
  (
    (select id from test_ids where key = 'folder_hidden_child'),
    (select id from test_ids where key = 'workspace_a'),
    (select id from test_ids where key = 'folder_shared'),
    'Sub Tersembunyi',
    (select id from test_ids where key = 'leader_a'),
    false
  );

insert into public.drive_files (
  id, workspace_id, folder_id, name, owner_id
)
values
  (
    (select id from test_ids where key = 'file_visible'),
    (select id from test_ids where key = 'workspace_a'),
    (select id from test_ids where key = 'folder_shared'),
    'Terlihat.pdf',
    (select id from test_ids where key = 'leader_a')
  ),
  (
    (select id from test_ids where key = 'file_hidden'),
    (select id from test_ids where key = 'workspace_a'),
    (select id from test_ids where key = 'folder_hidden_child'),
    'Tersembunyi.pdf',
    (select id from test_ids where key = 'leader_a')
  );

-- ---------------------------------------------------------------------------
-- Tautan: induk dan subfolder boleh, duplikat ditolak
-- ---------------------------------------------------------------------------

insert into public.task_folder_links (task_id, folder_id, linked_by)
values
  (
    (select id from test_ids where key = 'task_a'),
    (select id from test_ids where key = 'folder_shared'),
    (select id from test_ids where key = 'leader_a')
  ),
  (
    (select id from test_ids where key = 'task_a'),
    (select id from test_ids where key = 'folder_private'),
    (select id from test_ids where key = 'leader_a')
  ),
  (
    (select id from test_ids where key = 'task_c'),
    (select id from test_ids where key = 'folder_visible_child'),
    (select id from test_ids where key = 'leader_a')
  );

insert into test_ids (key, id)
select 'link_shared', l.id
from public.task_folder_links l
where l.task_id = (select id from test_ids where key = 'task_a')
  and l.folder_id = (select id from test_ids where key = 'folder_shared');

do $$
begin
  insert into public.task_folder_links (task_id, folder_id, linked_by)
  values (
    (select id from test_ids where key = 'task_a'),
    (select id from test_ids where key = 'folder_shared'),
    (select id from test_ids where key = 'leader_a')
  );

  raise exception 'Tautan folder duplikat seharusnya ditolak.';
exception
  when unique_violation then null;
end $$;

-- ---------------------------------------------------------------------------
-- RLS: tanpa akses folder, tanpa izin ubah tugas, dan penyaring baca
-- ---------------------------------------------------------------------------

-- staff_a2 dapat melihat task_a dan folder tujuan, tetapi tidak dapat
-- mengubah tugas.
select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'staff_a2'),
    'role', 'authenticated'
  )::text,
  true
);

do $$
begin
  insert into public.task_folder_links (task_id, folder_id, linked_by)
  values (
    (select id from test_ids where key = 'task_a'),
    (select id from test_ids where key = 'folder_target'),
    (select id from test_ids where key = 'staff_a2')
  );

  raise exception 'Pengguna tanpa izin ubah tugas seharusnya ditolak.';
exception
  when insufficient_privilege then null;
end $$;

-- staff_b dapat mengubah task_a (kolaborator), tetapi tanpa akses folder.
select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'staff_b'),
    'role', 'authenticated'
  )::text,
  true
);

do $$
begin
  insert into public.task_folder_links (task_id, folder_id, linked_by)
  values (
    (select id from test_ids where key = 'task_a'),
    (select id from test_ids where key = 'folder_target'),
    (select id from test_ids where key = 'staff_b')
  );

  raise exception 'Tautan tanpa akses folder seharusnya ditolak.';
exception
  when insufficient_privilege then null;
end $$;

-- Kolaborator dapat membaca tautan task_a, tetapi tidak tautan task_c.
do $$
declare
  v_count integer;
begin
  select count(*) into v_count
  from public.task_folder_links
  where task_id = (select id from test_ids where key = 'task_a');

  if v_count <> 2 then
    raise exception 'Kolaborator harus melihat 2 tautan task_a: %', v_count;
  end if;

  select count(*) into v_count
  from public.task_folder_links
  where task_id = (select id from test_ids where key = 'task_c');

  if v_count <> 0 then
    raise exception 'Tautan tugas yang tidak terlihat bocor: %', v_count;
  end if;
end $$;

-- Orang luar tidak melihat tautan dan tidak boleh merangkum tugas.
select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'outsider'),
    'role', 'authenticated'
  )::text,
  true
);

do $$
declare
  v_count integer;
begin
  select count(*) into v_count from public.task_folder_links
  where task_id = (select id from test_ids where key = 'task_a');

  if v_count <> 0 then
    raise exception 'Orang luar melihat tautan tugas: %', v_count;
  end if;
end $$;

do $$
begin
  perform 1
  from public.task_folder_link_summary(
    (select id from test_ids where key = 'task_a')
  );

  raise exception 'Orang luar seharusnya tidak dapat merangkum tautan.';
exception
  when others then
    if sqlerrm <> 'Tugas tidak ditemukan atau tidak dapat diakses.' then
      raise;
    end if;
end $$;

-- ---------------------------------------------------------------------------
-- Ringkasan: tersedia, akses diperlukan, breadcrumb, dan hitungan terlihat
-- ---------------------------------------------------------------------------

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'staff_a'),
    'role', 'authenticated'
  )::text,
  true
);

do $$
declare
  v_shared record;
  v_private record;
  v_count integer;
begin
  select * into v_shared
  from public.task_folder_link_summary(
    (select id from test_ids where key = 'task_a')
  ) s
  where s.folder_id = (select id from test_ids where key = 'folder_shared');

  if v_shared.status <> 'tersedia'
    or v_shared.folder_name <> 'Folder Bersama'
    or v_shared.role <> 'contributor'
    or v_shared.owner_name is not null
    or v_shared.workspace_id is null
    or v_shared.breadcrumb is null
    or v_shared.updated_at is null then
    raise exception 'Ringkasan tersedia salah: %, %, %, %',
      v_shared.status, v_shared.folder_name, v_shared.role, v_shared.owner_name;
  end if;

  -- Subfolder dan berkas tersembunyi tidak boleh ikut dihitung.
  if v_shared.subfolder_count <> 1 or v_shared.document_count <> 1 then
    raise exception 'Hitungan terlihat salah: % subfolder, % dokumen',
      v_shared.subfolder_count, v_shared.document_count;
  end if;

  select jsonb_array_length(v_shared.breadcrumb) into v_count;

  if v_count <> 1
    or v_shared.breadcrumb -> 0 ->> 'name' <> 'Berkas' then
    raise exception 'Breadcrumb tersedia salah: %', v_shared.breadcrumb;
  end if;

  select * into v_private
  from public.task_folder_link_summary(
    (select id from test_ids where key = 'task_a')
  ) s
  where s.folder_id = (select id from test_ids where key = 'folder_private');

  if v_private.status <> 'akses_diperlukan'
    or v_private.role is not null
    or v_private.workspace_id is not null
    or v_private.parent_id is not null
    or v_private.breadcrumb is not null
    or v_private.subfolder_count is not null
    or v_private.document_count is not null
    or v_private.updated_at is not null
    or v_private.owner_name <> 'Pemimpin TFL A' then
    raise exception 'Ringkasan akses diperlukan salah: %, %, %, %',
      v_private.status, v_private.workspace_id, v_private.subfolder_count,
      v_private.owner_name;
  end if;

  select count(*) into v_count
  from public.task_folder_link_summary(
    (select id from test_ids where key = 'task_a')
  );

  if v_count <> 2 then
    raise exception 'Jumlah tautan ringkasan salah: %', v_count;
  end if;
end $$;

-- Pemilik melihat seluruh isi, termasuk subfolder dan berkas tersembunyi.
select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'leader_a'),
    'role', 'authenticated'
  )::text,
  true
);

do $$
declare
  v_shared record;
begin
  select * into v_shared
  from public.task_folder_link_summary(
    (select id from test_ids where key = 'task_a')
  ) s
  where s.folder_id = (select id from test_ids where key = 'folder_shared');

  if v_shared.subfolder_count <> 2 or v_shared.document_count <> 2 then
    raise exception 'Pemilik harus melihat seluruh isi: % subfolder, % dokumen',
      v_shared.subfolder_count, v_shared.document_count;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Rename memperbarui snapshot, pindah tidak memutus tautan
-- ---------------------------------------------------------------------------

update public.drive_folders
set name = 'Folder Bersama Baru'
where id = (select id from test_ids where key = 'folder_shared');

do $$
declare
  v_name text;
begin
  select folder_name_snapshot into v_name
  from public.task_folder_links
  where id = (select id from test_ids where key = 'link_shared');

  if v_name <> 'Folder Bersama Baru' then
    raise exception 'Snapshot rename tidak diperbarui: %', v_name;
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

do $$
declare
  v_name text;
begin
  select folder_name into v_name
  from public.task_folder_link_summary(
    (select id from test_ids where key = 'task_a')
  ) s
  where s.folder_id = (select id from test_ids where key = 'folder_shared');

  if v_name <> 'Folder Bersama Baru' then
    raise exception 'Ringkasan tidak memakai nama terbaru: %', v_name;
  end if;
end $$;

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'leader_a'),
    'role', 'authenticated'
  )::text,
  true
);

select public.drive_move_folder(
  (select id from test_ids where key = 'folder_shared'),
  (select id from test_ids where key = 'folder_target')
);

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'staff_a'),
    'role', 'authenticated'
  )::text,
  true
);

do $$
declare
  v_folder uuid;
  v_name text;
  v_breadcrumb jsonb;
  v_count integer;
begin
  select folder_id, folder_name, breadcrumb
  into v_folder, v_name, v_breadcrumb
  from public.task_folder_link_summary(
    (select id from test_ids where key = 'task_a')
  ) s
  where s.folder_id = (select id from test_ids where key = 'folder_shared');

  if v_folder <> (select id from test_ids where key = 'folder_shared')
    or v_name <> 'Folder Bersama Baru' then
    raise exception 'Tautan berubah setelah folder dipindah: %, %', v_folder, v_name;
  end if;

  select jsonb_array_length(v_breadcrumb) into v_count;

  if v_count <> 2
    or v_breadcrumb -> 0 ->> 'name' <> 'Berkas'
    or v_breadcrumb -> 1 ->> 'name' <> 'Folder Tujuan' then
    raise exception 'Breadcrumb setelah pindah salah: %', v_breadcrumb;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- RLS tulis: contributor dapat menautkan dan melepas, non-anggota tidak
-- ---------------------------------------------------------------------------

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'staff_a'),
    'role', 'authenticated'
  )::text,
  true
);

insert into public.task_folder_links (task_id, folder_id, linked_by)
values (
  (select id from test_ids where key = 'task_a'),
  (select id from test_ids where key = 'folder_target'),
  (select id from test_ids where key = 'staff_a')
);

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'leader_a'),
    'role', 'authenticated'
  )::text,
  true
);

insert into public.task_folder_links (task_id, folder_id, linked_by)
values (
  (select id from test_ids where key = 'task_a'),
  (select id from test_ids where key = 'folder_second'),
  (select id from test_ids where key = 'leader_a')
);

-- staff_b dapat mengubah tugas (kolaborator) tetapi tidak memiliki akses ke
-- folder_second. Lepas tautan tidak lagi membutuhkan akses folder.
select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'staff_b'),
    'role', 'authenticated'
  )::text,
  true
);

do $$
declare
  v_deleted integer;
begin
  delete from public.task_folder_links
  where task_id = (select id from test_ids where key = 'task_a')
    and folder_id = (select id from test_ids where key = 'folder_second');

  get diagnostics v_deleted = row_count;

  if v_deleted <> 1 then
    raise exception 'Pengguna yang dapat mengubah tugas harus dapat melepas tautan: %',
      v_deleted;
  end if;
end $$;

-- staff_a2 hanya dapat melihat tugas; RLS harus menolak lepas tautan.
select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'staff_a2'),
    'role', 'authenticated'
  )::text,
  true
);

do $$
declare
  v_deleted integer;
begin
  delete from public.task_folder_links
  where task_id = (select id from test_ids where key = 'task_a')
    and folder_id = (select id from test_ids where key = 'folder_target');

  get diagnostics v_deleted = row_count;

  if v_deleted <> 0 then
    raise exception 'Pengguna yang hanya dapat melihat tugas seharusnya ditolak.';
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

do $$
declare
  v_deleted integer;
begin
  delete from public.task_folder_links
  where task_id = (select id from test_ids where key = 'task_a')
    and folder_id = (select id from test_ids where key = 'folder_target');

  get diagnostics v_deleted = row_count;

  if v_deleted <> 1 then
    raise exception 'Pemegang akses folder harus dapat melepas tautan: %', v_deleted;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Aktivitas dan audit tautan
-- ---------------------------------------------------------------------------

do $$
declare
  v_count integer;
begin
  select count(*) into v_count
  from public.task_activity
  where task_id = (select id from test_ids where key = 'task_a')
    and type = 'folder_link'
    and new_value = 'Folder Bersama'
    and actor_id = (select id from test_ids where key = 'leader_a');

  if v_count <> 1 then
    raise exception 'Aktivitas tautkan folder tidak tercatat: %', v_count;
  end if;

  select count(*) into v_count
  from public.task_activity
  where task_id = (select id from test_ids where key = 'task_a')
    and type = 'folder_unlink'
    and old_value = 'Folder Tujuan'
    and actor_id = (select id from test_ids where key = 'staff_a');

  if v_count <> 1 then
    raise exception 'Aktivitas lepas tautan tidak tercatat: %', v_count;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Panel Drive: hanya tugas yang dapat dilihat pengguna
-- ---------------------------------------------------------------------------

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'leader_a'),
    'role', 'authenticated'
  )::text,
  true
);

do $$
declare
  v_count integer;
begin
  select count(*) into v_count
  from public.drive_folder_linked_tasks(
    (select id from test_ids where key = 'folder_shared')
  );

  if v_count <> 2 then
    raise exception 'Pemilik folder harus melihat 2 tugas: %', v_count;
  end if;

  if public.drive_folder_task_link_count(
    array[(select id from test_ids where key = 'folder_shared')]
  ) <> 2 then
    raise exception 'Hitungan tugas folder harus 2.';
  end if;
end $$;

-- Beri staff_b viewer pada folder bersama untuk menguji penyaringan tugas.
insert into public.drive_permissions (
  workspace_id, folder_id, principal_type, principal_id, role, granted_by
)
values (
  (select id from test_ids where key = 'workspace_a'),
  (select id from test_ids where key = 'folder_shared'),
  'user',
  (select id from test_ids where key = 'staff_b'),
  'viewer',
  (select id from test_ids where key = 'leader_a')
);

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'staff_b'),
    'role', 'authenticated'
  )::text,
  true
);

do $$
declare
  v_count integer;
  v_title text;
begin
  select count(*), min(task_title)
  into v_count, v_title
  from public.drive_folder_linked_tasks(
    (select id from test_ids where key = 'folder_shared')
  );

  if v_count <> 1 or v_title <> 'Tugas Tautan Folder A' then
    raise exception 'Panel tugas membocorkan tugas tak terlihat: % / %',
      v_count, v_title;
  end if;

  -- Hitungan untuk dialog hapus tetap menghitung seluruh tautan (angka saja).
  if public.drive_folder_task_link_count(
    array[(select id from test_ids where key = 'folder_shared')]
  ) <> 2 then
    raise exception 'Hitungan dampak hapus harus 2.';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Permintaan akses: notifikasi, audit, dan batas 24 jam per folder
-- ---------------------------------------------------------------------------

do $$
begin
  perform public.drive_request_folder_access(
    (select id from test_ids where key = 'folder_private'),
    (select id from test_ids where key = 'task_a')
  );
end $$;

do $$
begin
  perform public.drive_request_folder_access(
    (select id from test_ids where key = 'folder_private'),
    (select id from test_ids where key = 'task_a')
  );

  raise exception 'Permintaan akses kedua seharusnya dibatasi 24 jam.';
exception
  when others then
    if sqlerrm <> 'Permintaan akses baru saja dikirim. Coba lagi setelah 24 jam.' then
      raise;
    end if;
end $$;

-- Batas berlaku per folder: folder lain tetap dapat diminta.
do $$
begin
  perform public.drive_request_folder_access(
    (select id from test_ids where key = 'folder_second'),
    (select id from test_ids where key = 'task_a')
  );
end $$;

do $$
begin
  perform public.drive_request_folder_access(
    (select id from test_ids where key = 'folder_shared'),
    (select id from test_ids where key = 'task_a')
  );

  raise exception 'Permintaan untuk folder yang sudah diakses seharusnya ditolak.';
exception
  when others then
    if sqlerrm <> 'Anda sudah memiliki akses ke folder ini.' then
      raise;
    end if;
end $$;

-- Pemilik menerima notifikasi permintaan akses.
select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'leader_a'),
    'role', 'authenticated'
  )::text,
  true
);

do $$
begin
  if not exists (
    select 1 from public.notifications
    where type = 'drive_access_requested'
      and user_id = (select id from test_ids where key = 'leader_a')
      and drive_folder_id = (select id from test_ids where key = 'folder_private')
      and task_id = (select id from test_ids where key = 'task_a')
  ) then
    raise exception 'Pemilik folder harus menerima notifikasi permintaan akses.';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Tempat sampah: status di_sampah, tautan tetap, pemulihan
-- ---------------------------------------------------------------------------

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'leader_a'),
    'role', 'authenticated'
  )::text,
  true
);

do $$
begin
  perform public.drive_soft_delete_folder(
    (select id from test_ids where key = 'folder_shared')
  );
end $$;

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'staff_a'),
    'role', 'authenticated'
  )::text,
  true
);

do $$
declare
  v_row record;
begin
  select * into v_row
  from public.task_folder_link_summary(
    (select id from test_ids where key = 'task_a')
  ) s
  where s.folder_id = (select id from test_ids where key = 'folder_shared');

  if v_row.status <> 'di_sampah'
    or v_row.folder_name <> 'Folder Bersama Baru'
    or v_row.workspace_id is not null
    or v_row.breadcrumb is not null
    or v_row.subfolder_count is not null
    or v_row.document_count is not null then
    raise exception 'Ringkasan di_sampah salah: %, %, %, %',
      v_row.status, v_row.folder_name, v_row.breadcrumb, v_row.subfolder_count;
  end if;
end $$;

-- Tautan tetap dapat dilepas saat folder di tempat sampah.
select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'leader_a'),
    'role', 'authenticated'
  )::text,
  true
);

do $$
declare
  v_deleted integer;
begin
  delete from public.task_folder_links
  where task_id = (select id from test_ids where key = 'task_c')
    and folder_id = (select id from test_ids where key = 'folder_visible_child');

  get diagnostics v_deleted = row_count;

  if v_deleted <> 1 then
    raise exception 'Tautan folder di tempat sampah harus dapat dilepas: %',
      v_deleted;
  end if;
end $$;

do $$
begin
  perform public.drive_restore_folder(
    (select id from test_ids where key = 'folder_shared'),
    (select id from test_ids where key = 'root_a')
  );
end $$;

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'staff_a'),
    'role', 'authenticated'
  )::text,
  true
);

do $$
declare
  v_row record;
begin
  select * into v_row
  from public.task_folder_link_summary(
    (select id from test_ids where key = 'task_a')
  ) s
  where s.folder_id = (select id from test_ids where key = 'folder_shared');

  if v_row.status <> 'tersedia'
    or v_row.breadcrumb is null
    or v_row.subfolder_count <> 1
    or v_row.document_count <> 1 then
    raise exception 'Pemulihan folder harus mengembalikan status tersedia: %, %',
      v_row.status, v_row.document_count;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Hapus permanen: tombstone, snapshot terakhir, dan lepas tautan
-- ---------------------------------------------------------------------------

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'leader_a'),
    'role', 'authenticated'
  )::text,
  true
);

do $$
begin
  perform public.drive_soft_delete_folder(
    (select id from test_ids where key = 'folder_shared')
  );
end $$;

do $$
begin
  perform public.drive_permanently_delete_folder(
    (select id from test_ids where key = 'folder_shared')
  );
end $$;

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'staff_a'),
    'role', 'authenticated'
  )::text,
  true
);

do $$
declare
  v_row record;
begin
  select * into v_row
  from public.task_folder_link_summary(
    (select id from test_ids where key = 'task_a')
  ) s
  where s.folder_id is null;

  if v_row.status <> 'dihapus'
    or v_row.folder_id is not null
    or v_row.folder_name <> 'Folder Bersama Baru'
    or v_row.workspace_id is not null
    or v_row.breadcrumb is not null then
    raise exception 'Tombstone hapus permanen salah: %, %, %',
      v_row.status, v_row.folder_id, v_row.folder_name;
  end if;
end $$;

do $$
declare
  v_deleted integer;
begin
  delete from public.task_folder_links
  where task_id = (select id from test_ids where key = 'task_a')
    and folder_id is null
    and folder_name_snapshot = 'Folder Bersama Baru';

  get diagnostics v_deleted = row_count;

  if v_deleted <> 1 then
    raise exception 'Tombstone harus dapat dilepas: %', v_deleted;
  end if;
end $$;

do $$
declare
  v_count integer;
begin
  select count(*) into v_count
  from public.task_folder_link_summary(
    (select id from test_ids where key = 'task_a')
  );

  if v_count <> 1 then
    raise exception 'Hanya tautan folder privat yang tersisa: %', v_count;
  end if;

  if exists (
    select 1 from public.task_activity
    where task_id = (select id from test_ids where key = 'task_a')
      and type = 'folder_unlink'
      and old_value = 'Folder Bersama Baru'
      and actor_id = (select id from test_ids where key = 'staff_a')
  ) is not true then
    raise exception 'Aktivitas lepas tombstone tidak tercatat.';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Audit: tautan dan permintaan akses
-- ---------------------------------------------------------------------------

reset role;

do $$
declare
  v_count integer;
begin
  select count(*) into v_count
  from public.audit_logs
  where action = 'create'
    and entity_type = 'task_folder_link'
    and entity_id = (select id from test_ids where key = 'link_shared')::text
    and unit_id = (select id from test_ids where key = 'unit_a');

  if v_count <> 1 then
    raise exception 'Audit tautkan folder tidak tercatat: %', v_count;
  end if;

  select count(*) into v_count
  from public.audit_logs
  where action = 'delete'
    and entity_type = 'task_folder_link'
    and old_values ->> 'folder_name_snapshot' = 'Folder Tujuan';

  if v_count <> 1 then
    raise exception 'Audit lepas tautan folder tidak tercatat: %', v_count;
  end if;

  select count(*) into v_count
  from public.audit_logs
  where action = 'access_request'
    and entity_type = 'drive_folder_access_request'
    and entity_id = (select id from test_ids where key = 'folder_private')::text
    and actor_id = (select id from test_ids where key = 'staff_b')
    and new_values ->> 'folder_name' = 'Folder Privat'
    and new_values ->> 'task_id' =
      (select id from test_ids where key = 'task_a')::text;

  if v_count <> 1 then
    raise exception 'Audit permintaan akses folder tidak tercatat: %', v_count;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Permintaan akses: semua pimpinan/admin aktif, tanpa fallback pembuat folder
-- ---------------------------------------------------------------------------

insert into test_ids (key, id) values
  ('pos_unit_plt', 'e0000000-0000-4000-8000-0000000000c4'),
  ('admin_a', 'e0000000-0000-4000-8000-000000000006'),
  ('admin_b', 'e0000000-0000-4000-8000-000000000007'),
  ('plt_a', 'e0000000-0000-4000-8000-000000000008'),
  ('folder_admin_only', 'e2000000-0000-4000-8000-000000000007'),
  ('folder_plt', 'e2000000-0000-4000-8000-000000000008');

insert into public.drive_folders (
  id, workspace_id, parent_id, name, created_by, inherits_permissions
)
values
  (
    (select id from test_ids where key = 'folder_admin_only'),
    (select id from test_ids where key = 'workspace_a'),
    (select id from test_ids where key = 'root_a'),
    'Folder Admin',
    (select id from test_ids where key = 'leader_a'),
    false
  ),
  (
    (select id from test_ids where key = 'folder_plt'),
    (select id from test_ids where key = 'workspace_a'),
    (select id from test_ids where key = 'root_a'),
    'Folder Plt',
    (select id from test_ids where key = 'leader_a'),
    false
  );

-- Dua admin tambahan memastikan resolusi penerima benar-benar jamak.
insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
  created_at, updated_at
)
values
  (
    '00000000-0000-0000-0000-000000000000',
    (select id from test_ids where key = 'admin_a'),
    'authenticated', 'authenticated', 'admin.a.tfl@weact.test', '',
    now(),
    jsonb_build_object(
      'provider', 'email',
      'providers', jsonb_build_array('email'),
      'weact_role', 'kepala_kantor'
    ),
    jsonb_build_object('full_name', 'Admin TFL A'),
    now(), now()
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    (select id from test_ids where key = 'admin_b'),
    'authenticated', 'authenticated', 'admin.b.tfl@weact.test', '',
    now(),
    jsonb_build_object(
      'provider', 'email',
      'providers', jsonb_build_array('email'),
      'weact_role', 'kepala_kantor'
    ),
    jsonb_build_object('full_name', 'Admin TFL B'),
    now(), now()
  );

-- Pimpinan unit periode lama berakhir: fallback ke seluruh admin aplikasi.
update public.org_memberships
set
  start_date = current_date - 2,
  end_date = current_date - 1
where user_id = (select id from test_ids where key = 'leader_a')
  and unit_id = (select id from test_ids where key = 'unit_a');

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'staff_a2'),
    'role', 'authenticated'
  )::text,
  true
);
set local role authenticated;

do $$
begin
  perform public.drive_request_folder_access(
    (select id from test_ids where key = 'folder_admin_only'),
    (select id from test_ids where key = 'task_a')
  );
end $$;

reset role;

do $$
declare
  v_expected integer;
  v_received integer;
begin
  select count(*) into v_expected
  from public.profiles p
  where p.role = 'kepala_kantor'
    and p.is_active;

  if v_expected < 2 then
    raise exception 'Fallback admin butuh minimal dua admin aktif: %', v_expected;
  end if;

  select count(*) into v_received
  from public.notifications n
  where n.type = 'drive_access_requested'
    and n.drive_folder_id =
      (select id from test_ids where key = 'folder_admin_only')
    and n.user_id in (
      select p.id from public.profiles p
      where p.role = 'kepala_kantor' and p.is_active
    );

  if v_received <> v_expected then
    raise exception 'Semua admin aktif harus menerima notifikasi: % dari %',
      v_received, v_expected;
  end if;

  -- Pembuat folder tidak lagi menjadi penerima cadangan.
  if exists (
    select 1 from public.notifications n
    where n.type = 'drive_access_requested'
      and n.drive_folder_id =
        (select id from test_ids where key = 'folder_admin_only')
      and n.user_id = (select id from test_ids where key = 'leader_a')
  ) then
    raise exception 'Pembuat folder seharusnya tidak menerima notifikasi.';
  end if;
end $$;

-- Plt. dengan periode aktif menjadi pemilik: admin tidak lagi menerima.
insert into public.positions (
  id, code, title, unit_id, scope, is_leader, is_acting
)
values (
  (select id from test_ids where key = 'pos_unit_plt'),
  'TEST-TFL-UNIT-PLT',
  'Plt. Pemimpin Unit Tautan A',
  (select id from test_ids where key = 'unit_a'),
  'unit',
  true,
  true
);

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
  created_at, updated_at
)
values (
  '00000000-0000-0000-0000-000000000000',
  (select id from test_ids where key = 'plt_a'),
  'authenticated', 'authenticated', 'plt.tfl@weact.test', '',
  now(),
  jsonb_build_object(
    'provider', 'email',
    'providers', jsonb_build_array('email'),
    'weact_role', 'kepala_bagian',
    'weact_unit_id', (select id from test_ids where key = 'unit_a')
  ),
  jsonb_build_object('full_name', 'Plt. Pemimpin TFL A'),
  now(), now()
);

insert into public.org_memberships (
  user_id, unit_id, team_id, position_id, is_primary, start_date, end_date
)
values (
  (select id from test_ids where key = 'plt_a'),
  (select id from test_ids where key = 'unit_a'),
  null,
  (select id from test_ids where key = 'pos_unit_plt'),
  false,
  current_date - 1,
  current_date + 365
);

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
  perform public.drive_request_folder_access(
    (select id from test_ids where key = 'folder_plt'),
    (select id from test_ids where key = 'task_a')
  );
end $$;

reset role;

do $$
begin
  if not exists (
    select 1 from public.notifications n
    where n.type = 'drive_access_requested'
      and n.drive_folder_id = (select id from test_ids where key = 'folder_plt')
      and n.user_id = (select id from test_ids where key = 'plt_a')
      and n.task_id = (select id from test_ids where key = 'task_a')
  ) then
    raise exception 'Plt. aktif harus menerima notifikasi permintaan akses.';
  end if;

  if exists (
    select 1 from public.notifications n
    where n.type = 'drive_access_requested'
      and n.drive_folder_id = (select id from test_ids where key = 'folder_plt')
      and n.user_id in (
        select p.id from public.profiles p
        where p.role = 'kepala_kantor' and p.is_active
      )
  ) then
    raise exception 'Admin tidak boleh menerima notifikasi saat Plt. aktif.';
  end if;

  if exists (
    select 1 from public.notifications n
    where n.type = 'drive_access_requested'
      and n.drive_folder_id = (select id from test_ids where key = 'folder_plt')
      and n.user_id = (select id from test_ids where key = 'leader_a')
  ) then
    raise exception 'Pemimpin kedaluwarsa tidak boleh menerima notifikasi.';
  end if;
end $$;

do $$
begin
  raise notice 'task_folder_links: semua pemeriksaan lulus';
end $$;

rollback;
