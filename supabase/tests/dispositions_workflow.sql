-- Uji alur disposisi surat masuk: hak registrar, RLS surat rahasia, pohon
-- disposisi, penerusan, tugas, penyelesaian, buka kembali, arsip, dan
-- ketidakberubahan riwayat.
--
-- Dijalankan pada database development di dalam transaksi yang selalu
-- di-rollback, sehingga tidak meninggalkan data uji.
--
--   supabase db query --remote=jcwzzbhnnogniygqcapn --yes \
--     --file supabase/tests/dispositions_workflow.sql

begin;

create temp table test_ids (
  key text primary key,
  id uuid not null
) on commit drop;

grant select on test_ids to authenticated;

create temp table test_refs (
  key text primary key,
  id uuid,
  label text
) on commit drop;

grant select, insert, update on test_refs to authenticated;

-- Memastikan sebuah perintah ditolak dengan pesan yang diharapkan. Dipakai
-- agar setiap penolakan RPC diuji penyebabnya, bukan sekadar "ada galat".
create or replace function public.test_dispositions_expect_error(
  p_sql text,
  p_expected text
)
returns void
language plpgsql
as $$
begin
  begin
    execute p_sql;
    raise exception 'TEST_GAGAL: perintah tidak ditolak: %', p_sql;
  exception
    when others then
      if sqlerrm like 'TEST_GAGAL:%' then
        raise;
      end if;

      if position(p_expected in sqlerrm) = 0 then
        raise exception 'TEST_GAGAL: galat "%" tidak memuat "%".',
          sqlerrm, p_expected;
      end if;
  end;
end;
$$;

grant execute on function public.test_dispositions_expect_error(text, text)
  to authenticated;

insert into test_ids (key, id) values
  ('unit_a', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1'),
  ('unit_sub', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2'),
  ('unit_b', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1'),
  ('admin', '11111111-1111-4111-8111-111111111111'),
  ('leader', '22222222-2222-4222-8222-222222222221'),
  ('registrar_a', '33333333-3333-4333-8333-333333333331'),
  ('staff_a', '33333333-3333-4333-8333-333333333332'),
  ('registrar_sub', '44444444-4444-4444-8444-444444444441'),
  ('staff_sub', '44444444-4444-4444-8444-444444444442'),
  ('outsider', '55555555-5555-4555-8555-555555555551'),
  ('letter_a', 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1'),
  ('letter_dup', 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee2'),
  ('letter_secret', 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee3');

-- ---------------------------------------------------------------------------
-- Persiapan unit dan profil
-- ---------------------------------------------------------------------------

insert into public.units (id, code, name, short_name, parent_id)
values
  (
    (select id from test_ids where key = 'unit_a'),
    'TEST-DISPOSISI-UNIT-A',
    'Unit Disposisi A',
    'Disp A',
    null
  ),
  (
    (select id from test_ids where key = 'unit_sub'),
    'TEST-DISPOSISI-UNIT-SUB',
    'Subbagian Disposisi A',
    'Sub Disp A',
    (select id from test_ids where key = 'unit_a')
  ),
  (
    (select id from test_ids where key = 'unit_b'),
    'TEST-DISPOSISI-UNIT-B',
    'Unit Disposisi B',
    'Disp B',
    null
  );

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
  created_at, updated_at
)
values
  (
    '00000000-0000-0000-0000-000000000000',
    (select id from test_ids where key = 'admin'),
    'authenticated', 'authenticated', 'admin.disposisi@weact.test', '',
    now(),
    jsonb_build_object(
      'provider', 'email',
      'providers', jsonb_build_array('email'),
      'weact_role', 'kepala_kantor',
      'weact_unit_id', (select id from test_ids where key = 'unit_a')
    ),
    jsonb_build_object('full_name', 'Admin Disposisi'),
    now(), now()
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    (select id from test_ids where key = 'leader'),
    'authenticated', 'authenticated', 'pimpinan.disposisi@weact.test', '',
    now(),
    jsonb_build_object(
      'provider', 'email',
      'providers', jsonb_build_array('email'),
      'weact_role', 'kepala_bagian',
      'weact_unit_id', (select id from test_ids where key = 'unit_a')
    ),
    jsonb_build_object('full_name', 'Pimpinan Disposisi'),
    now(), now()
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    (select id from test_ids where key = 'registrar_a'),
    'authenticated', 'authenticated', 'registrar.a@weact.test', '',
    now(),
    jsonb_build_object(
      'provider', 'email',
      'providers', jsonb_build_array('email'),
      'weact_role', 'staf',
      'weact_unit_id', (select id from test_ids where key = 'unit_a')
    ),
    jsonb_build_object('full_name', 'Registrar A'),
    now(), now()
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    (select id from test_ids where key = 'staff_a'),
    'authenticated', 'authenticated', 'staf.disposisi.a@weact.test', '',
    now(),
    jsonb_build_object(
      'provider', 'email',
      'providers', jsonb_build_array('email'),
      'weact_role', 'staf',
      'weact_unit_id', (select id from test_ids where key = 'unit_a')
    ),
    jsonb_build_object('full_name', 'Staf Disposisi A'),
    now(), now()
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    (select id from test_ids where key = 'registrar_sub'),
    'authenticated', 'authenticated', 'registrar.sub@weact.test', '',
    now(),
    jsonb_build_object(
      'provider', 'email',
      'providers', jsonb_build_array('email'),
      'weact_role', 'staf',
      'weact_unit_id', (select id from test_ids where key = 'unit_sub')
    ),
    jsonb_build_object('full_name', 'Registrar Sub'),
    now(), now()
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    (select id from test_ids where key = 'staff_sub'),
    'authenticated', 'authenticated', 'staf.disposisi.sub@weact.test', '',
    now(),
    jsonb_build_object(
      'provider', 'email',
      'providers', jsonb_build_array('email'),
      'weact_role', 'staf',
      'weact_unit_id', (select id from test_ids where key = 'unit_sub')
    ),
    jsonb_build_object('full_name', 'Staf Disposisi Sub'),
    now(), now()
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    (select id from test_ids where key = 'outsider'),
    'authenticated', 'authenticated', 'pimpinan.disposisi.b@weact.test', '',
    now(),
    jsonb_build_object(
      'provider', 'email',
      'providers', jsonb_build_array('email'),
      'weact_role', 'kepala_bagian',
      'weact_unit_id', (select id from test_ids where key = 'unit_b')
    ),
    jsonb_build_object('full_name', 'Pimpinan Disposisi B'),
    now(), now()
  );

-- Profile harus terbentuk dari metadata auth.users sebelum RPC dipanggil.
do $$
begin
  if (
    select count(*) from public.profiles
    where id in (
      select id from test_ids
      where key in (
        'admin', 'leader', 'registrar_a', 'staff_a',
        'registrar_sub', 'staff_sub', 'outsider'
      )
    )
  ) <> 7 then
    raise exception 'TEST_GAGAL: profil uji disposisi tidak lengkap.';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Registrar: hanya Kepala Kantor yang mengatur, hanya registrar unit sendiri
-- ---------------------------------------------------------------------------

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'admin'),
    'role', 'authenticated'
  )::text,
  true
);
set local role authenticated;

insert into public.letter_registrars (unit_id, profile_id, created_by)
values
  (
    (select id from test_ids where key = 'unit_a'),
    (select id from test_ids where key = 'registrar_a'),
    (select id from test_ids where key = 'admin')
  ),
  (
    (select id from test_ids where key = 'unit_sub'),
    (select id from test_ids where key = 'registrar_sub'),
    (select id from test_ids where key = 'admin')
  );

reset role;

-- Staf biasa bukan registrar unit mana pun.
select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'staff_a'),
    'role', 'authenticated'
  )::text,
  true
);
set local role authenticated;

