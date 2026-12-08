-- Bersihkan seed performa WeAct Drive dari dev.
--
-- Jalankan: npx supabase db query --remote=<ref> --yes --file supabase/seed/drive-performance-cleanup.sql

begin;

alter table public.drive_folders disable trigger audit_row_change;
alter table public.drive_files disable trigger audit_row_change;
alter table public.drive_file_versions disable trigger audit_row_change;
alter table public.drive_permissions disable trigger audit_row_change;
alter table public.drive_folders disable trigger drive_folders_before_delete;
alter table public.drive_files disable trigger drive_files_notify_permanent_delete;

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

alter table public.drive_folders enable trigger audit_row_change;
alter table public.drive_files enable trigger audit_row_change;
alter table public.drive_file_versions enable trigger audit_row_change;
alter table public.drive_permissions enable trigger audit_row_change;
alter table public.drive_folders enable trigger drive_folders_before_delete;
alter table public.drive_files enable trigger drive_files_notify_permanent_delete;

delete from public.org_memberships
where unit_id = 'dddddddd-0000-4000-8000-000000000001';
delete from public.positions
where id = 'dddddddd-0000-4000-8000-000000000002';
delete from public.units
where id = 'dddddddd-0000-4000-8000-000000000001';

commit;
