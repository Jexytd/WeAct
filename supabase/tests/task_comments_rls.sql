-- Uji RLS komentar, mention, lampiran, dan aktivitas tugas.
-- Dijalankan pada database development di dalam satu transaksi yang selalu
-- di-rollback, sehingga tidak meninggalkan data uji.
--
--   supabase db query --remote=jcwzzbhnnogniygqcapn --yes \
--     --file supabase/tests/task_comments_rls.sql
--
-- Semua assertion memakai peran `authenticated` dan klaim JWT, bukan
-- service role, sehingga kebijakan RLS benar-benar diuji.

begin;

create temp table test_ids (
  key text primary key,
  id uuid not null
) on commit drop;

grant select on test_ids to authenticated;

insert into test_ids (key, id) values
  ('unit_a', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1'),
  ('unit_b', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2'),
  ('position_a', 'cccccccc-cccc-4ccc-8ccc-ccccccccccc3'),
  ('admin', '11111111-1111-4111-8111-111111111111'),
  ('author', '22222222-2222-4222-8222-222222222222'),
  ('peer', '33333333-3333-4333-8333-333333333333'),
  ('outsider', '44444444-4444-4444-8444-444444444444'),
  ('task', 'dddddddd-dddd-4ddd-8ddd-ddddddddddd4'),
  ('comment_author', 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee5'),
  ('comment_peer', 'ffffffff-ffff-4fff-8fff-fffffffffff6');

-- ---------------------------------------------------------------------------
-- Persiapan
-- ---------------------------------------------------------------------------

insert into public.units (id, code, name, short_name)
values
  ((select id from test_ids where key = 'unit_a'), 'TEST-KOMENTAR-UNIT-A', 'Unit Uji A', 'Uji A'),
  ((select id from test_ids where key = 'unit_b'), 'TEST-KOMENTAR-UNIT-B', 'Unit Uji B', 'Uji B');

insert into public.positions (id, code, title, unit_id)
values (
  (select id from test_ids where key = 'position_a'),
  'TEST-KOMENTAR-POSITION-A',
  'Staf Uji',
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
    'authenticated', 'authenticated', 'admin.uji@weact.test', '',
    now(),
    jsonb_build_object(
      'provider', 'email',
      'providers', jsonb_build_array('email'),
      'weact_role', 'kepala_kantor',
      'weact_unit_id', (select id from test_ids where key = 'unit_a')
    ),
    jsonb_build_object('full_name', 'Admin Uji'),
    now(), now()
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    (select id from test_ids where key = 'author'),
    'authenticated', 'authenticated', 'penulis.uji@weact.test', '',
    now(),
    jsonb_build_object(
      'provider', 'email',
      'providers', jsonb_build_array('email'),
      'weact_role', 'staf',
      'weact_unit_id', (select id from test_ids where key = 'unit_a'),
      'weact_position_id', (select id from test_ids where key = 'position_a')
    ),
    jsonb_build_object('full_name', 'Penulis Uji'),
    now(), now()
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    (select id from test_ids where key = 'peer'),
    'authenticated', 'authenticated', 'rekan.uji@weact.test', '',
    now(),
    jsonb_build_object(
      'provider', 'email',
      'providers', jsonb_build_array('email'),
      'weact_role', 'staf',
      'weact_unit_id', (select id from test_ids where key = 'unit_a')
    ),
    jsonb_build_object('full_name', 'Rekan Uji'),
    now(), now()
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    (select id from test_ids where key = 'outsider'),
    'authenticated', 'authenticated', 'luar.uji@weact.test', '',
    now(),
    jsonb_build_object(
      'provider', 'email',
      'providers', jsonb_build_array('email'),
      'weact_role', 'staf',
      'weact_unit_id', (select id from test_ids where key = 'unit_b')
    ),
    jsonb_build_object('full_name', 'Orang Luar Uji'),
    now(), now()
  );

do $$
begin
  if (
    select count(*) from public.profiles
    where id in (select id from test_ids where key in ('admin', 'author', 'peer', 'outsider'))
  ) <> 4 then
    raise exception 'Persiapan gagal: profil tidak terbentuk oleh trigger auth.';
  end if;
end $$;

insert into public.tasks (
  id, title, unit_id, creator_id, assignee_id,
  status, priority, start_date, due_date
)
values (
  (select id from test_ids where key = 'task'),
  'Tugas uji komentar',
  (select id from test_ids where key = 'unit_a'),
  (select id from test_ids where key = 'author'),
  (select id from test_ids where key = 'author'),
  'todo', 'normal', current_date, current_date + 7
);

-- ---------------------------------------------------------------------------
-- Penulis: membuat komentar, mention, lampiran, dan mengubah komentarnya
-- ---------------------------------------------------------------------------

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'author'),
    'role', 'authenticated'
  )::text,
  true
);
set local role authenticated;

insert into public.task_comments (id, task_id, author_id, body)
values (
  (select id from test_ids where key = 'comment_author'),
  (select id from test_ids where key = 'task'),
  (select id from test_ids where key = 'author'),
  'Halo @Rekan Uji, mohon dicek.'
);

