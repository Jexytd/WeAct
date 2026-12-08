-- Uji WeAct Drive: ruang kerja otomatis, closure, pewarisan izin, peran
-- efektif, batas contributor, RLS lintas ruang kerja, versi, tautan tugas,
-- tempat sampah, purge, audit akses, dan migrasi idempoten.
--
-- Dijalankan pada database development di dalam transaksi yang selalu
-- di-rollback:
--
--   npx supabase db query --remote=jcwzzbhnnogniygqcapn --yes \
--     --file supabase/tests/drive_rls.sql

begin;

create temp table test_ids (
  key text primary key,
  id uuid not null
) on commit drop;

grant select on test_ids to authenticated;

insert into test_ids (key, id) values
  ('unit_a', 'd0000000-0000-4000-8000-0000000000a1'),
  ('unit_sub', 'd0000000-0000-4000-8000-0000000000a2'),
  ('unit_b', 'd0000000-0000-4000-8000-0000000000b1'),
  ('pos_org', 'd0000000-0000-4000-8000-0000000000c1'),
  ('pos_unit_leader', 'd0000000-0000-4000-8000-0000000000c2'),
  ('pos_unit_staff', 'd0000000-0000-4000-8000-0000000000c3'),
  ('pos_team_leader', 'd0000000-0000-4000-8000-0000000000c4'),
  ('pos_team_staff', 'd0000000-0000-4000-8000-0000000000c5'),
  ('org_leader', '10000000-0000-4000-8000-000000000001'),
  ('unit_leader', '10000000-0000-4000-8000-000000000002'),
  ('staff_a', '10000000-0000-4000-8000-000000000003'),
  ('staff_a2', '10000000-0000-4000-8000-000000000004'),
  ('staff_sub', '10000000-0000-4000-8000-000000000005'),
  ('staff_b', '10000000-0000-4000-8000-000000000006'),
  ('team_leader', '10000000-0000-4000-8000-000000000007'),
  ('team_member', '10000000-0000-4000-8000-000000000008'),
  ('collab', '10000000-0000-4000-8000-000000000009'),
  ('outsider', '10000000-0000-4000-8000-00000000000a'),
  ('team_a1', 'd0000000-0000-4000-8000-0000000000e1'),
  ('team_b1', 'd0000000-0000-4000-8000-0000000000e2'),
  ('folder_share', 'f0000000-0000-4000-8000-000000000001'),
  ('folder_child', 'f0000000-0000-4000-8000-000000000002'),
  ('folder_contrib', 'f0000000-0000-4000-8000-000000000003'),
  ('folder_b', 'f0000000-0000-4000-8000-000000000004'),
  ('folder_trash', 'f0000000-0000-4000-8000-000000000005'),
  ('file_a', 'a0000000-0000-4000-8000-000000000001'),
  ('file_contrib', 'a0000000-0000-4000-8000-000000000002'),
  ('file_other', 'a0000000-0000-4000-8000-000000000003'),
  ('file_b', 'a0000000-0000-4000-8000-000000000004'),
  ('file_trash', 'a0000000-0000-4000-8000-000000000005'),
  ('file_task', 'a0000000-0000-4000-8000-000000000006'),
  ('file_perm', 'a0000000-0000-4000-8000-000000000007'),
  ('task_a', 'b0000000-0000-4000-8000-000000000001');

-- ---------------------------------------------------------------------------
-- Persiapan: unit, jabatan, tim, pengguna, keanggotaan
-- ---------------------------------------------------------------------------

insert into public.units (id, code, name, short_name, parent_id)
values
  (
    (select id from test_ids where key = 'unit_a'),
    'TEST-DRIVE-UNIT-A',
    'Unit Drive A',
    'Drive A',
    null
  ),
  (
    (select id from test_ids where key = 'unit_sub'),
    'TEST-DRIVE-UNIT-SUB',
    'Subbagian Drive A',
    'Sub Drive',
    (select id from test_ids where key = 'unit_a')
  ),
  (
    (select id from test_ids where key = 'unit_b'),
    'TEST-DRIVE-UNIT-B',
    'Unit Drive B',
    'Drive B',
    null
  );

insert into public.positions (id, code, title, unit_id, scope, is_leader)
values
  (
    (select id from test_ids where key = 'pos_org'),
    'TEST-DRIVE-ORG',
    'Pimpinan Organisasi Drive',
    null,
    'organization',
    true
  ),
  (
    (select id from test_ids where key = 'pos_unit_leader'),
    'TEST-DRIVE-UNIT-LEADER',
    'Pemimpin Unit Drive A',
    (select id from test_ids where key = 'unit_a'),
    'unit',
    true
  ),
  (
    (select id from test_ids where key = 'pos_unit_staff'),
    'TEST-DRIVE-UNIT-STAFF',
    'Staf Unit Drive A',
    (select id from test_ids where key = 'unit_a'),
    'unit',
    false
  ),
  (
    (select id from test_ids where key = 'pos_team_leader'),
    'TEST-DRIVE-TEAM-LEADER',
    'Ketua Tim Drive A1',
    (select id from test_ids where key = 'unit_a'),
    'team',
    true
  ),
  (
    (select id from test_ids where key = 'pos_team_staff'),
    'TEST-DRIVE-TEAM-STAFF',
    'Anggota Tim Drive A1',
    (select id from test_ids where key = 'unit_a'),
    'team',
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
    (select id from test_ids where key = 'org_leader'),
    'authenticated', 'authenticated', 'pimpinan.drive@weact.test', '',
    now(),
    jsonb_build_object(
      'provider', 'email',
      'providers', jsonb_build_array('email'),
      'weact_role', 'kepala_kantor'
    ),
    jsonb_build_object('full_name', 'Pimpinan Drive'),
    now(), now()
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    (select id from test_ids where key = 'unit_leader'),
    'authenticated', 'authenticated', 'pemimpin.unit.drive@weact.test', '',
    now(),
    jsonb_build_object(
      'provider', 'email',
      'providers', jsonb_build_array('email'),
      'weact_role', 'kepala_bagian',
      'weact_unit_id', (select id from test_ids where key = 'unit_a')
    ),
    jsonb_build_object('full_name', 'Pemimpin Unit Drive'),
    now(), now()
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    (select id from test_ids where key = 'staff_a'),
    'authenticated', 'authenticated', 'staf.a.drive@weact.test', '',
    now(),
    jsonb_build_object(
      'provider', 'email',
      'providers', jsonb_build_array('email'),
      'weact_role', 'staf',
      'weact_unit_id', (select id from test_ids where key = 'unit_a')
    ),
    jsonb_build_object('full_name', 'Staf Drive A'),
    now(), now()
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    (select id from test_ids where key = 'staff_a2'),
    'authenticated', 'authenticated', 'staf.a2.drive@weact.test', '',
    now(),
    jsonb_build_object(
      'provider', 'email',
      'providers', jsonb_build_array('email'),
      'weact_role', 'staf',
      'weact_unit_id', (select id from test_ids where key = 'unit_a')
    ),
    jsonb_build_object('full_name', 'Staf Drive A2'),
    now(), now()
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    (select id from test_ids where key = 'staff_sub'),
    'authenticated', 'authenticated', 'staf.sub.drive@weact.test', '',
    now(),
    jsonb_build_object(
      'provider', 'email',
      'providers', jsonb_build_array('email'),
      'weact_role', 'staf',
      'weact_unit_id', (select id from test_ids where key = 'unit_sub')
    ),
    jsonb_build_object('full_name', 'Staf Sub Drive'),
    now(), now()
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    (select id from test_ids where key = 'staff_b'),
    'authenticated', 'authenticated', 'staf.b.drive@weact.test', '',
    now(),
    jsonb_build_object(
      'provider', 'email',
      'providers', jsonb_build_array('email'),
      'weact_role', 'staf',
      'weact_unit_id', (select id from test_ids where key = 'unit_b')
    ),
    jsonb_build_object('full_name', 'Staf Drive B'),
    now(), now()
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    (select id from test_ids where key = 'team_leader'),
    'authenticated', 'authenticated', 'ketua.tim.drive@weact.test', '',
    now(),
    jsonb_build_object(
      'provider', 'email',
      'providers', jsonb_build_array('email'),
      'weact_role', 'staf',
      'weact_unit_id', (select id from test_ids where key = 'unit_a')
    ),
    jsonb_build_object('full_name', 'Ketua Tim Drive'),
    now(), now()
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    (select id from test_ids where key = 'team_member'),
    'authenticated', 'authenticated', 'anggota.tim.drive@weact.test', '',
    now(),
    jsonb_build_object(
      'provider', 'email',
      'providers', jsonb_build_array('email'),
      'weact_role', 'staf',
      'weact_unit_id', (select id from test_ids where key = 'unit_a')
    ),
    jsonb_build_object('full_name', 'Anggota Tim Drive'),
    now(), now()
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    (select id from test_ids where key = 'collab'),
    'authenticated', 'authenticated', 'kolaborator.drive@weact.test', '',
    now(),
    jsonb_build_object(
      'provider', 'email',
      'providers', jsonb_build_array('email'),
      'weact_role', 'staf',
      'weact_unit_id', (select id from test_ids where key = 'unit_b')
    ),
    jsonb_build_object('full_name', 'Kolaborator Drive'),
    now(), now()
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    (select id from test_ids where key = 'outsider'),
    'authenticated', 'authenticated', 'orang.luar.drive@weact.test', '',
    now(),
    jsonb_build_object(
      'provider', 'email',
      'providers', jsonb_build_array('email'),
      'weact_role', 'staf',
      'weact_unit_id', (select id from test_ids where key = 'unit_b')
    ),
    jsonb_build_object('full_name', 'Orang Luar Drive'),
    now(), now()
  );

