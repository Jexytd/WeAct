-- ---------------------------------------------------------------------------
-- Seed struktur organisasi dan pemetaan data lama
--
-- Idempoten: setiap langkah memakai pencocokan nama/kode dan
-- ON CONFLICT (code) DO NOTHING. Tidak membuat akun atau keanggotaan.
-- Data produksi saat migrasi ini dibuat belum memiliki unit/jabatan sehingga
-- seluruh blok pemetaan menjadi no-op.
-- ---------------------------------------------------------------------------

do $$
declare
  v_umum uuid;
  v_teknis uuid;
  v_pimpinan uuid;
  v_magang uuid;
  v_legacy_tu uuid;
  v_legacy_keuangan uuid;
  v_legacy_perencanaan uuid;
begin
  -- Unit lama yang jelas sama dengan struktur baru ---------------------------

  update public.units
  set
    name = 'Subbagian Umum / Tata Usaha',
    short_name = 'Umum/TU',
    code = 'UMUM',
    parent_id = null,
    sort_order = 20,
    is_active = true
  where code is null
    and lower(btrim(name)) in ('sekretariat', 'subbagian umum', 'umum');

  update public.units
  set
    name = 'Tim Teknis',
    short_name = 'Teknis',
    code = 'TEKNIS',
    parent_id = null,
    sort_order = 40,
    is_active = true
  where code is null
    and lower(btrim(name)) in ('bidang program', 'bidang statistik', 'teknis');

  -- Subbagian lama: simpan sebagai unit nonaktif, jangan hapus.
  update public.units
  set code = 'LEGACY-TU', parent_id = null, sort_order = 901, is_active = false
  where code is null
    and lower(btrim(name)) = 'subbagian tata usaha';

  update public.units
  set code = 'LEGACY-KEUANGAN', parent_id = null, sort_order = 902, is_active = false
  where code is null
    and lower(btrim(name)) = 'subbagian keuangan';

  update public.units
  set code = 'LEGACY-PERENCANAAN', parent_id = null, sort_order = 903, is_active = false
  where code is null
    and lower(btrim(name)) = 'subbagian perencanaan';

  -- Unit contoh lain yang tidak dikenal: pertahankan barisnya, nonaktifkan.
  update public.units
  set
    code = 'LEGACY-' || coalesce(
      nullif(
        upper(substr(regexp_replace(btrim(name), '[^a-zA-Z0-9]+', '-', 'g'), 1, 48)),
        ''
      ),
      'UNIT'
    ) || '-' || left(id::text, 8),
    is_active = false
  where code is null;

  create unique index if not exists units_code_key
    on public.units (code);

  insert into public.units (code, name, short_name, parent_id, sort_order, is_active)
  values
    ('PIMPINAN', 'Pimpinan', 'Pimpinan', null, 10, true),
    ('UMUM', 'Subbagian Umum / Tata Usaha', 'Umum/TU', null, 20, true),
    ('MAGANG', 'Mahasiswa Magang', 'Magang', null, 30, true),
    ('TEKNIS', 'Tim Teknis', 'Teknis', null, 40, true)
  on conflict (code) do nothing;

  alter table public.units alter column code set not null;

  select id into v_umum from public.units where code = 'UMUM';
  select id into v_teknis from public.units where code = 'TEKNIS';
  select id into v_pimpinan from public.units where code = 'PIMPINAN';
  select id into v_magang from public.units where code = 'MAGANG';
  select id into v_legacy_tu from public.units where code = 'LEGACY-TU';
  select id into v_legacy_keuangan from public.units where code = 'LEGACY-KEUANGAN';
  select id into v_legacy_perencanaan from public.units where code = 'LEGACY-PERENCANAAN';

  -- Pindahkan referensi subbagian ke UMUM agar modul lama tetap memiliki
  -- unit aktif. Baris unit lama tidak dihapus karena masih dirujuk riwayat.
  if v_umum is not null then
    update public.tasks
    set unit_id = v_umum
    where unit_id in (v_legacy_tu, v_legacy_keuangan, v_legacy_perencanaan);

    update public.projects
    set unit_id = v_umum
    where unit_id in (v_legacy_tu, v_legacy_keuangan, v_legacy_perencanaan);

    update public.incoming_letters
    set destination_unit_id = v_umum
    where destination_unit_id in (v_legacy_tu, v_legacy_keuangan, v_legacy_perencanaan);

    update public.doc_folders
    set unit_id = v_umum
    where unit_id in (v_legacy_tu, v_legacy_keuangan, v_legacy_perencanaan);

    update public.approval_flows
    set unit_id = v_umum
    where unit_id in (v_legacy_tu, v_legacy_keuangan, v_legacy_perencanaan);

    update public.approval_requests
    set unit_id = v_umum
    where unit_id in (v_legacy_tu, v_legacy_keuangan, v_legacy_perencanaan);

    update public.approval_request_steps
    set approver_unit_id = v_umum
    where approver_unit_id in (v_legacy_tu, v_legacy_keuangan, v_legacy_perencanaan);

    update public.letter_registrars
    set unit_id = v_umum
    where unit_id in (v_legacy_tu, v_legacy_keuangan, v_legacy_perencanaan);

    update public.audit_viewers
    set scope_unit_id = v_umum
    where scope_unit_id in (v_legacy_tu, v_legacy_keuangan, v_legacy_perencanaan);
  end if;