do $$
declare
  v_unit uuid := (select id from test_ids where key = 'unit_a');
  v_addressee uuid := (select id from test_ids where key = 'leader');
  v_letter uuid := (select id from test_ids where key = 'letter_dup');
  v_files jsonb := jsonb_build_array(
    jsonb_build_object(
      'path', v_unit::text || '/' || v_letter::text || '/surat.pdf',
      'file_name', 'surat.pdf',
      'mime_type', 'application/pdf',
      'size', 1024
    )
  );
begin
  perform public.test_dispositions_expect_error(
    format(
      'select public.register_letter(%L::uuid, %L, %L::date, %L::date, %L, %L, null, %L::public.letter_classification, %L::uuid, %L::uuid, %L::jsonb, false)',
      v_letter,
      '001/UND/BPS/2026',
      (timezone('Asia/Jakarta', now()))::date - 3,
      (timezone('Asia/Jakarta', now()))::date - 2,
      'Kantor Pusat BPS',
      'Undangan rapat koordinasi disposisi digital',
      'segera',
      v_unit,
      v_addressee,
      v_files
    ),
    'Hanya registrar unit tujuan'
  );
end $$;

reset role;

-- Registrar subbagian tidak boleh mencatat surat untuk unit induk.
select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'registrar_sub'),
    'role', 'authenticated'
  )::text,
  true
);
set local role authenticated;

do $$
declare
  v_unit uuid := (select id from test_ids where key = 'unit_a');
  v_addressee uuid := (select id from test_ids where key = 'leader');
  v_letter uuid := (select id from test_ids where key = 'letter_dup');
  v_files jsonb := jsonb_build_array(
    jsonb_build_object(
      'path', v_unit::text || '/' || v_letter::text || '/surat.pdf',
      'file_name', 'surat.pdf',
      'mime_type', 'application/pdf',
      'size', 1024
    )
  );
begin
  perform public.test_dispositions_expect_error(
    format(
      'select public.register_letter(%L::uuid, %L, %L::date, %L::date, %L, %L, null, %L::public.letter_classification, %L::uuid, %L::uuid, %L::jsonb, false)',
      v_letter,
      '001/UND/BPS/2026',
      (timezone('Asia/Jakarta', now()))::date - 3,
      (timezone('Asia/Jakarta', now()))::date - 2,
      'Kantor Pusat BPS',
      'Undangan rapat koordinasi disposisi digital',
      'segera',
      v_unit,
      v_addressee,
      v_files
    ),
    'Hanya registrar unit tujuan'
  );
end $$;

reset role;

-- ---------------------------------------------------------------------------
-- Pencatatan surat: agenda, berkas, dan peringatan duplikat
-- ---------------------------------------------------------------------------

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'registrar_a'),
    'role', 'authenticated'
  )::text,
  true
);
set local role authenticated;

do $$
declare
  v_unit uuid := (select id from test_ids where key = 'unit_a');
  v_addressee uuid := (select id from test_ids where key = 'leader');
  v_letter uuid := (select id from test_ids where key = 'letter_a');
  v_row public.incoming_letters;
  v_today date := (timezone('Asia/Jakarta', now()))::date;
  v_files jsonb := jsonb_build_array(
    jsonb_build_object(
      'path', v_unit::text || '/' || v_letter::text || '/surat.pdf',
      'file_name', 'surat.pdf',
      'mime_type', 'application/pdf',
      'size', 1024
    )
  );
begin
  select * into v_row
  from public.register_letter(
    v_letter,
    '001/UND/BPS/2026',
    v_today - 3,
    v_today - 2,
    'Kantor Pusat BPS',
    'Undangan rapat koordinasi disposisi digital',
    'Mohon hadir pada rapat koordinasi tindak lanjut program.',
    'segera',
    v_unit,
    v_addressee,
    v_files
  ) l;

  if v_row.id <> v_letter then
    raise exception 'TEST_GAGAL: surat tersimpan dengan identitas berbeda.';
  end if;

  if v_row.agenda_number !~ '^SM-[0-9]{4}-[0-9]{6}$' then
    raise exception 'TEST_GAGAL: format agenda tidak sesuai: %',
      v_row.agenda_number;
  end if;

  if v_row.status <> 'registered' then
    raise exception 'TEST_GAGAL: status awal surat bukan registered.';
  end if;

  if v_row.registrar_id <> (select id from test_ids where key = 'registrar_a') then
    raise exception 'TEST_GAGAL: registrar surat tidak tercatat benar.';
  end if;

  if not exists (
    select 1 from public.incoming_letter_contents
    where letter_id = v_letter
      and subject = 'Undangan rapat koordinasi disposisi digital'
  ) then
    raise exception 'TEST_GAGAL: perihal surat tidak tersimpan.';
  end if;

  if not exists (
    select 1 from public.incoming_letter_files
    where letter_id = v_letter
      and file_name = 'surat.pdf'
  ) then
    raise exception 'TEST_GAGAL: berkas surat tidak tersimpan.';
  end if;

  if not exists (
    select 1 from public.disposition_events
    where letter_id = v_letter and type = 'registered'
  ) then
    raise exception 'TEST_GAGAL: riwayat pencatatan surat tidak dibuat.';
  end if;

  insert into test_refs (key, id, label)
  values ('letter_a', v_letter, v_row.agenda_number);
end $$;

-- Nomor surat dan pengirim yang sama harus memicu konfirmasi duplikat.
do $$
declare
  v_unit uuid := (select id from test_ids where key = 'unit_a');
  v_addressee uuid := (select id from test_ids where key = 'leader');
  v_letter uuid := (select id from test_ids where key = 'letter_dup');
  v_row public.incoming_letters;
  v_agenda_awal text := (
    select label from test_refs where key = 'letter_a'
  );
  v_today date := (timezone('Asia/Jakarta', now()))::date;
  v_files jsonb := jsonb_build_array(
    jsonb_build_object(
      'path', v_unit::text || '/' || v_letter::text || '/surat.pdf',
      'file_name', 'surat.pdf',
      'mime_type', 'application/pdf',
      'size', 1024
    )
  );
begin
  perform public.test_dispositions_expect_error(
    format(
      'select public.register_letter(%L::uuid, %L, %L::date, %L::date, %L, %L, null, %L::public.letter_classification, %L::uuid, %L::uuid, %L::jsonb, false)',
      v_letter,
      '001/UND/BPS/2026',
      v_today - 3,
      v_today - 2,
      'Kantor Pusat BPS',
      'Salinan undangan rapat koordinasi',
      'segera',
      v_unit,
      v_addressee,
      v_files
    ),
    'DUPLICATE_LETTER:' || v_agenda_awal
  );

  select * into v_row
  from public.register_letter(
    v_letter,
    '001/UND/BPS/2026',
    v_today - 3,
    v_today - 2,
    'Kantor Pusat BPS',
    'Salinan undangan rapat koordinasi',
    null,
    'segera',
    v_unit,
    v_addressee,
    v_files,
    true
  ) l;

  if v_row.agenda_number = v_agenda_awal then
    raise exception 'TEST_GAGAL: agenda duplikat memakai nomor yang sama.';
  end if;

  insert into test_refs (key, id)
  values ('letter_dup', v_row.id);