insert into public.teams (id, unit_id, code, name)
values
  (
    (select id from test_ids where key = 'team_a1'),
    (select id from test_ids where key = 'unit_a'),
    'TEST-DRIVE-TEAM-A1',
    'Tim Drive A1'
  ),
  (
    (select id from test_ids where key = 'team_b1'),
    (select id from test_ids where key = 'unit_b'),
    'TEST-DRIVE-TEAM-B1',
    'Tim Drive B1'
  );

-- Development sudah memiliki pimpinan organisasi aktif. Hapus sementara di
-- dalam transaksi uji (selalu di-rollback) agar keanggotaan pimpinan uji dapat
-- dibuat dan ruang Pimpinan dimiliki pengguna uji.
delete from public.org_memberships m
using public.positions pos
where pos.id = m.position_id
  and pos.scope = 'organization'
  and pos.is_leader
  and m.start_date <= current_date
  and (m.end_date is null or m.end_date >= current_date);

insert into public.org_memberships (
  user_id, unit_id, team_id, position_id, is_primary, start_date
)
values
  (
    (select id from test_ids where key = 'org_leader'),
    null,
    null,
    (select id from test_ids where key = 'pos_org'),
    true,
    current_date
  ),
  (
    (select id from test_ids where key = 'unit_leader'),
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
    (select id from test_ids where key = 'staff_sub'),
    (select id from test_ids where key = 'unit_sub'),
    null,
    (select id from test_ids where key = 'pos_unit_staff'),
    true,
    current_date
  ),
  (
    (select id from test_ids where key = 'staff_b'),
    (select id from test_ids where key = 'unit_b'),
    null,
    (select id from test_ids where key = 'pos_unit_staff'),
    true,
    current_date
  ),
  (
    (select id from test_ids where key = 'team_leader'),
    (select id from test_ids where key = 'unit_a'),
    (select id from test_ids where key = 'team_a1'),
    (select id from test_ids where key = 'pos_team_leader'),
    true,
    current_date - 2
  ),
  (
    (select id from test_ids where key = 'team_member'),
    (select id from test_ids where key = 'unit_a'),
    (select id from test_ids where key = 'team_a1'),
    (select id from test_ids where key = 'pos_team_staff'),
    true,
    current_date - 2
  ),
  (
    (select id from test_ids where key = 'collab'),
    (select id from test_ids where key = 'unit_b'),
    null,
    (select id from test_ids where key = 'pos_unit_staff'),
    true,
    current_date
  ),
  (
    (select id from test_ids where key = 'outsider'),
    (select id from test_ids where key = 'unit_b'),
    null,
    (select id from test_ids where key = 'pos_unit_staff'),
    true,
    current_date
  );

-- Tautan tugas langsung sebagai postgres agar fokus uji ada pada Drive.
insert into public.tasks (
  id, title, unit_id, creator_id, assignee_id
)
values (
  (select id from test_ids where key = 'task_a'),
  'Tugas Drive A',
  (select id from test_ids where key = 'unit_a'),
  (select id from test_ids where key = 'unit_leader'),
  (select id from test_ids where key = 'staff_a')
);

insert into public.task_collaborators (task_id, profile_id, added_by)
values (
  (select id from test_ids where key = 'task_a'),
  (select id from test_ids where key = 'collab'),
  (select id from test_ids where key = 'unit_leader')
);

-- Simpan workspace dan akar yang dibuat otomatis.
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
select 'workspace_team_a1', w.id
from public.drive_workspaces w
where w.kind = 'team'
  and w.team_id = (select id from test_ids where key = 'team_a1');

insert into test_ids (key, id)
select 'workspace_leadership', w.id
from public.drive_workspaces w
where w.kind = 'leadership';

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

insert into test_ids (key, id)
select 'root_team_a1', f.id
from public.drive_folders f
where f.workspace_id = (select id from test_ids where key = 'workspace_team_a1')
  and f.parent_id is null;

insert into test_ids (key, id)
select 'root_leadership', f.id
from public.drive_folders f
where f.workspace_id = (select id from test_ids where key = 'workspace_leadership')
  and f.parent_id is null;

-- ---------------------------------------------------------------------------
-- Ruang kerja otomatis dan peran efektif
-- ---------------------------------------------------------------------------

do $$
declare
  v_role public.drive_role;
