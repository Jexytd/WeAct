-- Migrasi dokumen lama ke WeAct Drive.
--
-- Sifat:
-- - idempoten: UUID lama dipertahankan dan on conflict do nothing;
-- - tidak menghapus tabel/bucket lama (masa transisi read-only);
-- - melaporkan jumlah sebelum dan sesudah;
-- - mencatat konflik nama yang diganti otomatis.
--
-- Fungsi ini aman dijalankan ulang. Produksi tidak memiliki dokumen lama,
-- sehingga hasilnya no-op.

create table if not exists public.drive_migration_conflicts (
  id bigint generated always as identity primary key,
  source text not null check (source in ('folder', 'file')),
  source_id uuid not null,
  workspace_id uuid references public.drive_workspaces (id) on delete set null,
  folder_id uuid references public.drive_folders (id) on delete set null,
  original_name text not null,
  new_name text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.drive_migration_runs (
  id bigint generated always as identity primary key,
  run_at timestamptz not null default clock_timestamp(),
  report jsonb not null,
  conflicts integer not null default 0
);

revoke all on public.drive_migration_conflicts from anon, authenticated;
revoke all on public.drive_migration_runs from anon, authenticated;

create or replace function public.drive_migration_pick_name(
  p_workspace uuid,
  p_parent uuid,
  p_desired text,
  p_folder uuid,
  p_file uuid,
  p_max integer
)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_base text;
  v_candidate text;
  v_index integer := 1;
  v_suffix text;
begin
  v_base := left(btrim(coalesce(p_desired, '')), p_max);

  if v_base = '' then
    v_base := 'Tanpa nama';
  end if;

  v_candidate := v_base;

  loop
    exit when not exists (
      select 1
      from public.drive_folders f
      where f.workspace_id = p_workspace
        and f.parent_id is not distinct from p_parent
        and f.deleted_at is null
        and f.id <> coalesce(p_folder, '00000000-0000-0000-0000-000000000000'::uuid)
        and lower(f.name) = lower(v_candidate)
    )
    and not exists (
      select 1
      from public.drive_files df
      where df.workspace_id = p_workspace
        and df.folder_id = p_parent
        and df.deleted_at is null
        and df.id <> coalesce(p_file, '00000000-0000-0000-0000-000000000000'::uuid)
        and lower(df.name) = lower(v_candidate)
    );

    v_index := v_index + 1;
    v_suffix := ' (' || v_index || ')';
    v_candidate := left(v_base, greatest(p_max - char_length(v_suffix), 1)) || v_suffix;

    if v_index > 999 then
      v_candidate := left(v_base, greatest(p_max - 9, 1)) || ' ' ||
        substr(gen_random_uuid()::text, 1, 8);
      exit;
    end if;
  end loop;

  return v_candidate;
end;
$$;

create or replace function public.migrate_documents_to_drive()
returns table (metric text, before_count bigint, after_count bigint)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_unit record;
  v_team record;
  v_folder record;
  v_doc record;
  v_workspace uuid;
  v_root uuid;
  v_parent uuid;
  v_name text;
  v_conflicts_before bigint;
  v_conflicts_after bigint;
  v_before_folders bigint;
  v_before_documents bigint;
  v_before_versions bigint;
  v_before_links bigint;
  v_before_objects bigint;
  v_after_folders bigint;
  v_after_documents bigint;
  v_after_versions bigint;
  v_after_links bigint;
  v_after_objects bigint;
begin
  perform set_config('weact.drive_migration', 'on', true);
  perform set_config('weact.drive_skip_touch', 'on', true);

  select count(*) into v_conflicts_before from public.drive_migration_conflicts;

  select count(*) into v_before_folders from public.doc_folders;
  select count(*) into v_before_documents from public.documents;
  select count(*) into v_before_versions from public.document_versions;
  select count(*) into v_before_links from public.task_documents;
  select count(*) into v_before_objects
  from storage.objects
  where bucket_id = 'documents';

  -- Ruang kerja untuk semua unit dan tim aktif, plus Pimpinan.
  perform public.drive_ensure_leadership_workspace();

  for v_unit in select u.id from public.units u where u.is_active loop
    perform public.drive_ensure_workspace_for_unit(v_unit.id);
  end loop;

  for v_team in select t.id from public.teams t where t.is_active loop
    perform public.drive_ensure_workspace_for_team(v_team.id);
  end loop;

  -- Unit nonaktif yang masih memiliki dokumen tetap mendapat workspace agar
  -- arsip lama tidak hilang.
  for v_unit in
    select distinct f.unit_id
    from public.doc_folders f
    where not exists (
      select 1 from public.drive_workspaces w
      where w.kind = 'unit' and w.unit_id = f.unit_id
    )
  loop
    perform public.drive_ensure_workspace_for_unit(v_unit.id);
  end loop;

  -- Folder lama menjadi folder di bawah akar workspace unit. UUID
  -- dipertahankan agar tautan/route lama tetap valid.
  for v_folder in
    with recursive tree as (
      select f.id, 0 as depth
      from public.doc_folders f
      where f.parent_id is null
      union all
      select child.id, parent.depth + 1
      from public.doc_folders child
      join tree parent on child.parent_id = parent.id
    )
    select
      f.id,
      f.unit_id,
      f.parent_id,
      f.name,
      f.created_by,
      f.created_at,
      coalesce(t.depth, 100000) as depth
    from public.doc_folders f
    left join tree t on t.id = f.id
    order by coalesce(t.depth, 100000), f.created_at, f.id
  loop
    if exists (
      select 1 from public.drive_folders df where df.id = v_folder.id
    ) then
      continue;
    end if;

    select w.id into v_workspace
    from public.drive_workspaces w
    where w.kind = 'unit' and w.unit_id = v_folder.unit_id;

    if v_workspace is null then
      v_workspace := public.drive_ensure_workspace_for_unit(v_folder.unit_id);
    end if;

    select f.id into v_root
    from public.drive_folders f
    where f.workspace_id = v_workspace and f.parent_id is null;

    v_parent := null;

    if v_folder.parent_id is not null then
      select f.id into v_parent
      from public.drive_folders f
      where f.id = v_folder.parent_id;
    end if;

    v_parent := coalesce(v_parent, v_root);

    v_name := public.drive_migration_pick_name(
      v_workspace, v_parent, v_folder.name, v_folder.id, null, 120
    );

    insert into public.drive_folders (
      id, workspace_id, parent_id, name, created_by,
      inherits_permissions, created_at, updated_at
    )
    values (
      v_folder.id, v_workspace, v_parent, v_name, v_folder.created_by,
      true, v_folder.created_at, v_folder.created_at
    )
    on conflict (id) do nothing;

    if v_name is distinct from v_folder.name then
      insert into public.drive_migration_conflicts (
        source, source_id, workspace_id, folder_id, original_name, new_name
      )
      values (
        'folder', v_folder.id, v_workspace, v_folder.id,
        v_folder.name, v_name
      );
    end if;
  end loop;

  -- Dokumen lama menjadi berkas Drive. Versi dimasukkan setelah semua berkas.
  for v_doc in
    select d.*, f.unit_id
    from public.documents d
    join public.doc_folders f on f.id = d.folder_id
    order by d.created_at, d.id
  loop
    if exists (
      select 1 from public.drive_files df where df.id = v_doc.id
    ) then
      continue;
    end if;

    select w.id into v_workspace
    from public.drive_workspaces w
    where w.kind = 'unit' and w.unit_id = v_doc.unit_id;

    if v_workspace is null then
      v_workspace := public.drive_ensure_workspace_for_unit(v_doc.unit_id);
    end if;

    select f.id into v_parent
    from public.drive_folders f
    where f.id = v_doc.folder_id;

    if v_parent is null then
      select f.id into v_parent
      from public.drive_folders f
      where f.workspace_id = v_workspace and f.parent_id is null;
    end if;

    v_name := public.drive_migration_pick_name(
      v_workspace, v_parent, v_doc.title, null, v_doc.id, 255
    );

    insert into public.drive_files (
      id, workspace_id, folder_id, name, description, owner_id,
      created_at, updated_at, deleted_at
    )
    values (
      v_doc.id, v_workspace, v_parent, v_name, v_doc.description, v_doc.created_by,
      v_doc.created_at, v_doc.updated_at, v_doc.deleted_at
    )
    on conflict (id) do nothing;

    if v_name is distinct from v_doc.title then
      insert into public.drive_migration_conflicts (
        source, source_id, workspace_id, folder_id, original_name, new_name
      )
      values (
        'file', v_doc.id, v_workspace, v_parent,
        v_doc.title, v_name
      );
    end if;
  end loop;

  -- Versi lama mempertahankan bucket dan path agar objek tidak perlu disalin.
  for v_doc in
    select v.*
    from public.document_versions v
    where not exists (
      select 1 from public.drive_file_versions x where x.id = v.id
    )
    order by v.document_id, v.version_number
  loop
    insert into public.drive_file_versions (
      id, file_id, version_number, storage_bucket, storage_path,
      file_name, size, mime_type, uploaded_by, note, created_at
    )
    values (
      v_doc.id, v_doc.document_id, v_doc.version_number, 'documents',
      v_doc.file_path, v_doc.file_name, v_doc.size, v_doc.mime_type,
      v_doc.uploaded_by, v_doc.note, v_doc.created_at
    )
    on conflict (id) do nothing;
  end loop;

  -- Pertahankan versi terkini lama jika berbeda dari versi terakhir.
  perform set_config('weact.drive_version_update', 'on', true);

  update public.drive_files df
  set current_version_id = d.current_version_id
  from public.documents d
  where df.id = d.id
    and d.current_version_id is not null
    and df.current_version_id is distinct from d.current_version_id;

  perform set_config('weact.drive_version_update', 'off', true);

  -- Kreator lama menjadi editor eksplisit pada folder/berkas hasil migrasi.
  insert into public.drive_permissions (
    workspace_id, folder_id, principal_type, principal_id, role, granted_by
  )
  select f.workspace_id, f.id, 'user', f.created_by, 'editor', null
  from public.drive_folders f
  join public.doc_folders old on old.id = f.id
  where f.parent_id is not null
  on conflict do nothing;

  insert into public.drive_permissions (
    workspace_id, file_id, principal_type, principal_id, role, granted_by
  )
  select df.workspace_id, df.id, 'user', df.owner_id, 'editor', null
  from public.drive_files df
  join public.documents d on d.id = df.id
  on conflict do nothing;

  -- Tautan dokumen ke tugas.
  insert into public.task_file_links (
    task_id, file_id, version_id, linked_by, share_with_task_viewers
  )
  select td.task_id, td.document_id, null, null, false
  from public.task_documents td
  join public.drive_files df on df.id = td.document_id
  on conflict (task_id, file_id) do nothing;

  select count(*) into v_after_folders
  from public.drive_folders f
  where f.id in (select id from public.doc_folders);

  select count(*) into v_after_documents
  from public.drive_files df
  where df.id in (select id from public.documents);

  select count(*) into v_after_versions
  from public.drive_file_versions v
  where v.id in (select id from public.document_versions);

  select count(*) into v_after_links
  from public.task_file_links l
  where exists (
    select 1
    from public.task_documents td
    where td.task_id = l.task_id and td.document_id = l.file_id
  );

  select count(*) into v_after_objects
  from storage.objects
  where bucket_id = 'documents';

  select count(*) into v_conflicts_after from public.drive_migration_conflicts;

  insert into public.drive_migration_runs (report, conflicts)
  values (
    jsonb_build_array(
      jsonb_build_object('metric', 'doc_folders', 'before', v_before_folders, 'after', v_after_folders),
      jsonb_build_object('metric', 'documents', 'before', v_before_documents, 'after', v_after_documents),
      jsonb_build_object('metric', 'document_versions', 'before', v_before_versions, 'after', v_after_versions),
      jsonb_build_object('metric', 'task_documents', 'before', v_before_links, 'after', v_after_links),
      jsonb_build_object('metric', 'storage_documents', 'before', v_before_objects, 'after', v_after_objects)
    ),
    (v_conflicts_after - v_conflicts_before)::integer
  );

  perform set_config('weact.drive_version_update', 'off', true);
  perform set_config('weact.drive_skip_touch', 'off', true);
  perform set_config('weact.drive_migration', 'off', true);

  return query
  select *
  from (
    values
      ('doc_folders', v_before_folders, v_after_folders),
      ('documents', v_before_documents, v_after_documents),
      ('document_versions', v_before_versions, v_after_versions),
      ('task_documents', v_before_links, v_after_links),
      ('storage_documents', v_before_objects, v_after_objects)
  ) as report (metric, before_count, after_count);
end;
$$;

revoke all on function public.migrate_documents_to_drive()
  from public, anon, authenticated;
revoke all on function public.drive_migration_pick_name(
  uuid, uuid, text, uuid, uuid, integer
) from public, anon, authenticated;

select public.migrate_documents_to_drive();