end $$;

reset role;

-- ---------------------------------------------------------------------------
-- Disposisi akar: pimpinan meneruskan kepada staf
-- ---------------------------------------------------------------------------

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'leader'),
    'role', 'authenticated'
  )::text,
  true
);
set local role authenticated;

do $$
declare
  v_letter uuid := (select id from test_ids where key = 'letter_a');
  v_staff uuid := (select id from test_ids where key = 'staff_a');
  v_d1 uuid;
  v_recipient uuid;
  v_due date := (timezone('Asia/Jakarta', now()))::date + 7;
begin
  v_d1 := public.create_disposition(
    v_letter,
    null,
    'Tindak lanjuti dan koordinasikan dengan bagian terkait.',
    v_due,
    array[(select id from public.disposition_instructions
      where name = 'Tindak lanjuti')],
    array[v_staff]
  );

  select id into v_recipient
  from public.disposition_recipients
  where disposition_id = v_d1
    and recipient_id = v_staff;

  if v_recipient is null then
    raise exception 'TEST_GAGAL: penerima disposisi akar tidak dibuat.';
  end if;

  insert into test_refs (key, id) values
    ('d1', v_d1),
    ('d1_recipient', v_recipient);

  if (
    select status from public.incoming_letters where id = v_letter
  ) <> 'in_disposition' then
    raise exception 'TEST_GAGAL: surat tidak berubah menjadi in_disposition.';
  end if;

  if (
    select status from public.disposition_recipients
    where id = v_recipient
  ) <> 'unread' then
    raise exception 'TEST_GAGAL: status penerima awal bukan unread.';
  end if;

  if not exists (
    select 1 from public.disposition_events
    where disposition_id = v_d1 and type = 'disposition_created'
  ) then
    raise exception 'TEST_GAGAL: riwayat pembuatan disposisi tidak ada.';
  end if;

end $$;

reset role;

-- ---------------------------------------------------------------------------
-- Pimpinan unit lain di luar pohon tidak melihat surat maupun disposisi
-- ---------------------------------------------------------------------------

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'outsider'),
    'role', 'authenticated'
  )::text,
  true
);
set local role authenticated;

do $$
declare
  v_letter uuid := (select id from test_ids where key = 'letter_a');
begin
  if public.can_view_letter(v_letter) then
    raise exception 'TEST_GAGAL: pimpinan luar pohon dapat melihat surat.';
  end if;

  if exists (
    select 1 from public.incoming_letters where id = v_letter
  ) then
    raise exception 'TEST_GAGAL: baris surat bocor ke pimpinan luar pohon.';
  end if;

  if exists (
    select 1 from public.dispositions where letter_id = v_letter
  ) then
    raise exception 'TEST_GAGAL: disposisi bocor ke pimpinan luar pohon.';
  end if;

  if exists (
    select 1
    from public.disposition_recipients r
    join public.dispositions d on d.id = r.disposition_id
    where d.letter_id = v_letter
  ) then
    raise exception 'TEST_GAGAL: penerima disposisi bocor ke luar pohon.';
  end if;
end $$;

reset role;

-- ---------------------------------------------------------------------------
-- Penerima membaca disposisi; hanya barisnya sendiri yang dapat diubah
-- ---------------------------------------------------------------------------

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'staff_a'),
    'role', 'authenticated'
  )::text,
  true
);
set local role authenticated;

do $$
declare
  v_letter uuid := (select id from test_ids where key = 'letter_a');
  v_d1 uuid := (select id from test_refs where key = 'd1');
  v_recipient uuid := (select id from test_refs where key = 'd1_recipient');
begin
  if not exists (
    select 1 from public.dispositions where id = v_d1
  ) then
    raise exception 'TEST_GAGAL: penerima tidak melihat disposisinya.';
  end if;

  perform public.mark_read(v_recipient);

  if (
    select status from public.disposition_recipients where id = v_recipient
  ) <> 'read' then
    raise exception 'TEST_GAGAL: status baca tidak berubah menjadi read.';
  end if;

  if (
    select count(*) from public.disposition_events
    where recipient_id = v_recipient and type = 'read'
  ) <> 1 then
    raise exception 'TEST_GAGAL: riwayat baca tidak dibuat tepat sekali.';
  end if;

  -- Membaca ulang tidak boleh menambah riwayat.
  perform public.mark_read(v_recipient);

  if (
    select count(*) from public.disposition_events
    where recipient_id = v_recipient and type = 'read'
  ) <> 1 then
    raise exception 'TEST_GAGAL: riwayat baca bertambah saat dibaca ulang.';
  end if;

  if not exists (
    select 1 from public.disposition_recipients
    where disposition_id = v_d1
      and recipient_id = (select id from test_ids where key = 'staff_a')
  ) then
    raise exception 'TEST_GAGAL: penerima tidak melihat baris penerima.';
  end if;
end $$;

reset role;

-- ---------------------------------------------------------------------------
-- Disposisi turunan: validasi penerima, tenggat, dan penerusan
-- ---------------------------------------------------------------------------

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'staff_a'),
    'role', 'authenticated'
  )::text,
  true
);
set local role authenticated;

do $$
declare
  v_letter uuid := (select id from test_ids where key = 'letter_a');
  v_d1 uuid := (select id from test_refs where key = 'd1');
  v_d1_recipient uuid := (select id from test_refs where key = 'd1_recipient');
  v_staff_sub uuid := (select id from test_ids where key = 'staff_sub');
  v_outsider uuid := (select id from test_ids where key = 'outsider');
  v_instruction uuid := (
    select id from public.disposition_instructions
    where name = 'Koordinasikan'
  );
  v_due date := (
    select due_date from public.dispositions where id = v_d1
  );
  v_d2 uuid;
  v_d2_recipient uuid;
