-- fix: log status after the task row exists
-- The original trigger ran BEFORE INSERT and wrote task_status_history first,
-- which violates task_status_history_task_id_fkey on every new task.

create or replace function public.set_task_completion()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'completed' then
    new.completed_at := coalesce(new.completed_at, now());
    new.progress := 100;
  elsif tg_op = 'UPDATE' and old.status = 'completed' then
    new.completed_at := null;
  end if;

  return new;
end;
$$;

create or replace function public.log_task_status()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    insert into public.task_status_history (task_id, changed_by, from_status, to_status)
    values (new.id, new.creator_id, null, new.status);
    return new;
  end if;

  if new.status is distinct from old.status then
    insert into public.task_status_history (task_id, changed_by, from_status, to_status)
    values (new.id, coalesce(auth.uid(), new.creator_id), old.status, new.status);
  end if;

  return new;
end;
$$;

drop trigger if exists tasks_log_status on public.tasks;
drop trigger if exists tasks_set_completion on public.tasks;

create trigger tasks_set_completion
  before insert or update of status on public.tasks
  for each row execute function public.set_task_completion();

create trigger tasks_log_status
  after insert or update of status on public.tasks
  for each row execute function public.log_task_status();
