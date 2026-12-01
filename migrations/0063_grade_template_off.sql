-- uhub 0063: the institution may switch its grade template off (an empty list): every component is switched off, its scores
-- kept, and the teachers enter the course grade directly again. Otherwise as 0062. Additive only.

create or replace function grade_template_save(p_inst char(3), p_items jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare it jsonb; n int := 0; cid uuid; keep uuid[] := '{}';
begin
  if not (has_role('university_admin', p_inst) or has_role('registrar', p_inst)) then raise exception 'not allowed'; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) > 8 then
    raise exception 'the template needs one to eight components'; end if;
  if jsonb_array_length(p_items) = 0 then   -- the template switched off: teachers enter the course grade directly again
    update grade_components set active = false, updated_at = now(), updated_by = current_person_id()
     where institution_code = p_inst and active;
    perform log_audit('grades.template_saved', p_inst, jsonb_build_object('components', 0), p_inst);
    return;
  end if;
  if (select sum((x->>'max')::numeric) from jsonb_array_elements(p_items) x) <> 100 then
    raise exception 'the components must total 100'; end if;
  for it in select * from jsonb_array_elements(p_items) loop
    n := n + 1;
    cid := nullif(it->>'id', '')::uuid;
    if cid is not null and exists (select 1 from grade_components where id = cid and institution_code = p_inst) then
      if exists (select 1 from grade_parts where component_id = cid and score > (it->>'max')::numeric) then
        raise exception 'a score already entered is above the new maximum'; end if;
      update grade_components set label = trim(it->>'label'), max_score = (it->>'max')::numeric, position = n, active = true,
        updated_at = now(), updated_by = current_person_id() where id = cid;
    else
      insert into grade_components(institution_code, label, max_score, position, updated_by)
      values (p_inst, trim(it->>'label'), (it->>'max')::numeric, n, current_person_id()) returning id into cid;
    end if;
    keep := keep || cid;
  end loop;
  update grade_components set active = false, updated_at = now(), updated_by = current_person_id()
   where institution_code = p_inst and active and not (id = any (keep));
  perform log_audit('grades.template_saved', p_inst, jsonb_build_object('components', jsonb_array_length(p_items)), p_inst);
end $$;