begin
  -- Penerima di luar unit dan turunannya ditolak.
  perform public.test_dispositions_expect_error(
    format(
      'select public.create_disposition(%L::uuid, %L::uuid, %L, %L::date, array[%L::uuid], array[%L::uuid])',
      v_letter, v_d1_recipient, 'Koordinasikan dengan unit lain.', v_due,
      v_instruction, v_outsider
    ),
    'di luar unit Anda'
  );

  -- Tidak boleh mendisposisikan kepada diri sendiri.
  perform public.test_dispositions_expect_error(
    format(
      'select public.create_disposition(%L::uuid, %L::uuid, %L, %L::date, array[%L::uuid], array[%L::uuid])',
      v_letter, v_d1_recipient, 'Disposisi kepada diri sendiri.', v_due,
      v_instruction, (select id from test_ids where key = 'staff_a')
    ),
    'diri sendiri'
  );

  -- Tenggat turunan tidak boleh melebihi tenggat induk.
  perform public.test_dispositions_expect_error(
    format(
      'select public.create_disposition(%L::uuid, %L::uuid, %L, %L::date, array[%L::uuid], array[%L::uuid])',
      v_letter, v_d1_recipient, 'Tenggat terlalu panjang.', v_due + 1,
      v_instruction, v_staff_sub
    ),
    'tidak boleh melebihi induk'
  );

  -- Disposisi turunan yang sah.
  v_d2 := public.create_disposition(
    v_letter,
    v_d1_recipient,
    'Koordinasikan pelaksanaan rapat dengan subbagian.',
    v_due - 1,
    array[v_instruction],
    array[v_staff_sub]
  );

  select id into v_d2_recipient
  from public.disposition_recipients
  where disposition_id = v_d2
    and recipient_id = v_staff_sub;

  insert into test_refs (key, id) values
    ('d2', v_d2),
    ('d2_recipient', v_d2_recipient);

  -- Pemberi disposisi induk yang meneruskan berubah menjadi forwarded.
  if (
    select status from public.disposition_recipients
    where id = (select id from test_refs where key = 'd1_recipient')
  ) <> 'forwarded' then
    raise exception 'TEST_GAGAL: penerima induk tidak menjadi forwarded.';
  end if;

  if not exists (
    select 1 from public.disposition_events
    where disposition_id = v_d1 and type = 'forwarded'
  ) then
    raise exception 'TEST_GAGAL: riwayat penerusan tidak dibuat.';
  end if;

  if (
    select status from public.dispositions where id = v_d1
  ) <> 'active' then
    raise exception 'TEST_GAGAL: disposisi induk ikut selesai saat diteruskan.';
  end if;

  if (
    select status from public.incoming_letters where id = v_letter
  ) <> 'in_disposition' then
    raise exception 'TEST_GAGAL: status surat berubah saat penerusan.';
  end if;
end $$;

reset role;

-- ---------------------------------------------------------------------------
-- Registrar di luar pohon tidak berwenang; registrar yang menjadi penerima
-- hanya bertindak dari posisinya sendiri
-- ---------------------------------------------------------------------------

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'registrar_a'),
    'role', 'authenticated'
  )::text,
  true
);
set local role authenticated;

do $$
declare
  v_letter uuid := (select id from test_ids where key = 'letter_a');
  v_d1_recipient uuid := (select id from test_refs where key = 'd1_recipient');
  v_staff uuid := (select id from test_ids where key = 'staff_a');
  v_instruction uuid := (
    select id from public.disposition_instructions
    where name = 'Tindak lanjuti'
  );
  v_due date := (timezone('Asia/Jakarta', now()))::date + 5;
begin
  -- Registrar bukan penerima surat: disposisi akar ditolak.
  perform public.test_dispositions_expect_error(
    format(
      'select public.create_disposition(%L::uuid, null, %L, %L::date, array[%L::uuid], array[%L::uuid])',
      v_letter, 'Registrar mencoba mendisposisikan surat.', v_due,
      v_instruction, v_staff
    ),
    'Hanya penerima surat'
  );

  -- Registrar bukan penerima disposisi induk: posisi orang lain ditolak.
  perform public.test_dispositions_expect_error(
    format(
      'select public.create_disposition(%L::uuid, %L::uuid, %L, %L::date, array[%L::uuid], array[%L::uuid])',
      v_letter, v_d1_recipient, 'Registrar memakai posisi orang lain.', v_due,
      v_instruction, v_staff
    ),
    'Hanya penerima disposisi induk'
  );
end $$;

reset role;

-- Pimpinan mendisposisikan surat duplikat kepada registrar dan staf.
select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'leader'),
    'role', 'authenticated'
  )::text,
  true
);
set local role authenticated;

do $$
declare
  v_letter uuid := (select id from test_ids where key = 'letter_dup');
  v_registrar uuid := (select id from test_ids where key = 'registrar_a');
  v_staff uuid := (select id from test_ids where key = 'staff_a');
  v_instruction uuid := (
    select id from public.disposition_instructions
    where name = 'Tindak lanjuti'
  );
  v_d4 uuid;
  v_registrar_recipient uuid;
  v_staff_recipient uuid;
begin
  v_d4 := public.create_disposition(
    v_letter,
    null,
    'Registrar dan staf menindaklanjuti surat duplikat.',
    (timezone('Asia/Jakarta', now()))::date + 5,
    array[v_instruction],
    array[v_registrar, v_staff]
  );

  select id into v_registrar_recipient
  from public.disposition_recipients
  where disposition_id = v_d4
    and recipient_id = v_registrar;

  select id into v_staff_recipient
  from public.disposition_recipients
  where disposition_id = v_d4
    and recipient_id = v_staff;

  insert into test_refs (key, id) values
    ('d4', v_d4),
    ('d4_registrar_recipient', v_registrar_recipient),
    ('d4_staff_recipient', v_staff_recipient);
end $$;

reset role;

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'registrar_a'),
    'role', 'authenticated'
  )::text,
  true
);
set local role authenticated;

do $$
declare
  v_letter uuid := (select id from test_ids where key = 'letter_dup');
  v_d4 uuid := (select id from test_refs where key = 'd4');
  v_own_recipient uuid := (
    select id from test_refs where key = 'd4_registrar_recipient'
  );
  v_other_recipient uuid := (
    select id from test_refs where key = 'd4_staff_recipient'
  );
  v_staff uuid := (select id from test_ids where key = 'staff_a');
  v_instruction uuid := (
    select id from public.disposition_instructions
    where name = 'Koordinasikan'
  );
  v_due date := (select due_date from public.dispositions where id = v_d4);
  v_d5 uuid;
begin
  -- Menjadi penerima tidak memberi hak membuat akar baru.
  perform public.test_dispositions_expect_error(
    format(
      'select public.create_disposition(%L::uuid, null, %L, %L::date, array[%L::uuid], array[%L::uuid])',
      v_letter, 'Registrar penerima mencoba akar baru.', v_due,
      v_instruction, v_staff
    ),
    'Hanya penerima surat'
  );

  -- Posisi penerima lain pada surat yang sama tetap ditolak.
  perform public.test_dispositions_expect_error(
    format(
      'select public.create_disposition(%L::uuid, %L::uuid, %L, %L::date, array[%L::uuid], array[%L::uuid])',
      v_letter, v_other_recipient, 'Registrar memakai posisi staf.', v_due,
      v_instruction, v_staff
    ),
    'Hanya penerima disposisi induk'
  );

  -- Dari posisinya sendiri, registrar dapat mendisposisikan.
  v_d5 := public.create_disposition(
    v_letter,
    v_own_recipient,
    'Registrar meneruskan dari posisinya sendiri.',
    v_due - 1,
    array[v_instruction],
    array[v_staff]
  );

  if (
    select status from public.disposition_recipients
    where id = v_own_recipient
  ) <> 'forwarded' then
    raise exception 'TEST_GAGAL: posisi registrar tidak menjadi forwarded.';
  end if;

  if (
    select parent_id from public.dispositions where id = v_d5
  ) <> v_d4 then
    raise exception 'TEST_GAGAL: disposisi registrar tidak memakai induk d4.';
  end if;
end $$;

reset role;

-- ---------------------------------------------------------------------------
-- Penyelesaian induk tertahan oleh disposisi turunan yang belum selesai
-- ---------------------------------------------------------------------------

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'staff_a'),
    'role', 'authenticated'
  )::text,
  true
);
set local role authenticated;

do $$
declare
  v_recipient uuid := (select id from test_refs where key = 'd1_recipient');
