-- Akses audit untuk berkas Drive.
--
-- log_event memanggil can_view_audit_entity sebelum menulis baris file_access
-- dari sesi pengguna biasa. Tanpa cabang ini, unduhan/pratinjau Drive selalu
-- ditolak walaupun pengguna memiliki peran pada berkas.

create or replace function public.can_view_audit_entity(
  p_entity_type text,
  p_entity_id text
)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_id uuid;
  v_parent text;
begin
  if p_entity_id is null then
    return false;
  end if;

  if public.is_admin() then
    return true;
  end if;

  if p_entity_type in (
    'task_document',
    'project_member',
    'task_collaborator',
    'letter_registrar'
  ) then
    v_parent := split_part(p_entity_id, ':', 1);
    begin
      v_id := v_parent::uuid;
    exception
      when others then
        return false;
    end;

    if p_entity_type = 'task_document' then
      return public.can_view_task(v_id);
    elsif p_entity_type = 'project_member' then
      return public.can_view_project(v_id);
    elsif p_entity_type = 'task_collaborator' then
      return public.can_view_task(v_id);
    else
      return public.can_access_unit(v_id);
    end if;
  end if;

  if p_entity_type in ('incoming_letter_content', 'incoming_letter_file') then
    begin
      v_id := p_entity_id::uuid;
    exception
      when others then
        return false;
    end;
    return public.can_view_letter(v_id);
  end if;

  begin
    v_id := p_entity_id::uuid;
  exception
    when others then
      return false;
  end;

  case p_entity_type
    when 'task' then
      return public.can_view_task(v_id);
    when 'project' then
      return public.can_view_project(v_id);
    when 'document' then
      return public.can_view_document(v_id);
    when 'document_version' then
      return exists (
        select 1
        from public.document_versions dv
        join public.documents d on d.id = dv.document_id
        where dv.id = v_id
          and public.can_view_document(d.id)
      );
    when 'incoming_letter' then
      return public.can_view_letter(v_id);
    when 'approval_request' then
      return public.can_view_approval_request(v_id);
    when 'milestone' then
      return exists (
        select 1
        from public.milestones m
        where m.id = v_id
          and public.can_view_project(m.project_id)
      );
    when 'drive_file' then
      return public.drive_effective_role(auth.uid(), null, v_id) is not null;
    when 'drive_folder' then
      return public.drive_effective_role(auth.uid(), v_id, null) is not null;
    when 'profile' then
      return v_id = auth.uid();
    when 'unit', 'position' then
      return auth.uid() is not null;
    else
      return false;
  end case;
end;
$$;
