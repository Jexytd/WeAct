-- Perbaikan cakupan unit Dashboard Pimpinan.
--
-- `return query` menambahkan baris ke hasil tetapi TIDAK menghentikan fungsi.
-- Pada versi sebelumnya:
--   1. Pengguna yang melihat seluruh institusi (kepala kantor/wakil) dengan
--      tabel units masih kosong jatuh ke pemeriksaan `my_unit_id()` dan gagal
--      dengan "Unit pengguna belum diatur." — kondisi persis instalasi baru.
--   2. Cabang `p_include_children` berlanjut ke `return query select v_unit`,
--      sehingga unit target dikembalikan berulang kali (unit_descendants sudah
--      mencakup target itu sendiri).
--
-- Fungsi ini mengembalikan tepat satu baris per unit dalam cakupan.

create or replace function public.leadership_scope_units(
  p_unit_id uuid,
  p_include_children boolean
)
returns setof uuid
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_unit uuid := p_unit_id;
begin
  if not public.is_leader() then
    raise exception 'Anda tidak memiliki akses ke Dashboard Pimpinan.';
  end if;

  if v_unit is null then
    if public.sees_all() then
      return query select u.id from public.units u;
      return;
    end if;

    v_unit := public.my_unit_id();

    if v_unit is null then
      raise exception 'Unit pengguna belum diatur.';
    end if;

    return query
    select descendants.id
    from public.unit_descendants(v_unit) as descendants(id);
    return;
  end if;

  if not public.sees_all() and not public.can_access_unit(v_unit) then
    raise exception 'Unit di luar cakupan Anda.';
  end if;

  if p_include_children then
    return query
    select descendants.id
    from public.unit_descendants(v_unit) as descendants(id);
  else
    return query select v_unit;
  end if;
end;
$$;