begin
  -- Catatan penyelesaian wajib minimal 10 karakter.
  perform public.test_dispositions_expect_error(
    format('select public.complete_recipient(%L::uuid, %L)', v_recipient, 'pendek'),
    'minimal 10 karakter'
  );

  -- Disposisi turunan yang belum selesai menghalangi penyelesaian induk.
  perform public.test_dispositions_expect_error(
    format(
      'select public.complete_recipient(%L::uuid, %L)',
      v_recipient,
      'Sudah saya tindak lanjuti sepenuhnya.'
    ),
    'Selesaikan seluruh disposisi turunan'
  );
end $$;

reset role;

-- ---------------------------------------------------------------------------
-- Penerima turunan: melihat pohon, tidak boleh mengubah baris orang lain
-- ---------------------------------------------------------------------------

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'staff_sub'),
    'role', 'authenticated'
  )::text,
  true
);
set local role authenticated;

do $$
declare
  v_letter uuid := (select id from test_ids where key = 'letter_a');
  v_d1_recipient uuid := (select id from test_refs where key = 'd1_recipient');
begin
  if (
    select count(*) from public.dispositions where letter_id = v_letter
  ) <> 2 then
    raise exception 'TEST_GAGAL: penerima turunan tidak melihat seluruh pohon.';
  end if;

  if (
    select count(*) from public.disposition_recipients
    where disposition_id in (
      select id from public.dispositions where letter_id = v_letter
    )
  ) <> 2 then
    raise exception 'TEST_GAGAL: penerima turunan tidak melihat seluruh penerima.';
  end if;

  perform public.test_dispositions_expect_error(
    format('select public.mark_read(%L::uuid)', v_d1_recipient),
    'bukan untuk Anda'
  );
end $$;

reset role;

-- ---------------------------------------------------------------------------
-- Konversi tugas: sekali per penerima, tertaut, dan tidak menyelesaikan
-- ---------------------------------------------------------------------------

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'staff_sub'),
    'role', 'authenticated'
  )::text,
  true
);
set local role authenticated;

do $$
declare
  v_letter uuid := (select id from test_ids where key = 'letter_a');
  v_recipient uuid := (select id from test_refs where key = 'd2_recipient');
  v_d2 uuid := (select id from test_refs where key = 'd2');
  v_task uuid;
  v_task_row public.tasks;
  v_agenda text := (select label from test_refs where key = 'letter_a');
  v_due date := (select due_date from public.dispositions where id = v_d2);
  v_today date := (timezone('Asia/Jakarta', now()))::date;
  v_note text;
begin
  v_task := public.convert_to_task(v_recipient);

  select * into v_task_row from public.tasks where id = v_task;

  if v_task_row.title <> '[Disposisi] Undangan rapat koordinasi disposisi digital' then
    raise exception 'TEST_GAGAL: judul tugas disposisi tidak sesuai: %',
      v_task_row.title;
  end if;

  v_note := (
    select note from public.dispositions where id = v_d2
  );

  if position(v_agenda || ' dari Kantor Pusat BPS' in v_task_row.description) = 0
    or position(v_note in v_task_row.description) = 0
    or position('/dispositions/letters/' || v_letter::text in v_task_row.description) = 0 then
    raise exception 'TEST_GAGAL: deskripsi tugas tidak memuat surat dan arahan.';
  end if;

  if v_task_row.assignee_id <> (select id from test_ids where key = 'staff_sub')
    or v_task_row.creator_id <> (select id from test_ids where key = 'staff_sub') then
    raise exception 'TEST_GAGAL: pelaksana tugas disposisi tidak sesuai.';
  end if;

  if v_task_row.unit_id <> (select id from test_ids where key = 'unit_sub') then
    raise exception 'TEST_GAGAL: unit tugas disposisi tidak sesuai.';
  end if;

  if v_task_row.status <> 'todo' then
    raise exception 'TEST_GAGAL: status tugas awal bukan todo.';
  end if;

  if v_task_row.priority <> 'urgent' then
    raise exception 'TEST_GAGAL: prioritas tugas surat segera bukan urgent.';
  end if;

  if v_task_row.due_date <> greatest(v_due, v_today) then
    raise exception 'TEST_GAGAL: tenggat tugas disposisi tidak sesuai.';
  end if;

  if not exists (
    select 1 from public.task_status_history
    where task_id = v_task
      and to_status = 'todo'
      and note = 'Dibuat dari disposisi ' || v_agenda || '.'
  ) then
    raise exception 'TEST_GAGAL: riwayat status tugas disposisi tidak dibuat.';
  end if;

  if (
    select status from public.disposition_recipients where id = v_recipient
  ) <> 'in_progress' then
    raise exception 'TEST_GAGAL: status penerima setelah tugas bukan in_progress.';
  end if;

  if (
    select task_id from public.disposition_recipients where id = v_recipient
  ) <> v_task then
    raise exception 'TEST_GAGAL: tugas tidak tertaut ke baris penerima.';
  end if;

  if not exists (
    select 1 from public.disposition_events
    where recipient_id = v_recipient and type = 'task_created'
  ) then
    raise exception 'TEST_GAGAL: riwayat pembuatan tugas tidak dibuat.';
  end if;

  perform public.test_dispositions_expect_error(
    format('select public.convert_to_task(%L::uuid)', v_recipient),
    'sudah dibuat'
  );

  insert into test_refs (key, id) values ('task', v_task);
end $$;

reset role;

-- ---------------------------------------------------------------------------
-- Penyelesaian berjenjang dan surat selesai otomatis
-- ---------------------------------------------------------------------------

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'staff_sub'),
    'role', 'authenticated'
  )::text,
  true
);
set local role authenticated;

do $$
declare
  v_letter uuid := (select id from test_ids where key = 'letter_a');
  v_recipient uuid := (select id from test_refs where key = 'd2_recipient');
  v_d2 uuid := (select id from test_refs where key = 'd2');
  v_task uuid := (select id from test_refs where key = 'task');
  v_due date := (select due_date from public.dispositions where id = v_d2);
begin
  perform public.test_dispositions_expect_error(
    format('select public.complete_recipient(%L::uuid, %L)', v_recipient, 'belum'),
    'minimal 10 karakter'
  );

  perform public.complete_recipient(
    v_recipient,
    'Sudah dikoordinasikan dengan subbagian terkait dan jadwal dikonfirmasi.'
  );

  if (
    select status from public.disposition_recipients where id = v_recipient
  ) <> 'done' then
    raise exception 'TEST_GAGAL: penerima turunan tidak selesai.';
  end if;

  if (
    select status from public.dispositions where id = v_d2
  ) <> 'done' then
    raise exception 'TEST_GAGAL: disposisi turunan tidak selesai.';
  end if;

  if (
    select status from public.incoming_letters where id = v_letter
  ) <> 'in_disposition' then
    raise exception 'TEST_GAGAL: surat selesai sebelum disposisi induk selesai.';
  end if;

  -- Tugas tidak ikut diselesaikan otomatis.
  if (
    select status from public.tasks where id = v_task
  ) <> 'todo' then
    raise exception 'TEST_GAGAL: tugas berubah status saat disposisi selesai.';
  end if;

  -- Selama surat masih berjalan karena cabang lain, disposisi yang sudah
  -- selesai tetap menolak penerusan dengan pesan induk selesai.
  perform public.test_dispositions_expect_error(
    format(
      'select public.create_disposition(%L::uuid, %L::uuid, %L, %L::date, array[(select id from public.disposition_instructions where name = %L)], array[%L::uuid])',
      v_letter, v_recipient, 'Penerusan dari disposisi yang sudah selesai.', v_due,
      'Koordinasikan', (select id from test_ids where key = 'staff_a')
    ),
    'Disposisi induk sudah selesai'
  );
