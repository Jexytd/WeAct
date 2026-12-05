-- ---------------------------------------------------------------------------
-- Hak disposisi berbasis posisi pada pohon.
--
-- Disposisi akar hanya boleh dibuat oleh penerima surat pertama. Disposisi
-- turunan hanya boleh dibuat dari baris penerima milik pengguna sendiri yang
-- belum selesai pada disposisi induk. Peran registrar dan admin tidak lagi
-- menjadi jalan pintas untuk membuat disposisi.
--
-- Parameter p_parent (id disposisi) diganti p_parent_recipient (id baris
-- disposition_recipients) agar server memvalidasi posisi yang dipilih, bukan
-- sekadar id induk yang dikirim klien.
-- ---------------------------------------------------------------------------

drop function if exists public.create_disposition(
  uuid, uuid, text, date, uuid[], uuid[]
);

create function public.create_disposition(
  p_letter uuid,
  p_parent_recipient uuid,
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
  v_parent_id uuid;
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

  if p_parent_recipient is null then
    -- Posisi akar: hanya penerima surat pertama.
    if v_letter.first_addressee_id <> auth.uid() then
      raise exception 'Hanya penerima surat yang dapat mendisposisikan surat ini.';
    end if;
  else
    -- Posisi turunan: baris penerima harus milik pengguna sendiri.
    select * into v_parent_recipient
    from public.disposition_recipients r
    where r.id = p_parent_recipient
      and r.recipient_id = auth.uid();

    if not found then
      raise exception 'Hanya penerima disposisi induk yang dapat meneruskan.';
    end if;

    select * into v_parent
    from public.dispositions d
    where d.id = v_parent_recipient.disposition_id
      and d.letter_id = v_letter.id;

    if not found then
      raise exception 'Disposisi induk tidak ditemukan pada surat ini.';
    end if;

    v_parent_id := v_parent.id;

    if v_parent.status <> 'active' then
      raise exception 'Disposisi induk sudah selesai.';
    end if;

    if v_parent_recipient.status = 'done' then
      raise exception 'Anda sudah menyelesaikan disposisi induk ini.';
    end if;

    if v_parent_recipient.status = 'forwarded' then
      raise exception 'Anda sudah meneruskan disposisi induk ini.';
    end if;

    if p_due_date > v_parent.due_date then
      raise exception 'Batas waktu disposisi turunan tidak boleh melebihi induk.';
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
    v_parent_id,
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

  if p_parent_recipient is not null then
    update public.disposition_recipients
    set status = 'forwarded'
    where id = v_parent_recipient.id;

    insert into public.disposition_events (
      letter_id, disposition_id, actor_id, type, note
    )
    values (
      v_letter.id,
      v_parent_id,
      auth.uid(),
      'forwarded',
      'Diteruskan melalui disposisi baru.'
    );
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

revoke all on function public.create_disposition(
  uuid, uuid, text, date, uuid[], uuid[]
) from public, anon;

grant execute on function public.create_disposition(
  uuid, uuid, text, date, uuid[], uuid[]
) to authenticated;
