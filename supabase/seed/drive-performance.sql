-- Seed performa WeAct Drive (dev saja).
--
-- Membuat satu unit "Uji Performa Drive" dengan ~5.050 folder dan 50.000
-- berkas (masing-masing satu versi). Idempoten: data seed lama dibersihkan
-- lebih dulu. Bersihkan dengan supabase/seed/drive-performance-cleanup.sql.
--
-- Jalankan: npx supabase db query --remote=<ref> --yes --file supabase/seed/drive-performance.sql
-- Catatan: audit, notifikasi hapus, dan trigger nomor versi dinonaktifkan
-- selama seed agar tidak membanjiri activity_log dan notifications.

begin;

alter table public.drive_folders disable trigger audit_row_change;
alter table public.drive_files disable trigger audit_row_change;
alter table public.drive_file_versions disable trigger audit_row_change;
alter table public.drive_permissions disable trigger audit_row_change;
alter table public.drive_folders disable trigger drive_folders_before_delete;
alter table public.drive_files disable trigger drive_files_notify_permanent_delete;
alter table public.drive_file_versions disable trigger drive_file_versions_assign_number;
alter table public.drive_file_versions disable trigger drive_file_versions_set_current;

-- Bersihkan seed lama (berkas -> folder terdalam ke akar -> ruang kerja).
-- drive_purge membolehkan penghapusan izin tanpa pemilik dinamis.
select set_config('weact.drive_purge', 'on', true);

delete from public.drive_files
where workspace_id in (
  select id from public.drive_workspaces
  where unit_id = 'dddddddd-0000-4000-8000-000000000001'
);

do $$
begin
  loop
    delete from public.drive_folders f
    where f.workspace_id in (
        select id from public.drive_workspaces
        where unit_id = 'dddddddd-0000-4000-8000-000000000001'
      )
      and not exists (
        select 1 from public.drive_folders c where c.parent_id = f.id
      );

    exit when not found;
  end loop;
end $$;

delete from public.drive_workspaces
where unit_id = 'dddddddd-0000-4000-8000-000000000001';

select set_config('weact.drive_purge', 'off', true);

alter table public.drive_folders enable trigger drive_folders_before_delete;
alter table public.drive_files enable trigger drive_files_notify_permanent_delete;

-- Unit, jabatan, dan anggota pengukur.
insert into public.units (id, code, name, short_name, is_active)
values (
  'dddddddd-0000-4000-8000-000000000001',
  'DRIVE_PERF',
  'Uji Performa Drive',
  'PERF',
  true
)
on conflict (id) do update set
  code = excluded.code,
  name = excluded.name,
  short_name = excluded.short_name,
  is_active = true;

insert into public.positions (id, code, title, unit_id, scope, is_leader)
values (
  'dddddddd-0000-4000-8000-000000000002',
  'DRIVE_PERF_STAFF',
  'Pengukur Performa Drive',
  'dddddddd-0000-4000-8000-000000000001',
  'unit',
  false
)
on conflict (id) do update set
  title = excluded.title,
  unit_id = excluded.unit_id,
  scope = excluded.scope,
  is_leader = false,
  is_active = true;

delete from public.org_memberships
where unit_id = 'dddddddd-0000-4000-8000-000000000001';

insert into public.org_memberships (
  user_id, unit_id, position_id, is_primary, start_date
)
select
  coalesce(
    (
      select m.user_id
      from public.org_memberships m
      join public.positions p on p.id = m.position_id
      where p.scope = 'organization'
        and p.is_leader
        and m.start_date <= current_date
        and (m.end_date is null or m.end_date >= current_date)
      order by m.start_date desc
      limit 1
    ),
    (select id from public.profiles where is_active order by created_at limit 1)
  ),
  'dddddddd-0000-4000-8000-000000000001',
  'dddddddd-0000-4000-8000-000000000002',
  false,
  current_date - 1;

-- Ruang kerja unit + akar + izin unit (editor) dibuat oleh fungsi.
select public.drive_ensure_workspace_for_unit(
  'dddddddd-0000-4000-8000-000000000001'
);

-- Folder level 1: 50 folder.
with ws as (
  select w.id as workspace_id, r.id as root_id
  from public.drive_workspaces w
  join public.drive_folders r on r.workspace_id = w.id and r.parent_id is null
  where w.unit_id = 'dddddddd-0000-4000-8000-000000000001'
)
insert into public.drive_folders (id, workspace_id, parent_id, name, created_by)
select
  ('f0000000-0000-4000-8000-' || lpad((100000 + n)::text, 12, '0'))::uuid,
  ws.workspace_id,
  ws.root_id,
  'Folder ' || n,
  null
from generate_series(1, 50) n
cross join ws;