end $$;

reset role;

-- Surat yang belum selesai tidak boleh diarsipkan.
select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'registrar_a'),
    'role', 'authenticated'
  )::text,
  true
);
set local role authenticated;

do $$
begin
  perform public.test_dispositions_expect_error(
    format(
      'select public.archive_letter(%L::uuid)',
      (select id from test_ids where key = 'letter_a')
    ),
    'Hanya surat yang sudah selesai'
  );
end $$;

reset role;

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'staff_a'),
    'role', 'authenticated'
  )::text,
  true
);
set local role authenticated;

do $$
declare
  v_letter uuid := (select id from test_ids where key = 'letter_a');
  v_d1 uuid := (select id from test_refs where key = 'd1');
  v_recipient uuid := (select id from test_refs where key = 'd1_recipient');
begin
  perform public.complete_recipient(
    v_recipient,
    'Seluruh arahan sudah ditindaklanjuti dan dilaporkan.'
  );

  if (
    select status from public.dispositions where id = v_d1
  ) <> 'done' then
    raise exception 'TEST_GAGAL: disposisi induk tidak selesai.';
  end if;

  if (
    select status from public.incoming_letters where id = v_letter
  ) <> 'completed' then
    raise exception 'TEST_GAGAL: surat tidak selesai otomatis.';
  end if;

  if (
    select completed_at from public.incoming_letters where id = v_letter
  ) is null then
    raise exception 'TEST_GAGAL: waktu selesai surat tidak diisi.';
  end if;

  if not exists (
    select 1 from public.disposition_events
    where letter_id = v_letter and type = 'letter_completed'
  ) then
    raise exception 'TEST_GAGAL: riwayat surat selesai tidak dibuat.';
  end if;
end $$;

reset role;

-- Disposisi induk yang sudah selesai tidak dapat menerima turunan baru.
select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'staff_a'),
    'role', 'authenticated'
  )::text,
  true
);
set local role authenticated;

do $$
declare
  v_letter uuid := (select id from test_ids where key = 'letter_a');
  v_d1 uuid := (select id from test_refs where key = 'd1');
  v_d1_recipient uuid := (select id from test_refs where key = 'd1_recipient');
  v_staff_sub uuid := (select id from test_ids where key = 'staff_sub');
  v_due date := (select due_date from public.dispositions where id = v_d1);
begin
  -- Surat sudah selesai, sehingga garda status surat yang lebih dulu menolak.
  perform public.test_dispositions_expect_error(
    format(
      'select public.create_disposition(%L::uuid, %L::uuid, %L, %L::date, array[(select id from public.disposition_instructions where name = %L)], array[%L::uuid])',
      v_letter, v_d1_recipient, 'Penerusan setelah surat selesai.', v_due,
      'Koordinasikan', v_staff_sub
    ),
    'Surat ini sudah selesai atau diarsipkan'
  );
end $$;

reset role;

-- ---------------------------------------------------------------------------
-- Buka kembali: hanya pemberi, wajib alasan, surat kembali berjalan
-- ---------------------------------------------------------------------------

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'staff_a'),
    'role', 'authenticated'
  )::text,
  true
);
set local role authenticated;

do $$
begin
  perform public.test_dispositions_expect_error(
    format(
      'select public.reopen_disposition(%L::uuid, %L)',
      (select id from test_refs where key = 'd1'),
      'Bukan pemberi disposisi ini.'
    ),
    'Hanya pemberi disposisi'
  );
end $$;

reset role;

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'leader'),
    'role', 'authenticated'
  )::text,
  true
);
set local role authenticated;

do $$
declare
  v_letter uuid := (select id from test_ids where key = 'letter_a');
  v_d1 uuid := (select id from test_refs where key = 'd1');
  v_recipient uuid := (select id from test_refs where key = 'd1_recipient');
begin
  perform public.test_dispositions_expect_error(
    format(
      'select public.reopen_disposition(%L::uuid, %L)',
      v_d1,
      'pendek'
    ),
    'minimal 10 karakter'
  );

  perform public.reopen_disposition(
    v_d1,
    'Ada arahan tambahan yang perlu ditindaklanjuti.'
  );

  if (
    select status from public.dispositions where id = v_d1
  ) <> 'active' then
    raise exception 'TEST_GAGAL: disposisi tidak aktif setelah dibuka kembali.';
  end if;

  if (
    select status from public.disposition_recipients where id = v_recipient
  ) <> 'in_progress' then
    raise exception 'TEST_GAGAL: penerima tidak dibuka kembali.';
  end if;

  if (
    select done_at from public.disposition_recipients where id = v_recipient
  ) is not null then
    raise exception 'TEST_GAGAL: waktu selesai penerima tidak dibersihkan.';
  end if;

  if (
    select status from public.incoming_letters where id = v_letter
  ) <> 'in_disposition' then
    raise exception 'TEST_GAGAL: surat tidak kembali berjalan.';
  end if;

  if (
    select completed_at from public.incoming_letters where id = v_letter
  ) is not null then
    raise exception 'TEST_GAGAL: waktu selesai surat tidak dibersihkan.';
  end if;

  if not exists (
    select 1 from public.disposition_events
    where disposition_id = v_d1 and type = 'reopened'
  ) then
    raise exception 'TEST_GAGAL: riwayat buka kembali tidak dibuat.';
  end if;
end $$;

reset role;

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'staff_a'),
    'role', 'authenticated'
  )::text,
  true
);
set local role authenticated;

do $$
declare
  v_letter uuid := (select id from test_ids where key = 'letter_a');
  v_recipient uuid := (select id from test_refs where key = 'd1_recipient');
begin
  -- Selesaikan lagi agar surat kembali selesai sebelum diarsipkan.
  perform public.complete_recipient(
    v_recipient,
    'Tindak lanjut tambahan sudah diselesaikan.'
  );

  if (
    select status from public.incoming_letters where id = v_letter
  ) <> 'completed' then
    raise exception 'TEST_GAGAL: surat tidak selesai setelah ditindaklanjuti.';
  end if;
end $$;

reset role;

-- ---------------------------------------------------------------------------
-- Arsip: hanya registrar, hanya surat selesai, dan menutup seluruh aksi
-- ---------------------------------------------------------------------------

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'staff_a'),
    'role', 'authenticated'
  )::text,
  true
);
set local role authenticated;

do $$
begin
  perform public.test_dispositions_expect_error(
    format(
      'select public.archive_letter(%L::uuid)',
      (select id from test_ids where key = 'letter_a')
    ),
    'Hanya registrar unit tujuan'
  );
end $$;

reset role;

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'registrar_a'),
    'role', 'authenticated'
  )::text,
  true
);
set local role authenticated;

do $$
declare
  v_letter uuid := (select id from test_ids where key = 'letter_a');