end $$;

-- Tim ------------------------------------------------------------------------

insert into public.teams (unit_id, code, name, short_name, sort_order, is_active)
select u.id, seed.code, seed.name, seed.short_name, seed.sort_order, true
from public.units u
cross join (values
  ('PTI', 'Tim Kerja Pengolahan dan Teknologi Informasi', 'PTI', 10),
  ('NERWILIS-UKP', 'Tim Kerja Nerwilis dan Tim Kerja UKP', 'Nerwilis/UKP', 20),
  ('PSS', 'Tim Pembinaan Statistik Sektoral', 'PSS', 30),
  ('SOSIAL', 'Tim Kerja Statistik Sosial', 'Sosial', 40),
  ('MLM', 'Tim Kerja Manajemen Lapangan dan Mitra', 'MLM', 50),
  ('DISTRIBUSI', 'Tim Kerja Statistik Distribusi', 'Distribusi', 60),
  ('PRODUKSI', 'Tim Kerja Statistik Produksi', 'Produksi', 70),
  ('SENSUS', 'Tim Kerja Sensus dan Pengembangan Survei', 'Sensus', 80),
  ('DISEMINASI', 'Tim Kerja Diseminasi Statistik dan Hubungan Masyarakat', 'Diseminasi', 90),
  ('PKMR', 'Tim Kerja Penjaminan Kualitas dan Manajemen Risiko', 'PKMR', 100)
) as seed(code, name, short_name, sort_order)
where u.code = 'TEKNIS'
on conflict (code) do nothing;

-- Jabatan --------------------------------------------------------------------

do $$
begin
  -- Jabatan lama tidak dihapus karena masih dirujuk profil. Nonaktifkan dan
  -- beri kode legacy yang stabil.
  update public.positions
  set
    code = 'LEGACY-' || coalesce(
      nullif(
        upper(substr(regexp_replace(btrim(title), '[^a-zA-Z0-9]+', '-', 'g'), 1, 48)),
        ''
      ),
      'JABATAN'
    ) || '-' || left(id::text, 8),
    scope = 'unit',
    is_active = false
  where code is null;

  create unique index if not exists positions_code_key
    on public.positions (code);
end $$;

insert into public.positions (
  code, title, scope, is_leader, is_acting, default_role, sort_order, is_active
)
values
  ('KEPALA', 'Kepala BPS Kabupaten Bangka', 'organization', true, false, 'kepala_kantor', 10, true),
  ('PLT-KEPALA', 'Plt. Kepala BPS Kabupaten Bangka', 'organization', true, true, 'kepala_kantor', 20, true),
  ('KETUA-UMUM', 'Ketua Subbagian Umum/TU', 'unit', true, false, 'ketua_tim', 30, true),
  ('ANGGOTA-UMUM', 'Anggota Subbagian Umum/TU', 'unit', false, false, 'staf', 40, true),
  ('MAGANG', 'Mahasiswa Magang', 'unit', false, false, 'staf', 50, true),
  ('KETUA-TIM', 'Ketua Tim Kerja', 'team', true, false, 'ketua_tim', 60, true),
  ('ANGGOTA-TIM', 'Anggota Tim Kerja', 'team', false, false, 'staf', 70, true)
on conflict (code) do nothing;

alter table public.positions alter column code set not null;
