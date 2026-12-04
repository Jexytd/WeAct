-- Diskusi tugas: komentar, mention, lampiran, dan aktivitas.
-- Semua akses mengikuti visibilitas tugas yang sudah ada (public.can_view_task).

-- ---------------------------------------------------------------------------
-- Tabel
-- ---------------------------------------------------------------------------

create table public.task_comments (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.tasks (id) on delete cascade,
  author_id uuid not null references public.profiles (id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 2000),
  edited boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index task_comments_task_idx
  on public.task_comments (task_id, created_at);
create index task_comments_author_idx
  on public.task_comments (author_id);

create table public.task_comment_mentions (
  comment_id uuid not null references public.task_comments (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  primary key (comment_id, user_id)
);

create index task_comment_mentions_user_idx
  on public.task_comment_mentions (user_id);

create table public.task_comment_attachments (
  id uuid primary key default gen_random_uuid(),
  comment_id uuid not null references public.task_comments (id) on delete cascade,
  file_path text not null unique check (length(btrim(file_path)) > 0),
  file_name text not null check (length(btrim(file_name)) > 0),
  size bigint not null check (size >= 0),
  mime_type text not null check (length(btrim(mime_type)) > 0),
  created_at timestamptz not null default now()
);

create index task_comment_attachments_comment_idx
  on public.task_comment_attachments (comment_id);

create table public.task_activity (
  id bigint generated always as identity primary key,
  task_id uuid not null references public.tasks (id) on delete cascade,
  actor_id uuid references public.profiles (id) on delete set null,
  type text not null check (type in ('status', 'assignee', 'due_date', 'priority')),
  old_value text,
  new_value text,
  created_at timestamptz not null default now()
);

create index task_activity_task_idx
  on public.task_activity (task_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Fungsi bantu akses
-- ---------------------------------------------------------------------------

-- Apakah pengguna tertentu dapat melihat tugas tertentu. Mengikuti aturan
-- public.can_view_task, tetapi untuk pengguna lain (dipakai saat memilih
-- mention).
create or replace function public.can_user_view_task(target_user uuid, target_task uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.tasks t
    join public.profiles p on p.id = target_user
    where t.id = target_task
      and p.is_active
      and (
        p.role in ('kepala_kantor', 'wakil_kepala')
        or t.creator_id = p.id
        or t.assignee_id = p.id
        or exists (
          select 1
          from public.unit_chain(t.unit_id) as chain (id)
          where chain.id = p.unit_id
        )
        or exists (
          select 1
          from public.task_collaborators tc
          where tc.task_id = t.id and tc.profile_id = p.id
        )
      )
  );
$$;

create or replace function public.can_view_comment(target_comment uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.task_comments c
    where c.id = target_comment
      and public.can_view_task(c.task_id)
  );
$$;

create or replace function public.task_mention_candidates(target_task uuid)
returns table (
  id uuid,
  full_name text,
  position_title text
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    p.id,
    p.full_name,
    pos.title as position_title
  from public.profiles p
  left join public.positions pos on pos.id = p.position_id
  where p.is_active
    and public.can_view_task(target_task)
    and public.can_user_view_task(p.id, target_task)
  order by p.full_name;
$$;

-- ---------------------------------------------------------------------------
-- Trigger komentar: tandai diedit, perbarui updated_at, kunci identitas
-- ---------------------------------------------------------------------------

create or replace function public.touch_task_comment()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.task_id is distinct from old.task_id
    or new.author_id is distinct from old.author_id then
    raise exception 'Tugas dan penulis komentar tidak dapat diubah.';
  end if;

  if new.body is distinct from old.body then
    new.edited := true;
    new.updated_at := now();
  end if;

  return new;
end;
$$;

create trigger task_comments_touch
  before update on public.task_comments
  for each row execute function public.touch_task_comment();

-- ---------------------------------------------------------------------------
-- Trigger aktivitas tugas
-- ---------------------------------------------------------------------------

create or replace function public.log_task_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_old_name text;
  v_new_name text;
begin
  if new.status is distinct from old.status then
    insert into public.task_activity (task_id, actor_id, type, old_value, new_value)
    values (new.id, v_actor, 'status', old.status::text, new.status::text);
  end if;

  if new.assignee_id is distinct from old.assignee_id then
    if old.assignee_id is not null then
      select p.full_name into v_old_name
      from public.profiles p
      where p.id = old.assignee_id;
    end if;

    if new.assignee_id is not null then
      select p.full_name into v_new_name
      from public.profiles p
      where p.id = new.assignee_id;
    end if;

    insert into public.task_activity (task_id, actor_id, type, old_value, new_value)
    values (new.id, v_actor, 'assignee', v_old_name, v_new_name);
  end if;

  if new.due_date is distinct from old.due_date then
    insert into public.task_activity (task_id, actor_id, type, old_value, new_value)
    values (new.id, v_actor, 'due_date', old.due_date::text, new.due_date::text);
  end if;

  if new.priority is distinct from old.priority then
    insert into public.task_activity (task_id, actor_id, type, old_value, new_value)
    values (new.id, v_actor, 'priority', old.priority::text, new.priority::text);
  end if;

  return null;
end;
$$;

create trigger tasks_log_activity
  after update of status, assignee_id, due_date, priority on public.tasks
  for each row execute function public.log_task_activity();

-- Riwayat status lama tetap terlihat di tab aktivitas.
insert into public.task_activity (task_id, actor_id, type, old_value, new_value, created_at)
select
  h.task_id,
  h.changed_by,
  'status',
  h.from_status::text,
  h.to_status::text,
  h.created_at
from public.task_status_history h
order by h.created_at, h.id;

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------

alter table public.task_comments enable row level security;
alter table public.task_comment_mentions enable row level security;
alter table public.task_comment_attachments enable row level security;
alter table public.task_activity enable row level security;

-- Komentar
create policy "task_comments_select_visible"
  on public.task_comments for select
  to authenticated
  using (public.can_view_task(task_id));

create policy "task_comments_insert_visible_author"
  on public.task_comments for insert
  to authenticated
  with check (
    author_id = auth.uid()
    and public.can_view_task(task_id)
  );

create policy "task_comments_update_author"
  on public.task_comments for update
  to authenticated
  using (author_id = auth.uid() and public.can_view_task(task_id))
  with check (author_id = auth.uid() and public.can_view_task(task_id));

create policy "task_comments_delete_author_or_admin"
  on public.task_comments for delete
  to authenticated
  using (author_id = auth.uid() or public.is_admin());

-- Mention
create policy "task_comment_mentions_select_visible"
  on public.task_comment_mentions for select
  to authenticated
  using (public.can_view_comment(comment_id));

create policy "task_comment_mentions_insert_comment_author"
  on public.task_comment_mentions for insert
  to authenticated
  with check (
    exists (
      select 1
      from public.task_comments c
      where c.id = comment_id
        and c.author_id = auth.uid()
        and public.can_view_task(c.task_id)
        and public.can_user_view_task(user_id, c.task_id)
    )
  );

create policy "task_comment_mentions_delete_comment_author"
  on public.task_comment_mentions for delete
  to authenticated
  using (
    exists (
      select 1
      from public.task_comments c
      where c.id = comment_id
        and c.author_id = auth.uid()
    )
  );

-- Lampiran
create policy "task_comment_attachments_select_visible"
  on public.task_comment_attachments for select
  to authenticated
  using (public.can_view_comment(comment_id));

create policy "task_comment_attachments_insert_comment_author"
  on public.task_comment_attachments for insert
  to authenticated
  with check (
    exists (
      select 1
      from public.task_comments c
      where c.id = comment_id
        and c.author_id = auth.uid()
        and public.can_view_task(c.task_id)
    )
  );

create policy "task_comment_attachments_delete_comment_author"
  on public.task_comment_attachments for delete
  to authenticated
  using (
    exists (
      select 1
      from public.task_comments c
      where c.id = comment_id
        and (c.author_id = auth.uid() or public.is_admin())
    )
  );

-- Aktivitas hanya dibaca; baris dibuat oleh trigger security definer.
create policy "task_activity_select_visible"
  on public.task_activity for select
  to authenticated
  using (public.can_view_task(task_id));

-- ---------------------------------------------------------------------------
-- Hak akses
-- ---------------------------------------------------------------------------

grant select, insert, update, delete on public.task_comments to authenticated;
grant select, insert, delete on public.task_comment_mentions to authenticated;
grant select, insert, delete on public.task_comment_attachments to authenticated;
grant select on public.task_activity to authenticated;

grant execute on function public.can_user_view_task(uuid, uuid) to authenticated;
grant execute on function public.can_view_comment(uuid) to authenticated;
grant execute on function public.task_mention_candidates(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Lampiran di Supabase Storage
-- Struktur path: <task_id>/<comment_id>/<nama berkas>
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'task-attachments',
  'task-attachments',
  false,
  10485760,
  array[
    'image/png',
    'image/jpeg',
    'image/webp',
    'application/pdf',
    'text/plain',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  ]
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create policy "task_attachments_select_visible"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'task-attachments'
    and case
      when (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        then public.can_view_task(((storage.foldername(name))[1])::uuid)
      else false
    end
  );

create policy "task_attachments_insert_visible"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'task-attachments'
    and case
      when (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        then public.can_view_task(((storage.foldername(name))[1])::uuid)
      else false
    end
  );

-- ---------------------------------------------------------------------------
-- Realtime
-- ---------------------------------------------------------------------------

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin
      alter publication supabase_realtime add table public.task_comments;
    exception
      when duplicate_object then null;
    end;

    begin
      alter publication supabase_realtime add table public.task_activity;
    exception
      when duplicate_object then null;
    end;
  end if;
end $$;