begin
  perform public.archive_letter(v_letter);

  if (
    select status from public.incoming_letters where id = v_letter
  ) <> 'archived' then
    raise exception 'TEST_GAGAL: surat tidak berstatus archived.';
  end if;

  if (
    select archived_at from public.incoming_letters where id = v_letter
  ) is null then
    raise exception 'TEST_GAGAL: waktu arsip tidak diisi.';
  end if;

  if not exists (
    select 1 from public.disposition_events
    where letter_id = v_letter and type = 'archived'
  ) then
    raise exception 'TEST_GAGAL: riwayat arsip tidak dibuat.';
  end if;
end $$;

reset role;

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'leader'),
    'role', 'authenticated'
  )::text,
  true
);
set local role authenticated;

do $$
declare
  v_d1 uuid := (select id from test_refs where key = 'd1');
begin
  perform public.test_dispositions_expect_error(
    format(
      'select public.reopen_disposition(%L::uuid, %L)',
      v_d1,
      'Membuka surat yang sudah diarsipkan.'
    ),
    'sudah diarsipkan'
  );
end $$;

reset role;

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'staff_a'),
    'role', 'authenticated'
  )::text,
  true
);
set local role authenticated;

do $$
declare
  v_recipient uuid := (select id from test_refs where key = 'd1_recipient');
begin
  perform public.test_dispositions_expect_error(
    format('select public.convert_to_task(%L::uuid)', v_recipient),
    'sudah diarsipkan'
  );
end $$;

reset role;

-- ---------------------------------------------------------------------------
-- Notifikasi: diperiksa sebagai pemilik basis data karena RLS notifikasi
-- hanya memperlihatkan baris milik pengguna yang sedang aktif.
-- ---------------------------------------------------------------------------

do $$
declare
  v_letter uuid := (select id from test_ids where key = 'letter_a');
  v_d1 uuid := (select id from test_refs where key = 'd1');
  v_d2 uuid := (select id from test_refs where key = 'd2');
  v_agenda text := (select label from test_refs where key = 'letter_a');
begin
  if not exists (
    select 1 from public.notifications
    where user_id = (select id from test_ids where key = 'staff_a')
      and letter_id = v_letter
      and disposition_id = v_d1
      and type = 'disposition_received'
      and title like 'Segera%Disposisi baru:%'
      and body like v_agenda || ' dari Kantor Pusat BPS.%'
  ) then
    raise exception 'TEST_GAGAL: notifikasi disposisi baru tidak dibuat.';
  end if;

  if not exists (
    select 1 from public.notifications
    where user_id = (select id from test_ids where key = 'staff_sub')
      and letter_id = v_letter
      and disposition_id = v_d2
      and type = 'disposition_received'
  ) then
    raise exception 'TEST_GAGAL: notifikasi penerima turunan tidak dibuat.';
  end if;

  if not exists (
    select 1 from public.notifications
    where user_id = (select id from test_ids where key = 'staff_a')
      and disposition_id = v_d2
      and type = 'disposition_completed'
  ) then
    raise exception 'TEST_GAGAL: notifikasi penyelesaian ke pemberi tidak dibuat.';
  end if;

  if not exists (
    select 1 from public.notifications
    where user_id = (select id from test_ids where key = 'leader')
      and letter_id = v_letter
      and type = 'letter_completed'
  ) then
    raise exception 'TEST_GAGAL: notifikasi surat selesai tidak dibuat.';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Surat rahasia: registrar kehilangan isi setelah disposisi, pihak luar
-- tetap tidak dapat melihat surat, isi, berkas, maupun objek penyimpanan.
-- Signed URL hanya dibuat server dengan service role setelah pemeriksaan
-- akses; policy objek di bawah adalah gerbang akses yang sama.
-- ---------------------------------------------------------------------------

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'registrar_a'),
    'role', 'authenticated'
  )::text,
  true
);
set local role authenticated;

do $$
declare
  v_unit uuid := (select id from test_ids where key = 'unit_a');
  v_addressee uuid := (select id from test_ids where key = 'leader');
  v_letter uuid := (select id from test_ids where key = 'letter_secret');
  v_row public.incoming_letters;
  v_today date := (timezone('Asia/Jakarta', now()))::date;
  v_files jsonb := jsonb_build_array(
    jsonb_build_object(
      'path', v_unit::text || '/' || v_letter::text || '/surat-rahasia.pdf',
      'file_name', 'surat-rahasia.pdf',
      'mime_type', 'application/pdf',
      'size', 2048
    )
  );
begin
  select * into v_row
  from public.register_letter(
    v_letter,
    '002/RHS/BPS/2026',
    v_today - 1,
    v_today,
    'Kantor Pusat BPS',
    'Laporan pemeriksaan internal',
    'Dokumen rahasia untuk pimpinan.',
    'rahasia',
    v_unit,
    v_addressee,
    v_files
  ) l;

  insert into test_refs (key, id) values ('letter_secret', v_letter);

  if not public.can_view_letter_secrets(v_letter) then
    raise exception 'TEST_GAGAL: registrar tidak dapat melihat isi surat rahasia saat registered.';
  end if;

  if (
    select count(*) from public.incoming_letter_contents
    where letter_id = v_letter
  ) <> 1 then
    raise exception 'TEST_GAGAL: isi surat rahasia tidak terlihat saat registered.';
  end if;

  if (
    select count(*) from public.incoming_letter_files
    where letter_id = v_letter
  ) <> 1 then
    raise exception 'TEST_GAGAL: berkas surat rahasia tidak terlihat saat registered.';
  end if;

  insert into storage.objects (bucket_id, name, owner, metadata)
  values (
    'letters',
    v_unit::text || '/' || v_letter::text || '/surat-rahasia.pdf',
    (select id from test_ids where key = 'registrar_a'),
    '{}'::jsonb
  );

  if (
    select count(*) from storage.objects
    where bucket_id = 'letters'
      and name = v_unit::text || '/' || v_letter::text || '/surat-rahasia.pdf'
  ) <> 1 then
    raise exception 'TEST_GAGAL: registrar tidak dapat mengunggah objek surat.';
  end if;
end $$;

reset role;

-- Registrar subbagian tidak boleh menulis objek untuk unit induk.
select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'registrar_sub'),
    'role', 'authenticated'
  )::text,
  true
);
set local role authenticated;

do $$
declare
  v_unit uuid := (select id from test_ids where key = 'unit_a');
  v_letter uuid := (select id from test_ids where key = 'letter_secret');
begin
  perform public.test_dispositions_expect_error(
    format(
      'insert into storage.objects (bucket_id, name, owner, metadata) values (%L, %L, %L::uuid, %L::jsonb)',
      'letters',
      v_unit::text || '/' || v_letter::text || '/palsu.pdf',
      (select id from test_ids where key = 'registrar_sub'),
      '{}'
    ),
    'row-level security'
  );
end $$;

reset role;

-- Pimpinan memberi disposisi pada surat rahasia.
select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'leader'),
    'role', 'authenticated'
  )::text,
  true
);
set local role authenticated;

do $$
declare
  v_letter uuid := (select id from test_ids where key = 'letter_secret');
  v_d3 uuid;
begin
  v_d3 := public.create_disposition(
    v_letter,
    null,
    'Pelajari laporan dan siapkan jawaban pimpinan.',
    (timezone('Asia/Jakarta', now()))::date + 5,
    array[(select id from public.disposition_instructions
      where name = 'Pelajari dan laporkan')],
    array[(select id from test_ids where key = 'staff_a')]
  );

  insert into test_refs (key, id) values ('d3', v_d3);

  if (
    select status from public.incoming_letters where id = v_letter
  ) <> 'in_disposition' then
    raise exception 'TEST_GAGAL: surat rahasia tidak masuk disposisi.';
  end if;
