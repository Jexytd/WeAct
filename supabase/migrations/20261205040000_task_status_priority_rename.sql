-- Menyelaraskan kosakata status dan prioritas tugas dengan modul Proyek.
-- Data lama ikut berubah karena nilai enum di-rename, bukan ditambah.
-- Migrasi ini juga menambahkan jenis notifikasi proyek lebih awal agar
-- migrasi berikutnya dapat memakai nilai enum tersebut.

alter type public.task_status rename value 'on_hold' to 'cancelled';
alter type public.task_status rename value 'completed' to 'done';
alter type public.task_priority rename value 'medium' to 'normal';

alter type public.notification_type add value if not exists 'project_added';
alter type public.notification_type add value if not exists 'milestone_due';

-- Nilai teks pada log aktivitas tidak mengikuti enum, jadi diselaraskan manual.
update public.task_activity
set old_value = 'done'
where old_value = 'completed';

update public.task_activity
set new_value = 'done'
where new_value = 'completed';

update public.task_activity
set old_value = 'cancelled'
where old_value = 'on_hold';

update public.task_activity
set new_value = 'cancelled'
where new_value = 'on_hold';

-- ---------------------------------------------------------------------------
-- Fungsi yang menyebut nilai enum secara literal
-- ---------------------------------------------------------------------------

create or replace function public.set_task_completion()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'done' then
    new.completed_at := coalesce(new.completed_at, now());
    new.progress := 100;
  elsif tg_op = 'UPDATE' and old.status = 'done' then
    new.completed_at := null;
  end if;

  return new;
end;
$$;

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
    when 'todo' then 'Belum dikerjakan'
    when 'in_progress' then 'Sedang dikerjakan'
    when 'done' then 'Selesai'
    when 'cancelled' then 'Dibatalkan'
  end;

  v_new_label := case new.status
    when 'todo' then 'Belum dikerjakan'
    when 'in_progress' then 'Sedang dikerjakan'
    when 'done' then 'Selesai'
    when 'cancelled' then 'Dibatalkan'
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
      and t.status <> 'done'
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

revoke all on function public.generate_due_notifications()
  from public, anon, authenticated;
