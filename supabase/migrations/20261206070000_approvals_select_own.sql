-- Perbaikan: pengaju dapat membaca pengajuannya sendiri secara langsung.
--
-- Kebijakan select sebelumnya hanya memakai can_view_approval_request(id),
-- yang melakukan subquery ke approval_requests. Saat PostgREST memakai
-- INSERT ... RETURNING (mis. .insert().select("id")), subquery tersebut belum
-- melihat baris yang baru dibuat sehingga Postgres melaporkan
-- "new row violates row-level security policy". Kebijakan tambahan ini
-- mengevaluasi kolom baris baru secara langsung sehingga RETURNING berhasil.

drop policy if exists "approval_requests_select_own" on public.approval_requests;
create policy "approval_requests_select_own"
  on public.approval_requests for select
  to authenticated
  using (requester_id = auth.uid());
