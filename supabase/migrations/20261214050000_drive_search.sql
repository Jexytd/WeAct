-- Pencarian WeAct Drive.
--
-- LIKE (`~~`) bukan operator leakproof, sehingga planner PostgreSQL tidak
-- dapat memakai index trigram pada kueri ber-RLS (policy diperlakukan sebagai
-- security barrier). Fungsi security definer ini mencari kandidat dengan
-- index trigram lalu memverifikasi akses setiap kandidat lewat
-- drive_effective_role. Hasil tetap hanya berkas yang boleh dilihat pengguna.

create or replace function public.drive_search_files(
  p_workspace uuid,
  p_folder uuid,
  p_query text,
  p_limit integer default 50
)
returns setof public.drive_files
language plpgsql
security definer
set search_path = ''
stable
as $$
declare
  v_user uuid := auth.uid();
  v_limit integer := least(greatest(coalesce(p_limit, 50), 1), 100);
  v_pattern text;
  v_root uuid;
begin
  if v_user is null then
    raise exception 'Anda harus masuk terlebih dahulu.';
  end if;

  if p_workspace is null then
    raise exception 'Ruang kerja wajib diisi.';
  end if;

  select f.id
  into v_root
  from public.drive_folders f
  where f.workspace_id = p_workspace
    and f.parent_id is null;

  if not found then
    raise exception 'Ruang kerja tidak ditemukan.';
  end if;

  if p_folder is not null then
    if public.drive_effective_role(v_user, p_folder, null) is null then
      raise exception 'Folder tidak ditemukan atau Anda tidak memiliki akses.'
        using errcode = '42501';
    end if;
  elsif public.drive_effective_role(v_user, v_root, null) is null then
    raise exception 'Anda tidak memiliki akses ke ruang kerja ini.'
      using errcode = '42501';
  end if;

  p_query := lower(btrim(coalesce(p_query, '')));

  if p_query = '' then
    return;
  end if;

  -- Perlakukan % dan _ sebagai karakter biasa.
  p_query := replace(p_query, '\', '\\');
  p_query := replace(p_query, '%', '\%');
  p_query := replace(p_query, '_', '\_');
  v_pattern := '%' || p_query || '%';

  return query
  select c.*
  from (
    select f.*
    from public.drive_files f
    where f.workspace_id = p_workspace
      and f.deleted_at is null
      and (p_folder is null or f.folder_id = p_folder)
      and lower(f.name) like v_pattern
    order by lower(f.name), f.id
    limit 250
  ) c
  where public.drive_effective_role(v_user, null, c.id) is not null
  order by lower(c.name), c.id
  limit v_limit;
end;
$$;

grant execute on function public.drive_search_files(uuid, uuid, text, integer)
  to authenticated;
