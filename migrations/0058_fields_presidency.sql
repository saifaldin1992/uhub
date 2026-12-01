-- uhub 0058 (owner's decisions 2026-12-01):
--   * «الحقول»: each institution defines the fields of its people in sections — common (everyone), students, teaching staff,
--     administrative staff, external lecturers. System fields (the platform depends on them) can be shown or hidden and their
--     hint changed, never deleted or retyped. The institution's own fields: add, edit, required/optional, hint, shown/hidden,
--     editable by the holder, sensitive, order; a field that holds values is switched off (kept), never deleted (D10).
--     Who manages: common — the admin; students — the admin and the registration office; staff sections — the admin and HR.
--   * The presidency: رئيس الجامعة and his two معاونين (scientific and administrative affairs) as leadership positions.
-- Additive only.

create table if not exists field_definitions (
  id uuid primary key default gen_random_uuid(),
  institution_code char(3) not null references institutions(code),
  section text not null check (section in ('common', 'student', 'teaching', 'staff', 'external')),
  key text not null,
  label text not null check (length(trim(label)) between 2 and 60),
  kind text not null default 'text' check (kind in ('text', 'number', 'date', 'choice', 'boolean', 'phone', 'email')),
  choices text[],
  required boolean not null default false,
  placeholder text check (placeholder is null or length(placeholder) <= 80),
  visible boolean not null default true,
  self_edit boolean not null default false,
  sensitive boolean not null default false,
  position int not null default 100,
  is_system boolean not null default false,
  active boolean not null default true,
  updated_at timestamptz not null default now(),
  updated_by uuid references persons(id),
  unique (institution_code, key)
);
create index if not exists field_definitions_inst on field_definitions (institution_code, section, position);

create table if not exists field_values (
  institution_code char(3) not null references institutions(code),
  person_id uuid not null references persons(id),
  field_id uuid not null references field_definitions(id),
  value text check (value is null or length(value) <= 500),
  updated_at timestamptz not null default now(),
  updated_by uuid references persons(id),
  primary key (person_id, field_id)
);
create index if not exists field_values_field on field_values (field_id);
alter table field_definitions enable row level security;
alter table field_values enable row level security;

/** Who may manage a section's fields. */
create or replace function fields_can_manage(p_inst char(3), p_section text) returns boolean language sql stable security definer
  set search_path = public as $$
  select has_role('university_admin', p_inst)
    or (p_section = 'student' and has_role('registrar', p_inst))
    or (p_section in ('teaching', 'staff', 'external') and has_role('hr', p_inst));
$$;

-- reading the definitions: any office of the institution (they drive forms and exports); writing goes through functions
drop policy if exists field_definitions_read on field_definitions;
create policy field_definitions_read on field_definitions for select to authenticated
  using (inst_reader(institution_code)
         or exists (select 1 from persons p where p.id = current_person_id() and p.institution_code = field_definitions.institution_code));
grant select on field_definitions to authenticated;

/** The system fields, created once per institution (labels are the platform's; the institution may hide them). */
create or replace function fields_ensure(p_inst char(3)) returns void language plpgsql security definer set search_path = public as $$
begin
  insert into field_definitions(institution_code, section, key, label, kind, position, is_system, required) values
    (p_inst, 'common', 'number', 'الرقم الجامعي', 'text', 1, true, true),
    (p_inst, 'common', 'personal_number', 'الرقم الشخصي', 'text', 2, true, true),
    (p_inst, 'common', 'full_name', 'الاسم الكامل', 'text', 3, true, true),
    (p_inst, 'common', 'full_name_en', 'الاسم بالإنجليزية', 'text', 4, true, false),
    (p_inst, 'common', 'category', 'الصفة', 'text', 5, true, true),
    (p_inst, 'common', 'position', 'المنصب القيادي', 'text', 6, true, false),
    (p_inst, 'common', 'unit', 'الكلية أو الوحدة', 'text', 7, true, true),
    (p_inst, 'common', 'department', 'القسم', 'text', 8, true, false),
    (p_inst, 'common', 'gender', 'الجنس', 'choice', 9, true, false),
    (p_inst, 'common', 'birth_date', 'تاريخ الميلاد', 'date', 10, true, false),
    (p_inst, 'common', 'mother_name', 'اسم الأم', 'text', 11, true, false),
    (p_inst, 'common', 'email', 'البريد الإلكتروني', 'email', 12, true, false),
    (p_inst, 'common', 'phone', 'الهاتف', 'phone', 13, true, false),
    (p_inst, 'common', 'record_status', 'حالة السجل', 'text', 14, true, true),
    (p_inst, 'common', 'issued', 'تاريخ الإصدار وسببه', 'text', 15, true, true),
    (p_inst, 'common', 'card', 'رقم البطاقة وحالتها', 'text', 16, true, false),
    (p_inst, 'student', 'stage', 'المرحلة', 'number', 1, true, true),
    (p_inst, 'student', 'section', 'الشعبة', 'text', 2, true, false),
    (p_inst, 'student', 'shift', 'نوع الدراسة', 'choice', 3, true, true),
    (p_inst, 'student', 'channel', 'قناة القبول', 'choice', 4, true, false),
    (p_inst, 'student', 'degree', 'الشهادة', 'choice', 5, true, true),
    (p_inst, 'student', 'enrollment_year', 'سنة القبول', 'number', 6, true, false),
    (p_inst, 'student', 'program', 'البرنامج الدراسي', 'text', 7, true, false),
    (p_inst, 'teaching', 'job_title', 'العنوان الوظيفي', 'text', 1, true, false),
    (p_inst, 'teaching', 'academic_rank', 'اللقب العلمي', 'choice', 2, true, false),
    (p_inst, 'teaching', 'contract_type', 'نوع التعاقد', 'choice', 3, true, false),
    (p_inst, 'teaching', 'start_date', 'تاريخ المباشرة', 'date', 4, true, false),
    (p_inst, 'staff', 'staff_job_title', 'العنوان الوظيفي', 'text', 1, true, false),
    (p_inst, 'staff', 'staff_contract_type', 'نوع التعاقد', 'choice', 2, true, false),
    (p_inst, 'staff', 'staff_start_date', 'تاريخ المباشرة', 'date', 3, true, false),
    (p_inst, 'external', 'ext_job_title', 'العنوان الوظيفي', 'text', 1, true, false),
    (p_inst, 'external', 'ext_contract_type', 'نوع التعاقد', 'choice', 2, true, false)
  on conflict (institution_code, key) do nothing;
end $$;

/** The fields of the institution (system fields created on first use). */
create or replace function fields_list(p_inst char(3)) returns setof field_definitions language plpgsql security definer
  set search_path = public as $$
begin
  if not (inst_reader(p_inst) or exists (select 1 from persons p where p.id = current_person_id() and p.institution_code = p_inst)) then
    raise exception 'not allowed'; end if;
  if not exists (select 1 from field_definitions where institution_code = p_inst) and
     (has_role('university_admin', p_inst) or has_role('registrar', p_inst) or has_role('hr', p_inst)) then
    perform fields_ensure(p_inst);
  end if;
  return query select * from field_definitions where institution_code = p_inst order by section, position, label;
end $$;

/** Adds (p_id null) or edits a field. System fields: only the label hint, visibility and order change; never kind or key. */
create or replace function field_save(p_inst char(3), p_id uuid, p_section text, p_label text, p_kind text, p_choices text[],
  p_required boolean, p_placeholder text, p_visible boolean, p_self_edit boolean, p_sensitive boolean) returns uuid
language plpgsql security definer set search_path = public as $$
declare f field_definitions; fid uuid;
begin
  if p_id is not null then
    select * into f from field_definitions where id = p_id and institution_code = p_inst;
    if f.id is null then raise exception 'field not found'; end if;
    if not fields_can_manage(p_inst, f.section) then raise exception 'not allowed'; end if;
    if f.is_system then
      update field_definitions set placeholder = nullif(trim(p_placeholder), ''), visible = coalesce(p_visible, visible),
        updated_at = now(), updated_by = current_person_id() where id = p_id;
    else
      if p_kind = 'choice' and coalesce(array_length(p_choices, 1), 0) < 2 then raise exception 'a choice list needs at least two choices'; end if;
      if p_kind is distinct from f.kind and exists (select 1 from field_values v where v.field_id = p_id) then
        raise exception 'the field holds values: its type cannot change'; end if;
      update field_definitions set label = trim(p_label), kind = p_kind, choices = case when p_kind = 'choice' then p_choices end,
        required = coalesce(p_required, false), placeholder = nullif(trim(p_placeholder), ''), visible = coalesce(p_visible, true),
        self_edit = coalesce(p_self_edit, false), sensitive = coalesce(p_sensitive, false), updated_at = now(),
        updated_by = current_person_id() where id = p_id;
    end if;
    fid := p_id;
  else
    if p_section not in ('common', 'student', 'teaching', 'staff', 'external') then raise exception 'unknown section'; end if;
    if not fields_can_manage(p_inst, p_section) then raise exception 'not allowed'; end if;
    if p_kind = 'choice' and coalesce(array_length(p_choices, 1), 0) < 2 then raise exception 'a choice list needs at least two choices'; end if;
    insert into field_definitions(institution_code, section, key, label, kind, choices, required, placeholder, visible, self_edit,
      sensitive, position, updated_by)
    values (p_inst, p_section, 'x_' || substr(md5(random()::text), 1, 10), trim(p_label), p_kind,
      case when p_kind = 'choice' then p_choices end, coalesce(p_required, false), nullif(trim(p_placeholder), ''),
      coalesce(p_visible, true), coalesce(p_self_edit, false), coalesce(p_sensitive, false),
      coalesce((select max(position) + 1 from field_definitions where institution_code = p_inst and section = p_section), 100),
      current_person_id())
    returning id into fid;
  end if;
  perform log_audit('fields.saved', fid::text, jsonb_build_object('label', p_label, 'section', p_section), p_inst);
  return fid;
end $$;

/** Moves a field one place up (-1) or down (+1) inside its section. */
create or replace function field_move(p_id uuid, p_dir int) returns void language plpgsql security definer set search_path = public as $$
declare f field_definitions; o field_definitions;
begin
  select * into f from field_definitions where id = p_id;
  if f.id is null or not fields_can_manage(f.institution_code, f.section) then raise exception 'not allowed'; end if;
  select * into o from field_definitions where institution_code = f.institution_code and section = f.section and id <> f.id
    and case when p_dir < 0 then position <= f.position else position >= f.position end
    order by case when p_dir < 0 then -position else position end limit 1;
  if o.id is null then return; end if;
  update field_definitions set position = o.position where id = f.id;
  update field_definitions set position = f.position where id = o.id;
  if o.position = f.position then update field_definitions set position = position + p_dir where id = f.id; end if;
end $$;

/** Removes an institution field: deleted when it holds no value; otherwise switched off and hidden, values kept (D10). */
create or replace function field_remove(p_id uuid) returns text language plpgsql security definer set search_path = public as $$
declare f field_definitions;
begin
  select * into f from field_definitions where id = p_id;
  if f.id is null or not fields_can_manage(f.institution_code, f.section) then raise exception 'not allowed'; end if;
  if f.is_system then raise exception 'a system field cannot be removed: hide it instead'; end if;
  perform log_audit('fields.removed', f.id::text, jsonb_build_object('label', f.label), f.institution_code);
  if exists (select 1 from field_values v where v.field_id = p_id) then
    update field_definitions set active = false, visible = false, updated_at = now(), updated_by = current_person_id() where id = p_id;
    return 'switched_off';
  end if;
  delete from field_definitions where id = p_id;
  return 'deleted';
end $$;

/** The sections that apply to a person: common, and the one of their record's category. */
create or replace function person_section(p_person uuid) returns text language sql stable security definer set search_path = public as $$
  select case r.category when 1 then 'student' when 2 then 'teaching' when 3 then 'staff' else 'external' end
  from person_records r where r.person_id = p_person order by (r.status in ('active', 'suspended')) desc, r.issued_at desc limit 1;
$$;

/** The institution's own fields of one person, with their values: for the offices that see the person, and for the holder
 *  (fields shown to the holder: not sensitive). Hidden fields are not returned. */
create or replace function person_fields(p_person uuid) returns table (field_id uuid, section text, label text, kind text, choices text[],
  required boolean, placeholder text, sensitive boolean, value text, can_edit boolean)
language plpgsql stable security definer set search_path = public as $$
declare inst char(3) := (select institution_code from persons where id = p_person); self boolean := p_person = current_person_id();
  office boolean := can_edit_person(p_person); viewer boolean := can_see_person(p_person);
begin
  if not (self or viewer) then raise exception 'not allowed'; end if;
  return query
    select f.id, f.section, f.label, f.kind, f.choices, f.required, f.placeholder, f.sensitive, v.value,
      office or (self and f.self_edit and not f.sensitive)
    from field_definitions f left join field_values v on v.field_id = f.id and v.person_id = p_person
    where f.institution_code = inst and f.active and f.visible and not f.is_system
      and f.section in ('common', person_section(p_person))
      and (not f.sensitive or office)
    order by (f.section = 'common') desc, f.position;
end $$;

/** Saves one value (checked against the field's type and list). */
create or replace function field_value_set(p_person uuid, p_field uuid, p_value text) returns void
language plpgsql security definer set search_path = public as $$
declare f field_definitions; inst char(3) := (select institution_code from persons where id = p_person); v text := nullif(trim(p_value), '');
begin
  select * into f from field_definitions where id = p_field and institution_code = inst and active and not is_system;
  if f.id is null or f.section not in ('common', person_section(p_person)) then raise exception 'field not found'; end if;
  if not (can_edit_person(p_person) or (p_person = current_person_id() and f.self_edit and not f.sensitive)) then
    raise exception 'not allowed'; end if;
  if v is not null then
    if f.kind = 'number' and v !~ '^-?[0-9]+(\.[0-9]+)?$' then raise exception 'the field expects a number'; end if;
    if f.kind = 'date' and v !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'the field expects a date'; end if;
    if f.kind = 'email' and v !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'the field expects an e-mail address'; end if;
    if f.kind = 'phone' and v !~ '^\+?[0-9 ]{7,16}$' then raise exception 'the field expects a phone number'; end if;
    if f.kind = 'boolean' and v not in ('yes', 'no') then raise exception 'the field expects yes or no'; end if;
    if f.kind = 'choice' and not v = any (f.choices) then raise exception 'choose one of the listed values'; end if;
  end if;
  insert into field_values(institution_code, person_id, field_id, value, updated_by) values (inst, p_person, p_field, v, current_person_id())
  on conflict (person_id, field_id) do update set value = excluded.value, updated_at = now(), updated_by = current_person_id();
  perform log_audit('fields.value', p_person::text, jsonb_build_object('field', f.label), inst);
end $$;

/** For each required institution field: how many people of its section have no value yet (the «ناقص» list). */
create or replace function fields_missing(p_inst char(3)) returns table (field_id uuid, missing bigint)
language sql stable security definer set search_path = public as $$
  select f.id, count(p.id) from field_definitions f
  join persons p on p.institution_code = f.institution_code and p.is_active
    and (f.section = 'common' or f.section = person_section(p.id))
  left join field_values v on v.field_id = f.id and v.person_id = p.id and v.value is not null
  where f.institution_code = p_inst and f.required and f.active and not f.is_system and v.person_id is null
    and fields_can_manage(p_inst, f.section)
    and exists (select 1 from person_records r where r.person_id = p.id and r.status in ('active', 'suspended'))
  group by f.id;
$$;

-- ---------- the presidency ----------
insert into roles(name, description) values
  ('president', 'رئيس الجامعة'), ('vice_president_academic', 'معاون رئيس الجامعة للشؤون العلمية'),
  ('vice_president_admin', 'معاون رئيس الجامعة للشؤون الإدارية')
on conflict (name) do nothing;

/** The admin appoints (or clears, p_person null) the president or one of the two vice presidents: one holder each, chosen
 *  among the institution's teaching or administrative staff. A position only: it grants no extra permission. */
create or replace function admin_set_presidency(p_inst char(3), p_role text, p_person uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not has_role('university_admin', p_inst) then raise exception 'not allowed'; end if;
  if p_role not in ('president', 'vice_president_academic', 'vice_president_admin') then raise exception 'unknown leadership role'; end if;
  if p_person is not null and not exists (select 1 from person_records r where r.person_id = p_person and r.institution_code = p_inst
       and r.category in (2, 3) and r.status in ('active', 'suspended')) then
    raise exception 'choose a member of the teaching or administrative staff'; end if;
  update role_assignments set revoked_at = now() where role = p_role and scope_type = 'university' and scope_code = p_inst
    and revoked_at is null and person_id is distinct from p_person;
  if p_person is not null then
    insert into role_assignments(person_id, role, scope_type, scope_code, granted_by) values (p_person, p_role, 'university', p_inst, current_person_id())
    on conflict (person_id, role, scope_type, scope_code) do update set revoked_at = null, granted_at = now(), granted_by = current_person_id();
  end if;
  perform log_audit('staff.leader_set', p_inst, jsonb_build_object('role', p_role, 'person', p_person), p_inst);
end $$;

/** The current president and vice presidents (for the admin's screen and the exports). */
create or replace function institution_presidency(p_inst char(3)) returns table (role text, person_id uuid, full_name text)
language sql stable security definer set search_path = public as $$
  select ra.role, p.id, p.full_name from role_assignments ra join persons p on p.id = ra.person_id
  where inst_reader(p_inst) and ra.scope_type = 'university' and ra.scope_code = p_inst and ra.revoked_at is null
    and ra.role in ('president', 'vice_president_academic', 'vice_president_admin');
$$;

revoke execute on function fields_can_manage(char, text), fields_ensure(char), fields_list(char), field_save(char, uuid, text, text, text, text[],
  boolean, text, boolean, boolean, boolean), field_move(uuid, int), field_remove(uuid), person_section(uuid), person_fields(uuid),
  field_value_set(uuid, uuid, text), fields_missing(char), admin_set_presidency(char, text, uuid), institution_presidency(char) from public, anon;
grant execute on function fields_list(char), field_save(char, uuid, text, text, text, text[], boolean, text, boolean, boolean, boolean),
  field_move(uuid, int), field_remove(uuid), person_fields(uuid), field_value_set(uuid, uuid, text), fields_missing(char),
  admin_set_presidency(char, text, uuid), institution_presidency(char), fields_can_manage(char, text) to authenticated;
revoke execute on function fields_ensure(char), person_section(uuid) from authenticated;
grant execute on all functions in schema public to service_role;
insert into tenant_tables(table_name, scope) values ('field_definitions', 'institution'), ('field_values', 'institution')
on conflict (table_name) do nothing;
