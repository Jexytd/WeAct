-- Uji pembuatan folder dari tugas: RPC atomik (folder + tautan), validasi
-- akses, bentrok nama dengan saran akhiran, rollback saat tautan gagal, dan
-- pewarisan izin folder induk.
--
-- Dijalankan pada database development di dalam transaksi yang selalu
-- di-rollback:
--
--   npx supabase db query --remote=jcwzzbhnnogniygqcapn --yes \
--     --file supabase/tests/task_folder_create_link.sql

begin;

create temp table test_ids (
  key text primary key,
  id uuid not null
) on commit drop;

grant select, insert on test_ids to authenticated;

insert into test_ids (key, id) values
  ('unit_a', 'e4000000-0000-4000-8000-0000000000a1'),
  ('unit_b', 'e4000000-0000-4000-8000-0000000000b1'),
  ('pos_leader_a', 'e4000000-0000-4000-8000-0000000000c1'),
  ('pos_staff_a', 'e4000000-0000-4000-8000-0000000000c2'),
  ('pos_staff_b', 'e4000000-0000-4000-8000-0000000000c3'),
  ('leader_a', 'e4000000-0000-4000-8000-000000000001'),
  ('staff_a', 'e4000000-0000-4000-8000-000000000002'),
  ('staff_a2', 'e4000000-0000-4000-8000-000000000003'),
  ('staff_b', 'e4000000-0000-4000-8000-000000000004'),
  ('task_a', 'e5000000-0000-4000-8000-000000000001'),
  ('folder_conflict', 'e6000000-0000-4000-8000-000000000001'),
  ('folder_viewer', 'e6000000-0000-4000-8000-000000000002');

-- ---------------------------------------------------------------------------
-- Persiapan: unit, jabatan, pengguna, tugas
-- ---------------------------------------------------------------------------

insert into public.units (id, code, name, short_name, parent_id)
values
  (
    (select id from test_ids where key = 'unit_a'),
    'TEST-TFCL-UNIT-A',
    'Unit Buat Folder A',
    'TFCL A',
    null
  ),
  (
    (select id from test_ids where key = 'unit_b'),
    'TEST-TFCL-UNIT-B',
    'Unit Buat Folder B',
    'TFCL B',
    null
  );

insert into public.positions (id, code, title, unit_id, scope, is_leader)
values
  (
    (select id from test_ids where key = 'pos_leader_a'),
    'TEST-TFCL-LEADER-A',
    'Pemimpin Unit Buat Folder A',
    (select id from test_ids where key = 'unit_a'),
    'unit',
    true
  ),
  (
    (select id from test_ids where key = 'pos_staff_a'),
    'TEST-TFCL-STAFF-A',
    'Staf Unit Buat Folder A',
    (select id from test_ids where key = 'unit_a'),
    'unit',
    false
  ),
  (
    (select id from test_ids where key = 'pos_staff_b'),
    'TEST-TFCL-STAFF-B',
    'Staf Unit Buat Folder B',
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
    'authenticated', 'authenticated', 'pemimpin.tfcl@weact.test', '',
    now(),
    jsonb_build_object(
      'provider', 'email',
      'providers', jsonb_build_array('email'),
      'weact_role', 'kepala_bagian',
      'weact_unit_id', (select id from test_ids where key = 'unit_a')
    ),
    jsonb_build_object('full_name', 'Pemimpin TFCL A'),
    now(), now()
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    (select id from test_ids where key = 'staff_a'),
    'authenticated', 'authenticated', 'staf.tfcl@weact.test', '',
    now(),
    jsonb_build_object(
      'provider', 'email',
      'providers', jsonb_build_array('email'),
      'weact_role', 'staf',
      'weact_unit_id', (select id from test_ids where key = 'unit_a')
    ),
    jsonb_build_object('full_name', 'Staf TFCL A'),
    now(), now()
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    (select id from test_ids where key = 'staff_a2'),
    'authenticated', 'authenticated', 'staf2.tfcl@weact.test', '',
    now(),
    jsonb_build_object(
      'provider', 'email',
      'providers', jsonb_build_array('email'),
      'weact_role', 'staf',
      'weact_unit_id', (select id from test_ids where key = 'unit_a')
    ),
    jsonb_build_object('full_name', 'Staf TFCL A2'),
    now(), now()
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    (select id from test_ids where key = 'staff_b'),
    'authenticated', 'authenticated', 'staf.tfcl.b@weact.test', '',
    now(),
    jsonb_build_object(
      'provider', 'email',
      'providers', jsonb_build_array('email'),
      'weact_role', 'staf',
      'weact_unit_id', (select id from test_ids where key = 'unit_b')
    ),
    jsonb_build_object('full_name', 'Staf TFCL B'),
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
    (select id from test_ids where key = 'pos_leader_a'),
    true,
    current_date
  ),
  (
    (select id from test_ids where key = 'staff_a'),
    (select id from test_ids where key = 'unit_a'),
    null,
    (select id from test_ids where key = 'pos_staff_a'),
    true,
    current_date
  ),
  (
    (select id from test_ids where key = 'staff_a2'),
    (select id from test_ids where key = 'unit_a'),
    null,
    (select id from test_ids where key = 'pos_staff_a'),
    false,
    current_date
  ),
  (
    (select id from test_ids where key = 'staff_b'),
    (select id from test_ids where key = 'unit_b'),
    null,
    (select id from test_ids where key = 'pos_staff_b'),
    true,
    current_date
  );