end $$;

reset role;

-- Registrar masih melihat baris surat, tetapi tidak lagi melihat isi/berkas.
select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'registrar_a'),
    'role', 'authenticated'
  )::text,
  true
);
set local role authenticated;

do $$
declare
  v_letter uuid := (select id from test_ids where key = 'letter_secret');
  v_unit uuid := (select id from test_ids where key = 'unit_a');
begin
  if not public.can_view_letter(v_letter) then
    raise exception 'TEST_GAGAL: registrar kehilangan akses baris surat rahasia.';
  end if;

  if public.can_view_letter_secrets(v_letter) then
    raise exception 'TEST_GAGAL: registrar masih melihat rahasia setelah disposisi.';
  end if;

  if exists (
    select 1 from public.incoming_letter_contents where letter_id = v_letter
  ) then
    raise exception 'TEST_GAGAL: perihal surat rahasia bocor ke registrar.';
  end if;

  if exists (
    select 1 from public.incoming_letter_files where letter_id = v_letter
  ) then
    raise exception 'TEST_GAGAL: berkas surat rahasia bocor ke registrar.';
  end if;

  if exists (
    select 1 from storage.objects
    where bucket_id = 'letters'
      and name = v_unit::text || '/' || v_letter::text || '/surat-rahasia.pdf'
  ) then
    raise exception 'TEST_GAGAL: objek surat rahasia bocor ke registrar.';
  end if;
end $$;

reset role;

-- Admin, pimpinan penerima, dan penerima disposisi tetap melihat isi.
select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'admin'),
    'role', 'authenticated'
  )::text,
  true
);
set local role authenticated;

do $$
declare
  v_letter uuid := (select id from test_ids where key = 'letter_secret');
  v_unit uuid := (select id from test_ids where key = 'unit_a');
begin
  if not public.can_view_letter_secrets(v_letter) then
    raise exception 'TEST_GAGAL: admin tidak melihat isi surat rahasia.';
  end if;

  if (
    select count(*) from public.incoming_letter_contents
    where letter_id = v_letter
  ) <> 1 then
    raise exception 'TEST_GAGAL: admin tidak melihat perihal surat rahasia.';
  end if;

  if (
    select count(*) from storage.objects
    where bucket_id = 'letters'
      and name = v_unit::text || '/' || v_letter::text || '/surat-rahasia.pdf'
  ) <> 1 then
    raise exception 'TEST_GAGAL: admin tidak melihat objek surat rahasia.';
  end if;
end $$;

reset role;

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'leader'),
    'role', 'authenticated'
  )::text,
  true
);
set local role authenticated;

do $$
declare
  v_letter uuid := (select id from test_ids where key = 'letter_secret');
begin
  if not public.can_view_letter_secrets(v_letter) then
    raise exception 'TEST_GAGAL: pimpinan penerima tidak melihat isi rahasia.';
  end if;
end $$;

reset role;

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'staff_a'),
    'role', 'authenticated'
  )::text,
  true
);
set local role authenticated;

do $$
declare
  v_letter uuid := (select id from test_ids where key = 'letter_secret');
begin
  if not public.can_view_letter_secrets(v_letter) then
    raise exception 'TEST_GAGAL: penerima disposisi tidak melihat isi rahasia.';
  end if;

  if (
    select count(*) from public.dispositions where letter_id = v_letter
  ) <> 1 then
    raise exception 'TEST_GAGAL: penerima tidak melihat disposisi surat rahasia.';
  end if;
end $$;

reset role;

-- Pihak luar sama sekali tidak melihat surat rahasia, termasuk objek storage.
select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'outsider'),
    'role', 'authenticated'
  )::text,
  true
);
set local role authenticated;

do $$
declare
  v_letter uuid := (select id from test_ids where key = 'letter_secret');
  v_unit uuid := (select id from test_ids where key = 'unit_a');
begin
  if public.can_view_letter(v_letter) then
    raise exception 'TEST_GAGAL: pihak luar melihat baris surat rahasia.';
  end if;

  if public.can_view_letter_secrets(v_letter) then
    raise exception 'TEST_GAGAL: pihak luar melihat isi surat rahasia.';
  end if;

  if exists (
    select 1 from public.incoming_letter_contents where letter_id = v_letter
  ) then
    raise exception 'TEST_GAGAL: pihak luar melihat perihal surat rahasia.';
  end if;

  if exists (
    select 1 from public.incoming_letter_files where letter_id = v_letter
  ) then
    raise exception 'TEST_GAGAL: pihak luar melihat berkas surat rahasia.';
  end if;

  if exists (
    select 1 from public.dispositions where letter_id = v_letter
  ) then
    raise exception 'TEST_GAGAL: pihak luar melihat disposisi surat rahasia.';
  end if;

  if exists (
    select 1 from storage.objects
    where bucket_id = 'letters'
      and name = v_unit::text || '/' || v_letter::text || '/surat-rahasia.pdf'
  ) then
    raise exception 'TEST_GAGAL: pihak luar melihat objek surat rahasia.';
  end if;
end $$;

reset role;

-- ---------------------------------------------------------------------------
-- Riwayat disposisi tidak dapat diubah, dihapus, atau ditulis langsung
-- ---------------------------------------------------------------------------

do $$
declare
  v_letter uuid := (select id from test_ids where key = 'letter_a');
  v_count bigint;
begin
  select count(*) into v_count
  from public.disposition_events
  where letter_id = v_letter;

  perform public.test_dispositions_expect_error(
    format(
      'update public.disposition_events set note = %L where letter_id = %L::uuid and type = %L',
      'Diubah diam-diam', v_letter, 'registered'
    ),
    'Riwayat disposisi tidak dapat diubah atau dihapus'
  );

  perform public.test_dispositions_expect_error(
    format(
      'delete from public.disposition_events where letter_id = %L::uuid and type = %L',
      v_letter, 'registered'
    ),
    'Riwayat disposisi tidak dapat diubah atau dihapus'
  );

  if (
    select count(*) from public.disposition_events where letter_id = v_letter
  ) <> v_count then
    raise exception 'TEST_GAGAL: jumlah riwayat berubah setelah percobaan ubah/hapus.';
  end if;
end $$;

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (select id from test_ids where key = 'admin'),
    'role', 'authenticated'
  )::text,
  true
);
set local role authenticated;

do $$
declare
  v_letter uuid := (select id from test_ids where key = 'letter_a');
begin
  perform public.test_dispositions_expect_error(
    format(
      'insert into public.disposition_events (letter_id, actor_id, type, note) values (%L::uuid, %L::uuid, %L, %L)',
      v_letter,
      (select id from test_ids where key = 'admin'),
      'read',
      'Riwayat palsu.'
    ),
    'row-level security'
  );
end $$;

reset role;

-- ---------------------------------------------------------------------------
-- Ringkasan
-- ---------------------------------------------------------------------------

do $$
begin
  raise notice 'Uji alur disposisi surat masuk selesai tanpa kegagalan.';
end $$;

select 'lulus' as hasil;

rollback;
