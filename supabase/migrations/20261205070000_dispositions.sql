-- Modul Surat Masuk dan Disposisi Digital.
-- Semua perubahan status hanya melalui RPC security definer di bawah.
-- Berkas surat disimpan privat di bucket `letters` dan diakses lewat signed URL.

-- ---------------------------------------------------------------------------
-- Tipe dan penomoran agenda
-- ---------------------------------------------------------------------------

create type public.letter_classification as enum (
  'biasa',
  'penting',
  'segera',
  'rahasia'
);

create type public.incoming_letter_status as enum (
  'registered',
  'in_disposition',
  'completed',
  'archived'
);

create type public.disposition_status as enum (
  'active',
  'done'
);

create type public.disposition_recipient_status as enum (
  'unread',
  'read',
  'forwarded',
  'in_progress',
  'done'
);

create table public.letter_agenda_sequences (
  year integer primary key,
  last_value integer not null check (last_value > 0)
);

-- Nomor agenda per tahun: SM-2026-000123.
create or replace function public.next_letter_agenda()
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_year integer;
  v_value integer;
begin
  v_year := extract(year from timezone('Asia/Jakarta', now()))::integer;

  insert into public.letter_agenda_sequences (year, last_value)
  values (v_year, 1)
  on conflict (year) do update
    set last_value = public.letter_agenda_sequences.last_value + 1
  returning last_value into v_value;

  return 'SM-' || v_year::text || '-' || lpad(v_value::text, 6, '0');
end;
$$;

-- ---------------------------------------------------------------------------
-- Tabel
-- ---------------------------------------------------------------------------

create table public.letter_registrars (
  unit_id uuid not null references public.units (id) on delete cascade,
  profile_id uuid not null references public.profiles (id) on delete cascade,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (unit_id, profile_id)
);

create index letter_registrars_profile_idx
  on public.letter_registrars (profile_id);

create table public.incoming_letters (
  id uuid primary key default gen_random_uuid(),
  agenda_number text not null default public.next_letter_agenda() unique,
  letter_number text not null
    check (char_length(btrim(letter_number)) between 1 and 120),
  letter_date date not null,
  received_date date not null,
  sender text not null check (char_length(btrim(sender)) between 1 and 180),
  classification public.letter_classification not null default 'biasa',
  status public.incoming_letter_status not null default 'registered',
  destination_unit_id uuid not null references public.units (id) on delete restrict,
  first_addressee_id uuid not null references public.profiles (id) on delete restrict,
  registrar_id uuid not null references public.profiles (id) on delete restrict,
  completed_at timestamptz,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint incoming_letters_dates_check check (received_date >= letter_date),
  constraint incoming_letters_completed_check check (
    (status in ('completed', 'archived') and completed_at is not null)
    or status in ('registered', 'in_disposition')
  ),
  constraint incoming_letters_archived_check check (
    (status = 'archived' and archived_at is not null)
    or status <> 'archived'
  )
);

create index incoming_letters_unit_idx
  on public.incoming_letters (destination_unit_id, created_at desc);
create index incoming_letters_addressee_idx
  on public.incoming_letters (first_addressee_id, created_at desc);
create index incoming_letters_status_idx
  on public.incoming_letters (status, created_at desc);
create index incoming_letters_duplicate_idx
  on public.incoming_letters (
    destination_unit_id,
    lower(btrim(letter_number)),
    lower(btrim(sender))
  );

-- Subjek dan ringkasan dipisah agar registrar tidak dapat membacanya pada
-- surat rahasia yang sudah didisposisikan, tanpa menyembunyikan baris surat.
create table public.incoming_letter_contents (
  letter_id uuid primary key
    references public.incoming_letters (id) on delete cascade,
  subject text not null check (char_length(btrim(subject)) between 1 and 200),
  summary text check (char_length(summary) <= 5000)
);