insert into public.tasks (id, title, unit_id, creator_id, assignee_id)
values (
  (select id from test_ids where key = 'task_a'),
  'Tugas Buat Folder',
  (select id from test_ids where key = 'unit_a'),
  (select id from test_ids where key = 'leader_a'),
  (select id from test_ids where key = 'staff_a')
);

-- staff_a2 dapat mengubah tugas lewat kolaborasi, tetapi hanya viewer pada
-- folder induk di unit B.
insert into public.task_collaborators (task_id, profile_id, added_by)
values (
  (select id from test_ids where key = 'task_a'),
  (select id from test_ids where key = 'staff_a2'),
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

insert into test_ids (key, id)
select 'root_b', f.id
from public.drive_folders f
where f.workspace_id = (select id from test_ids where key = 'workspace_b')
  and f.parent_id is null;

-- Folder yang sudah ada untuk menguji bentrok nama.
insert into public.drive_folders (
  id, workspace_id, parent_id, name, created_by
)
values (
  (select id from test_ids where key = 'folder_conflict'),
  (select id from test_ids where key = 'workspace_a'),
  (select id from test_ids where key = 'root_a'),
  'Rapat',
  (select id from test_ids where key = 'leader_a')
);

-- Folder induk di unit B yang hanya dapat dilihat staff_a2.
insert into public.drive_folders (
  id, workspace_id, parent_id, name, created_by
)
values (
  (select id from test_ids where key = 'folder_viewer'),
  (select id from test_ids where key = 'workspace_b'),
  (select id from test_ids where key = 'root_b'),
  'Folder Hanya Lihat',
  (select id from test_ids where key = 'leader_a')
);

insert into public.drive_permissions (
  workspace_id, folder_id, principal_type, principal_id, role, granted_by
)
values (
  (select id from test_ids where key = 'workspace_b'),
  (select id from test_ids where key = 'folder_viewer'),
  'user',
  (select id from test_ids where key = 'staff_a2'),
  'viewer',
  (select id from test_ids where key = 'leader_a')
);

-- ---------------------------------------------------------------------------
-- Berhasil: folder + tautan dalam satu RPC, nama & deskripsi tersimpan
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

do $$
declare
  v_result record;
  v_folder public.drive_folders;
  v_link public.task_folder_links;
begin
  select * into v_result
  from public.create_task_drive_folder(
    (select id from test_ids where key = 'task_a'),
    (select id from test_ids where key = 'root_a'),
    'Rapat Mingguan',
    'Arsip rapat mingguan tim.'
  );

  if v_result.link_id is null or v_result.folder_id is null then
    raise exception 'RPC tidak mengembalikan folder dan tautan.';
  end if;

  insert into test_ids (key, id) values
    ('folder_created', v_result.folder_id),
    ('link_created', v_result.link_id);

  select * into v_folder from public.drive_folders
  where id = v_result.folder_id;

  if v_folder.name <> 'Rapat Mingguan'
    or v_folder.description <> 'Arsip rapat mingguan tim.'
    or v_folder.parent_id <> (select id from test_ids where key = 'root_a')
    or v_folder.workspace_id <> (select id from test_ids where key = 'workspace_a')
    or v_folder.created_by <> (select id from test_ids where key = 'leader_a')
    or not v_folder.inherits_permissions then
    raise exception 'Folder baru tidak sesuai: %', row_to_json(v_folder);
  end if;

  select * into v_link from public.task_folder_links
  where id = v_result.link_id;

  if v_link.task_id <> (select id from test_ids where key = 'task_a')
    or v_link.folder_id <> v_result.folder_id
    or v_link.linked_by <> (select id from test_ids where key = 'leader_a') then
    raise exception 'Tautan baru tidak sesuai: %', row_to_json(v_link);
  end if;

  if v_link.folder_name_snapshot <> 'Rapat Mingguan' then
    raise exception 'Snapshot nama folder tidak terisi.';
  end if;
end $$;

reset role;

-- Tanpa baris izin baru: folder mewarisi izin induk.
do $$
declare
  v_count integer;
  v_role public.drive_role;
begin
  select count(*) into v_count
  from public.drive_permissions
  where folder_id = (select id from test_ids where key = 'folder_created');

  if v_count <> 0 then
    raise exception 'Folder baru tidak boleh membuat baris izin: %', v_count;
  end if;

  v_role := public.drive_effective_role(
    (select id from test_ids where key = 'staff_a'),
    (select id from test_ids where key = 'folder_created'),
    null
  );

  if v_role <> 'contributor' then
    raise exception 'Izin induk tidak diwarisi, peran: %', v_role;
  end if;
end $$;

-- Aktivitas khusus "membuat dan menautkan", bukan tautan biasa.
do $$
declare
  v_created integer;
  v_linked integer;
begin
  select count(*) into v_created
  from public.task_activity
  where task_id = (select id from test_ids where key = 'task_a')
    and type = 'folder_create_link'
    and new_value = 'Rapat Mingguan';

  if v_created <> 1 then
    raise exception 'Aktivitas folder_create_link tidak tercatat: %', v_created;
  end if;

  select count(*) into v_linked
  from public.task_activity
  where task_id = (select id from test_ids where key = 'task_a')
    and type = 'folder_link'
    and new_value = 'Rapat Mingguan';

  if v_linked <> 0 then
    raise exception 'Trigger tidak boleh mencatat folder_link biasa.';
  end if;
end $$;

-- Audit pembuatan folder dan tautan.
do $$
begin
  if not exists (
    select 1 from public.audit_logs
    where entity_type = 'drive_folder'
      and action = 'create'
      and entity_id = (select id from test_ids where key = 'folder_created')::text
  ) then
    raise exception 'Audit pembuatan folder tidak tercatat.';
  end if;

  if not exists (
    select 1 from public.audit_logs
    where entity_type = 'task_folder_link'
      and action = 'create'
      and entity_id = (select id from test_ids where key = 'link_created')::text
  ) then
    raise exception 'Audit tautan folder tidak tercatat.';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Bentrok nama: ditolak, tidak membuat folder/tautan, dan menyarankan (2)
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

do $$
declare
  v_error text;
  v_folders integer;
  v_links integer;
begin
  begin
    perform public.create_task_drive_folder(
      (select id from test_ids where key = 'task_a'),
      (select id from test_ids where key = 'root_a'),
      'rapat',
      null
    );

    raise exception 'Nama bentrok seharusnya ditolak.';
  exception
    when others then
      v_error := sqlerrm;

      if v_error = 'Nama bentrok seharusnya ditolak.' then
        raise;
      end if;
  end;

  if v_error not like 'Nama "rapat" sudah dipakai di folder ini.%' then
    raise exception 'Pesan bentrok tidak sesuai: %', v_error;
  end if;

  if v_error not like '%Coba "rapat (2)"%' then
    raise exception 'Pesan bentrok tidak menyarankan akhiran (2): %', v_error;
  end if;

  select count(*) into v_folders
  from public.drive_folders
  where parent_id = (select id from test_ids where key = 'root_a')
    and lower(name) = 'rapat';

  if v_folders <> 1 then
    raise exception 'Bentrok nama meninggalkan folder tambahan: %', v_folders;
  end if;

  select count(*) into v_links
  from public.task_folder_links
  where task_id = (select id from test_ids where key = 'task_a')
    and folder_name_snapshot = 'rapat';

  if v_links <> 0 then
    raise exception 'Bentrok nama meninggalkan tautan: %', v_links;
  end if;
end $$;

reset role;

-- ---------------------------------------------------------------------------
-- Viewer pada folder induk ditolak meskipun dapat mengubah tugas
-- ---------------------------------------------------------------------------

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
declare
  v_error text;
  v_count integer;
begin
  if not public.can_edit_task((select id from test_ids where key = 'task_a')) then
    raise exception 'Prasyarat uji gagal: staff_a2 harus dapat mengubah tugas.';
  end if;

  begin
    perform public.create_task_drive_folder(
      (select id from test_ids where key = 'task_a'),
      (select id from test_ids where key = 'folder_viewer'),
      'Folder Viewer',
      null
    );

    raise exception 'Viewer seharusnya ditolak.';
  exception
    when others then
      v_error := sqlerrm;

      if v_error = 'Viewer seharusnya ditolak.' then
        raise;
      end if;
  end;

  if v_error <> 'Anda tidak memiliki akses untuk membuat folder di sini.' then
    raise exception 'Pesan penolakan viewer tidak sesuai: %', v_error;
  end if;

  select count(*) into v_count
  from public.drive_folders
  where parent_id = (select id from test_ids where key = 'folder_viewer')
    and name = 'Folder Viewer';

  if v_count <> 0 then
    raise exception 'Viewer berhasil membuat folder: %', v_count;
  end if;
end $$;

reset role;

-- ---------------------------------------------------------------------------
-- Rollback: bila penautan gagal, folder baru tidak tertinggal
-- ---------------------------------------------------------------------------

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'leader_a'),
    'role', 'authenticated'
  )::text,
  true
);