begin
  if (select count(*) from public.drive_workspaces
      where kind = 'unit'
        and unit_id in (
          select id from test_ids where key in ('unit_a', 'unit_sub', 'unit_b')
        )) <> 3 then
    raise exception 'Ruang kerja unit tidak dibuat otomatis.';
  end if;

  if (select count(*) from public.drive_workspaces
      where kind = 'team'
        and team_id in (
          select id from test_ids where key in ('team_a1', 'team_b1')
        )) <> 2 then
    raise exception 'Ruang kerja tim tidak dibuat otomatis.';
  end if;

  if not exists (
    select 1 from public.drive_workspaces where kind = 'leadership'
  ) then
    raise exception 'Ruang kerja Pimpinan tidak tersedia.';
  end if;

  if (select count(*) from public.drive_folders
      where parent_id is null
        and workspace_id in (
          select id from test_ids
          where key in (
            'workspace_a', 'workspace_b', 'workspace_team_a1',
            'workspace_leadership'
          )
        )) <> 4 then
    raise exception 'Setiap ruang kerja harus memiliki tepat satu akar.';
  end if;

  if public.drive_effective_role(
    (select id from test_ids where key = 'unit_leader'),
    (select id from test_ids where key = 'root_a'),
    null
  ) <> 'owner' then
    raise exception 'Pemimpin unit harus owner.';
  end if;

  if public.drive_effective_role(
    (select id from test_ids where key = 'staff_a'),
    (select id from test_ids where key = 'root_a'),
    null
  ) <> 'contributor' then
    raise exception 'Anggota unit harus contributor.';
  end if;

  if public.drive_effective_role(
    (select id from test_ids where key = 'staff_b'),
    (select id from test_ids where key = 'root_a'),
    null
  ) is not null then
    raise exception 'Anggota unit lain tidak boleh mendapat akses.';
  end if;

  if public.drive_effective_role(
    (select id from test_ids where key = 'org_leader'),
    (select id from test_ids where key = 'root_leadership'),
    null
  ) <> 'owner' then
    raise exception 'Pimpinan organisasi harus owner pada ruang Pimpinan.';
  end if;

  if public.drive_effective_role(
    (select id from test_ids where key = 'staff_a'),
    (select id from test_ids where key = 'root_leadership'),
    null
  ) is not null then
    raise exception 'Ruang Pimpinan tidak boleh terbuka untuk semua.';
  end if;

  if public.drive_effective_role(
    (select id from test_ids where key = 'team_member'),
    (select id from test_ids where key = 'root_team_a1'),
    null
  ) <> 'editor' then
    raise exception 'Anggota tim harus editor pada ruang tim.';
  end if;

  if public.drive_effective_role(
    (select id from test_ids where key = 'team_leader'),
    (select id from test_ids where key = 'root_team_a1'),
    null
  ) <> 'owner' then
    raise exception 'Ketua tim harus owner pada ruang tim.';
  end if;

  -- Anggota unit induk tidak otomatis masuk ruang unit turunan.
  if public.drive_effective_role(
    (select id from test_ids where key = 'staff_a'),
    (select id from test_ids where key = 'unit_sub'),
    null
  ) is not null then
    raise exception 'Anggota unit induk tidak boleh otomatis mengakses unit turunan.';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Default akses unit: contributor, bukan editor
-- ---------------------------------------------------------------------------

do $$
declare
  v_row record;
begin
  for v_row in
    select w.id as workspace_id, w.unit_id, f.id as root_id
    from public.drive_workspaces w
    join public.drive_folders f
      on f.workspace_id = w.id and f.parent_id is null
    where w.kind = 'unit'
      and w.unit_id in (
        select id from test_ids where key in ('unit_a', 'unit_sub', 'unit_b')
      )
  loop
    if not exists (
      select 1
      from public.drive_permissions dp
      where dp.workspace_id = v_row.workspace_id
        and dp.folder_id = v_row.root_id
        and dp.principal_type = 'unit'
        and dp.principal_id = v_row.unit_id
        and dp.granted_by is null
        and dp.role = 'contributor'
    ) then
      raise exception 'Default unit % harus contributor.', v_row.unit_id;
    end if;
  end loop;

  if (
    select count(*)
    from public.drive_permissions dp
    join public.drive_workspaces w on w.id = dp.workspace_id
    join public.drive_folders f on f.id = dp.folder_id and f.parent_id is null
    where w.kind = 'unit'
      and w.unit_id in (
        select id from test_ids where key in ('unit_a', 'unit_sub', 'unit_b')
      )
      and dp.principal_type = 'unit'
      and dp.principal_id = w.unit_id
      and dp.granted_by is null
  ) <> 3 then
    raise exception 'Default unit harus tepat satu per ruang kerja.';
  end if;

  -- Menjalankan ulang pembuat ruang kerja tidak menaikkan default ke editor.
  perform public.drive_ensure_workspace_for_unit(
    (select id from test_ids where key = 'unit_a')
  );

  if exists (
    select 1
    from public.drive_permissions dp
    where dp.workspace_id = (select id from test_ids where key = 'workspace_a')
      and dp.folder_id = (select id from test_ids where key = 'root_a')
      and dp.principal_type = 'unit'
      and dp.principal_id = (select id from test_ids where key = 'unit_a')
      and dp.role <> 'contributor'
  ) then
    raise exception 'Pembuat ruang kerja harus mempertahankan default contributor.';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Owner fallback: posisi kosong, Plt. aktif, Plt. kedaluwarsa, pemimpin kembali
-- ---------------------------------------------------------------------------

do $$
declare
  v_owner record;
  v_plt_membership uuid;
  v_leader_membership uuid;
begin
  -- Pemimpin aktif saat ini menjadi owner dan dilaporkan sebagai sumbernya.
  select * into v_owner
  from public.drive_workspace_owner(
    (select id from test_ids where key = 'workspace_a')
  );

  if v_owner.source <> 'leader'
    or v_owner.owner_id <> (select id from test_ids where key = 'unit_leader')
    or v_owner.position_title <> 'Pemimpin Unit Drive A' then
    raise exception 'Sumber owner awal salah: %, %, %',
      v_owner.source, v_owner.owner_id, v_owner.position_title;
  end if;

  select m.id into v_leader_membership
  from public.org_memberships m
  where m.user_id = (select id from test_ids where key = 'unit_leader')
    and m.unit_id = (select id from test_ids where key = 'unit_a')
    and m.position_id = (select id from test_ids where key = 'pos_unit_leader')
    and m.end_date is null;

  -- 1. Posisi kosong: admin aplikasi menjadi owner lewat resolusi peran.
  update public.org_memberships
  set start_date = current_date - 10,
      end_date = current_date - 1
  where id = v_leader_membership;

  if public.drive_effective_role(
    (select id from test_ids where key = 'unit_leader'),
    (select id from test_ids where key = 'root_a'),
    null
  ) is not null then
    raise exception 'Pemimpin lama masih berperan setelah periodenya habis.';
  end if;

  if public.drive_effective_role(
    (select id from test_ids where key = 'org_leader'),
    (select id from test_ids where key = 'root_a'),
    null
  ) <> 'owner' then
    raise exception 'Admin harus menjadi owner saat posisi pemimpin kosong.';
  end if;

  select * into v_owner
  from public.drive_workspace_owner(
    (select id from test_ids where key = 'workspace_a')
  );

  if v_owner.source <> 'admin_fallback'
    or v_owner.owner_id is not null
    or v_owner.owner_name is not null
    or v_owner.position_title is null then
    raise exception 'Owner fallback tidak dilaporkan dengan benar: %, %, %',
      v_owner.source, v_owner.owner_id, v_owner.position_title;
  end if;

  -- 2. Plt. aktif: anggota dengan jabatan pemimpin berperiode aktif menjadi owner.
  insert into public.org_memberships (
    user_id, unit_id, team_id, position_id, is_primary, start_date, end_date
  )
  values (
    (select id from test_ids where key = 'staff_a2'),
    (select id from test_ids where key = 'unit_a'),
    null,
    (select id from test_ids where key = 'pos_unit_leader'),
    false,
    current_date,
    current_date + 30
  )
  returning id into v_plt_membership;

  if public.drive_effective_role(
    (select id from test_ids where key = 'staff_a2'),
    (select id from test_ids where key = 'root_a'),
    null
  ) <> 'owner' then
    raise exception 'Plt. aktif harus menjadi owner.';
  end if;

  select * into v_owner
  from public.drive_workspace_owner(
    (select id from test_ids where key = 'workspace_a')
  );

  if v_owner.source <> 'leader'
    or v_owner.owner_id <> (select id from test_ids where key = 'staff_a2') then
    raise exception 'Plt. aktif tidak dilaporkan sebagai owner: %, %',
      v_owner.source, v_owner.owner_id;
  end if;

  -- 3. Plt. kedaluwarsa: fallback admin kembali, Plt. tetap contributor.
  update public.org_memberships
  set start_date = current_date - 10,
      end_date = current_date - 1
  where id = v_plt_membership;

  if public.drive_effective_role(
    (select id from test_ids where key = 'staff_a2'),
    (select id from test_ids where key = 'root_a'),
    null
  ) <> 'contributor' then
    raise exception 'Plt. kedaluwarsa harus kembali menjadi contributor.';
  end if;

  if public.drive_effective_role(
    (select id from test_ids where key = 'org_leader'),
    (select id from test_ids where key = 'root_a'),
    null
  ) <> 'owner' then
    raise exception 'Admin harus kembali menjadi owner setelah Plt. kedaluwarsa.';
  end if;

  -- 4. Pemimpin kembali: owner mengikuti jabatan, bukan fallback admin.
  update public.org_memberships
  set start_date = current_date,
      end_date = null
  where id = v_leader_membership;

  if public.drive_effective_role(
    (select id from test_ids where key = 'unit_leader'),
    (select id from test_ids where key = 'root_a'),
    null
  ) <> 'owner' then
    raise exception 'Pemimpin yang kembali harus menjadi owner.';
  end if;

  select * into v_owner
  from public.drive_workspace_owner(
    (select id from test_ids where key = 'workspace_a')
  );

  if v_owner.source <> 'leader'
    or v_owner.owner_id <> (select id from test_ids where key = 'unit_leader') then
    raise exception 'Owner kembali tidak dilaporkan sebagai pemimpin: %, %',
      v_owner.source, v_owner.owner_id;
  end if;

  -- Bersihkan Plt. uji agar tidak memengaruhi pemeriksaan berikutnya.
  delete from public.org_memberships where id = v_plt_membership;
