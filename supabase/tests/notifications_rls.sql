-- Uji notifikasi: trigger, preferensi, dedupe tenggat, dan RLS.
-- Dijalankan pada database development di dalam transaksi yang selalu
-- di-rollback, sehingga tidak meninggalkan data uji.
--
--   supabase db query --remote=jcwzzbhnnogniygqcapn --yes \
--     --file supabase/tests/notifications_rls.sql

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
  ('task_self', 'dddddddd-dddd-4ddd-8ddd-ddddddddddd5'),
  ('task_soon', 'dddddddd-dddd-4ddd-8ddd-ddddddddddd6'),
  ('task_late', 'dddddddd-dddd-4ddd-8ddd-ddddddddddd7'),
  ('comment', 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee5');

-- ---------------------------------------------------------------------------
-- Persiapan
-- ---------------------------------------------------------------------------

insert into public.units (id, code, name, short_name)
values
  ((select id from test_ids where key = 'unit_a'), 'TEST-NOTIF-UNIT-A', 'Unit Uji A', 'Uji A'),
  ((select id from test_ids where key = 'unit_b'), 'TEST-NOTIF-UNIT-B', 'Unit Uji B', 'Uji B');

insert into public.positions (id, code, title, unit_id)
values (
  (select id from test_ids where key = 'position_a'),
  'TEST-NOTIF-POSITION-A',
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
    'authenticated', 'authenticated', 'admin.notif@weact.test', '',
    now(),
    jsonb_build_object(
      'provider', 'email',
      'providers', jsonb_build_array('email'),
      'weact_role', 'kepala_kantor',
      'weact_unit_id', (select id from test_ids where key = 'unit_a')
    ),
    jsonb_build_object('full_name', 'Admin Notif'),
    now(), now()
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    (select id from test_ids where key = 'author'),
    'authenticated', 'authenticated', 'penulis.notif@weact.test', '',
    now(),
    jsonb_build_object(
      'provider', 'email',
      'providers', jsonb_build_array('email'),
      'weact_role', 'staf',
      'weact_unit_id', (select id from test_ids where key = 'unit_a'),
      'weact_position_id', (select id from test_ids where key = 'position_a')
    ),
    jsonb_build_object('full_name', 'Penulis Notif'),
    now(), now()
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    (select id from test_ids where key = 'peer'),
    'authenticated', 'authenticated', 'rekan.notif@weact.test', '',
    now(),
    jsonb_build_object(
      'provider', 'email',
      'providers', jsonb_build_array('email'),
      'weact_role', 'staf',
      'weact_unit_id', (select id from test_ids where key = 'unit_a')
    ),
    jsonb_build_object('full_name', 'Rekan Notif'),
    now(), now()
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    (select id from test_ids where key = 'outsider'),
    'authenticated', 'authenticated', 'luar.notif@weact.test', '',
    now(),
    jsonb_build_object(
      'provider', 'email',
      'providers', jsonb_build_array('email'),
      'weact_role', 'staf',
      'weact_unit_id', (select id from test_ids where key = 'unit_b')
    ),
    jsonb_build_object('full_name', 'Orang Luar Notif'),
    now(), now()
  );

-- Setiap profil baru mendapat delapan belas preferensi bawaan (15 lama + 3 Drive).
do $$
begin
  if (
    select count(*) from public.notification_preferences
    where user_id in (select id from test_ids where key in ('admin', 'author', 'peer', 'outsider'))
  ) <> 72 then
    raise exception 'Preferensi bawaan tidak lengkap untuk profil uji.';
  end if;
end $$;

-- Admin membuat tugas untuk rekan. Admin adalah pelaku, rekan penerima.
select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'admin'),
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
  'Tugas uji notifikasi',
  (select id from test_ids where key = 'unit_a'),
  (select id from test_ids where key = 'admin'),
  (select id from test_ids where key = 'peer'),
  'todo', 'normal', current_date, current_date + 7
);

-- Admin menugaskan dirinya sendiri: tidak boleh ada notifikasi.
insert into public.tasks (
  id, title, unit_id, creator_id, assignee_id,
  status, priority, start_date, due_date
)
values (
  (select id from test_ids where key = 'task_self'),
  'Tugas untuk diri sendiri',
  (select id from test_ids where key = 'unit_a'),
  (select id from test_ids where key = 'admin'),
  (select id from test_ids where key = 'admin'),
  'todo', 'normal', current_date, current_date + 3
);

reset role;