-- Folder level 2: 10 per level 1 => 500 folder.
with ws as (
  select w.id as workspace_id
  from public.drive_workspaces w
  where w.unit_id = 'dddddddd-0000-4000-8000-000000000001'
),
ids as (
  select k as n, 1 + (k - 1) / 10 as parent_n
  from generate_series(1, 500) k
)
insert into public.drive_folders (id, workspace_id, parent_id, name, created_by)
select
  ('f0000000-0000-4000-8000-' || lpad((100000 + 1000 + ids.n)::text, 12, '0'))::uuid,
  ws.workspace_id,
  ('f0000000-0000-4000-8000-' || lpad((100000 + ids.parent_n)::text, 12, '0'))::uuid,
  'Sub ' || ids.n,
  null
from ids
cross join ws;

-- Folder level 3: 9 per level 2 => 4.500 folder.
with ws as (
  select w.id as workspace_id
  from public.drive_workspaces w
  where w.unit_id = 'dddddddd-0000-4000-8000-000000000001'
),
ids as (
  select j as n, 1001 + (j - 1) / 9 as parent_num
  from generate_series(1, 4500) j
)
insert into public.drive_folders (id, workspace_id, parent_id, name, created_by)
select
  ('f0000000-0000-4000-8000-' || lpad((100000 + 2000 + ids.n)::text, 12, '0'))::uuid,
  ws.workspace_id,
  ('f0000000-0000-4000-8000-' || lpad((100000 + ids.parent_num)::text, 12, '0'))::uuid,
  'Bagian ' || ids.n,
  null
from ids
cross join ws;

-- 50.000 berkas: 10 per folder level 3 (45.000) + 10 per folder level 2 (5.000).
with ws as (
  select w.id as workspace_id
  from public.drive_workspaces w
  where w.unit_id = 'dddddddd-0000-4000-8000-000000000001'
),
perf_user as (
  select user_id
  from public.org_memberships
  where unit_id = 'dddddddd-0000-4000-8000-000000000001'
    and position_id = 'dddddddd-0000-4000-8000-000000000002'
  limit 1
),
ids as (
  select
    n,
    case
      when n <= 45000 then 2001 + (n - 1) / 10
      else 1001 + (n - 45001) / 10
    end as folder_num
  from generate_series(1, 50000) n
)
insert into public.drive_files (id, workspace_id, folder_id, name, owner_id)
select
  ('a0000000-0000-4000-8000-' || lpad((100000 + ids.n)::text, 12, '0'))::uuid,
  ws.workspace_id,
  ('f0000000-0000-4000-8000-' || lpad((100000 + ids.folder_num)::text, 12, '0'))::uuid,
  'Dokumen ' || ids.n || '.pdf',
  perf_user.user_id
from ids
cross join ws
cross join perf_user;

-- Satu versi per berkas, path objek <workspace>/<file>/<version>.
with ws as (
  select w.id as workspace_id
  from public.drive_workspaces w
  where w.unit_id = 'dddddddd-0000-4000-8000-000000000001'
),
perf_user as (
  select user_id
  from public.org_memberships
  where unit_id = 'dddddddd-0000-4000-8000-000000000001'
    and position_id = 'dddddddd-0000-4000-8000-000000000002'
  limit 1
)
insert into public.drive_file_versions (
  id, file_id, version_number, storage_bucket, storage_path,
  file_name, size, mime_type, uploaded_by
)
select
  ('b0000000-0000-4000-8000-' || lpad((100000 + n)::text, 12, '0'))::uuid,
  ('a0000000-0000-4000-8000-' || lpad((100000 + n)::text, 12, '0'))::uuid,
  1,
  'drive',
  ws.workspace_id::text
    || '/'
    || ('a0000000-0000-4000-8000-' || lpad((100000 + n)::text, 12, '0'))
    || '/'
    || ('b0000000-0000-4000-8000-' || lpad((100000 + n)::text, 12, '0')),
  'Dokumen ' || n || '.pdf',
  1024,
  'application/pdf',
  perf_user.user_id
from generate_series(1, 50000) n
cross join ws
cross join perf_user;

-- Versi terkini setiap berkas.
select set_config('weact.drive_version_update', 'on', true);

update public.drive_files f
set current_version_id = v.id
from public.drive_file_versions v
where v.file_id = f.id
  and f.workspace_id in (
    select id from public.drive_workspaces
    where unit_id = 'dddddddd-0000-4000-8000-000000000001'
  );

select set_config('weact.drive_version_update', 'off', true);

alter table public.drive_folders enable trigger audit_row_change;
alter table public.drive_files enable trigger audit_row_change;
alter table public.drive_file_versions enable trigger audit_row_change;
alter table public.drive_permissions enable trigger audit_row_change;
alter table public.drive_folders enable trigger drive_folders_before_delete;
alter table public.drive_files enable trigger drive_files_notify_permanent_delete;
alter table public.drive_file_versions enable trigger drive_file_versions_assign_number;
alter table public.drive_file_versions enable trigger drive_file_versions_set_current;

analyze public.drive_folders;
analyze public.drive_files;
analyze public.drive_file_versions;
analyze public.drive_permissions;

commit;
