-- ---------------------------------------------------------------------------
-- Peran akses yang dapat ditambah manual
--
-- profiles.role tetap menjadi nilai otorisasi (enum app_role) yang dibaca oleh
-- seluruh kebijakan RLS dan fungsi SQL. profiles.role_id hanya menentukan label
-- peran yang tampil. Kolom base_role pada tabel roles menjaga agar peran
-- buatan tidak dapat dipakai untuk memperluas izin di luar level dasarnya.
-- ---------------------------------------------------------------------------

create table public.roles (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text,
  base_role public.app_role not null,
  sort_order integer not null default 0,
  is_system boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint roles_name_length
    check (char_length(btrim(name)) between 1 and 60),
  constraint roles_description_length
    check (description is null or char_length(btrim(description)) <= 200),
  constraint roles_sort_order_range
    check (sort_order between 0 and 9999)
);

create unique index roles_name_key on public.roles (lower(name));
create unique index roles_system_base_role_key
  on public.roles (base_role)
  where is_system;
create index roles_base_role_idx on public.roles (base_role);
create index roles_sort_idx on public.roles (sort_order, name);

insert into public.roles (id, name, description, base_role, sort_order, is_system)
values
  (
    '00000000-0000-4000-8000-000000000001',
    'Kepala Kantor',
    'Administrator sistem dan pemegang keputusan tertinggi.',
    'kepala_kantor',
    0,
    true
  ),
  (
    '00000000-0000-4000-8000-000000000002',
    'Wakil Kepala',
    'Melihat seluruh kantor dan membantu kepemimpinan.',
    'wakil_kepala',
    10,
    true
  ),
  (
    '00000000-0000-4000-8000-000000000003',
    'Kepala Bagian',
    'Memimpin bagian, membuat tugas, dan memantau bawahannya.',
    'kepala_bagian',
    20,
    true
  ),
  (
    '00000000-0000-4000-8000-000000000004',
    'Kepala Subbagian',
    'Memimpin subbagian dan memantau pelaksanaan tugas.',
    'kepala_subbagian',
    30,
    true
  ),
  (
    '00000000-0000-4000-8000-000000000005',
    'Ketua Tim',
    'Memimpin tim kerja dan membagi tugas kepada anggotanya.',
    'ketua_tim',
    40,
    true
  ),
  (
    '00000000-0000-4000-8000-000000000006',
    'Staf',
    'Mengerjakan tugas yang diberikan dan dapat menjadi kolaborator.',
    'staf',
    50,
    true
  );

alter table public.profiles
  add column role_id uuid references public.roles (id) on delete restrict;

update public.profiles p
set role_id = r.id
from public.roles r
where r.base_role = p.role
  and r.is_system;

alter table public.profiles
  alter column role_id set not null;

create index profiles_role_id_idx on public.profiles (role_id);

-- ---------------------------------------------------------------------------
-- Sinkronisasi label peran dengan level aksesnya
--
-- Aturan: perubahan role_id menentukan label dan level aksesnya; perubahan
-- role saja (jalur lama) dipetakan ke peran sistem yang sesuai. Dengan begitu
-- profiles.role selalu sama dengan base_role peran yang dipilih.
-- ---------------------------------------------------------------------------

create or replace function public.sync_profile_role()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_base public.app_role;
begin
  if new.role_id is null then
    select r.id
    into new.role_id
    from public.roles r
    where r.is_system
      and r.base_role = new.role;

    if not found then
      raise exception 'Peran sistem untuk level % tidak ditemukan.', new.role;
    end if;

    return new;
  end if;

  select r.base_role
  into v_base
  from public.roles r
  where r.id = new.role_id;

  if not found then
    raise exception 'Peran akses tidak ditemukan.';
  end if;

  if new.role is distinct from v_base then
    if tg_op = 'UPDATE'
      and new.role_id is not distinct from old.role_id then
      -- Hanya kolom role yang berubah: pertahankan jalur lama dengan memilih
      -- peran sistem yang sesuai, bukan peran buatan milik pengguna lain.
      select r.id
      into new.role_id
      from public.roles r
      where r.is_system
        and r.base_role = new.role;

      if not found then
        raise exception 'Peran sistem untuk level % tidak ditemukan.', new.role;
      end if;
    else
      new.role := v_base;
    end if;
  end if;

  return new;
end;
$$;

create trigger profiles_sync_role
  before insert or update of role, role_id on public.profiles
  for each row execute function public.sync_profile_role();

-- ---------------------------------------------------------------------------
-- Saat level akses peran buatan berubah, seluruh pemegangnya ikut berubah.
-- Trigger profil tetap menjaga agar Kepala Kantor aktif terakhir tidak hilang.
-- ---------------------------------------------------------------------------

