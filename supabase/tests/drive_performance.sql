-- Uji performa WeAct Drive pada data seed 50.000 berkas / 5.051 folder.
--
-- Prasyarat: jalankan supabase/seed/drive-performance.sql lebih dulu.
-- Dijalankan pada database development di dalam transaksi yang selalu
-- di-rollback:
--
--   npx supabase db query --remote=jcwzzbhnnogniygqcapn --yes \
--     --file supabase/tests/drive_performance.sql
--
-- Target: setiap kueri utama < 200 ms sebagai anggota unit (RLS aktif).

begin;

create temp table perf_ids on commit drop as
select
  (
    select m.user_id
    from public.org_memberships m
    where m.unit_id = 'dddddddd-0000-4000-8000-000000000001'
      and m.position_id = 'dddddddd-0000-4000-8000-000000000002'
    limit 1
  ) as user_id,
  (
    select w.id
    from public.drive_workspaces w
    where w.unit_id = 'dddddddd-0000-4000-8000-000000000001'
  ) as workspace_id,
  (
    select f.id
    from public.drive_folders f
    join public.drive_workspaces w on w.id = f.workspace_id
    where w.unit_id = 'dddddddd-0000-4000-8000-000000000001'
      and f.parent_id is null
  ) as root_id,
  'f0000000-0000-4000-8000-000000102001'::uuid as deep_folder;

create temp table perf_results (
  test text,
  ms numeric,
  rows integer
) on commit drop;

grant select on perf_ids to authenticated;
grant insert, select on perf_results to authenticated;

do $$
begin
  if (select count(*) from perf_ids) <> 1
    or (select user_id from perf_ids) is null
    or (select workspace_id from perf_ids) is null then
    raise exception 'Seed performa belum dijalankan.';
  end if;
end $$;

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select user_id from perf_ids),
    'role', 'authenticated'
  )::text,
  true
);

set local role authenticated;

do $$
declare
  v_user uuid;
  v_workspace uuid;
  v_root uuid;
  v_deep uuid;
  v_plan json;
  v_ms numeric;
  v_count integer;
  v_sql text;
  c_target constant numeric := 200;
begin
  select user_id, workspace_id, root_id, deep_folder
  into v_user, v_workspace, v_root, v_deep
  from perf_ids;

  -- 1. Peran efektif pada folder terdalam (3 tingkat + izin unit).
  perform public.drive_effective_role(v_user, v_deep, null);

  execute format(
    'explain (analyze, format json) '
    'select public.drive_effective_role(%L::uuid, %L::uuid, null)',
    v_user, v_deep
  )
  into v_plan;

  v_ms := (v_plan -> 0 ->> 'Execution Time')::numeric;
  insert into perf_results values ('peran efektif folder terdalam', v_ms, 1);

  if v_ms >= c_target then
    raise exception 'Peran efektif terlalu lambat: % ms (target < % ms)', v_ms, c_target;
  end if;

  -- 2. Daftar folder pada akar ruang kerja (50 folder).
  v_sql := format(
    'select f.id, f.name, f.updated_at '
    'from public.drive_folders f '
    'where f.parent_id = %L::uuid and f.deleted_at is null '
    'order by lower(f.name), f.id limit 200',
    v_root
  );

  execute v_sql;
  execute format('select count(*) from (%s) q', v_sql) into v_count;
  execute 'explain (analyze, format json) ' || v_sql into v_plan;
  v_ms := (v_plan -> 0 ->> 'Execution Time')::numeric;
  insert into perf_results values ('daftar folder akar', v_ms, v_count);

  if v_count <> 50 then
    raise exception 'Daftar folder akar harus 50 baris, hasil: %', v_count;
  end if;
  if v_ms >= c_target then
    raise exception 'Daftar folder terlalu lambat: % ms (target < % ms)', v_ms, c_target;
  end if;

  -- 3. Daftar berkas pada folder terdalam (10 berkas).
  v_sql := format(
    'select f.id, f.name, f.updated_at '
    'from public.drive_files f '
    'where f.folder_id = %L::uuid and f.deleted_at is null '
    'order by lower(f.name), f.id limit 200',
    v_deep
  );

  execute v_sql;
  execute format('select count(*) from (%s) q', v_sql) into v_count;
  execute 'explain (analyze, format json) ' || v_sql into v_plan;
  v_ms := (v_plan -> 0 ->> 'Execution Time')::numeric;
  insert into perf_results values ('daftar berkas folder terdalam', v_ms, v_count);

  if v_count <> 10 then
    raise exception 'Daftar berkas folder terdalam harus 10 baris, hasil: %', v_count;
  end if;
  if v_ms >= c_target then
    raise exception 'Daftar berkas terlalu lambat: % ms (target < % ms)', v_ms, c_target;
  end if;

  -- 4. Pencarian seluruh ruang kerja memakai index trigram lewat fungsi
  --    security definer (LIKE tidak dapat dipakai langsung di bawah RLS).
  v_sql := format(
    'select f.id, f.name '
    'from public.drive_search_files(%L::uuid, null, %L, 50) f',
    v_workspace,
    'dokumen 4999'
  );

  execute v_sql;
  execute format('select count(*) from (%s) q', v_sql) into v_count;
  execute 'explain (analyze, format json) ' || v_sql into v_plan;
  v_ms := (v_plan -> 0 ->> 'Execution Time')::numeric;
  insert into perf_results values ('pencarian seluruh ruang kerja', v_ms, v_count);

  if v_count <> 11 then
    raise exception 'Pencarian harus 11 baris, hasil: %', v_count;
  end if;
  if v_ms >= c_target then
    raise exception 'Pencarian terlalu lambat: % ms (target < % ms)', v_ms, c_target;
  end if;
end $$;

reset role;

select test, round(ms, 1) as ms, rows
from perf_results
order by test;

rollback;