end $$;

-- ---------------------------------------------------------------------------
-- Anggota tim masuk/keluar dan pergantian ketua
-- ---------------------------------------------------------------------------

do $$
declare
  v_role public.drive_role;
  v_old_leader constant uuid :=
    (select id from test_ids where key = 'team_leader');
  v_new_leader constant uuid :=
    (select id from test_ids where key = 'team_member');
begin
  -- Anggota keluar dari tim kehilangan akses ruang tim.
  update public.org_memberships
  set end_date = current_date - 1
  where user_id = (select id from test_ids where key = 'team_member')
    and team_id = (select id from test_ids where key = 'team_a1');

  v_role := public.drive_effective_role(
    (select id from test_ids where key = 'team_member'),
    (select id from test_ids where key = 'root_team_a1'),
    null
  );

  if v_role is not null then
    raise exception 'Mantan anggota tim masih memiliki akses: %', v_role;
  end if;

  -- Ketua lama keluar, anggota baru menjadi ketua.
  update public.org_memberships
  set end_date = current_date - 1
  where user_id = v_old_leader
    and team_id = (select id from test_ids where key = 'team_a1');

  insert into public.org_memberships (
    user_id, unit_id, team_id, position_id, is_primary, start_date
  )
  values (
    v_new_leader,
    (select id from test_ids where key = 'unit_a'),
    (select id from test_ids where key = 'team_a1'),
    (select id from test_ids where key = 'pos_team_leader'),
    false,
    current_date
  );

  if public.drive_effective_role(
    v_old_leader,
    (select id from test_ids where key = 'root_team_a1'),
    null
  ) is not null then
    raise exception 'Ketua lama masih memiliki akses ruang tim.';
  end if;

  if public.drive_effective_role(
    v_new_leader,
    (select id from test_ids where key = 'root_team_a1'),
    null
  ) <> 'owner' then
    raise exception 'Ketua baru tidak otomatis menjadi owner.';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Folder, berkas, closure, dan konflik nama
-- ---------------------------------------------------------------------------

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'unit_leader'),
    'role', 'authenticated'
  )::text,
  true
);
set local role authenticated;

insert into public.drive_folders (
  id, workspace_id, parent_id, name, created_by
)
values
  (
    (select id from test_ids where key = 'folder_share'),
    (select id from test_ids where key = 'workspace_a'),
    (select id from test_ids where key = 'root_a'),
    'Keuangan',
    (select id from test_ids where key = 'unit_leader')
  ),
  (
    (select id from test_ids where key = 'folder_contrib'),
    (select id from test_ids where key = 'workspace_a'),
    (select id from test_ids where key = 'root_a'),
    'Kontribusi',
    (select id from test_ids where key = 'unit_leader')
  ),
  (
    (select id from test_ids where key = 'folder_trash'),
    (select id from test_ids where key = 'workspace_a'),
    (select id from test_ids where key = 'root_a'),
    'Sampah',
    (select id from test_ids where key = 'unit_leader')
  );

-- Anak dibuat pada perintah terpisah: policy INSERT anak membaca peran
-- efektif folder induk, yang belum terlihat dalam snapshot perintah yang
-- sama bila induk dan anak dimasukkan sekaligus.
insert into public.drive_folders (
  id, workspace_id, parent_id, name, created_by
)
values (
  (select id from test_ids where key = 'folder_child'),
  (select id from test_ids where key = 'workspace_a'),
  (select id from test_ids where key = 'folder_share'),
  'Anggaran',
  (select id from test_ids where key = 'unit_leader')
);

do $$
declare
  v_count integer;
begin
  select count(*) into v_count
  from public.drive_folder_closure
  where ancestor_id = (select id from test_ids where key = 'folder_share')
    and descendant_id = (select id from test_ids where key = 'folder_child')
    and depth = 1;

  if v_count <> 1 then
    raise exception 'Closure folder anak tidak terbentuk.';
  end if;

  select count(*) into v_count
  from public.drive_folder_closure
  where ancestor_id = (select id from test_ids where key = 'root_a')
    and descendant_id = (select id from test_ids where key = 'folder_child')
    and depth = 2;

  if v_count <> 1 then
    raise exception 'Closure akar ke cucu tidak terbentuk.';
  end if;
end $$;

-- Konflik nama case-insensitive ditolak.
do $$
begin
  insert into public.drive_folders (workspace_id, parent_id, name, created_by)
  values (
    (select id from test_ids where key = 'workspace_a'),
    (select id from test_ids where key = 'root_a'),
    'keuangan',
    (select id from test_ids where key = 'unit_leader')
  );

  raise exception 'Nama folder duplikat seharusnya ditolak.';
exception
  when unique_violation then null;
end $$;

-- Pindahkan ke diri/keturunan ditolak dengan pesan yang disepakati.
do $$
begin
  perform public.drive_move_folder(
    (select id from test_ids where key = 'folder_share'),
    (select id from test_ids where key = 'folder_child')
  );

  raise exception 'Pemindahan ke keturunan seharusnya ditolak.';
exception
  when others then
    if sqlerrm <> 'Folder tidak dapat dipindahkan ke dalam subfoldernya sendiri.' then
      raise;
    end if;
end $$;

do $$
begin
  perform public.drive_move_folder(
    (select id from test_ids where key = 'folder_share'),
    (select id from test_ids where key = 'folder_share')
  );

  raise exception 'Pemindahan ke diri sendiri seharusnya ditolak.';
exception
  when others then
    if sqlerrm <> 'Folder tidak dapat dipindahkan ke dalam subfoldernya sendiri.' then
      raise;
    end if;
end $$;

-- 100 pemindahan bolak-balik tetap menjaga closure konsisten.
do $$
declare
  i integer;
  v_expected integer;
  v_actual integer;
