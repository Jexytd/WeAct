-- Notifikasi WeAct: penugasan, sebutan, komentar, perubahan status, dan tenggat.
-- Notifikasi hanya dibuat oleh trigger/fungsi server (security definer).
-- Pengguna hanya dapat membaca, menandai dibaca, dan menghapus notifikasinya.

create extension if not exists pg_cron;

-- ---------------------------------------------------------------------------
-- Tipe
-- ---------------------------------------------------------------------------

create type public.notification_type as enum (
  'assigned',
  'mention',
  'comment',
  'status_changed',
  'due_soon',
  'due_today',
  'overdue'
);

-- ---------------------------------------------------------------------------
-- Tabel
-- ---------------------------------------------------------------------------

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  type public.notification_type not null,
  task_id uuid references public.tasks (id) on delete cascade,
  comment_id uuid references public.task_comments (id) on delete cascade,
  actor_id uuid references public.profiles (id) on delete set null,
  title text not null check (length(btrim(title)) > 0),
  body text not null check (char_length(body) <= 300),
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create index notifications_user_idx
  on public.notifications (user_id, read_at, created_at);
create index notifications_user_created_idx
  on public.notifications (user_id, created_at desc);
create index notifications_task_idx
  on public.notifications (task_id);

-- Satu pengingat tenggat per tugas, jenis, dan pengguna.
create unique index notifications_due_once_key
  on public.notifications (user_id, task_id, type)
  where type in ('due_soon', 'due_today', 'overdue');

-- Satu notifikasi komentar/sebutan per komentar dan pengguna.
create unique index notifications_comment_once_key
  on public.notifications (user_id, comment_id, type)
  where comment_id is not null and type in ('comment', 'mention');

alter table public.notifications replica identity full;

create table public.notification_preferences (
  user_id uuid not null references public.profiles (id) on delete cascade,
  type public.notification_type not null,
  in_app boolean not null default true,
  email boolean not null default false,
  primary key (user_id, type)
);

-- ---------------------------------------------------------------------------
-- Fungsi bantu
-- ---------------------------------------------------------------------------

create or replace function public.notification_actor_name(p_actor uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (
      select nullif(btrim(p.full_name), '')
      from public.profiles p
      where p.id = p_actor
    ),
    'Seseorang'
  );
$$;