create or replace function public.sync_role_base_profiles()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.base_role is distinct from old.base_role then
    update public.profiles
    set role = new.base_role
    where role_id = new.id;
  end if;

  return new;
end;
$$;

create trigger roles_sync_profiles
  after update of base_role on public.roles
  for each row execute function public.sync_role_base_profiles();

-- ---------------------------------------------------------------------------
-- Lindungi peran sistem dan cegah promosi peran buatan menjadi peran sistem
-- ---------------------------------------------------------------------------

create or replace function public.protect_system_roles()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    if old.is_system then
      raise exception 'Peran sistem tidak dapat dihapus.';
    end if;

    return old;
  end if;

  if old.is_system and (
    new.name is distinct from old.name
    or new.base_role is distinct from old.base_role
    or new.is_system is distinct from old.is_system
  ) then
    raise exception 'Nama dan level akses peran sistem tidak dapat diubah.';
  end if;

  if new.is_system and not old.is_system then
    raise exception 'Peran buatan tidak dapat dijadikan peran sistem.';
  end if;

  return new;
end;
$$;

create trigger roles_protect_system
  before update or delete on public.roles
  for each row execute function public.protect_system_roles();

-- ---------------------------------------------------------------------------
-- role_id termasuk kolom sensitif yang hanya boleh diubah administrator
-- ---------------------------------------------------------------------------

create or replace function public.protect_profile_fields()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() = old.id and not public.is_admin() then
    if new.role is distinct from old.role
      or new.role_id is distinct from old.role_id
      or new.unit_id is distinct from old.unit_id
      or new.position_id is distinct from old.position_id
      or new.email is distinct from old.email
      or new.is_active is distinct from old.is_active then
      raise exception 'Hanya administrator yang dapat mengubah peran, unit, jabatan, email, atau status akun.';
    end if;
  end if;

  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Pengguna auth baru: peran/unit/jabatan hanya dari app_metadata.
--
-- raw_user_meta_data dapat diubah sendiri oleh pemilik akun, sehingga tidak
-- boleh dipakai untuk otorisasi apa pun. Kunci weact_role_id hanya relevan
-- untuk katalog peran; bila tidak ada, peran sistem dipilih dari weact_role.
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
  v_role_id uuid;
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

  if v_app ? 'weact_role' then
    begin
      v_role := (v_app ->> 'weact_role')::public.app_role;
    exception
      when invalid_text_representation then
        v_role := 'staf';
    end;
  end if;

  begin
    v_role_id := nullif(v_app ->> 'weact_role_id', '')::uuid;
  exception
    when invalid_text_representation then
      v_role_id := null;
  end;

  if v_role_id is not null and not exists (
    select 1 from public.roles r where r.id = v_role_id
  ) then
    v_role_id := null;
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

  insert into public.profiles (
    id,
    full_name,
    email,
    role,
    role_id,
    unit_id,
    position_id
  )
  values (
    new.id,
    left(coalesce(v_full_name, split_part(new.email, '@', 1)), 120),
    new.email,
    v_role,
    v_role_id,
    v_unit_id,
    v_position_id
  )
  on conflict (id) do update set email = excluded.email;

  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- updated_at
-- ---------------------------------------------------------------------------

create trigger roles_touch_updated_at
  before update on public.roles
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- Row Level Security dan hak akses
-- ---------------------------------------------------------------------------

alter table public.roles enable row level security;

create policy "roles_select_authenticated"
  on public.roles for select
  to authenticated
  using (true);

-- Hanya Kepala Kantor yang boleh mengubah katalog peran. Mengubah base_role
-- sebuah peran akan mengubah level akses seluruh pemegangnya, sehingga tidak
-- boleh diserahkan kepada Wakil Kepala yang memang dapat mengelola unit dan
-- jabatan.
create policy "roles_insert_admin"
  on public.roles for insert
  to authenticated
  with check (public.is_admin() and not is_system);

create policy "roles_update_admin"
  on public.roles for update
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

create policy "roles_delete_admin"
  on public.roles for delete
  to authenticated
  using (public.is_admin() and not is_system);

revoke all on public.roles from anon;

-- Fungsi baru hanya dipakai sebagai trigger. Cabut EXECUTE PUBLIC/anon agar
-- migrasi ini tidak membuka kembali jalur yang sudah ditutup hotfix.
revoke execute on function public.sync_profile_role() from public, anon;
revoke execute on function public.sync_role_base_profiles() from public, anon;
revoke execute on function public.protect_system_roles() from public, anon;
revoke execute on function public.protect_profile_fields() from public, anon;
revoke execute on function public.handle_new_user() from public, anon;

grant select on public.roles to authenticated, service_role;
grant insert, update, delete on public.roles to authenticated;