begin
  for i in 1 .. 100 loop
    if i % 2 = 1 then
      perform public.drive_move_folder(
        (select id from test_ids where key = 'folder_child'),
        (select id from test_ids where key = 'folder_contrib')
      );
    else
      perform public.drive_move_folder(
        (select id from test_ids where key = 'folder_child'),
        (select id from test_ids where key = 'folder_share')
      );
    end if;
  end loop;

  perform public.drive_move_folder(
    (select id from test_ids where key = 'folder_child'),
    (select id from test_ids where key = 'folder_share')
  );

  select count(*) into v_expected
  from public.drive_folder_closure
  where descendant_id = (select id from test_ids where key = 'folder_child');

  select count(*) into v_actual
  from public.drive_folder_closure c
  where c.descendant_id = (select id from test_ids where key = 'folder_child')
    and (
      c.ancestor_id = (select id from test_ids where key = 'folder_child')
      or c.ancestor_id = (select id from test_ids where key = 'folder_share')
      or c.ancestor_id = (select id from test_ids where key = 'root_a')
    );

  if v_expected <> 3 or v_actual <> 3 then
    raise exception 'Closure tidak konsisten setelah 100 pemindahan: % / %',
      v_expected, v_actual;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Berkas dan versi
-- ---------------------------------------------------------------------------

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'staff_a'),
    'role', 'authenticated'
  )::text,
  true
);

insert into public.drive_files (
  id, workspace_id, folder_id, name, owner_id
)
values
  (
    (select id from test_ids where key = 'file_a'),
    (select id from test_ids where key = 'workspace_a'),
    (select id from test_ids where key = 'folder_share'),
    'Laporan.pdf',
    (select id from test_ids where key = 'staff_a')
  ),
  (
    (select id from test_ids where key = 'file_other'),
    (select id from test_ids where key = 'workspace_a'),
    (select id from test_ids where key = 'folder_contrib'),
    'Data.xlsx',
    (select id from test_ids where key = 'staff_a')
  );

insert into public.drive_file_versions (
  id, file_id, version_number, storage_bucket, storage_path,
  file_name, size, mime_type, uploaded_by, note
)
values
  (
    'c0000000-0000-4000-8000-000000000001',
    (select id from test_ids where key = 'file_a'),
    1,
    'drive',
    'pending/1',
    'Laporan.pdf',
    1024,
    'application/pdf',
    (select id from test_ids where key = 'staff_a'),
    'Versi awal'
  );

insert into public.drive_file_versions (
  id, file_id, version_number, storage_bucket, storage_path,
  file_name, size, mime_type, uploaded_by, note
)
values (
  'c0000000-0000-4000-8000-000000000002',
  (select id from test_ids where key = 'file_a'),
  2,
  'drive',
  'pending/2',
  'Laporan.pdf',
  2048,
  'application/pdf',
  (select id from test_ids where key = 'staff_a'),
  'Revisi'
);

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'unit_leader'),
    'role', 'authenticated'
  )::text,
  true
);

do $$
declare
  v_file public.drive_files;
  v_versions integer;
  v_path text;
begin
  select * into v_file
  from public.drive_files
  where id = (select id from test_ids where key = 'file_a');

  if v_file.current_version_id is null then
    raise exception 'Versi terkini tidak diperbarui.';
  end if;

  if v_file.current_version_id <> 'c0000000-0000-4000-8000-000000000002'::uuid then
    raise exception 'Versi terkini harus versi terakhir.';
  end if;

  select count(*) into v_versions
  from public.drive_file_versions
  where file_id = v_file.id;

  if v_versions <> 2 then
    raise exception 'Jumlah versi tidak sesuai: %', v_versions;
  end if;

  select storage_path into v_path
  from public.drive_file_versions
  where id = v_file.current_version_id;

  if v_path <> (
    (select id from test_ids where key = 'workspace_a')::text || '/' ||
    v_file.id::text || '/' ||
    'c0000000-0000-4000-8000-000000000002'
  ) then
    raise exception 'Path versi tidak sesuai: %', v_path;
  end if;
end $$;

-- Viewer tidak boleh mengunggah versi baru.
insert into public.drive_permissions (
  workspace_id, file_id, principal_type, principal_id, role, granted_by
)
values (
  (select id from test_ids where key = 'workspace_a'),
  (select id from test_ids where key = 'file_a'),
  'user',
  (select id from test_ids where key = 'staff_b'),
  'viewer',
  (select id from test_ids where key = 'unit_leader')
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
begin
  insert into public.drive_file_versions (
    id, file_id, version_number, storage_bucket, storage_path,
    file_name, size, mime_type, uploaded_by
  )
  values (
    gen_random_uuid(),
    (select id from test_ids where key = 'file_a'),
    3,
    'drive',
    'pending/3',
    'Laporan.pdf',
    4096,
    'application/pdf',
    (select id from test_ids where key = 'staff_b')
  );

  raise exception 'Viewer seharusnya tidak dapat mengunggah versi.';
exception
  when insufficient_privilege then null;
end $$;

-- Pemberian akses mengirim notifikasi ke penerimanya.
do $$
begin
  if not exists (
    select 1 from public.notifications
    where type = 'drive_access_granted'
      and user_id = (select id from test_ids where key = 'staff_b')
      and drive_file_id = (select id from test_ids where key = 'file_a')
  ) then
    raise exception 'Penerima izin harus mendapat notifikasi akses.';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Pewarisan, batasi/kembalikan, dan peran tertinggi
-- ---------------------------------------------------------------------------

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'unit_leader'),
    'role', 'authenticated'
  )::text,
  true
);

do $$
declare
  v_role public.drive_role;
begin
  v_role := public.drive_effective_role(
    (select id from test_ids where key = 'staff_a'),
    (select id from test_ids where key = 'folder_child'),
    null
  );

  if v_role <> 'contributor' then
    raise exception 'Sebelum dibatasi, staf harus contributor: %', v_role;
  end if;

  perform public.drive_set_inheritance(
    (select id from test_ids where key = 'folder_share'),
    true
  );

  v_role := public.drive_effective_role(
    (select id from test_ids where key = 'staff_a'),
    (select id from test_ids where key = 'folder_child'),
    null
  );

  if v_role is not null then
    raise exception 'Setelah dibatasi, akses warisan harus hilang: %', v_role;
  end if;

  insert into public.drive_permissions (
    workspace_id, folder_id, principal_type, principal_id, role, granted_by
  )
  values (
    (select id from test_ids where key = 'workspace_a'),
    (select id from test_ids where key = 'folder_share'),
    'user',
    (select id from test_ids where key = 'staff_a'),
    'viewer',
    (select id from test_ids where key = 'unit_leader')
  );

  v_role := public.drive_effective_role(
    (select id from test_ids where key = 'staff_a'),
    (select id from test_ids where key = 'folder_child'),
    null
  );

  if v_role <> 'viewer' then
    raise exception 'Izin langsung pada folder induk harus diwarisi: %', v_role;
  end if;

  perform public.drive_set_inheritance(
    (select id from test_ids where key = 'folder_share'),
    false
  );

  v_role := public.drive_effective_role(
    (select id from test_ids where key = 'staff_a'),
    (select id from test_ids where key = 'folder_child'),
    null
  );

  if v_role <> 'contributor' then
    raise exception 'Setelah dikembalikan, peran tertinggi harus contributor: %', v_role;
  end if;
end $$;

-- Peran tertinggi antara izin user dan tim.
do $$
declare
  v_role public.drive_role;