insert into public.task_comment_mentions (comment_id, user_id)
values (
  (select id from test_ids where key = 'comment_author'),
  (select id from test_ids where key = 'peer')
);

insert into public.task_comment_attachments (
  comment_id, file_path, file_name, size, mime_type
)
values (
  (select id from test_ids where key = 'comment_author'),
  'task/comment/berkas.pdf', 'berkas.pdf', 12345, 'application/pdf'
);

update public.task_comments
set body = 'Halo @Rekan Uji, mohon dicek hari ini.'
where id = (select id from test_ids where key = 'comment_author');

do $$
declare
  v_edited boolean;
begin
  select edited into v_edited
  from public.task_comments
  where id = (select id from test_ids where key = 'comment_author');

  if v_edited is not true then
    raise exception 'Penulis mengubah komentar tetapi edited tidak bernilai true.';
  end if;
end $$;

-- Mention orang di luar unit harus ditolak.
do $$
begin
  begin
    insert into public.task_comment_mentions (comment_id, user_id)
    values (
      (select id from test_ids where key = 'comment_author'),
      (select id from test_ids where key = 'outsider')
    );
    raise exception 'RLS gagal: mention ke pengguna tanpa akses diterima.';
  exception
    when insufficient_privilege then null;
  end;
end $$;

-- ---------------------------------------------------------------------------
-- Rekan satu unit: boleh membaca, tidak boleh mengubah/menghapus komentar orang
-- ---------------------------------------------------------------------------

reset role;
select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'peer'),
    'role', 'authenticated'
  )::text,
  true
);
set local role authenticated;

do $$
declare
  v_comments int;
  v_mentions int;
  v_attachments int;
begin
  select count(*) into v_comments
  from public.task_comments
  where task_id = (select id from test_ids where key = 'task');

  select count(*) into v_mentions
  from public.task_comment_mentions
  where comment_id = (select id from test_ids where key = 'comment_author');

  select count(*) into v_attachments
  from public.task_comment_attachments
  where comment_id = (select id from test_ids where key = 'comment_author');

  if v_comments <> 1 or v_mentions <> 1 or v_attachments <> 1 then
    raise exception
      'Rekan satu unit tidak dapat membaca komentar/mention/lampiran (%/%/%).',
      v_comments, v_mentions, v_attachments;
  end if;
end $$;

do $$
declare
  v_rows int;
begin
  update public.task_comments
  set body = 'DIUBAH ORANG LAIN'
  where id = (select id from test_ids where key = 'comment_author');
  get diagnostics v_rows = row_count;

  if v_rows <> 0 then
    raise exception 'RLS gagal: orang lain dapat mengubah komentar penulis.';
  end if;

  delete from public.task_comments
  where id = (select id from test_ids where key = 'comment_author');
  get diagnostics v_rows = row_count;

  if v_rows <> 0 then
    raise exception 'RLS gagal: orang lain dapat menghapus komentar penulis.';
  end if;
end $$;

-- Rekan boleh menulis komentar sendiri, tetapi tidak boleh menempelkan
-- lampiran pada komentar orang lain.
insert into public.task_comments (id, task_id, author_id, body)
values (
  (select id from test_ids where key = 'comment_peer'),
  (select id from test_ids where key = 'task'),
  (select id from test_ids where key = 'peer'),
  'Siap, saya cek.'
);

insert into public.task_comment_mentions (comment_id, user_id)
values (
  (select id from test_ids where key = 'comment_peer'),
  (select id from test_ids where key = 'author')
);

do $$
begin
  begin
    insert into public.task_comment_mentions (comment_id, user_id)
    values (
      (select id from test_ids where key = 'comment_peer'),
      (select id from test_ids where key = 'outsider')
    );
    raise exception 'RLS gagal: mention ke orang luar diterima.';
  exception
    when insufficient_privilege then null;
  end;
end $$;

do $$
begin
  begin
    insert into public.task_comment_attachments (
      comment_id, file_path, file_name, size, mime_type
    )
    values (
      (select id from test_ids where key = 'comment_author'),
      'task/comment/salah.pdf', 'salah.pdf', 10, 'application/pdf'
    );
    raise exception 'RLS gagal: lampiran pada komentar orang lain diterima.';
  exception
    when insufficient_privilege then null;
  end;
end $$;

insert into public.task_comment_attachments (
  comment_id, file_path, file_name, size, mime_type
)
values (
  (select id from test_ids where key = 'comment_peer'),
  'task/comment/balasan.pdf', 'balasan.pdf', 2048, 'application/pdf'
);

-- ---------------------------------------------------------------------------
-- Orang di unit lain: tidak boleh membaca apa pun dan tidak boleh menulis
-- ---------------------------------------------------------------------------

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
  v_comments int;
  v_mentions int;
  v_attachments int;
  v_activity int;
