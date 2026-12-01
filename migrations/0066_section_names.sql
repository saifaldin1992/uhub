-- uhub 0066 (owner's decision 2026-12-01): the institution chooses how its sections («الشعب») are named — numbers (1، 2، 3)
-- or letters (أ، ب، ج) — and adds its own sections. Once it has a list, a section written for a student (his class section)
-- or for an enrolment (his section in a course) must be one of them; until then the section stays free text as before.
-- Existing values are left as they are (only new writes are checked). The admin and the registration office edit the list.
-- Additive only.

create table if not exists section_settings (
  institution_code char(3) primary key references institutions(code),
  style text not null default 'letters' check (style in ('numbers', 'letters')),
  names text[] not null default '{}',
  updated_at timestamptz not null default now(),
  updated_by uuid references persons(id)
);
alter table section_settings enable row level security;
drop policy if exists section_settings_read on section_settings;
create policy section_settings_read on section_settings for select to authenticated
  using (inst_reader(institution_code)
         or exists (select 1 from persons p where p.id = current_person_id() and p.institution_code = section_settings.institution_code));
revoke all on section_settings from anon;
revoke truncate, references, trigger on section_settings from authenticated;   -- as 0064 for every table
grant select on section_settings to authenticated;

/** Saves the style and the list (1 to 60 names, each 1 to 10 characters, no repeats). */
create or replace function section_settings_save(p_inst char(3), p_style text, p_names text[]) returns void
language plpgsql security definer set search_path = public as $$
declare clean text[] := (select coalesce(array_agg(trim(n) order by o), '{}') from unnest(p_names) with ordinality u(n, o)
                         where trim(coalesce(n, '')) <> '');
begin
  if not (has_role('university_admin', p_inst) or has_role('registrar', p_inst)) then raise exception 'not allowed'; end if;
  if p_style not in ('numbers', 'letters') then raise exception 'unknown section style'; end if;
  if coalesce(array_length(clean, 1), 0) > 60 then raise exception 'at most 60 sections'; end if;
  if exists (select 1 from unnest(clean) n where length(n) > 10) then raise exception 'a section name is at most 10 characters'; end if;
  if (select count(distinct n) from unnest(clean) n) <> coalesce(array_length(clean, 1), 0) then
    raise exception 'a section name is repeated'; end if;
  insert into section_settings(institution_code, style, names, updated_by) values (p_inst, p_style, clean, current_person_id())
  on conflict (institution_code) do update set style = excluded.style, names = excluded.names, updated_at = now(),
    updated_by = current_person_id();
  perform log_audit('sections.saved', p_inst, jsonb_build_object('style', p_style, 'sections', coalesce(array_length(clean, 1), 0)), p_inst);
end $$;

/** A section written must be one of the institution's list, when it has one (new and changed values only). */
create or replace function check_section_name() returns trigger language plpgsql security definer set search_path = public as $$
declare inst char(3); allowed text[];
begin
  if new.section is null or (tg_op = 'UPDATE' and new.section is not distinct from old.section) then return new; end if;
  inst := case tg_table_name when 'students' then new.institution_code
          else (select c.institution_code from courses c where c.id = new.course_id) end;
  select names into allowed from section_settings where institution_code = inst;
  if coalesce(array_length(allowed, 1), 0) > 0 and not (new.section = any (allowed)) then
    raise exception 'the section is not in the institution''s list of sections';
  end if;
  return new;
end $$;
drop trigger if exists enrollments_section_name on enrollments;
create trigger enrollments_section_name before insert or update of section on enrollments for each row execute function check_section_name();
drop trigger if exists students_section_name on students;
create trigger students_section_name before insert or update of section on students for each row execute function check_section_name();

revoke execute on function check_section_name() from public, anon, authenticated;
revoke execute on function section_settings_save(char, text, text[]) from public, anon;
grant execute on function section_settings_save(char, text, text[]) to authenticated;
insert into tenant_tables(table_name, scope) values ('section_settings', 'institution') on conflict (table_name) do nothing;
