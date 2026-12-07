-- ---------------------------------------------------------------------------
-- Struktur organisasi: Unit, Tim, Jabatan, dan Keanggotaan
--
-- Unit tetap menjadi bagian organisasi. Tim selalu berada di dalam satu unit.
-- Jabatan adalah template dengan scope organization/unit/team. Keanggotaan
-- menghubungkan pengguna dengan unit/tim dan jabatan beserta periodenya.
-- profiles.unit_id dan profiles.position_id dipertahankan sebagai turunan
-- keanggotaan utama yang aktif agar modul lama tetap berjalan.
-- ---------------------------------------------------------------------------

do $$
begin
  create type public.position_scope as enum ('organization', 'unit', 'team');
exception
  when duplicate_object then null;
end $$;

-- Unit ---------------------------------------------------------------------

alter table public.units
  add column if not exists code text,
  add column if not exists is_active boolean not null default true;

comment on column public.units.code
  is 'Kode unit yang stabil dan unik. Dipakai seed idempoten.';
comment on column public.units.is_active
  is 'Unit nonaktif tetap disimpan agar referensi lama tidak hilang.';

-- Tim ----------------------------------------------------------------------

create table if not exists public.teams (
  id uuid primary key default gen_random_uuid(),
  unit_id uuid not null references public.units (id) on delete restrict,
  code text not null,
  name text not null check (char_length(btrim(name)) between 1 and 120),
  short_name text check (
    short_name is null or char_length(btrim(short_name)) between 1 and 40
  ),
  sort_order integer not null default 0
    check (sort_order between 0 and 9999),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists teams_code_key
  on public.teams (code);
create unique index if not exists teams_unit_name_key
  on public.teams (unit_id, lower(name));
create index if not exists teams_unit_idx
  on public.teams (unit_id, sort_order, name);

comment on table public.teams
  is 'Kelompok kerja di dalam satu unit. Pada data awal hanya unit TEKNIS.';

-- Jabatan ------------------------------------------------------------------

alter table public.positions
  add column if not exists code text,
  add column if not exists scope public.position_scope not null default 'unit',
  add column if not exists is_leader boolean not null default false,
  add column if not exists is_acting boolean not null default false,
  add column if not exists default_role public.app_role,
  add column if not exists is_active boolean not null default true;

comment on column public.positions.code
  is 'Kode jabatan yang stabil dan unik.';
comment on column public.positions.scope
  is 'organization = pimpinan organisasi, unit = jabatan unit, team = jabatan tim.';
comment on column public.positions.is_leader
  is 'Jabatan pemimpin pada scope-nya.';
comment on column public.positions.is_acting
  is 'Jabatan pelaksana tugas (Plt.) yang wajib memiliki tanggal selesai.';
comment on column public.positions.default_role
  is 'Saran peran sistem saat penugasan. Bukan sumber hak akses.';
comment on column public.positions.is_active
  is 'Jabatan nonaktif tidak dapat dipakai pada keanggotaan baru.';

-- Keanggotaan --------------------------------------------------------------

create table if not exists public.org_memberships (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  unit_id uuid references public.units (id) on delete restrict,
  team_id uuid references public.teams (id) on delete restrict,
  position_id uuid not null references public.positions (id) on delete restrict,
  is_primary boolean not null default false,
  start_date date not null default current_date,
  end_date date,
  note text check (note is null or char_length(note) <= 1000),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint org_memberships_dates_check
    check (end_date is null or end_date >= start_date)
);

create index if not exists org_memberships_user_idx
  on public.org_memberships (user_id, start_date desc);
create index if not exists org_memberships_unit_idx
  on public.org_memberships (unit_id, start_date desc);
create index if not exists org_memberships_team_idx
  on public.org_memberships (team_id, start_date desc);
create index if not exists org_memberships_position_idx
  on public.org_memberships (position_id);
create index if not exists org_memberships_active_idx
  on public.org_memberships (user_id, unit_id, team_id)
  where end_date is null;

-- Satu baris utama terbuka per pengguna. Periode yang sudah ditutup boleh
-- memiliki beberapa baris utama historis.
create unique index if not exists org_memberships_one_open_primary
  on public.org_memberships (user_id)
  where is_primary and end_date is null;

comment on table public.org_memberships
  is 'Penugasan pengguna ke unit/tim dengan jabatan dan periode.';
comment on column public.org_memberships.is_primary
  is 'Keanggotaan utama yang menjadi sumber profiles.unit_id/position_id.';

comment on column public.profiles.unit_id
  is 'Turunan dari keanggotaan utama aktif (org_memberships). Jangan ditulis langsung.';
comment on column public.profiles.position_id
  is 'Turunan dari keanggotaan utama aktif (org_memberships). Jangan ditulis langsung.';

-- ---------------------------------------------------------------------------
-- Helper keanggotaan
-- ---------------------------------------------------------------------------

create or replace function public.active_memberships(p_user uuid)
returns setof public.org_memberships
language sql
stable
security definer
set search_path = public
as $$
  select m.*
  from public.org_memberships m
  where m.user_id = p_user
    and m.start_date <= current_date
    and (m.end_date is null or m.end_date >= current_date)
  order by m.is_primary desc, m.start_date desc, m.created_at;
$$;

create or replace function public.is_org_leader(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.org_memberships m
    join public.positions pos on pos.id = m.position_id
    where m.user_id = p_user
      and pos.scope = 'organization'
      and pos.is_leader
      and m.start_date <= current_date
      and (m.end_date is null or m.end_date >= current_date)
  );
$$;

create or replace function public.led_unit_ids(p_user uuid)
returns setof uuid
language sql
stable
security definer
set search_path = public
as $$
  select distinct m.unit_id
  from public.org_memberships m
  join public.positions pos on pos.id = m.position_id
  where m.user_id = p_user
    and m.unit_id is not null
    and pos.scope = 'unit'
    and pos.is_leader
    and m.start_date <= current_date
    and (m.end_date is null or m.end_date >= current_date);
$$;

create or replace function public.led_team_ids(p_user uuid)
returns setof uuid
language sql
stable
security definer
set search_path = public
as $$
  select distinct m.team_id
  from public.org_memberships m
  join public.positions pos on pos.id = m.position_id
  where m.user_id = p_user
    and m.team_id is not null
    and pos.scope = 'team'
    and pos.is_leader
    and m.start_date <= current_date
    and (m.end_date is null or m.end_date >= current_date);
$$;

create or replace function public.leadership_scope_user_ids(p_user uuid)
returns setof uuid
language sql
stable
security definer
set search_path = public
as $$
  select p.id
  from public.profiles p
  where p.is_active
    and (
      public.is_org_leader(p_user)
      or exists (
        select 1
        from public.org_memberships m
        where m.user_id = p.id
          and m.start_date <= current_date
          and (m.end_date is null or m.end_date >= current_date)
          and (
            m.unit_id in (
              select u from public.led_unit_ids(p_user) as u
            )
            or m.team_id in (
              select t from public.led_team_ids(p_user) as t
            )
          )
      )
    );
$$;

create or replace function public.primary_membership(p_user uuid)
returns public.org_memberships
language sql
stable
security definer
set search_path = public
as $$
  select m.*
  from public.org_memberships m
  where m.user_id = p_user
    and m.is_primary
    and m.start_date <= current_date
    and (m.end_date is null or m.end_date >= current_date)
  order by m.start_date desc, m.created_at desc
  limit 1;
$$;

create or replace function public.team_leader_id(p_team uuid)
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select m.user_id
  from public.org_memberships m
  join public.positions pos on pos.id = m.position_id
  where m.team_id = p_team
    and pos.scope = 'team'
    and pos.is_leader
    and m.start_date <= current_date
    and (m.end_date is null or m.end_date >= current_date)
  order by m.start_date desc, m.created_at desc
  limit 1;
$$;

create or replace function public.unit_leader_id(p_unit uuid)
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select m.user_id
  from public.org_memberships m
  join public.positions pos on pos.id = m.position_id
  where m.unit_id = p_unit
    and pos.scope = 'unit'
    and pos.is_leader
    and m.start_date <= current_date
    and (m.end_date is null or m.end_date >= current_date)
  order by m.start_date desc, m.created_at desc
  limit 1;
$$;

create or replace function public.org_leader_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select m.user_id
  from public.org_memberships m
  join public.positions pos on pos.id = m.position_id
  where pos.scope = 'organization'
    and pos.is_leader
    and m.start_date <= current_date
    and (m.end_date is null or m.end_date >= current_date)
  order by m.start_date desc, m.created_at desc
  limit 1;
$$;

create or replace function public.is_team_member(p_user uuid, p_team uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.org_memberships m
    where m.user_id = p_user
      and m.team_id = p_team
      and m.start_date <= current_date
      and (m.end_date is null or m.end_date >= current_date)
  );
$$;

-- ---------------------------------------------------------------------------
-- Validasi keanggotaan
-- ---------------------------------------------------------------------------

create or replace function public.validate_org_membership()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_position public.positions;
  v_team public.teams;
  v_active boolean;
  v_closing boolean := false;
begin
  select * into v_position
  from public.positions p
  where p.id = new.position_id;

  if not found then
    raise exception 'Jabatan tidak ditemukan.';
  end if;

  -- Mengakhiri keanggotaan selalu diizinkan walau jabatan, tim, atau
  -- pegawainya sudah dinonaktifkan. Pengecekan keaktifan hanya berlaku saat
  -- keanggotaan dibuat atau masih aktif setelah perubahan.
  if tg_op = 'UPDATE' then
    v_closing := new.end_date is not null
      and (old.end_date is null or new.end_date < old.end_date);
  end if;

  if not v_position.is_active and not v_closing then
    raise exception 'Jabatan sudah nonaktif dan tidak dapat dipakai.';
  end if;

  if not exists (
    select 1 from public.profiles p
    where p.id = new.user_id and p.is_active
  ) and not v_closing then
    raise exception 'Pegawai tidak ditemukan atau tidak aktif.';
  end if;

  if new.position_id is null then
    raise exception 'Jabatan wajib dipilih.';
  end if;

  -- Validasi dan normalisasi node sesuai scope jabatan.
  if v_position.scope = 'organization' then
    if new.unit_id is not null or new.team_id is not null then
      raise exception 'Jabatan pimpinan organisasi tidak boleh terikat unit atau tim.';
    end if;
  elsif v_position.scope = 'unit' then
    if new.unit_id is null then
      raise exception 'Jabatan unit wajib memiliki unit.';
    end if;

    if new.team_id is not null then
      raise exception 'Jabatan unit tidak boleh memiliki tim.';
    end if;
  else
    if new.team_id is null then
      raise exception 'Jabatan tim wajib memiliki tim.';
    end if;

    select * into v_team
    from public.teams t
    where t.id = new.team_id;

    if not found then
      raise exception 'Tim tidak ditemukan.';
    end if;

    if not v_team.is_active and not v_closing then
      raise exception 'Tim sudah nonaktif.';
    end if;

    if new.unit_id is not null and new.unit_id <> v_team.unit_id then
      raise exception 'Unit keanggotaan harus sama dengan unit tim.';
    end if;

    new.unit_id := v_team.unit_id;
  end if;

  if new.unit_id is not null and not v_closing and not exists (
    select 1 from public.units u
    where u.id = new.unit_id and u.is_active
  ) then
    raise exception 'Unit tidak ditemukan atau sudah nonaktif.';
  end if;

  if v_position.is_acting and new.end_date is null then
    raise exception 'Jabatan pelaksana tugas (Plt.) wajib memiliki tanggal selesai.';
  end if;

  if v_position.code = 'MAGANG' and new.end_date is null then
    raise exception 'Keanggotaan mahasiswa magang wajib memiliki tanggal selesai.';
  end if;

  if v_closing then
    return new;
  end if;

  v_active := new.start_date <= current_date
    and (new.end_date is null or new.end_date >= current_date);

  if not v_active then
    return new;
  end if;

  if new.is_primary and exists (
    select 1
    from public.org_memberships m
    where m.user_id = new.user_id
      and m.is_primary
      and m.id <> coalesce(new.id, '00000000-0000-0000-0000-000000000000'::uuid)
      and m.start_date <= current_date
      and (m.end_date is null or m.end_date >= current_date)
  ) then
    raise exception 'Pegawai sudah memiliki keanggotaan utama aktif.';
  end if;

  if v_position.is_leader then
    if v_position.scope = 'organization' and exists (
      select 1
      from public.org_memberships m
      join public.positions pos on pos.id = m.position_id
      where m.id <> coalesce(new.id, '00000000-0000-0000-0000-000000000000'::uuid)
        and pos.scope = 'organization'
        and pos.is_leader
        and m.start_date <= current_date
        and (m.end_date is null or m.end_date >= current_date)
    ) then
      raise exception 'Sudah ada pimpinan organisasi aktif (Kepala atau Plt.).';
    end if;

    if v_position.scope = 'unit' and exists (
      select 1
      from public.org_memberships m
      join public.positions pos on pos.id = m.position_id
      where m.id <> coalesce(new.id, '00000000-0000-0000-0000-000000000000'::uuid)
        and m.unit_id = new.unit_id
        and pos.scope = 'unit'
        and pos.is_leader
        and m.start_date <= current_date
        and (m.end_date is null or m.end_date >= current_date)
    ) then
      raise exception 'Unit ini sudah memiliki pemimpin aktif.';
    end if;

    if v_position.scope = 'team' and exists (
      select 1
      from public.org_memberships m
      join public.positions pos on pos.id = m.position_id
      where m.id <> coalesce(new.id, '00000000-0000-0000-0000-000000000000'::uuid)
        and m.team_id = new.team_id
        and pos.scope = 'team'
        and pos.is_leader
        and m.start_date <= current_date
        and (m.end_date is null or m.end_date >= current_date)
    ) then
      raise exception 'Tim ini sudah memiliki ketua aktif.';
    end if;
  end if;

  if exists (
    select 1
    from public.org_memberships m
    where m.user_id = new.user_id
      and m.id <> coalesce(new.id, '00000000-0000-0000-0000-000000000000'::uuid)
      and m.position_id = new.position_id
      and m.unit_id is not distinct from new.unit_id
      and m.team_id is not distinct from new.team_id
      and m.start_date <= current_date
      and (m.end_date is null or m.end_date >= current_date)
  ) then
    raise exception 'Pegawai sudah memiliki keanggotaan aktif yang sama.';
  end if;

  return new;
end;
$$;

drop trigger if exists org_memberships_validate on public.org_memberships;
create trigger org_memberships_validate
  before insert or update on public.org_memberships
  for each row execute function public.validate_org_membership();

-- ---------------------------------------------------------------------------
-- Sinkronisasi profiles.unit_id / profiles.position_id
-- ---------------------------------------------------------------------------

create or replace function public.sync_profile_from_membership()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_users uuid[];
  v_user uuid;
  v_primary public.org_memberships;
begin
  if tg_op = 'INSERT' then
    v_users := array[new.user_id];
  elsif tg_op = 'UPDATE' then
    v_users := array[old.user_id, new.user_id];
  else
    v_users := array[old.user_id];
  end if;

  foreach v_user in array v_users loop
    if v_user is null then
      continue;
    end if;

    select * into v_primary
    from public.org_memberships m
    where m.user_id = v_user
      and m.is_primary
      and m.start_date <= current_date
      and (m.end_date is null or m.end_date >= current_date)
    order by m.start_date desc, m.created_at desc
    limit 1;

    update public.profiles p
    set
      unit_id = v_primary.unit_id,
      position_id = v_primary.position_id
    where p.id = v_user;
  end loop;

  return null;
end;
$$;

drop trigger if exists org_memberships_sync_profile on public.org_memberships;
create trigger org_memberships_sync_profile
  after insert or update or delete on public.org_memberships
  for each row execute function public.sync_profile_from_membership();

-- ---------------------------------------------------------------------------
-- RPC penugasan dan pengakhiran (satu transaksi untuk pergantian pemimpin)
-- ---------------------------------------------------------------------------

create or replace function public.save_org_membership(
  p_user_id uuid,
  p_unit_id uuid,
  p_team_id uuid,
  p_position_id uuid,
  p_is_primary boolean,
  p_start_date date,
  p_end_date date,
  p_note text,
  p_replace_current_leader boolean default false
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_position public.positions;
  v_team public.teams;
  v_start date := coalesce(p_start_date, current_date);
  v_current public.org_memberships;
  v_id uuid;
begin
  if not public.can_manage_org() then
    raise exception 'Anda tidak berwenang mengubah keanggotaan organisasi.';
  end if;

  select * into v_position from public.positions p where p.id = p_position_id;
  if not found then
    raise exception 'Jabatan tidak ditemukan.';
  end if;

  if v_position.scope = 'team' then
    select * into v_team from public.teams t where t.id = p_team_id;
    if not found then
      raise exception 'Tim tidak ditemukan.';
    end if;
    p_unit_id := v_team.unit_id;
  elsif v_position.scope = 'unit' then
    p_team_id := null;
  else
    p_unit_id := null;
    p_team_id := null;
  end if;

  if v_position.is_leader then
    if v_position.scope = 'organization' then
      select * into v_current
      from public.org_memberships m
      join public.positions pos on pos.id = m.position_id
      where pos.scope = 'organization'
        and pos.is_leader
        and m.start_date <= current_date
        and (m.end_date is null or m.end_date >= current_date)
      order by m.start_date desc
      limit 1;
    elsif v_position.scope = 'unit' then
      select * into v_current
      from public.org_memberships m
      join public.positions pos on pos.id = m.position_id
      where m.unit_id = p_unit_id
        and pos.scope = 'unit'
        and pos.is_leader
        and m.start_date <= current_date
        and (m.end_date is null or m.end_date >= current_date)
      order by m.start_date desc
      limit 1;
    else
      select * into v_current
      from public.org_memberships m
      join public.positions pos on pos.id = m.position_id
      where m.team_id = p_team_id
        and pos.scope = 'team'
        and pos.is_leader
        and m.start_date <= current_date
        and (m.end_date is null or m.end_date >= current_date)
      order by m.start_date desc
      limit 1;
    end if;

    if v_current.id is not null and v_current.user_id <> p_user_id then
      if not p_replace_current_leader then
        raise exception 'Jabatan pemimpin pada node ini sudah terisi. Konfirmasi pengakhiran pemimpin saat ini.';
      end if;

      if v_start <= v_current.start_date then
        raise exception 'Tanggal mulai harus setelah tanggal mulai pemimpin saat ini.';
      end if;

      update public.org_memberships
      set end_date = v_start - 1
      where id = v_current.id;
    end if;
  end if;

  if p_is_primary then
    update public.org_memberships
    set is_primary = false
    where user_id = p_user_id
      and is_primary
      and start_date <= current_date
      and (end_date is null or end_date >= current_date);
  end if;

  insert into public.org_memberships (
    user_id, unit_id, team_id, position_id, is_primary,
    start_date, end_date, note, created_by
  )
  values (
    p_user_id, p_unit_id, p_team_id, p_position_id, coalesce(p_is_primary, false),
    v_start, p_end_date, nullif(btrim(coalesce(p_note, '')), ''), auth.uid()
  )
  returning id into v_id;

  return v_id;
end;
$$;

create or replace function public.end_org_membership(
  p_membership_id uuid,
  p_end_date date default current_date
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_end date := coalesce(p_end_date, current_date);
begin
  if not public.can_manage_org() then
    raise exception 'Anda tidak berwenang mengakhiri keanggotaan organisasi.';
  end if;

  update public.org_memberships
  set end_date = v_end
  where id = p_membership_id
    and (end_date is null or end_date > v_end);

  if not found then
    raise exception 'Keanggotaan tidak ditemukan atau sudah berakhir.';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- updated_at
-- ---------------------------------------------------------------------------

drop trigger if exists teams_touch_updated_at on public.teams;
create trigger teams_touch_updated_at
  before update on public.teams
  for each row execute function public.touch_updated_at();

drop trigger if exists org_memberships_touch_updated_at on public.org_memberships;
create trigger org_memberships_touch_updated_at
  before update on public.org_memberships
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- Row Level Security dan hak akses
-- ---------------------------------------------------------------------------

alter table public.teams enable row level security;
alter table public.org_memberships enable row level security;

drop policy if exists "teams_select_authenticated" on public.teams;
create policy "teams_select_authenticated"
  on public.teams for select
  to authenticated
  using (true);

drop policy if exists "teams_write_org_manager" on public.teams;
create policy "teams_write_org_manager"
  on public.teams for all
  to authenticated
  using (public.can_manage_org())
  with check (public.can_manage_org());

drop policy if exists "org_memberships_select_authenticated" on public.org_memberships;
create policy "org_memberships_select_authenticated"
  on public.org_memberships for select
  to authenticated
  using (true);

drop policy if exists "org_memberships_write_org_manager" on public.org_memberships;
create policy "org_memberships_write_org_manager"
  on public.org_memberships for all
  to authenticated
  using (public.can_manage_org())
  with check (public.can_manage_org());

revoke all on public.teams, public.org_memberships from anon;
grant select on public.teams, public.org_memberships to authenticated;
grant insert, update, delete on public.teams, public.org_memberships to authenticated;
grant all on public.teams, public.org_memberships to service_role;

-- Kolom turunan tidak boleh ditulis klien. Grant lama pada profiles sudah
-- dicabut oleh harden_signup_role; pertahankan hanya nama tampilan yang boleh
-- diubah pemilik akun. Peran, email, status, unit, dan jabatan ditulis lewat
-- service role setelah guard administrator.
revoke update, insert on public.profiles from authenticated, anon;
grant update (full_name) on public.profiles to authenticated;

-- Helper boleh dipakai kebijakan RLS, tetapi bukan untuk anon.
revoke all on function public.active_memberships(uuid) from public, anon;
revoke all on function public.is_org_leader(uuid) from public, anon;
revoke all on function public.led_unit_ids(uuid) from public, anon;
revoke all on function public.led_team_ids(uuid) from public, anon;
revoke all on function public.leadership_scope_user_ids(uuid) from public, anon;
revoke all on function public.primary_membership(uuid) from public, anon;
revoke all on function public.team_leader_id(uuid) from public, anon;
revoke all on function public.unit_leader_id(uuid) from public, anon;
revoke all on function public.org_leader_id() from public, anon;
revoke all on function public.is_team_member(uuid, uuid) from public, anon;
revoke all on function public.validate_org_membership() from public, anon;
revoke all on function public.sync_profile_from_membership() from public, anon;
revoke all on function public.save_org_membership(
  uuid, uuid, uuid, uuid, boolean, date, date, text, boolean
) from public, anon;
revoke all on function public.end_org_membership(uuid, date) from public, anon;

grant execute on function public.active_memberships(uuid) to authenticated, service_role;
grant execute on function public.is_org_leader(uuid) to authenticated, service_role;
grant execute on function public.led_unit_ids(uuid) to authenticated, service_role;
grant execute on function public.led_team_ids(uuid) to authenticated, service_role;
grant execute on function public.leadership_scope_user_ids(uuid) to authenticated, service_role;
grant execute on function public.primary_membership(uuid) to authenticated, service_role;
grant execute on function public.team_leader_id(uuid) to authenticated, service_role;
grant execute on function public.unit_leader_id(uuid) to authenticated, service_role;
grant execute on function public.org_leader_id() to authenticated, service_role;
grant execute on function public.is_team_member(uuid, uuid) to authenticated, service_role;
grant execute on function public.save_org_membership(
  uuid, uuid, uuid, uuid, boolean, date, date, text, boolean
) to authenticated, service_role;
grant execute on function public.end_org_membership(uuid, date) to authenticated, service_role;