do $$
begin
  if not exists (
    select 1 from public.notifications
    where user_id = (select id from test_ids where key = 'peer')
      and task_id = (select id from test_ids where key = 'task')
      and type = 'assigned'
      and actor_id = (select id from test_ids where key = 'admin')
      and title = 'Admin Notif menugaskan Anda'
      and body = 'Tugas uji notifikasi'
  ) then
    raise exception 'Notifikasi penugasan tidak dibuat dengan isi yang benar.';
  end if;

  if exists (
    select 1 from public.notifications
    where user_id = (select id from test_ids where key = 'admin')
      and task_id = (select id from test_ids where key = 'task_self')
  ) then
    raise exception 'Pengguna menerima notifikasi untuk tindakannya sendiri.';
  end if;

  if (
    select count(*) from public.notifications
    where task_id = (select id from test_ids where key = 'task')
      and type = 'assigned'
  ) <> 1 then
    raise exception 'Notifikasi penugasan dibuat lebih dari sekali.';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Perubahan status oleh pelaksana: pembuat menerima, pelaku tidak.
-- ---------------------------------------------------------------------------

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'peer'),
    'role', 'authenticated'
  )::text,
  true
);
set local role authenticated;

update public.tasks
set status = 'in_progress'
where id = (select id from test_ids where key = 'task');

reset role;

do $$
begin
  if not exists (
    select 1 from public.notifications
    where user_id = (select id from test_ids where key = 'admin')
      and task_id = (select id from test_ids where key = 'task')
      and type = 'status_changed'
      and title = 'Rekan Notif mengubah status tugas'
      and body = 'Tugas uji notifikasi (Belum dikerjakan menjadi Sedang dikerjakan)'
  ) then
    raise exception 'Notifikasi perubahan status tidak sesuai.';
  end if;

  if exists (
    select 1 from public.notifications
    where user_id = (select id from test_ids where key = 'peer')
      and task_id = (select id from test_ids where key = 'task')
      and type = 'status_changed'
  ) then
    raise exception 'Pelaku perubahan status menerima notifikasi sendiri.';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Komentar dengan sebutan: rekan hanya menerima mention, bukan komentar.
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
  (select id from test_ids where key = 'comment'),
  (select id from test_ids where key = 'task'),
  (select id from test_ids where key = 'author'),
  'Halo @Rekan Notif, mohon dicek.'
);

insert into public.task_comment_mentions (comment_id, user_id)
values (
  (select id from test_ids where key = 'comment'),
  (select id from test_ids where key = 'peer')
);

reset role;

do $$
begin
  if (
    select count(*) from public.notifications
    where user_id = (select id from test_ids where key = 'peer')
      and comment_id = (select id from test_ids where key = 'comment')
  ) <> 1 then
    raise exception 'Penerima sebutan mendapat lebih dari satu notifikasi komentar.';
  end if;

  if not exists (
    select 1 from public.notifications
    where user_id = (select id from test_ids where key = 'peer')
      and comment_id = (select id from test_ids where key = 'comment')
      and type = 'mention'
      and title = 'Penulis Notif menyebut Anda dalam komentar'
      and body = 'Halo @Rekan Notif, mohon dicek.'
  ) then
    raise exception 'Notifikasi sebutan tidak sesuai.';
  end if;

  if not exists (
    select 1 from public.notifications
    where user_id = (select id from test_ids where key = 'admin')
      and comment_id = (select id from test_ids where key = 'comment')
      and type = 'comment'
  ) then
    raise exception 'Pembuat tugas tidak menerima notifikasi komentar.';
  end if;
end $$;

-- Komentar tanpa sebutan: pembuat dan pelaksana menerima, pelaku tidak.
select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'peer'),
    'role', 'authenticated'
  )::text,
  true
);
set local role authenticated;

insert into public.task_comments (task_id, author_id, body)
values (
  (select id from test_ids where key = 'task'),
  (select id from test_ids where key = 'peer'),
  'Sudah saya periksa.'
);

reset role;

do $$
begin
  if not exists (
    select 1 from public.notifications
    where user_id = (select id from test_ids where key = 'admin')
      and task_id = (select id from test_ids where key = 'task')
      and type = 'comment'
      and title = 'Rekan Notif mengomentari tugas'
      and body = 'Sudah saya periksa.'
  ) then
    raise exception 'Pembuat tugas tidak menerima notifikasi komentar.';
  end if;

  if exists (
    select 1 from public.notifications
    where user_id = (select id from test_ids where key = 'peer')
      and task_id = (select id from test_ids where key = 'task')
      and type = 'comment'
  ) then
    raise exception 'Pelaku komentar menerima notifikasi komentar sendiri.';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Preferensi aplikasi dimatikan: notifikasi jenis itu tidak dibuat.
