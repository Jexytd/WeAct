-- Peran efektif untuk banyak folder/berkas dalam satu panggilan.
--
-- Daftar isi Drive perlu menandai aksi baris sesuai peran efektif tiap item.
-- Memanggil drive_effective_role sekali per baris berarti ratusan round trip
-- PostgREST. Fungsi ini menggabungkan seluruh perhitungan ke satu kueri tanpa
-- mengubah aturan akses: setiap peran tetap dihitung oleh drive_effective_role.

create or replace function public.drive_effective_roles(
  p_folder_ids uuid[] default '{}',
  p_file_ids uuid[] default '{}'
)
returns table (
  folder_id uuid,
  file_id uuid,
  role public.drive_role
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    f.id,
    null::uuid,
    public.drive_effective_role(auth.uid(), f.id, null)
  from unnest(coalesce(p_folder_ids, '{}'::uuid[])) as f(id)

  union all

  select
    null::uuid,
    df.id,
    public.drive_effective_role(auth.uid(), null, df.id)
  from unnest(coalesce(p_file_ids, '{}'::uuid[])) as df(id);
$$;

grant execute on function public.drive_effective_roles(uuid[], uuid[])
  to authenticated;
