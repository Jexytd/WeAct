-- ---------------------------------------------------------------------------
-- Hotfix keamanan: hentikan eskalasi peran lewat metadata pendaftaran.
--
-- raw_user_meta_data dapat diisi sendiri oleh pengguna, baik saat signup
-- maupun lewat auth.updateUser({ data: ... }). Karena itu metadata tersebut
-- tidak boleh dipakai untuk peran, unit, jabatan, atau keputusan otorisasi
-- apa pun. Hanya raw_app_meta_data (hanya dapat ditulis lewat service role)
-- yang dipercaya. Nama tampilan tetap boleh berasal dari user metadata dengan
-- pembersihan panjang.
--
-- Versi fungsi ini sengaja tidak menyebut profiles.role_id agar tetap
-- kompatibel dengan database yang belum memiliki katalog peran. Bila kolom
-- role_id ada, trigger profil yang ada akan mengisinya dari kolom role.
-- ---------------------------------------------------------------------------

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_full_name text;
  v_app jsonb := coalesce(new.raw_app_meta_data, '{}'::jsonb);
  v_role public.app_role := 'staf';
  v_unit_id uuid;
  v_position_id uuid;
begin
  -- Nama tampilan: satu baris, tanpa spasi pinggir, maksimal 120 karakter.
  v_full_name := nullif(
    btrim(
      regexp_replace(
        coalesce(new.raw_user_meta_data ->> 'full_name', ''),
        '[\r\n\t]+',
        ' ',
        'g'
      )
    ),
    ''
  );

  if v_full_name is not null then
    v_full_name := left(v_full_name, 120);
  end if;

  -- Peran hanya dari app_metadata, dengan kunci bernamespace agar tidak
  -- bertabrakan dengan klaim internal GoTrue.
  if v_app ? 'weact_role' then
    begin
      v_role := (v_app ->> 'weact_role')::public.app_role;
    exception
      when invalid_text_representation then
        v_role := 'staf';
    end;
  end if;

  begin
    v_unit_id := nullif(v_app ->> 'weact_unit_id', '')::uuid;
  exception
    when invalid_text_representation then
      v_unit_id := null;
  end;

  if v_unit_id is not null and not exists (
    select 1 from public.units u where u.id = v_unit_id
  ) then
    v_unit_id := null;
  end if;

  begin
    v_position_id := nullif(v_app ->> 'weact_position_id', '')::uuid;
  exception
    when invalid_text_representation then
      v_position_id := null;
  end;

  if v_position_id is not null and not exists (
    select 1 from public.positions p where p.id = v_position_id
  ) then
    v_position_id := null;
  end if;

  insert into public.profiles (id, full_name, email, role, unit_id, position_id)
  values (
    new.id,
    left(coalesce(v_full_name, split_part(new.email, '@', 1)), 120),
    new.email,
    v_role,
    v_unit_id,
    v_position_id
  )
  on conflict (id) do update set email = excluded.email;

  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Profil hanya ditulis lewat service role dari kode server setelah guard
-- administrator. Pemilik akun tetap boleh mengganti nama tampilannya sendiri;
-- peran, unit, jabatan, email, dan status aktif tidak dapat diubah dari sesi
-- pengguna, bahkan bila grant tabel tidak sengaja diberikan lagi nanti
-- (trigger protect_profile_fields tetap menjadi lapisan kedua).
-- ---------------------------------------------------------------------------

revoke all on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;
grant update (full_name) on public.profiles to authenticated;

-- ---------------------------------------------------------------------------
-- Objek baru di schema public tidak boleh otomatis terbuka untuk anon.
--
-- Supabase memberi grant default penuh kepada anon untuk setiap tabel,
-- sequence, dan fungsi baru di schema public. Tanpa perubahan default
-- privilege, migrasi berikutnya akan mengulang celah yang baru saja ditutup.
-- Fungsi baru tetap mendapat EXECUTE PUBLIC bawaan PostgreSQL; migrasi yang
-- membuat fungsi callable wajib mencabutnya secara eksplisit.
-- ---------------------------------------------------------------------------

alter default privileges for role postgres in schema public
  revoke all on tables from anon;
alter default privileges for role postgres in schema public
  revoke all on sequences from anon;
alter default privileges for role postgres in schema public
  revoke execute on functions from anon;

-- ---------------------------------------------------------------------------
-- Tidak ada halaman publik yang membaca tabel public secara langsung; login
-- dan /siapkan memakai service role di server. Cabut seluruh akses tabel dan
-- sequence dari anon agar kesalahan policy di masa depan tidak langsung
-- membuka data. RLS tetap menjadi lapisan utama untuk authenticated.
-- ---------------------------------------------------------------------------

do $$
declare
  v_rel record;
begin
  for v_rel in
    select n.nspname, c.relname, c.relkind
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relkind in ('r', 'p', 'v', 'm', 'S', 'f')
  loop
    if v_rel.relkind = 'S' then
      execute format(
        'revoke all on sequence %I.%I from anon',
        v_rel.nspname,
        v_rel.relname
      );
    else
      execute format(
        'revoke all on table %I.%I from anon',
        v_rel.nspname,
        v_rel.relname
      );
    end if;
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- Fungsi public tidak perlu dapat dipanggil anon. Sebelumnya banyak fungsi
-- memiliki EXECUTE untuk PUBLIC (dan karenanya juga anon). Cabut grant itu,
-- lalu kembalikan hak authenticated/service_role persis seperti sebelumnya.
-- ---------------------------------------------------------------------------

do $$
declare
  v_fn record;
begin
  for v_fn in
    select
      p.oid,
      has_function_privilege('authenticated', p.oid, 'execute') as auth_exec,
      has_function_privilege('service_role', p.oid, 'execute') as svc_exec
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
  loop
    execute format(
      'revoke execute on function %s from public, anon',
      v_fn.oid::regprocedure
    );

    if v_fn.auth_exec then
      execute format(
        'grant execute on function %s to authenticated',
        v_fn.oid::regprocedure
      );
    end if;

    if v_fn.svc_exec then
      execute format(
        'grant execute on function %s to service_role',
        v_fn.oid::regprocedure
      );
    end if;
  end loop;
end;
$$;