begin
  -- Akar unit memberi contributor ke semua anggota unit. Batasi folder ini agar
  -- peran tim dapat diuji terpisah dari warisan akar.
  perform public.drive_set_inheritance(
    (select id from test_ids where key = 'folder_contrib'),
    true
  );

  insert into public.drive_permissions (
    workspace_id, folder_id, principal_type, principal_id, role, granted_by
  )
  values (
    (select id from test_ids where key = 'workspace_a'),
    (select id from test_ids where key = 'folder_contrib'),
    'user',
    (select id from test_ids where key = 'staff_a2'),
    'viewer',
    (select id from test_ids where key = 'unit_leader')
  ),
  (
    (select id from test_ids where key = 'workspace_a'),
    (select id from test_ids where key = 'folder_contrib'),
    'team',
    (select id from test_ids where key = 'team_a1'),
    'editor',
    (select id from test_ids where key = 'unit_leader')
  ),
  (
    (select id from test_ids where key = 'workspace_a'),
    (select id from test_ids where key = 'folder_contrib'),
    'user',
    (select id from test_ids where key = 'team_member'),
    'viewer',
    (select id from test_ids where key = 'unit_leader')
  );

  -- staff_a2 bukan anggota tim, jadi hanya viewer.
  v_role := public.drive_effective_role(
    (select id from test_ids where key = 'staff_a2'),
    (select id from test_ids where key = 'folder_contrib'),
    null
  );

  if v_role <> 'viewer' then
    raise exception 'Pengguna di luar tim tidak boleh mendapat peran tim: %', v_role;
  end if;

  -- Anggota tim: viewer langsung + editor tim => editor (peran tertinggi).
  v_role := public.drive_effective_role(
    (select id from test_ids where key = 'team_member'),
    (select id from test_ids where key = 'folder_contrib'),
    null
  );

  if v_role <> 'editor' then
    raise exception 'Peran tertinggi harus editor: %', v_role;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Batas contributor
-- ---------------------------------------------------------------------------

-- Beri staff_a2 contributor pada folder kontribusi. Folder harus dibatasi
-- dari warisan akar (contributor unit) agar batas contributor benar-benar teruji.
do $$
begin
  perform public.drive_set_inheritance(
    (select id from test_ids where key = 'folder_contrib'),
    true
  );
end $$;

delete from public.drive_permissions
where folder_id = (select id from test_ids where key = 'folder_contrib')
  and principal_type in ('user', 'team');

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'unit_leader'),
    'role', 'authenticated'
  )::text,
  true
);

insert into public.drive_permissions (
  workspace_id, folder_id, principal_type, principal_id, role, granted_by
)
values (
  (select id from test_ids where key = 'workspace_a'),
  (select id from test_ids where key = 'folder_contrib'),
  'user',
  (select id from test_ids where key = 'staff_a2'),
  'contributor',
  (select id from test_ids where key = 'unit_leader')
);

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
  v_role public.drive_role;
begin
  v_role := public.drive_effective_role(
    (select id from test_ids where key = 'staff_a2'),
    (select id from test_ids where key = 'folder_contrib'),
    null
  );

  if v_role <> 'contributor' then
    raise exception 'Peran uji harus contributor: %', v_role;
  end if;
end $$;

insert into public.drive_files (
  id, workspace_id, folder_id, name, owner_id
)
values (
  (select id from test_ids where key = 'file_contrib'),
  (select id from test_ids where key = 'workspace_a'),
  (select id from test_ids where key = 'folder_contrib'),
  'Kontribusi.pdf',
  (select id from test_ids where key = 'staff_a2')
);

do $$
begin
  insert into public.drive_permissions (
    workspace_id, folder_id, principal_type, principal_id, role, granted_by
  )
  values (
    (select id from test_ids where key = 'workspace_a'),
    (select id from test_ids where key = 'folder_contrib'),
    'user',
    (select id from test_ids where key = 'staff_a'),
    'viewer',
    (select id from test_ids where key = 'staff_a2')
  );

  raise exception 'Contributor seharusnya tidak dapat membagikan akses.';
exception
  when insufficient_privilege then null;
end $$;

do $$
begin
  update public.drive_files
  set name = 'Diubah.pdf'
  where id = (select id from test_ids where key = 'file_other');

  if found then
    raise exception 'Contributor seharusnya tidak dapat mengubah berkas orang lain.';
  end if;
end $$;

do $$
begin
  perform public.drive_soft_delete_file(
    (select id from test_ids where key = 'file_other')
  );

  raise exception 'Contributor seharusnya tidak dapat menghapus berkas orang lain.';
exception
  when others then
    if sqlerrm <> 'Anda tidak memiliki akses untuk menghapus berkas ini.' then
      raise;
    end if;
end $$;

do $$
begin
  perform public.drive_soft_delete_file(
    (select id from test_ids where key = 'file_contrib')
  );

  if not exists (
    select 1 from public.drive_files
    where id = (select id from test_ids where key = 'file_contrib')
      and deleted_at is not null
  ) then
    raise exception 'Contributor harus dapat menghapus berkas miliknya.';
  end if;
end $$;

-- Pulihkan sebagai kontributor ke folder semula.
do $$
begin
  perform public.drive_restore_file(
    (select id from test_ids where key = 'file_contrib'),
    (select id from test_ids where key = 'folder_contrib')
  );
end $$;

-- ---------------------------------------------------------------------------
-- RLS lintas ruang kerja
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
  v_count integer;
begin
  select count(*) into v_count
  from public.drive_files
  where id = (select id from test_ids where key = 'file_b');

  if v_count <> 0 then
    raise exception 'Berkas ruang lain bocor ke pengguna unit A.';
  end if;

  select count(*) into v_count
  from public.drive_files
  where id = (select id from test_ids where key = 'file_a');

  if v_count <> 1 then
    raise exception 'Berkas ruang sendiri tidak terlihat.';
  end if;

  select count(*) into v_count
  from public.drive_workspaces
  where id = (select id from test_ids where key = 'workspace_b');

  if v_count <> 0 then
    raise exception 'Ruang kerja lain bocor.';
  end if;
end $$;

-- Buat berkas di unit B untuk uji pencarian.
select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'staff_b'),
    'role', 'authenticated'
  )::text,
  true
);

insert into public.drive_folders (
  id, workspace_id, parent_id, name, created_by
)
values (
  (select id from test_ids where key = 'folder_b'),
  (select id from test_ids where key = 'workspace_b'),
  (select id from test_ids where key = 'root_b'),
  'Keuangan B',
  (select id from test_ids where key = 'staff_b')
);

insert into public.drive_files (
  id, workspace_id, folder_id, name, owner_id
)
values (
  (select id from test_ids where key = 'file_b'),
  (select id from test_ids where key = 'workspace_b'),
  (select id from test_ids where key = 'folder_b'),
  'Laporan B.pdf',
  (select id from test_ids where key = 'staff_b')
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
  v_count integer;
begin
  select count(*) into v_count
  from public.drive_files
  where lower(name) like '%laporan%';

  if v_count <> 1 then
    raise exception 'Pencarian RLS harus hanya menemukan berkas unit A: %', v_count;
  end if;
end $$;

-- Pencarian lewat fungsi security definer (index trigram) tetap menghormati
-- akses per berkas dan scope folder.
do $$
declare
  v_count integer;
  v_name text;
begin
  select count(*), min(name)
  into v_count, v_name
  from public.drive_search_files(
    (select id from test_ids where key = 'workspace_a'),
    null,
    'laporan',
    50
  );

  if v_count <> 1 or v_name <> 'Laporan.pdf' then
    raise exception 'Pencarian Drive harus hanya menemukan Laporan.pdf: % / %',
      v_count, v_name;
  end if;

  select count(*) into v_count
  from public.drive_search_files(
    (select id from test_ids where key = 'workspace_a'),
    (select id from test_ids where key = 'folder_share'),
    'laporan',
    50
  );

  if v_count <> 1 then
    raise exception 'Pencarian scope folder harus menemukan 1 berkas: %', v_count;
  end if;

  -- Folder kontribusi dibatasi dari warisan; staff_a tidak lagi punya akses.
  select count(*) into v_count
  from public.drive_search_files(
    (select id from test_ids where key = 'workspace_a'),
    null,
    'data',
    50
  );

  if v_count <> 0 then
    raise exception 'Pencarian tidak boleh membocorkan folder terbatas: %', v_count;
  end if;
end $$;

-- Anggota folder terbatas tetap menemukan berkasnya.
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
  v_count integer;
begin
  select count(*) into v_count
  from public.drive_search_files(
    (select id from test_ids where key = 'workspace_a'),
    null,
    'data',
    50
  );

  if v_count <> 1 then
    raise exception 'Anggota folder terbatas harus menemukan Data.xlsx: %', v_count;
  end if;
end $$;

-- Ruang kerja lain harus ditolak.
select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'staff_a'),
    'role', 'authenticated'
  )::text,
  true
);

