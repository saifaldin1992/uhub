-- uhub 0019: institution numbers and links, the new person numbers, units, study shift and degree; schools removed.
--   Institution number (7): T GG NNNN  — T type (1 public university, 2 technical university, 3 private university,
--                                        4 independent college, 5 independent institute; 6-9 reserved), GG governorate,
--                                        NNNN sequence inside (type, governorate).
--   Person number (16):     institution number (7) | YY year | UU unit (00 = presidency) | SSSS sequence | C Luhn.
--                           Sequence 0001-8999 students, 9000-9999 staff and teachers.
--   The person sees and signs in with the last 9 digits on the institution's own link.
-- Additive: the internal 3-character institution code stays the key of every table; old numbers stay valid.

-- ---------- institution types: schools are out of scope (they need a platform of their own) ----------
alter table institutions drop constraint if exists institutions_type_check;
alter table institutions add constraint institutions_type_check
  check (type in ('university','technical_university','college','institute'));
alter table institution_requests drop constraint if exists institution_requests_type_check;
alter table institution_requests add constraint institution_requests_type_check
  check (type in ('university','technical_university','college','institute'));

create or replace function create_institution(p_code char, p_name text, p_gov char, p_type text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not is_platform_owner() then raise exception 'only the platform owner can create institutions'; end if;
  if p_code !~ '^[0-9]{3}$' then raise exception 'institution code must be 3 digits'; end if;
  if p_gov !~ '^(0[1-9]|1[0-9])$' then raise exception 'governorate code must be 01 to 19'; end if;
  if p_type not in ('university','technical_university','college','institute') then raise exception 'unknown institution type'; end if;
  if coalesce(length(trim(p_name)), 0) < 3 then raise exception 'institution name is required'; end if;
  if exists (select 1 from institutions where code = p_code) then raise exception 'institution code already exists'; end if;
  insert into institutions(code, name, gov, type) values (p_code, trim(p_name), p_gov, p_type);
  -- the next number by the rules; the owner may change it until the first account is issued under it
  update institutions set number = next_institution_number(institution_type_digit(p_type, 'public'), p_gov), activated_at = now()
    where code = p_code;
  perform log_audit('institution.created', p_code, jsonb_build_object('name', trim(p_name), 'gov', p_gov, 'type', p_type), p_code);
end $$;

-- ---------- institution number and link ----------
alter table institutions add column if not exists number char(7) unique check (number is null or number ~ '^[1-9][0-9]{6}$');
alter table institutions add column if not exists slug text unique
  check (slug is null or slug ~ '^[a-z][a-z0-9-]{2,29}$');
alter table institutions add column if not exists activated_at timestamptz;

create or replace function institution_type_digit(p_type text, p_ownership text) returns int
language sql immutable as $$
  select case
    when p_type = 'university' and p_ownership = 'private' then 3
    when p_type = 'university' then 1
    when p_type = 'technical_university' then 2
    when p_type = 'college' then 4
    else 5 end;
$$;

/** The next free number for a type digit and governorate. */
create or replace function next_institution_number(p_digit int, p_gov char) returns char(7)
language sql stable security definer set search_path = public as $$
  select (p_digit::text || p_gov || lpad((coalesce(max(substr(number, 4, 4)::int), 0) + 1)::text, 4, '0'))::char(7)
  from institutions where number like p_digit::text || p_gov || '%';
$$;

create or replace function owner_suggest_institution_number(p_inst char(3)) returns char(7)
language plpgsql stable security definer set search_path = public as $$
declare i institutions;
begin
  if not is_platform_owner() then raise exception 'not allowed'; end if;
  select * into i from institutions where code = p_inst;
  if i.code is null then raise exception 'institution not found'; end if;
  return next_institution_number(institution_type_digit(i.type, i.ownership), i.gov);
end $$;

-- words that can never be an institution link (they are paths of the app itself)
create or replace function reserved_slug(p text) returns boolean language sql immutable as $$
  select p = any (array['api','app','admin','owner','login','verify','config','brand','css','js','vendor','www','mail',
    'help','support','status','static','assets','sw','manifest','uhub','platform','join','request']);
$$;

create or replace function owner_activate_institution(p_inst char(3), p_number char(7), p_slug text) returns void
language plpgsql security definer set search_path = public as $$
declare i institutions; s text := lower(trim(p_slug));
begin
  if not is_platform_owner() then raise exception 'only the platform owner can activate institution numbers'; end if;
  select * into i from institutions where code = p_inst for update;
  if i.code is null then raise exception 'institution not found'; end if;
  if i.number is not null and i.number <> p_number and exists (select 1 from persons where uid like i.number || '%') then
    raise exception 'the institution number is already fixed and cannot change'; end if;
  if p_number !~ '^[1-5](0[1-9]|1[0-9])[0-9]{4}$' or substr(p_number, 4, 4) = '0000' then
    raise exception 'number must be: type (1-5), governorate (01-19), sequence (0001-9999)'; end if;
  if substr(p_number, 2, 2) <> i.gov then raise exception 'the governorate digits must match the institution governorate'; end if;
  if substr(p_number, 1, 1)::int <> institution_type_digit(i.type, i.ownership) then
    raise exception 'the type digit does not match the institution type'; end if;
  if s !~ '^[a-z][a-z0-9-]{2,29}$' or reserved_slug(s) then
    raise exception 'link name: 3-30 English letters, digits or dashes, starting with a letter'; end if;
  if exists (select 1 from institutions where number = p_number and code <> p_inst) then raise exception 'this number is taken'; end if;
  if exists (select 1 from institutions where slug = s and code <> p_inst) then raise exception 'this link name is taken'; end if;
  update institutions set number = p_number, slug = s, activated_at = coalesce(activated_at, now()) where code = p_inst;
  perform log_audit('institution.activated', p_inst, jsonb_build_object('number', p_number, 'slug', s), p_inst);
end $$;

-- public, read-only: what the sign-in page of an institution link shows (no private data)
create or replace function institution_by_link(p_link text) returns table (code char(3), number char(7), slug text,
  name text, type text, gov char(2), status text)
language sql stable security definer set search_path = public as $$
  select i.code, i.number, i.slug, i.name, i.type, i.gov, i.status from institutions i
  where i.number is not null and (i.slug = lower(trim(p_link)) or i.number = trim(p_link)) limit 1;
$$;

-- existing institutions get their numbers (the staging data; production has none yet)
do $$
declare r record;
begin
  for r in select code, type, ownership, gov from institutions where number is null order by code loop
    update institutions set number = next_institution_number(institution_type_digit(r.type, r.ownership), r.gov),
      activated_at = now() where code = r.code;
  end loop;
end $$;

-- ---------- the new person numbers ----------
create or replace function next_uid_v2(p_kind text, p_year int, p_inst char(3), p_unit char(2)) returns char(16)
language plpgsql security definer set search_path = public as $$
declare seq int; num char(7); serial int; payload text;
begin
  select number into num from institutions where code = p_inst;
  if num is null then raise exception 'activate the institution number first'; end if;
  if p_unit !~ '^[0-9]{2}$' then raise exception 'unit code must be 2 digits'; end if;
  insert into id_counters(year, institution_code, faculty_code, kind, last_seq) values (p_year, p_inst, p_unit, p_kind, 1)
  on conflict (year, institution_code, faculty_code, kind) do update set last_seq = id_counters.last_seq + 1
  returning last_seq into seq;
  serial := case when p_kind = 'student' then seq else 8999 + seq end;
  if (p_kind = 'student' and serial > 8999) or serial > 9999 then raise exception 'no numbers left for this unit and year'; end if;
  payload := num || lpad((p_year % 100)::text, 2, '0') || p_unit || lpad(serial::text, 4, '0');
  return (payload || luhn_check(payload)::text)::char(16);
end $$;

-- ---------- units (college, institute, center), study shift and degree ----------
alter table faculties add column if not exists kind text not null default 'college' check (kind in ('college','institute','center'));
alter table students add column if not exists shift text not null default 'morning' check (shift in ('morning','evening'));
alter table students add column if not exists degree text not null default 'bachelor'
  check (degree in ('technical_diploma','bachelor','higher_diploma','master','phd'));

-- ---------- execution rights ----------
revoke execute on function next_uid_v2(text, int, char, char), next_institution_number(int, char),
  institution_type_digit(text, text), reserved_slug(text) from public, anon, authenticated;
revoke execute on function owner_suggest_institution_number(char), owner_activate_institution(char, char, text) from public, anon;
grant execute on function owner_suggest_institution_number(char), owner_activate_institution(char, char, text) to authenticated;
revoke execute on function institution_by_link(text) from public;
grant execute on function institution_by_link(text) to anon, authenticated;
grant execute on all functions in schema public to service_role;