begin
  select count(*) into v_comments
  from public.task_comments
  where task_id = (select id from test_ids where key = 'task');

  select count(*) into v_mentions
  from public.task_comment_mentions;

  select count(*) into v_attachments
  from public.task_comment_attachments;

  select count(*) into v_activity
  from public.task_activity
  where task_id = (select id from test_ids where key = 'task');

  if v_comments <> 0 or v_mentions <> 0 or v_attachments <> 0 or v_activity <> 0 then
    raise exception
      'RLS gagal: orang luar dapat membaca data tugas (%/%/%/%).',
      v_comments, v_mentions, v_attachments, v_activity;
  end if;
end $$;

do $$
begin
  begin
    insert into public.task_comments (task_id, author_id, body)
    values (
      (select id from test_ids where key = 'task'),
      (select id from test_ids where key = 'outsider'),
      'Saya tidak boleh menulis di sini.'
    );
    raise exception 'RLS gagal: orang luar dapat menulis komentar.';
  exception
    when insufficient_privilege then null;
  end;
end $$;

do $$
declare
  v_rows int;
begin
  update public.task_comments
  set body = 'DIUBAH ORANG LUAR'
  where id = (select id from test_ids where key = 'comment_author');
  get diagnostics v_rows = row_count;

  if v_rows <> 0 then
    raise exception 'RLS gagal: orang luar dapat mengubah komentar.';
  end if;

  delete from public.task_comments
  where id = (select id from test_ids where key = 'comment_author');
  get diagnostics v_rows = row_count;

  if v_rows <> 0 then
    raise exception 'RLS gagal: orang luar dapat menghapus komentar.';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Admin: boleh menghapus komentar, tidak boleh mengubah isinya
-- ---------------------------------------------------------------------------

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

do $$
declare
  v_rows int;
  v_comments int;
begin
  update public.task_comments
  set body = 'DIUBAH ADMIN'
  where id = (select id from test_ids where key = 'comment_author');
  get diagnostics v_rows = row_count;

  if v_rows <> 0 then
    raise exception 'RLS gagal: admin dapat mengubah isi komentar.';
  end if;

  delete from public.task_comments
  where id = (select id from test_ids where key = 'comment_author');
  get diagnostics v_rows = row_count;

  if v_rows <> 1 then
    raise exception 'RLS gagal: admin tidak dapat menghapus komentar.';
  end if;

  select count(*) into v_comments
  from public.task_comment_mentions
  where comment_id = (select id from test_ids where key = 'comment_author');

  if v_comments <> 0 then
    raise exception 'Hapus komentar tidak menghapus mention secara berantai.';
  end if;

  select count(*) into v_comments
  from public.task_comment_attachments
  where comment_id = (select id from test_ids where key = 'comment_author');

  if v_comments <> 0 then
    raise exception 'Hapus komentar tidak menghapus lampiran secara berantai.';
  end if;
end $$;

-- Perubahan status, pelaksana, tenggat, dan prioritas harus tercatat otomatis.
update public.tasks
set
  status = 'in_progress',
  assignee_id = (select id from test_ids where key = 'peer'),
  due_date = due_date + 1,
  priority = 'high'
where id = (select id from test_ids where key = 'task');

do $$
declare
  v_total int;
  v_status int;
  v_assignee int;
  v_due int;
  v_priority int;
begin
  select count(*) into v_total
  from public.task_activity
  where task_id = (select id from test_ids where key = 'task');

  select count(*) into v_status
  from public.task_activity
  where task_id = (select id from test_ids where key = 'task')
    and type = 'status' and old_value = 'todo' and new_value = 'in_progress';

  select count(*) into v_assignee
  from public.task_activity
  where task_id = (select id from test_ids where key = 'task')
    and type = 'assignee'
    and old_value = 'Penulis Uji' and new_value = 'Rekan Uji';

  select count(*) into v_due
  from public.task_activity
  where task_id = (select id from test_ids where key = 'task')
    and type = 'due_date';

  select count(*) into v_priority
  from public.task_activity
  where task_id = (select id from test_ids where key = 'task')
    and type = 'priority' and old_value = 'normal' and new_value = 'high';

  if v_total <> 4 or v_status <> 1 or v_assignee <> 1 or v_due <> 1 or v_priority <> 1 then
    raise exception
      'Aktivitas tugas tidak lengkap: total=% status=% assignee=% due=% priority=%',
      v_total, v_status, v_assignee, v_due, v_priority;
  end if;
end $$;

-- Rekan satu unit dapat membaca aktivitas; orang luar tidak.
reset role;
select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'peer'),
    'role', 'authenticated'
  )::text,
  true
);
set local role authenticated;

do $$
begin
  if (select count(*) from public.task_activity
      where task_id = (select id from test_ids where key = 'task')) <> 4 then
    raise exception 'Rekan satu unit tidak dapat membaca aktivitas tugas.';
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
begin
  if (select count(*) from public.task_activity
      where task_id = (select id from test_ids where key = 'task')) <> 0 then
    raise exception 'RLS gagal: orang luar dapat membaca aktivitas tugas.';
  end if;
end $$;

reset role;

select 'task_comments_rls: semua assertion lulus' as result;

rollback;