create table public.incoming_letter_files (
  id uuid primary key default gen_random_uuid(),
  letter_id uuid not null
    references public.incoming_letters (id) on delete cascade,
  file_path text not null unique,
  file_name text not null check (length(btrim(file_name)) > 0),
  mime_type text not null check (
    mime_type in (
      'application/pdf',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'image/png',
      'image/jpeg'
    )
  ),
  size bigint not null check (size > 0 and size <= 20971520),
  uploaded_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

create index incoming_letter_files_letter_idx
  on public.incoming_letter_files (letter_id, created_at);

create table public.disposition_instructions (
  id uuid primary key default gen_random_uuid(),
  name text not null unique
    check (char_length(btrim(name)) between 1 and 120),
  sort_order smallint not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.dispositions (
  id uuid primary key default gen_random_uuid(),
  letter_id uuid not null
    references public.incoming_letters (id) on delete cascade,
  parent_id uuid references public.dispositions (id) on delete restrict,
  giver_id uuid not null references public.profiles (id) on delete restrict,
  note text not null check (char_length(btrim(note)) between 1 and 5000),
  due_date date not null,
  status public.disposition_status not null default 'active',
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint dispositions_no_self_parent check (id <> parent_id),
  constraint dispositions_completed_check check (
    (status = 'done' and completed_at is not null) or status = 'active'
  )
);

create index dispositions_letter_idx
  on public.dispositions (letter_id, created_at);
create index dispositions_parent_idx
  on public.dispositions (parent_id);
create index dispositions_giver_idx
  on public.dispositions (giver_id, created_at desc);
create index dispositions_due_idx
  on public.dispositions (status, due_date);

create table public.disposition_instruction_links (
  disposition_id uuid not null
    references public.dispositions (id) on delete cascade,
  instruction_id uuid not null
    references public.disposition_instructions (id) on delete restrict,
  primary key (disposition_id, instruction_id)
);

create table public.disposition_recipients (
  id uuid primary key default gen_random_uuid(),
  disposition_id uuid not null
    references public.dispositions (id) on delete cascade,
  recipient_id uuid not null references public.profiles (id) on delete restrict,
  status public.disposition_recipient_status not null default 'unread',
  read_at timestamptz,
  done_at timestamptz,
  completion_note text check (
    completion_note is null or char_length(btrim(completion_note)) >= 10
  ),
  task_id uuid references public.tasks (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (disposition_id, recipient_id)
);

create index disposition_recipients_profile_idx
  on public.disposition_recipients (recipient_id, status, created_at desc);
create index disposition_recipients_disposition_idx
  on public.disposition_recipients (disposition_id, status);
create index disposition_recipients_task_idx
  on public.disposition_recipients (task_id);

create table public.disposition_events (
  id bigint generated always as identity primary key,
  letter_id uuid not null
    references public.incoming_letters (id) on delete cascade,
  disposition_id uuid
    references public.dispositions (id) on delete cascade,
  recipient_id uuid
    references public.disposition_recipients (id) on delete set null,
  actor_id uuid references public.profiles (id) on delete set null,
  type text not null check (
    type in (
      'registered',
      'disposition_created',
      'read',
      'forwarded',
      'task_created',
      'completed',
      'reopened',
      'letter_completed',
      'archived'
    )
  ),
  note text check (note is null or char_length(note) <= 2000),
  created_at timestamptz not null default now()
);

create index disposition_events_letter_idx
  on public.disposition_events (letter_id, created_at desc);
create index disposition_events_disposition_idx
  on public.disposition_events (disposition_id, created_at);

-- ---------------------------------------------------------------------------
-- Trigger
-- ---------------------------------------------------------------------------

create trigger incoming_letters_touch_updated_at
  before update on public.incoming_letters
  for each row execute function public.touch_updated_at();

create trigger dispositions_touch_updated_at
  before update on public.dispositions
  for each row execute function public.touch_updated_at();

create trigger disposition_recipients_touch_updated_at
  before update on public.disposition_recipients
  for each row execute function public.touch_updated_at();

create trigger disposition_instructions_touch_updated_at
  before update on public.disposition_instructions
  for each row execute function public.touch_updated_at();

-- Riwayat disposisi bersifat tambah-saja.
create or replace function public.disposition_events_immutable()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'Riwayat disposisi tidak dapat diubah atau dihapus.';
end;
$$;

create trigger disposition_events_immutable
  before update or delete on public.disposition_events
  for each row execute function public.disposition_events_immutable();

-- ---------------------------------------------------------------------------
-- Data awal dan preferensi notifikasi
-- ---------------------------------------------------------------------------

insert into public.disposition_instructions (name, sort_order)
values
  ('Tindak lanjuti', 1),
  ('Pelajari dan laporkan', 2),
  ('Siapkan jawaban', 3),
  ('Koordinasikan', 4),
  ('Hadiri/wakili', 5),
  ('Untuk diketahui', 6),
  ('Arsipkan', 7)
on conflict (name) do update
  set sort_order = excluded.sort_order,
      is_active = true;

alter table public.notifications
  add column if not exists letter_id uuid
    references public.incoming_letters (id) on delete cascade,
  add column if not exists disposition_id uuid
    references public.dispositions (id) on delete cascade;

create index if not exists notifications_letter_idx
  on public.notifications (letter_id);
create index if not exists notifications_disposition_idx
  on public.notifications (disposition_id);
create unique index if not exists notifications_disposition_once_key
  on public.notifications (user_id, disposition_id, type)
  where disposition_id is not null
    and type in ('disposition_due', 'disposition_overdue');

create or replace function public.seed_notification_preferences()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.notification_preferences (user_id, type)
  select new.id, t.type
  from (
    values
      ('assigned'::public.notification_type),
      ('mention'::public.notification_type),
      ('comment'::public.notification_type),
      ('status_changed'::public.notification_type),
      ('due_soon'::public.notification_type),
      ('due_today'::public.notification_type),
      ('overdue'::public.notification_type),
      ('document_updated'::public.notification_type),
      ('project_added'::public.notification_type),
      ('milestone_due'::public.notification_type),
      ('disposition_received'::public.notification_type),
      ('disposition_completed'::public.notification_type),
      ('letter_completed'::public.notification_type),
      ('disposition_due'::public.notification_type),
      ('disposition_overdue'::public.notification_type)
  ) as t(type)
  on conflict do nothing;

  return new;
end;
$$;

insert into public.notification_preferences (user_id, type)
select p.id, t.type
from public.profiles p
cross join (
  values
    ('disposition_received'::public.notification_type),
    ('disposition_completed'::public.notification_type),
    ('letter_completed'::public.notification_type),
    ('disposition_due'::public.notification_type),
    ('disposition_overdue'::public.notification_type)
) as t(type)
on conflict do nothing;

-- ---------------------------------------------------------------------------
-- Hak akses
-- ---------------------------------------------------------------------------

create or replace function public.is_letter_registrar(p_unit uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.letter_registrars r
    where r.unit_id = p_unit
      and r.profile_id = auth.uid()
  );
$$;

create or replace function public.is_letter_participant(p_letter uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.dispositions d
    where d.letter_id = p_letter
      and d.giver_id = auth.uid()
  ) or exists (
    select 1
    from public.disposition_recipients r
    join public.dispositions d on d.id = r.disposition_id
    where d.letter_id = p_letter
      and r.recipient_id = auth.uid()
  );
$$;

create or replace function public.can_view_letter(p_letter uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.incoming_letters l
    where l.id = p_letter
      and (
        public.is_admin()
        or l.first_addressee_id = auth.uid()
        or public.is_letter_registrar(l.destination_unit_id)
        or public.is_letter_participant(l.id)
      )
  );
$$;

-- Subjek, ringkasan, dan berkas. Registrar kehilangan akses pada surat
-- rahasia setelah surat mulai didisposisikan.
create or replace function public.can_view_letter_secrets(p_letter uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.incoming_letters l
    where l.id = p_letter
      and (
        public.is_admin()
        or l.first_addressee_id = auth.uid()
        or public.is_letter_participant(l.id)
        or (
          public.is_letter_registrar(l.destination_unit_id)
          and (
            l.classification <> 'rahasia'
            or l.status = 'registered'
          )
        )
      )
  );
$$;

create or replace function public.can_user_view_letter(
  p_user uuid,
  p_letter uuid
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.incoming_letters l
    join public.profiles p on p.id = p_user
    where l.id = p_letter
      and p.is_active
      and (
        p.role = 'kepala_kantor'
        or l.first_addressee_id = p_user
        or exists (
          select 1
          from public.letter_registrars r
          where r.unit_id = l.destination_unit_id
            and r.profile_id = p_user
        )
        or exists (
          select 1
          from public.dispositions d
          where d.letter_id = l.id
            and d.giver_id = p_user
        )
        or exists (
          select 1
          from public.disposition_recipients r
          join public.dispositions d on d.id = r.disposition_id
          where d.letter_id = l.id
            and r.recipient_id = p_user
        )
      )
  );
$$;

create or replace function public.can_act_for_recipient(p_recipient uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.disposition_recipients r
    where r.id = p_recipient
      and r.recipient_id = auth.uid()
  );
$$;

create or replace function public.letter_object_unit(p_name text)
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_parts text[];
begin
  v_parts := storage.foldername(p_name);
  if array_length(v_parts, 1) is null
    or array_length(v_parts, 1) < 2 then
    return null;
  end if;
  return v_parts[1]::uuid;
exception
  when others then return null;
end;
$$;

create or replace function public.letter_object_letter(p_name text)
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_parts text[];
begin
  v_parts := storage.foldername(p_name);
  if array_length(v_parts, 1) is null
    or array_length(v_parts, 1) < 2 then
    return null;
  end if;
  return v_parts[2]::uuid;
exception
  when others then return null;
end;
$$;

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------

alter table public.letter_registrars enable row level security;
alter table public.incoming_letters enable row level security;
alter table public.incoming_letter_contents enable row level security;
alter table public.incoming_letter_files enable row level security;
alter table public.disposition_instructions enable row level security;
alter table public.dispositions enable row level security;
alter table public.disposition_instruction_links enable row level security;
alter table public.disposition_recipients enable row level security;
alter table public.disposition_events enable row level security;

create policy letter_registrars_select
  on public.letter_registrars for select
  to authenticated
  using (true);

create policy letter_registrars_admin_write
  on public.letter_registrars for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

create policy incoming_letters_select
  on public.incoming_letters for select
  to authenticated
  using (public.can_view_letter(id));

create policy incoming_letter_contents_select
  on public.incoming_letter_contents for select
  to authenticated
  using (public.can_view_letter_secrets(letter_id));

create policy incoming_letter_files_select
  on public.incoming_letter_files for select
  to authenticated
  using (public.can_view_letter_secrets(letter_id));

create policy disposition_instructions_select
  on public.disposition_instructions for select
  to authenticated
  using (true);

create policy disposition_instructions_admin_write
  on public.disposition_instructions for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

create policy dispositions_select
  on public.dispositions for select
  to authenticated
  using (public.can_view_letter(letter_id));

create policy disposition_instruction_links_select
  on public.disposition_instruction_links for select
  to authenticated
  using (
    exists (
      select 1
      from public.dispositions d
      where d.id = disposition_id
        and public.can_view_letter(d.letter_id)
    )
  );

create policy disposition_recipients_select
  on public.disposition_recipients for select
  to authenticated
  using (
    exists (
      select 1
      from public.dispositions d
      where d.id = disposition_id
        and public.can_view_letter(d.letter_id)
    )
  );

create policy disposition_events_select
  on public.disposition_events for select
  to authenticated
  using (public.can_view_letter(letter_id));

-- Tidak ada policy insert/update/delete: seluruh perubahan melalui RPC.

-- ---------------------------------------------------------------------------
-- Penyimpanan privat
-- Struktur path: <unit_id>/<letter_id>/<nama unik>_<nama berkas>
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'letters',
  'letters',
  false,
  20971520,
  array[
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'image/png',
    'image/jpeg'
  ]
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create policy letters_storage_select
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'letters'
    and public.can_view_letter_secrets(public.letter_object_letter(name))
  );

create policy letters_storage_insert
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'letters'
    and public.is_letter_registrar(public.letter_object_unit(name))
  );

-- ---------------------------------------------------------------------------
-- Notifikasi
-- ---------------------------------------------------------------------------

create or replace function public.create_disposition_notification(
  p_user_id uuid,
  p_type public.notification_type,
  p_letter_id uuid,
  p_disposition_id uuid,
  p_actor_id uuid,
  p_title text,
  p_body text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if p_user_id is null or p_user_id = p_actor_id then
    return null;
  end if;

  if p_letter_id is null
    or not public.can_user_view_letter(p_user_id, p_letter_id) then
    return null;
  end if;

  if not coalesce(
    (
      select np.in_app
      from public.notification_preferences np
      where np.user_id = p_user_id
        and np.type = p_type
    ),
    true
  ) then
    return null;
  end if;

  insert into public.notifications (
    user_id, type, letter_id, disposition_id, actor_id, title, body
  )
  values (
    p_user_id,
    p_type,
    p_letter_id,
    p_disposition_id,
    p_actor_id,
    left(btrim(coalesce(p_title, '')), 200),
    left(btrim(coalesce(p_body, '')), 300)
  )
  on conflict do nothing
  returning id into v_id;

  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- RPC: pencatatan surat
-- ---------------------------------------------------------------------------

create or replace function public.register_letter(
  p_letter_id uuid,
  p_letter_number text,
  p_letter_date date,
  p_received_date date,
  p_sender text,
  p_subject text,
  p_summary text,
  p_classification public.letter_classification,
  p_destination_unit_id uuid,
  p_first_addressee_id uuid,
  p_files jsonb,
  p_confirm_duplicate boolean default false
)
returns public.incoming_letters
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_letter public.incoming_letters;
  v_addressee public.profiles;
  v_file jsonb;
  v_path text;
  v_name text;
  v_mime text;
  v_size bigint;
  v_prefix text;
  v_prior text;
begin
  if auth.uid() is null then
    raise exception 'Anda harus masuk terlebih dahulu.';
  end if;

  if p_letter_id is null then
    raise exception 'Identitas surat tidak valid.';
  end if;

  if not (public.is_admin() or public.is_letter_registrar(p_destination_unit_id)) then
    raise exception 'Hanya registrar unit tujuan yang dapat mencatat surat.';
  end if;

  if p_classification is null then
    p_classification := 'biasa';
  end if;

  if p_letter_number is null
    or char_length(btrim(p_letter_number)) not between 1 and 120 then
    raise exception 'Nomor surat wajib diisi maksimal 120 karakter.';
  end if;

  if p_sender is null
    or char_length(btrim(p_sender)) not between 1 and 180 then
    raise exception 'Pengirim wajib diisi maksimal 180 karakter.';
  end if;

  if p_subject is null
    or char_length(btrim(p_subject)) not between 1 and 200 then
    raise exception 'Perihal wajib diisi maksimal 200 karakter.';
  end if;

  if p_summary is not null and char_length(p_summary) > 5000 then
    raise exception 'Ringkasan maksimal 5000 karakter.';
  end if;

  if p_letter_date is null or p_received_date is null then
    raise exception 'Tanggal surat dan tanggal diterima wajib diisi.';
  end if;

  if p_received_date < p_letter_date then
    raise exception 'Tanggal diterima tidak boleh sebelum tanggal surat.';
  end if;

  if p_received_date > (timezone('Asia/Jakarta', now()))::date then
    raise exception 'Tanggal diterima tidak boleh di masa depan.';
  end if;

  select p.* into v_addressee
  from public.profiles p
  where p.id = p_first_addressee_id
    and p.is_active;

  if not found then
    raise exception 'Penerima pertama tidak ditemukan atau tidak aktif.';
  end if;

  if v_addressee.unit_id is null
    or not exists (
      select 1
      from public.unit_chain(v_addressee.unit_id) as c (id)
      where c.id = p_destination_unit_id
    ) then
    raise exception 'Penerima pertama harus berada di unit tujuan atau turunannya.';
  end if;

  if p_files is null
    or jsonb_typeof(p_files) <> 'array'
    or jsonb_array_length(p_files) = 0 then
    raise exception 'Lampiran surat wajib diisi minimal satu berkas.';
  end if;

  v_prefix := p_destination_unit_id::text || '/' || p_letter_id::text || '/';

  for v_file in select value from jsonb_array_elements(p_files) loop
    v_path := btrim(coalesce(v_file->>'path', ''));
    v_name := btrim(coalesce(v_file->>'file_name', ''));
    v_mime := btrim(coalesce(v_file->>'mime_type', ''));
    v_size := nullif(v_file->>'size', '')::bigint;

    if v_path = ''
      or left(v_path, length(v_prefix)) <> v_prefix
      or position('..' in v_path) > 0
      or position('\' in v_path) > 0 then
      raise exception 'Jalur berkas surat tidak valid.';
    end if;

    if v_name = '' or char_length(v_name) > 200 then
      raise exception 'Nama berkas surat tidak valid.';
    end if;

    if v_mime not in (
      'application/pdf',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'image/png',
      'image/jpeg'
    ) then
      raise exception 'Jenis berkas surat tidak didukung.';
    end if;

    if v_size is null or v_size <= 0 or v_size > 20971520 then
      raise exception 'Ukuran berkas surat maksimal 20 MB.';
    end if;
  end loop;

  select l.agenda_number into v_prior
  from public.incoming_letters l
  where l.destination_unit_id = p_destination_unit_id
    and l.id <> p_letter_id
    and lower(btrim(l.letter_number)) = lower(btrim(p_letter_number))
    and lower(btrim(l.sender)) = lower(btrim(p_sender))
  order by l.created_at desc
  limit 1;

  if v_prior is not null and not p_confirm_duplicate then
    raise exception 'DUPLICATE_LETTER:%', v_prior;
  end if;

  insert into public.incoming_letters (
    id,
    letter_number,
    letter_date,
    received_date,
    sender,
    classification,
    destination_unit_id,
    first_addressee_id,
    registrar_id
  )
  values (
    p_letter_id,
    btrim(p_letter_number),
    p_letter_date,
    p_received_date,
    btrim(p_sender),
    p_classification,
    p_destination_unit_id,
    p_first_addressee_id,
    auth.uid()
  )
  returning * into v_letter;

  insert into public.incoming_letter_contents (letter_id, subject, summary)
  values (
    v_letter.id,
    btrim(p_subject),
    nullif(btrim(coalesce(p_summary, '')), '')
  );

  for v_file in select value from jsonb_array_elements(p_files) loop
    insert into public.incoming_letter_files (
      letter_id, file_path, file_name, mime_type, size, uploaded_by
    )
    values (
      v_letter.id,
      btrim(v_file->>'path'),
      btrim(v_file->>'file_name'),
      btrim(v_file->>'mime_type'),
      (v_file->>'size')::bigint,
      auth.uid()
    );
  end loop;

  insert into public.disposition_events (
    letter_id, actor_id, type, note
  )
  values (
    v_letter.id,
    auth.uid(),
    'registered',
    'Surat dicatat oleh registrar.'
  );

  return v_letter;
end;
$$;

-- ---------------------------------------------------------------------------
-- RPC: membuat disposisi
-- ---------------------------------------------------------------------------

create or replace function public.create_disposition(
  p_letter uuid,
  p_parent uuid,
  p_note text,
  p_due_date date,
  p_instruction_ids uuid[],
  p_recipient_ids uuid[]
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_letter public.incoming_letters;
  v_parent public.dispositions;
  v_parent_recipient public.disposition_recipients;
  v_disposition public.dispositions;
  v_profile public.profiles;
  v_recipient uuid;
  v_recipients uuid[];
  v_instruction uuid;
  v_instructions uuid[];
  v_subject text;
  v_title text;
begin
  if auth.uid() is null then
    raise exception 'Anda harus masuk terlebih dahulu.';
  end if;

  select * into v_letter
  from public.incoming_letters l
  where l.id = p_letter;

  if not found then
    raise exception 'Surat tidak ditemukan.';
  end if;

  if v_letter.status not in ('registered', 'in_disposition') then
    raise exception 'Surat ini sudah selesai atau diarsipkan.';
  end if;

  if p_note is null or char_length(btrim(p_note)) not between 1 and 5000 then
    raise exception 'Arahan disposisi wajib diisi maksimal 5000 karakter.';
  end if;

  if p_due_date is null then
    raise exception 'Batas waktu disposisi wajib diisi.';
  end if;

  if p_parent is null then
    if not (
      public.is_admin()
      or v_letter.first_addressee_id = auth.uid()
      or public.is_letter_registrar(v_letter.destination_unit_id)
    ) then
      raise exception 'Anda tidak berwenang mendisposisikan surat ini.';
    end if;
  else
    select * into v_parent
    from public.dispositions d
    where d.id = p_parent;

    if not found or v_parent.letter_id <> v_letter.id then
      raise exception 'Disposisi induk tidak ditemukan pada surat ini.';
    end if;

    if v_parent.status <> 'active' then
      raise exception 'Disposisi induk sudah selesai.';
    end if;

    if p_due_date > v_parent.due_date then
      raise exception 'Batas waktu disposisi turunan tidak boleh melebihi induk.';
    end if;

    select * into v_parent_recipient
    from public.disposition_recipients r
    where r.disposition_id = v_parent.id
      and r.recipient_id = auth.uid();

    if found then
      if v_parent_recipient.status = 'done' then
        raise exception 'Anda sudah menyelesaikan disposisi induk ini.';
      end if;
    elsif not public.is_admin() then
      raise exception 'Hanya penerima disposisi induk yang dapat meneruskan.';
    end if;
  end if;

  select array_agg(distinct x)
  into v_recipients
  from unnest(p_recipient_ids) x
  where x is not null;

  if coalesce(array_length(v_recipients, 1), 0) = 0 then
    raise exception 'Pilih minimal satu penerima disposisi.';
  end if;

  foreach v_recipient in array v_recipients loop
    select * into v_profile
    from public.profiles p
    where p.id = v_recipient
      and p.is_active;

    if not found then
      raise exception 'Penerima disposisi tidak ditemukan atau tidak aktif.';
    end if;

    if v_recipient = auth.uid() then
      raise exception 'Tidak dapat mendisposisikan kepada diri sendiri.';
    end if;

    if not (public.is_admin() or public.can_access_unit(v_profile.unit_id)) then
      raise exception 'Penerima disposisi berada di luar unit Anda.';
    end if;
  end loop;

  select array_agg(distinct x)
  into v_instructions
  from unnest(p_instruction_ids) x
  where x is not null;

  if coalesce(array_length(v_instructions, 1), 0) = 0 then
    raise exception 'Pilih minimal satu instruksi disposisi.';
  end if;

  foreach v_instruction in array v_instructions loop
    if not exists (
      select 1
      from public.disposition_instructions i
      where i.id = v_instruction
        and i.is_active
    ) then
      raise exception 'Instruksi disposisi tidak valid atau sudah nonaktif.';
    end if;
  end loop;

  select c.subject into v_subject
  from public.incoming_letter_contents c
  where c.letter_id = v_letter.id;

  v_subject := coalesce(v_subject, v_letter.agenda_number);

  insert into public.dispositions (
    letter_id, parent_id, giver_id, note, due_date
  )
  values (
    v_letter.id,
    p_parent,
    auth.uid(),
    btrim(p_note),
    p_due_date
  )
  returning * into v_disposition;

  foreach v_instruction in array v_instructions loop
    insert into public.disposition_instruction_links (disposition_id, instruction_id)
    values (v_disposition.id, v_instruction);
  end loop;

  foreach v_recipient in array v_recipients loop
    insert into public.disposition_recipients (disposition_id, recipient_id)
    values (v_disposition.id, v_recipient);
  end loop;

  if v_letter.status = 'registered' then
    update public.incoming_letters
    set status = 'in_disposition'
    where id = v_letter.id;
  end if;

  insert into public.disposition_events (
    letter_id, disposition_id, actor_id, type, note
  )
  values (
    v_letter.id,
    v_disposition.id,
    auth.uid(),
    'disposition_created',
    left(btrim(p_note), 500)
  );

  if p_parent is not null then
    update public.disposition_recipients
    set status = 'forwarded'
    where disposition_id = p_parent
      and recipient_id = auth.uid()
      and status <> 'done';

    if found then
      insert into public.disposition_events (
        letter_id, disposition_id, actor_id, type, note
      )
      values (
        v_letter.id,
        p_parent,
        auth.uid(),
        'forwarded',
        'Diteruskan melalui disposisi baru.'
      );
    end if;
  end if;

  v_title := case
    when v_letter.classification = 'segera' then 'Segera — '
    else ''
  end || 'Disposisi baru: ' || v_subject;

  foreach v_recipient in array v_recipients loop
    perform public.create_disposition_notification(
      v_recipient,
      'disposition_received'::public.notification_type,
      v_letter.id,
      v_disposition.id,
      auth.uid(),
      v_title,
      v_letter.agenda_number || ' dari ' || v_letter.sender || '. ' || left(btrim(p_note), 180)
    );
  end loop;

  return v_disposition.id;
end;
$$;

-- ---------------------------------------------------------------------------
-- RPC: tanda baca, tugas, penyelesaian, buka kembali, arsip
-- ---------------------------------------------------------------------------

create or replace function public.mark_read(p_recipient uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.disposition_recipients;
  v_letter_id uuid;
begin
  select r.* into v_row
  from public.disposition_recipients r
  where r.id = p_recipient
    and r.recipient_id = auth.uid();

  if not found then
    raise exception 'Disposisi ini bukan untuk Anda.';
  end if;

  if v_row.status <> 'unread' then
    return;
  end if;

  select d.letter_id into v_letter_id
  from public.dispositions d
  where d.id = v_row.disposition_id;

  update public.disposition_recipients
  set status = 'read',
      read_at = now()
  where id = v_row.id;

  insert into public.disposition_events (
    letter_id, disposition_id, recipient_id, actor_id, type, note
  )
  values (
    v_letter_id,
    v_row.disposition_id,
    v_row.id,
    auth.uid(),
    'read',
    'Disposisi dibaca.'
  );
end;
$$;

create or replace function public.convert_to_task(p_recipient uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.disposition_recipients;
  v_disposition public.dispositions;
  v_letter public.incoming_letters;
  v_profile public.profiles;
  v_subject text;
  v_task uuid;
  v_today date;
begin
  select r.* into v_row
  from public.disposition_recipients r
  where r.id = p_recipient
    and r.recipient_id = auth.uid();

  if not found then
    raise exception 'Disposisi ini bukan untuk Anda.';
  end if;

  if v_row.task_id is not null then
    raise exception 'Tugas untuk disposisi ini sudah dibuat.';
  end if;

  select * into v_disposition
  from public.dispositions d
  where d.id = v_row.disposition_id;

  select * into v_letter
  from public.incoming_letters l
  where l.id = v_disposition.letter_id;

  if v_letter.status = 'archived' then
    raise exception 'Surat ini sudah diarsipkan.';
  end if;

  select c.subject into v_subject
  from public.incoming_letter_contents c
  where c.letter_id = v_letter.id;

  select * into v_profile
  from public.profiles p
  where p.id = auth.uid();

  v_today := (timezone('Asia/Jakarta', now()))::date;

  insert into public.tasks (
    title,
    description,
    unit_id,
    creator_id,
    assignee_id,
    status,
    priority,
    start_date,
    due_date
  )
  values (
    '[Disposisi] ' || coalesce(v_subject, v_letter.agenda_number),
    'Surat ' || v_letter.agenda_number || ' dari ' || v_letter.sender
      || E'\n\nArahan disposisi:\n' || v_disposition.note
      || E'\n\nTautan surat: /dispositions/letters/' || v_letter.id::text,
    coalesce(v_profile.unit_id, v_letter.destination_unit_id),
    auth.uid(),
    auth.uid(),
    'todo',
    case
      when v_letter.classification in ('segera', 'rahasia') then 'urgent'::public.task_priority
      when v_letter.classification = 'penting' then 'high'::public.task_priority
      else 'normal'::public.task_priority
    end,
    v_today,
    greatest(v_disposition.due_date, v_today)
  )
  returning id into v_task;

  insert into public.task_status_history (
    task_id, changed_by, from_status, to_status, note
  )
  values (
    v_task,
    auth.uid(),
    null,
    'todo',
    'Dibuat dari disposisi ' || v_letter.agenda_number || '.'
  );

  update public.disposition_recipients
  set task_id = v_task,
      status = 'in_progress'
  where id = v_row.id;

  insert into public.disposition_events (
    letter_id, disposition_id, recipient_id, actor_id, type, note
  )
  values (
    v_letter.id,
    v_disposition.id,
    v_row.id,
    auth.uid(),
    'task_created',
    'Tugas ' || v_task::text || ' dibuat dari disposisi ini.'
  );

  return v_task;
end;
$$;

create or replace function public.complete_recipient(
  p_recipient uuid,
  p_note text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.disposition_recipients;
  v_disposition public.dispositions;
  v_letter public.incoming_letters;
  v_actor_name text;
begin
  select r.* into v_row
  from public.disposition_recipients r
  where r.id = p_recipient
    and r.recipient_id = auth.uid();

  if not found then
    raise exception 'Disposisi ini bukan untuk Anda.';
  end if;

  if v_row.status = 'done' then
    raise exception 'Disposisi ini sudah Anda selesaikan.';
  end if;

  if p_note is null or char_length(btrim(p_note)) < 10 then
    raise exception 'Catatan penyelesaian wajib diisi minimal 10 karakter.';
  end if;

  select * into v_disposition
  from public.dispositions d
  where d.id = v_row.disposition_id;

  select * into v_letter
  from public.incoming_letters l
  where l.id = v_disposition.letter_id;

  if v_letter.status = 'archived' then
    raise exception 'Surat ini sudah diarsipkan.';
  end if;

  if exists (
    select 1
    from public.dispositions d
    where d.parent_id = v_disposition.id
      and d.giver_id = auth.uid()
      and d.status <> 'done'
  ) then
    raise exception 'Selesaikan seluruh disposisi turunan terlebih dahulu.';
  end if;

  update public.disposition_recipients
  set status = 'done',
      completion_note = btrim(p_note),
      done_at = now()
  where id = v_row.id;

  insert into public.disposition_events (
    letter_id, disposition_id, recipient_id, actor_id, type, note
  )
  values (
    v_letter.id,
    v_disposition.id,
    v_row.id,
    auth.uid(),
    'completed',
    left(btrim(p_note), 1000)
  );

  select full_name into v_actor_name
  from public.profiles p
  where p.id = auth.uid();

  perform public.create_disposition_notification(
    v_disposition.giver_id,
    'disposition_completed'::public.notification_type,
    v_letter.id,
    v_disposition.id,
    auth.uid(),
    'Disposisi diselesaikan',
    coalesce(v_actor_name, 'Seseorang') || ' menyelesaikan disposisi '
      || v_letter.agenda_number || '.'
  );

  if not exists (
    select 1
    from public.disposition_recipients r
    where r.disposition_id = v_disposition.id
      and r.status <> 'done'
  ) then
    update public.dispositions
    set status = 'done',
        completed_at = now()
    where id = v_disposition.id;

    insert into public.disposition_events (
      letter_id, disposition_id, actor_id, type, note
    )
    values (
      v_letter.id,
      v_disposition.id,
      auth.uid(),
      'completed',
      'Seluruh penerima menyelesaikan disposisi ini.'
    );
  end if;

  if not exists (
    select 1
    from public.disposition_recipients r
    join public.dispositions d on d.id = r.disposition_id
    where d.letter_id = v_letter.id
      and r.status <> 'done'
  ) then
    update public.incoming_letters
    set status = 'completed',
        completed_at = now()
    where id = v_letter.id;

    insert into public.disposition_events (
      letter_id, actor_id, type, note
    )
    values (
      v_letter.id,
      auth.uid(),
      'letter_completed',
      'Seluruh penerima menyelesaikan disposisi surat ini.'
    );

    perform public.create_disposition_notification(
      v_letter.first_addressee_id,
      'letter_completed'::public.notification_type,
      v_letter.id,
      null,
      auth.uid(),
      'Surat selesai didisposisikan',
      'Seluruh disposisi surat ' || v_letter.agenda_number || ' telah selesai.'
    );
  end if;
end;
$$;

create or replace function public.reopen_disposition(
  p_disposition uuid,
  p_note text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_disposition public.dispositions;
  v_letter public.incoming_letters;
begin
  select * into v_disposition
  from public.dispositions d
  where d.id = p_disposition;

  if not found then
    raise exception 'Disposisi tidak ditemukan.';
  end if;

  if not (v_disposition.giver_id = auth.uid() or public.is_admin()) then
    raise exception 'Hanya pemberi disposisi yang dapat membuka kembali.';
  end if;

  if p_note is null or char_length(btrim(p_note)) < 10 then
    raise exception 'Alasan membuka kembali wajib diisi minimal 10 karakter.';
  end if;

  if v_disposition.status <> 'done' then
    raise exception 'Hanya disposisi yang sudah selesai dapat dibuka kembali.';
  end if;

  select * into v_letter
  from public.incoming_letters l
  where l.id = v_disposition.letter_id;

  if v_letter.status = 'archived' then
    raise exception 'Surat yang sudah diarsipkan tidak dapat dibuka kembali.';
  end if;

  update public.dispositions
  set status = 'active',
      completed_at = null
  where id = v_disposition.id;

  update public.disposition_recipients
  set status = 'in_progress',
      done_at = null
  where disposition_id = v_disposition.id
    and status = 'done';

  if v_letter.status = 'completed' then
    update public.incoming_letters
    set status = 'in_disposition',
        completed_at = null
    where id = v_letter.id;
  end if;

  insert into public.disposition_events (
    letter_id, disposition_id, actor_id, type, note
  )
  values (
    v_letter.id,
    v_disposition.id,
    auth.uid(),
    'reopened',
    left(btrim(p_note), 1000)
  );
end;
$$;

create or replace function public.archive_letter(p_letter uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_letter public.incoming_letters;
begin
  select * into v_letter
  from public.incoming_letters l
  where l.id = p_letter;

  if not found then
    raise exception 'Surat tidak ditemukan.';
  end if;

  if not (public.is_admin() or public.is_letter_registrar(v_letter.destination_unit_id)) then
    raise exception 'Hanya registrar unit tujuan yang dapat mengarsipkan surat.';
  end if;

  if v_letter.status <> 'completed' then
    raise exception 'Hanya surat yang sudah selesai dapat diarsipkan.';
  end if;

  update public.incoming_letters
  set status = 'archived',
      archived_at = now()
  where id = v_letter.id;

  insert into public.disposition_events (
    letter_id, actor_id, type, note
  )
  values (
    v_letter.id,
    auth.uid(),
    'archived',
    'Surat diarsipkan.'
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Pengingat satu kali: H-1 dan lewat tenggat
-- ---------------------------------------------------------------------------

create or replace function public.generate_disposition_reminders()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer := 0;
  v_added integer := 0;
begin
  insert into public.notifications (
    user_id, type, letter_id, disposition_id, actor_id, title, body
  )
  select
    r.recipient_id,
    'disposition_due'::public.notification_type,
    d.letter_id,
    d.id,
    d.giver_id,
    'Disposisi jatuh tempo besok',
    'Tenggat disposisi ' || l.agenda_number || ' adalah besok.'
  from public.disposition_recipients r
  join public.dispositions d on d.id = r.disposition_id
  join public.incoming_letters l on l.id = d.letter_id
  join public.profiles p on p.id = r.recipient_id
  where r.status <> 'done'
    and d.status = 'active'
    and p.is_active
    and l.status in ('registered', 'in_disposition')
    and d.due_date = (timezone('Asia/Jakarta', now()))::date + 1
    and coalesce(
      (
        select np.in_app
        from public.notification_preferences np
        where np.user_id = r.recipient_id
          and np.type = 'disposition_due'::public.notification_type
      ),
      true
    )
  on conflict do nothing;

  get diagnostics v_added = row_count;
  v_count := v_count + v_added;

  insert into public.notifications (
    user_id, type, letter_id, disposition_id, actor_id, title, body
  )
  select
    r.recipient_id,
    'disposition_overdue'::public.notification_type,
    d.letter_id,
    d.id,
    d.giver_id,
    'Disposisi lewat tenggat',
    'Tenggat disposisi ' || l.agenda_number || ' sudah terlewat.'
  from public.disposition_recipients r
  join public.dispositions d on d.id = r.disposition_id
  join public.incoming_letters l on l.id = d.letter_id
  join public.profiles p on p.id = r.recipient_id
  where r.status <> 'done'
    and d.status = 'active'
    and p.is_active
    and l.status in ('registered', 'in_disposition')
    and d.due_date < (timezone('Asia/Jakarta', now()))::date
    and coalesce(
      (
        select np.in_app
        from public.notification_preferences np
        where np.user_id = r.recipient_id
          and np.type = 'disposition_overdue'::public.notification_type
      ),
      true
    )
  on conflict do nothing;

  get diagnostics v_added = row_count;
  v_count := v_count + v_added;

  return v_count;
end;
$$;

do $$
begin
  perform cron.unschedule('disposition-reminders');
exception
  when others then null;
end;
$$;

select cron.schedule(
  'disposition-reminders',
  '0 1 * * *',
  $$select public.generate_disposition_reminders();$$
);

-- ---------------------------------------------------------------------------
-- Hak eksekusi
-- ---------------------------------------------------------------------------

revoke all on function public.next_letter_agenda() from public, anon;
revoke all on function public.disposition_events_immutable() from public, anon;
revoke all on function public.seed_notification_preferences() from public, anon;
revoke all on function public.create_disposition_notification(uuid, public.notification_type, uuid, uuid, uuid, text, text) from public, anon;
revoke all on function public.generate_disposition_reminders() from public, anon;

revoke all on function public.is_letter_registrar(uuid) from public, anon;
revoke all on function public.is_letter_participant(uuid) from public, anon;
revoke all on function public.can_view_letter(uuid) from public, anon;
revoke all on function public.can_view_letter_secrets(uuid) from public, anon;
revoke all on function public.can_user_view_letter(uuid, uuid) from public, anon;
revoke all on function public.can_act_for_recipient(uuid) from public, anon;
revoke all on function public.letter_object_unit(text) from public, anon;
revoke all on function public.letter_object_letter(text) from public, anon;

revoke all on function public.register_letter(uuid, text, date, date, text, text, text, public.letter_classification, uuid, uuid, jsonb, boolean) from public, anon;
revoke all on function public.create_disposition(uuid, uuid, text, date, uuid[], uuid[]) from public, anon;
revoke all on function public.mark_read(uuid) from public, anon;
revoke all on function public.convert_to_task(uuid) from public, anon;
revoke all on function public.complete_recipient(uuid, text) from public, anon;
revoke all on function public.reopen_disposition(uuid, text) from public, anon;
revoke all on function public.archive_letter(uuid) from public, anon;

grant execute on function public.is_letter_registrar(uuid) to authenticated;
grant execute on function public.is_letter_participant(uuid) to authenticated;
grant execute on function public.can_view_letter(uuid) to authenticated;
grant execute on function public.can_view_letter_secrets(uuid) to authenticated;
grant execute on function public.can_user_view_letter(uuid, uuid) to authenticated;
grant execute on function public.can_act_for_recipient(uuid) to authenticated;
grant execute on function public.letter_object_unit(text) to authenticated;
grant execute on function public.letter_object_letter(text) to authenticated;

grant execute on function public.register_letter(uuid, text, date, date, text, text, text, public.letter_classification, uuid, uuid, jsonb, boolean) to authenticated;
grant execute on function public.create_disposition(uuid, uuid, text, date, uuid[], uuid[]) to authenticated;
grant execute on function public.mark_read(uuid) to authenticated;
grant execute on function public.convert_to_task(uuid) to authenticated;
grant execute on function public.complete_recipient(uuid, text) to authenticated;
grant execute on function public.reopen_disposition(uuid, text) to authenticated;
grant execute on function public.archive_letter(uuid) to authenticated;