do $$
begin
  perform 1
  from public.drive_search_files(
    (select id from test_ids where key = 'workspace_b'),
    null,
    'laporan',
    50
  );

  raise exception 'Pencarian lintas ruang kerja seharusnya ditolak.';
exception
  when insufficient_privilege then
    null;
end $$;

-- ---------------------------------------------------------------------------
-- Tautan tugas, kunci versi, dan pembagian ke penonton tugas
-- ---------------------------------------------------------------------------

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'unit_leader'),
    'role', 'authenticated'
  )::text,
  true
);

insert into public.task_file_links (
  task_id, file_id, linked_by, share_with_task_viewers
)
values (
  (select id from test_ids where key = 'task_a'),
  (select id from test_ids where key = 'file_a'),
  (select id from test_ids where key = 'unit_leader'),
  false
);

do $$
declare
  v_role public.drive_role;
begin
  v_role := public.drive_effective_role(
    (select id from test_ids where key = 'collab'),
    null,
    (select id from test_ids where key = 'file_a')
  );

  if v_role is not null then
    raise exception 'Kolaborator tugas tidak boleh melihat berkas tanpa opsi share.';
  end if;
end $$;

update public.task_file_links
set share_with_task_viewers = true,
    version_id = 'c0000000-0000-4000-8000-000000000001'
where task_id = (select id from test_ids where key = 'task_a')
  and file_id = (select id from test_ids where key = 'file_a');

do $$
declare
  v_role public.drive_role;
  v_link public.task_file_links;
begin
  v_role := public.drive_effective_role(
    (select id from test_ids where key = 'collab'),
    null,
    (select id from test_ids where key = 'file_a')
  );

  if v_role <> 'viewer' then
    raise exception 'Penonton tugas harus mendapat viewer: %', v_role;
  end if;

  select * into v_link
  from public.task_file_links
  where task_id = (select id from test_ids where key = 'task_a')
    and file_id = (select id from test_ids where key = 'file_a');

  if v_link.version_id <> 'c0000000-0000-4000-8000-000000000001'::uuid then
    raise exception 'Kunci versi tidak tersimpan.';
  end if;
end $$;

-- Versi dari berkas lain ditolak.
do $$
begin
  insert into public.task_file_links (
    task_id, file_id, version_id, linked_by
  )
  values (
    (select id from test_ids where key = 'task_a'),
    (select id from test_ids where key = 'file_other'),
    'c0000000-0000-4000-8000-000000000001',
    (select id from test_ids where key = 'unit_leader')
  );

  raise exception 'Versi berkas lain seharusnya ditolak.';
exception
  when others then
    if sqlerrm <> 'Versi yang dikunci bukan milik berkas ini.' then
      raise;
    end if;
end $$;

-- ---------------------------------------------------------------------------
-- Tempat sampah, pemulihan, dan purge 30 hari
-- ---------------------------------------------------------------------------

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'unit_leader'),
    'role', 'authenticated'
  )::text,
  true
);

insert into public.drive_files (
  id, workspace_id, folder_id, name, owner_id
)
values
  (
    (select id from test_ids where key = 'file_trash'),
    (select id from test_ids where key = 'workspace_a'),
    (select id from test_ids where key = 'folder_trash'),
    'Hapus.pdf',
    (select id from test_ids where key = 'unit_leader')
  ),
  (
    (select id from test_ids where key = 'file_perm'),
    (select id from test_ids where key = 'workspace_a'),
    (select id from test_ids where key = 'folder_trash'),
    'Permanen.pdf',
    (select id from test_ids where key = 'unit_leader')
  );

insert into public.drive_file_versions (
  id, file_id, version_number, storage_bucket, storage_path,
  file_name, size, mime_type, uploaded_by
)
values (
  'c0000000-0000-4000-8000-000000000005',
  (select id from test_ids where key = 'file_perm'),
  null,
  'drive',
  'pending/5',
  'Permanen.pdf',
  700,
  'application/pdf',
  (select id from test_ids where key = 'unit_leader')
);

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'unit_leader'),
    'role', 'authenticated'
  )::text,
  true
);

do $$
declare
  v_batch uuid;
begin
  v_batch := public.drive_soft_delete_folder(
    (select id from test_ids where key = 'folder_trash')
  );

  if v_batch is null then
    raise exception 'Batch hapus tidak dikembalikan.';
  end if;

  if not exists (
    select 1 from public.drive_files
    where id = (select id from test_ids where key = 'file_trash')
      and deleted_at is not null
  ) then
    raise exception 'Hapus folder harus menghapus isinya.';
  end if;

  perform public.drive_restore_folder(
    (select id from test_ids where key = 'folder_trash'),
    (select id from test_ids where key = 'root_a')
  );

  if exists (
    select 1 from public.drive_files
    where id = (select id from test_ids where key = 'file_trash')
      and deleted_at is not null
  ) then
    raise exception 'Pemulihan folder harus memulihkan isinya.';
  end if;
end $$;

do $$
begin
  perform public.drive_soft_delete_file(
    (select id from test_ids where key = 'file_trash')
  );

  perform public.drive_restore_file(
    (select id from test_ids where key = 'file_trash'),
    (select id from test_ids where key = 'folder_share')
  );

  if not exists (
    select 1 from public.drive_files
    where id = (select id from test_ids where key = 'file_trash')
      and folder_id = (select id from test_ids where key = 'folder_share')
      and deleted_at is null
  ) then
    raise exception 'Pemulihan berkas ke folder alternatif gagal.';
  end if;
end $$;

-- Purge hanya untuk data kedaluwarsa > 30 hari.
reset role;

do $$
declare
  v_paths integer;
  v_audit_before integer;
  v_audit_max bigint;
  v_audit_hash text;
begin
  perform public.drive_soft_delete_file(
    (select id from test_ids where key = 'file_perm')
  );

  update public.drive_files
  set deleted_at = now() - interval '31 days'
  where id = (select id from test_ids where key = 'file_perm');

  select count(*), max(id) into v_audit_before, v_audit_max
  from public.audit_logs;

  select row_hash into v_audit_hash
  from public.audit_logs
  where id = v_audit_max;

  -- Fungsi purge memakai auth.uid(); sebagai postgres nilainya null, jadi
  -- jalankan sebagai pemilik lewat klaim JWT.
  perform set_config(
    'request.jwt.claims',
    jsonb_build_object(
      'sub', (select id from test_ids where key = 'unit_leader'),
      'role', 'authenticated'
    )::text,
    true
  );

  select count(*) into v_paths
  from public.drive_purge_expired();

  if exists (
    select 1 from public.drive_files
    where id = (select id from test_ids where key = 'file_perm')
  ) then
    raise exception 'Purge tidak menghapus berkas kedaluwarsa.';
  end if;

  if v_paths < 1 then
    raise exception 'Purge harus mengembalikan path objek storage.';
  end if;

  -- Purge hanya boleh menambah entri audit baru; baris lama tidak berubah.
  if (
    select count(*) from public.audit_logs where id <= v_audit_max
  ) <> v_audit_before then
    raise exception 'Purge menghapus atau menambah baris audit lama.';
  end if;

  if (
    select row_hash from public.audit_logs where id = v_audit_max
  ) is distinct from v_audit_hash then
    raise exception 'Purge mengubah hash audit lama.';
  end if;