-- ---------------------------------------------------------------------------

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'peer'),
    'role', 'authenticated'
  )::text,
  true
);
set local role authenticated;

update public.notification_preferences
set in_app = false
where user_id = (select id from test_ids where key = 'peer')
  and type = 'comment';

reset role;

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'author'),
    'role', 'authenticated'
  )::text,
  true
);
set local role authenticated;

insert into public.task_comments (task_id, author_id, body)
values (
  (select id from test_ids where key = 'task'),
  (select id from test_ids where key = 'author'),
  'Komentar yang tidak boleh masuk ke rekan.'
);

reset role;

do $$
begin
  if exists (
    select 1 from public.notifications
    where user_id = (select id from test_ids where key = 'peer')
      and task_id = (select id from test_ids where key = 'task')
      and type = 'comment'
      and body = 'Komentar yang tidak boleh masuk ke rekan.'
  ) then
    raise exception 'Preferensi aplikasi tidak dihormati.';
  end if;
end $$;

-- Penerima yang kehilangan akses (profil nonaktif) tidak mendapat notifikasi.
update public.notification_preferences
set in_app = true
where user_id = (select id from test_ids where key = 'peer')
  and type = 'comment';

update public.profiles
set is_active = false
where id = (select id from test_ids where key = 'peer');

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'author'),
    'role', 'authenticated'
  )::text,
  true
);
set local role authenticated;

insert into public.task_comments (task_id, author_id, body)
values (
  (select id from test_ids where key = 'task'),
  (select id from test_ids where key = 'author'),
  'Komentar untuk penerima nonaktif.'
);

reset role;

update public.profiles
set is_active = true
where id = (select id from test_ids where key = 'peer');

do $$
begin
  if exists (
    select 1 from public.notifications
    where user_id = (select id from test_ids where key = 'peer')
      and body = 'Komentar untuk penerima nonaktif.'
  ) then
    raise exception 'Penerima tanpa akses tugas tetap mendapat notifikasi.';
  end if;

  if not exists (
    select 1 from public.notifications
    where user_id = (select id from test_ids where key = 'admin')
      and body = 'Komentar untuk penerima nonaktif.'
  ) then
    raise exception 'Penerima aktif tidak mendapat notifikasi komentar.';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Pengingat tenggat: sekali per tugas/jenis, lewati tugas selesai.
-- ---------------------------------------------------------------------------

-- Lepas klaim JWT agar perubahan data uji tidak dianggap tindakan pengguna.
select set_config('request.jwt.claims', '', true);

update public.tasks
set due_date = (now() at time zone 'Asia/Jakarta')::date
where id = (select id from test_ids where key = 'task');

select public.generate_due_notifications();
select public.generate_due_notifications();

do $$
declare
  v_count integer;
begin
  select count(*) into v_count
  from public.notifications
  where user_id = (select id from test_ids where key = 'peer')
    and task_id = (select id from test_ids where key = 'task')
    and type = 'due_today';

  if v_count <> 1 then
    raise exception 'Pengingat tenggat hari ini harus tepat satu, ditemukan %.', v_count;
  end if;
end $$;

-- H-1 dan lewat tenggat juga tepat satu setelah job dijalankan dua kali.
insert into public.tasks (
  id, title, unit_id, creator_id, assignee_id,
  status, priority, start_date, due_date
)
values
  (
    (select id from test_ids where key = 'task_soon'),
    'Tugas tenggat besok',
    (select id from test_ids where key = 'unit_a'),
    (select id from test_ids where key = 'admin'),
    (select id from test_ids where key = 'peer'),
    'todo', 'normal',
    (now() at time zone 'Asia/Jakarta')::date - 10,
    (now() at time zone 'Asia/Jakarta')::date + 1
  ),
  (
    (select id from test_ids where key = 'task_late'),
    'Tugas lewat tenggat',
    (select id from test_ids where key = 'unit_a'),
    (select id from test_ids where key = 'admin'),
    (select id from test_ids where key = 'peer'),
    'todo', 'normal',
    (now() at time zone 'Asia/Jakarta')::date - 10,
    (now() at time zone 'Asia/Jakarta')::date - 1
  );

select public.generate_due_notifications();
select public.generate_due_notifications();

do $$
declare
  v_soon integer;
  v_late integer;
