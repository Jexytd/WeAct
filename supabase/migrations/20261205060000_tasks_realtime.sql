-- ---------------------------------------------------------------------------
-- Realtime untuk papan Kanban proyek
--
-- Tabel tasks belum pernah masuk publikasi supabase_realtime, sehingga
-- langganan postgres_changes pada papan Kanban tidak pernah menerima event.
-- ---------------------------------------------------------------------------

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin
      alter publication supabase_realtime add table public.tasks;
    exception
      when duplicate_object then null;
    end;
  end if;
end $$;