create or replace function public.notification_excerpt(p_body text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when length(clean) > 100 then left(clean, 97) || '...'
    else clean
  end
  from (
    select regexp_replace(btrim(coalesce(p_body, '')), '\s+', ' ', 'g') as clean
  ) as normalized;
$$;

-- Membuat notifikasi bila penerima masih aktif, masih dapat melihat tugas,
-- bukan pelaku, dan mengaktifkan notifikasi aplikasi untuk jenis tersebut.
create or replace function public.create_notification(
  p_user_id uuid,
  p_type public.notification_type,
  p_task_id uuid,
  p_comment_id uuid,
  p_actor_id uuid,
  p_title text,
  p_body text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if p_user_id is null or p_user_id = p_actor_id then
    return null;
  end if;

  if p_task_id is not null
    and not public.can_user_view_task(p_user_id, p_task_id) then
    return null;
  end if;

  if not coalesce(
    (
      select np.in_app
      from public.notification_preferences np
      where np.user_id = p_user_id
        and np.type = p_type
    ),
    true
  ) then
    return null;
  end if;

  insert into public.notifications (
    user_id, type, task_id, comment_id, actor_id, title, body
  )
  values (
    p_user_id, p_type, p_task_id, p_comment_id, p_actor_id, p_title, p_body
  )
  on conflict do nothing
  returning id into v_id;

  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Preferensi bawaan untuk setiap pengguna
-- ---------------------------------------------------------------------------

create or replace function public.seed_notification_preferences()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.notification_preferences (user_id, type)
  select new.id, t.type
  from (
    values
      ('assigned'::public.notification_type),
      ('mention'::public.notification_type),
      ('comment'::public.notification_type),
      ('status_changed'::public.notification_type),
      ('due_soon'::public.notification_type),
      ('due_today'::public.notification_type),
      ('overdue'::public.notification_type)
  ) as t(type)
  on conflict do nothing;

  return new;
end;
$$;

create trigger profiles_seed_notification_preferences
  after insert on public.profiles
  for each row execute function public.seed_notification_preferences();

insert into public.notification_preferences (user_id, type)
select p.id, t.type
from public.profiles p
cross join (
  values
    ('assigned'::public.notification_type),
    ('mention'::public.notification_type),
    ('comment'::public.notification_type),
    ('status_changed'::public.notification_type),
    ('due_soon'::public.notification_type),
    ('due_today'::public.notification_type),
    ('overdue'::public.notification_type)
) as t(type)
on conflict do nothing;

-- ---------------------------------------------------------------------------
-- Trigger: penugasan
-- ---------------------------------------------------------------------------

create or replace function public.notify_task_assigned()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
begin
  if new.assignee_id is null then
    return null;
  end if;

  if tg_op = 'UPDATE'
    and new.assignee_id is not distinct from old.assignee_id then
    return null;
  end if;

  perform public.create_notification(
    new.assignee_id,
    'assigned',
    new.id,
    null,
    v_actor,
    public.notification_actor_name(v_actor) || ' menugaskan Anda',
    new.title
  );

  return null;
end;
$$;

create trigger tasks_notify_assigned
  after insert or update of assignee_id on public.tasks
  for each row execute function public.notify_task_assigned();

-- ---------------------------------------------------------------------------
-- Trigger: perubahan status
-- ---------------------------------------------------------------------------

create or replace function public.notify_task_status_changed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_old_label text;
  v_new_label text;
begin
  if new.status is not distinct from old.status then
    return null;
  end if;

  v_old_label := case old.status
    when 'todo' then 'Belum mulai'
    when 'in_progress' then 'Dikerjakan'
    when 'on_hold' then 'Ditunda'
    when 'completed' then 'Selesai'
  end;

  v_new_label := case new.status
    when 'todo' then 'Belum mulai'
    when 'in_progress' then 'Dikerjakan'
    when 'on_hold' then 'Ditunda'
    when 'completed' then 'Selesai'
  end;

  perform public.create_notification(
    r.user_id,
    'status_changed',
    new.id,
    null,
    v_actor,
    public.notification_actor_name(v_actor) || ' mengubah status tugas',
    new.title || ' (' || v_old_label || ' menjadi ' || v_new_label || ')'
  )
  from (
    select distinct candidate.user_id
    from (
      values (new.creator_id), (new.assignee_id)
    ) as candidate(user_id)
    where candidate.user_id is not null
  ) as r;

  return null;
end;
$$;

create trigger tasks_notify_status_changed
  after update of status on public.tasks
  for each row execute function public.notify_task_status_changed();

-- ---------------------------------------------------------------------------
-- Trigger: komentar dan sebutan
-- ---------------------------------------------------------------------------

create or replace function public.notify_task_comment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_task public.tasks%rowtype;
  v_body text;
begin
  select *
  into v_task
  from public.tasks t
  where t.id = new.task_id;

  if not found then
    return null;
  end if;

  v_body := public.notification_excerpt(new.body);

  -- Pembuat dan pelaksana mendapat notifikasi komentar, kecuali penulis,
  -- kecuali orang yang sudah disebut langsung di isi komentar.
  perform public.create_notification(
    r.user_id,
    'comment',
    new.task_id,
    new.id,
    new.author_id,
    public.notification_actor_name(new.author_id) || ' mengomentari tugas',
    v_body
  )
  from (
    select distinct candidate.user_id
    from (
      values (v_task.creator_id), (v_task.assignee_id)
    ) as candidate(user_id)
    where candidate.user_id is not null
      and candidate.user_id <> new.author_id
      and not exists (
        select 1
        from public.profiles p
        where p.id = candidate.user_id
          and position(('@' || p.full_name) in new.body) > 0
      )
  ) as r;

  return null;
end;
$$;

create trigger task_comments_notify_comment
  after insert on public.task_comments
  for each row execute function public.notify_task_comment();

create or replace function public.notify_task_mention()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_comment public.task_comments%rowtype;
begin
  select *
  into v_comment
  from public.task_comments c
  where c.id = new.comment_id;

  if not found then
    return null;
  end if;

  perform public.create_notification(
    new.user_id,
    'mention',
    v_comment.task_id,
    v_comment.id,
    v_comment.author_id,
    public.notification_actor_name(v_comment.author_id)
      || ' menyebut Anda dalam komentar',
    public.notification_excerpt(v_comment.body)
  );

  return null;
end;
$$;

create trigger task_comment_mentions_notify_mention
  after insert on public.task_comment_mentions
  for each row execute function public.notify_task_mention();

-- ---------------------------------------------------------------------------
-- Pengingat tenggat (dijalankan tiap jam oleh pg_cron)
-- ---------------------------------------------------------------------------

create or replace function public.generate_due_notifications()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date := (now() at time zone 'Asia/Jakarta')::date;
  v_count integer := 0;
begin
  with due as (
    select
      t.assignee_id,
      t.id as task_id,
      t.title,
      case
        when t.due_date < v_today then 'overdue'::public.notification_type
        when t.due_date = v_today then 'due_today'::public.notification_type
        else 'due_soon'::public.notification_type
      end as type
    from public.tasks t
    where t.assignee_id is not null
      and t.status <> 'completed'
      and t.due_date <= v_today + 1
  )
  insert into public.notifications (
    user_id, type, task_id, actor_id, title, body
  )
  select
    d.assignee_id,
    d.type,
    d.task_id,
    null,
    case d.type
      when 'overdue' then 'Tugas melewati tenggat'
      when 'due_today' then 'Tenggat hari ini'
      else 'Tenggat besok'
    end,
    d.title
  from due d
  where coalesce(
      (
        select np.in_app
        from public.notification_preferences np
        where np.user_id = d.assignee_id
          and np.type = d.type
      ),
      true
    )
    and public.can_user_view_task(d.assignee_id, d.task_id)
  on conflict do nothing;

  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

do $$
begin
  if exists (
    select 1 from cron.job where jobname = 'weact-due-notifications'
  ) then
    perform cron.unschedule('weact-due-notifications');
  end if;

  perform cron.schedule(
    'weact-due-notifications',
    '0 * * * *',
    'select public.generate_due_notifications();'
  );
end $$;

-- ---------------------------------------------------------------------------
-- Lindungi isi notifikasi dari perubahan klien
-- ---------------------------------------------------------------------------

create or replace function public.protect_notification_fields()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if auth.uid() is not null
    and (
      new.id is distinct from old.id
      or new.user_id is distinct from old.user_id
      or new.type is distinct from old.type
      or new.task_id is distinct from old.task_id
      or new.comment_id is distinct from old.comment_id
      or new.actor_id is distinct from old.actor_id
      or new.title is distinct from old.title
      or new.body is distinct from old.body
      or new.created_at is distinct from old.created_at
    ) then
    raise exception 'Notifikasi hanya dapat ditandai dibaca.';
  end if;

  return new;
end;
$$;

create trigger notifications_protect_fields
  before update on public.notifications
  for each row execute function public.protect_notification_fields();

create or replace function public.protect_notification_preference()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.user_id is distinct from old.user_id
    or new.type is distinct from old.type then
    raise exception 'Pengguna dan jenis notifikasi tidak dapat diubah.';
  end if;

  return new;
end;
$$;

create trigger notification_preferences_protect_fields
  before update on public.notification_preferences
  for each row execute function public.protect_notification_preference();

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------

alter table public.notifications enable row level security;
alter table public.notification_preferences enable row level security;

create policy "notifications_select_own"
  on public.notifications for select
  to authenticated
  using (user_id = auth.uid());

create policy "notifications_update_own"
  on public.notifications for update
  to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

create policy "notifications_delete_own"
  on public.notifications for delete
  to authenticated
  using (user_id = auth.uid());

create policy "notification_preferences_select_own"
  on public.notification_preferences for select
  to authenticated
  using (user_id = auth.uid());

create policy "notification_preferences_insert_own"
  on public.notification_preferences for insert
  to authenticated
  with check (user_id = auth.uid());

create policy "notification_preferences_update_own"
  on public.notification_preferences for update
  to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- ---------------------------------------------------------------------------
-- Hak akses
-- ---------------------------------------------------------------------------

revoke all on public.notifications from anon, authenticated;
revoke all on public.notification_preferences from anon, authenticated;

grant select, update, delete on public.notifications to authenticated;
grant select, insert, update on public.notification_preferences to authenticated;

-- Notifikasi tidak boleh dibuat atau dijalankan langsung oleh klien.
revoke all on function public.create_notification(
  uuid, public.notification_type, uuid, uuid, uuid, text, text
) from public, anon, authenticated;
revoke all on function public.generate_due_notifications()
  from public, anon, authenticated;

grant execute on function public.notification_actor_name(uuid) to authenticated;
grant execute on function public.notification_excerpt(text) to authenticated;

-- ---------------------------------------------------------------------------
-- Realtime
-- ---------------------------------------------------------------------------

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin
      alter publication supabase_realtime add table public.notifications;
    exception
      when duplicate_object then null;
    end;
  end if;
end $$;