create or replace function public.test_fail_task_folder_link()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'Simulasi penautan gagal.';
end;
$$;

create trigger test_fail_task_folder_link
  before insert on public.task_folder_links
  for each row execute function public.test_fail_task_folder_link();

set local role authenticated;

do $$
declare
  v_error text;
  v_count integer;
begin
  begin
    perform public.create_task_drive_folder(
      (select id from test_ids where key = 'task_a'),
      (select id from test_ids where key = 'root_a'),
      'Folder Rollback',
      null
    );

    raise exception 'Penautan gagal seharusnya membatalkan RPC.';
  exception
    when others then
      v_error := sqlerrm;

      if v_error = 'Penautan gagal seharusnya membatalkan RPC.' then
        raise;
      end if;
  end;

  if v_error <> 'Simulasi penautan gagal.' then
    raise exception 'Pesan kegagalan tautan tidak sesuai: %', v_error;
  end if;
end $$;

reset role;

drop trigger test_fail_task_folder_link on public.task_folder_links;
drop function public.test_fail_task_folder_link();

do $$
declare
  v_count integer;
begin
  select count(*) into v_count
  from public.drive_folders
  where parent_id = (select id from test_ids where key = 'root_a')
    and name = 'Folder Rollback';

  if v_count <> 0 then
    raise exception 'Folder tertinggal setelah tautan gagal: %', v_count;
  end if;
end $$;

rollback;