begin
  select count(*) into v_soon
  from public.notifications
  where user_id = (select id from test_ids where key = 'peer')
    and task_id = (select id from test_ids where key = 'task_soon')
    and type = 'due_soon';

  select count(*) into v_late
  from public.notifications
  where user_id = (select id from test_ids where key = 'peer')
    and task_id = (select id from test_ids where key = 'task_late')
    and type = 'overdue';

  if v_soon <> 1 then
    raise exception 'Pengingat H-1 harus tepat satu, ditemukan %.', v_soon;
  end if;

  if v_late <> 1 then
    raise exception 'Pengingat lewat tenggat harus tepat satu, ditemukan %.', v_late;
  end if;
end $$;

-- Tugas selesai tidak menghasilkan pengingat, termasuk yang telat.
update public.tasks
set status = 'done',
    start_date = (now() at time zone 'Asia/Jakarta')::date - 10,
    due_date = (now() at time zone 'Asia/Jakarta')::date - 3
where id = (select id from test_ids where key = 'task');

delete from public.notifications
where user_id = (select id from test_ids where key = 'peer')
  and task_id = (select id from test_ids where key = 'task')
  and type in ('due_soon', 'due_today', 'overdue');

select public.generate_due_notifications();

do $$
begin
  if exists (
    select 1 from public.notifications
    where user_id = (select id from test_ids where key = 'peer')
      and task_id = (select id from test_ids where key = 'task')
      and type = 'overdue'
  ) then
    raise exception 'Tugas selesai tetap mendapat pengingat tenggat.';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- RLS: hanya notifikasi sendiri, tanpa insert, tanpa ubah isi.
-- ---------------------------------------------------------------------------

-- Pastikan ada notifikasi milik rekan dan milik penulis.
insert into public.notifications (user_id, type, task_id, title, body)
values (
  (select id from test_ids where key = 'author'),
  'comment',
  (select id from test_ids where key = 'task'),
  'Notifikasi milik penulis',
  'Isi uji'
);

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
  if exists (
    select 1 from public.notifications
    where user_id = (select id from test_ids where key = 'author')
  ) then
    raise exception 'RLS membocorkan notifikasi pengguna lain.';
  end if;

  if exists (
    select 1 from public.notifications
    where user_id = (select id from test_ids where key = 'outsider')
  ) then
    raise exception 'RLS membocorkan notifikasi orang luar.';
  end if;

  if not exists (
    select 1 from public.notifications
    where user_id = (select id from test_ids where key = 'peer')
  ) then
    raise exception 'Pengguna tidak dapat membaca notifikasinya sendiri.';
  end if;

  begin
    insert into public.notifications (user_id, type, title, body)
    values (
      (select id from test_ids where key = 'peer'),
      'comment',
      'Sisipan klien',
      'Tidak boleh'
    );
    raise exception 'Klien dapat membuat notifikasi.';
  exception
    when insufficient_privilege then null;
  end;

  begin
    update public.notifications
    set title = 'Diubah klien'
    where user_id = (select id from test_ids where key = 'peer');
    raise exception 'Klien dapat mengubah isi notifikasi.';
  exception
    when others then
      if sqlerrm not like 'Notifikasi hanya dapat ditandai dibaca.%' then
        raise;
      end if;
  end;

  update public.notifications
  set read_at = now()
  where user_id = (select id from test_ids where key = 'peer')
    and type = 'assigned';

  if not exists (
    select 1 from public.notifications
    where user_id = (select id from test_ids where key = 'peer')
      and type = 'assigned'
      and read_at is not null
  ) then
    raise exception 'Pengguna tidak dapat menandai notifikasinya dibaca.';
  end if;
end $$;

reset role;

do $$
declare
  v_author_count integer;
begin
  select count(*) into v_author_count
  from public.notifications
  where user_id = (select id from test_ids where key = 'author')
    and read_at is null;

  if v_author_count = 0 then
    raise exception 'Notifikasi penulis berubah padahal bukan milik rekan.';
  end if;
end $$;

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'peer'),
    'role', 'authenticated'
  )::text,
  true
);
set local role authenticated;

delete from public.notifications
where user_id = (select id from test_ids where key = 'peer');

reset role;

do $$
begin
  if exists (
    select 1 from public.notifications
    where user_id = (select id from test_ids where key = 'peer')
  ) then
    raise exception 'Pengguna tidak dapat menghapus notifikasinya.';
  end if;

  if not exists (
    select 1 from public.notifications
    where user_id = (select id from test_ids where key = 'author')
  ) then
    raise exception 'Penghapusan menghapus notifikasi pengguna lain.';
  end if;
end $$;

rollback;