end $$;

-- Rantai hash audit tetap utuh setelah purge uji.
select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'org_leader'),
    'role', 'authenticated'
  )::text,
  true
);

do $$
declare
  v_valid boolean;
  v_checked integer;
begin
  select is_valid, checked_count
  into v_valid, v_checked
  from public.verify_audit_chain();

  if not v_valid then
    raise exception 'Rantai hash audit rusak setelah purge.';
  end if;

  if v_checked < 1 then
    raise exception 'Verifikasi rantai audit tidak memeriksa baris apa pun.';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Hapus permanen oleh owner dan notifikasi lampiran tugas
-- ---------------------------------------------------------------------------

set local role authenticated;

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'staff_a'),
    'role', 'authenticated'
  )::text,
  true
);

-- file_task dibuat lebih dulu, lalu versinya.
do $$
begin
  insert into public.drive_files (
    id, workspace_id, folder_id, name, owner_id
  )
  values (
    (select id from test_ids where key = 'file_task'),
    (select id from test_ids where key = 'workspace_a'),
    (select id from test_ids where key = 'folder_share'),
    'Bukti.pdf',
    (select id from test_ids where key = 'staff_a')
  );
end $$;

insert into public.drive_file_versions (
  id, file_id, version_number, storage_bucket, storage_path,
  file_name, size, mime_type, uploaded_by
)
values (
  'c0000000-0000-4000-8000-000000000004',
  (select id from test_ids where key = 'file_task'),
  null,
  'drive',
  'pending/4',
  'Bukti.pdf',
  512,
  'application/pdf',
  (select id from test_ids where key = 'staff_a')
);

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'unit_leader'),
    'role', 'authenticated'
  )::text,
  true
);

insert into public.task_file_links (
  task_id, file_id, linked_by, share_with_task_viewers
)
values (
  (select id from test_ids where key = 'task_a'),
  (select id from test_ids where key = 'file_task'),
  (select id from test_ids where key = 'unit_leader'),
  true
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
begin
  perform public.drive_soft_delete_file(
    (select id from test_ids where key = 'file_task')
  );
end $$;

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'unit_leader'),
    'role', 'authenticated'
  )::text,
  true
);

do $$
declare
  v_paths integer;
begin
  select count(*) into v_paths
  from public.drive_permanently_delete_file(
    (select id from test_ids where key = 'file_task')
  );

  if v_paths < 1 then
    raise exception 'Hapus permanen harus mengembalikan path storage.';
  end if;
end $$;

-- Lampiran tugas bertahan sebagai tombstone setelah berkas dihapus permanen.
do $$
begin
  if not exists (
    select 1
    from public.task_file_links
    where task_id = (select id from test_ids where key = 'task_a')
      and file_id is null
      and file_name = 'Bukti.pdf'
  ) then
    raise exception 'Tautan tombstone harus menyimpan nama berkas terakhir.';
  end if;
end $$;

-- Penonton tugas tetap melihat tombstone; tautan tidak ikut terhapus.
select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'staff_a'),
    'role', 'authenticated'
  )::text,
  true
);

do $$
begin
  if not exists (
    select 1
    from public.task_file_links
    where task_id = (select id from test_ids where key = 'task_a')
      and file_id is null
      and file_name = 'Bukti.pdf'
  ) then
    raise exception 'Penonton tugas harus tetap melihat tombstone lampiran.';
  end if;
end $$;

-- Notifikasi hanya terlihat oleh penerimanya melalui RLS.
select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'staff_a'),
    'role', 'authenticated'
  )::text,
  true
);

do $$
begin
  if not exists (
    select 1
    from public.notifications
    where type = 'drive_file_permanently_deleted'
      and user_id = (select id from test_ids where key = 'staff_a')
  ) then
    raise exception 'Penonton tugas harus menerima notifikasi hapus permanen.';
  end if;
end $$;

-- Bukan owner tidak boleh menghapus permanen.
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
  perform public.drive_permanently_delete_file(
    (select id from test_ids where key = 'file_other')
  );

  raise exception 'Non-owner seharusnya tidak dapat menghapus permanen.';
exception
  when others then
    if sqlerrm <> 'Hanya pemilik yang dapat menghapus permanen.' then
      raise;
    end if;
end $$;

-- Permintaan akses memberi notifikasi ke pemilik berkas.
select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'collab'),
    'role', 'authenticated'
  )::text,
  true
);

do $$
begin
  perform public.drive_request_access(
    (select id from test_ids where key = 'file_other'),
    (select id from test_ids where key = 'task_a')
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
begin
  if not exists (
    select 1 from public.notifications
    where type = 'drive_access_requested'
      and user_id = (select id from test_ids where key = 'staff_a')
      and drive_file_id = (select id from test_ids where key = 'file_other')
  ) then
    raise exception 'Pemilik berkas harus menerima notifikasi permintaan akses.';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Audit akses berkas
-- ---------------------------------------------------------------------------

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'staff_a'),
    'role', 'authenticated'
  )::text,
  true
);

select public.log_event(
  p_action => 'file_access',
  p_entity_type => 'drive_file',
  p_entity_id => (select id from test_ids where key = 'file_a')::text,
  p_unit_id => (select id from test_ids where key = 'unit_a'),
  p_changed_fields => array['file_access'],
  p_new_values => jsonb_build_object(
    'file_name', 'Laporan.pdf',
    'version_id', 'c0000000-0000-4000-8000-000000000002'
  )
);

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'outsider'),
    'role', 'authenticated'
  )::text,
  true
);

do $$
begin
  perform public.log_event(
    p_action => 'file_access',
    p_entity_type => 'drive_file',
    p_entity_id => (select id from test_ids where key = 'file_a')::text,
    p_unit_id => (select id from test_ids where key = 'unit_a')
  );

  raise exception 'Orang luar seharusnya tidak dapat menulis audit akses.';
exception
  when others then
    if sqlerrm <> 'Data tidak dapat diakses.' then
      raise;
    end if;
end $$;

reset role;

do $$
declare
  v_count integer;
begin
  select count(*) into v_count
  from public.audit_logs
  where action = 'file_access'
    and entity_type = 'drive_file'
    and entity_id = (select id from test_ids where key = 'file_a')::text
    and actor_id = (select id from test_ids where key = 'staff_a')
    and unit_id = (select id from test_ids where key = 'unit_a');

  if v_count <> 1 then
    raise exception 'Audit file_access Drive tidak tercatat: %', v_count;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Migrasi dokumen lama idempoten: sebelum = sesudah
-- ---------------------------------------------------------------------------

do $$
declare
  v_row record;
  v_conflicts integer;
begin
  select count(*) into v_conflicts from public.drive_migration_conflicts;

  for v_row in select * from public.migrate_documents_to_drive() loop
    if v_row.before_count <> v_row.after_count then
      raise exception 'Migrasi tidak idempoten untuk %: % vs %',
        v_row.metric, v_row.before_count, v_row.after_count;
    end if;
  end loop;

  if (select count(*) from public.drive_migration_conflicts) <> v_conflicts then
    raise exception 'Migrasi ulang menambah konflik nama.';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Ringkasan
-- ---------------------------------------------------------------------------

do $$
begin
  raise notice 'drive_rls: semua pemeriksaan lulus';
end $$;

rollback;
