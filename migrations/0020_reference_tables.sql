-- uhub 0020: reference tables of the numbering standard (docs/sis/07-numbering-standard.md) and the Damm check digit.
-- Owned by the platform owner; read by everyone. Additive only.

-- ---------- governorates: 18 active (owner decision 2026-11-30); 19 reserved for Halabja, inactive ----------
create table if not exists governorates (
  code     char(2) primary key check (code ~ '^[0-9]{2}$'),
  name_ar  text not null,
  name_en  text not null,
  source   text not null,
  active   boolean not null default true
);
insert into governorates(code, name_ar, name_en, source, active) values
  ('01','بغداد','Baghdad','owner decision 2026-11-30',true),
  ('02','البصرة','Basra','owner decision 2026-11-30',true),
  ('03','نينوى','Nineveh','owner decision 2026-11-30',true),
  ('04','الأنبار','Anbar','owner decision 2026-11-30',true),
  ('05','بابل','Babylon','owner decision 2026-11-30',true),
  ('06','كربلاء','Karbala','owner decision 2026-11-30',true),
  ('07','واسط','Wasit','owner decision 2026-11-30',true),
  ('08','صلاح الدين','Salah al-Din','owner decision 2026-11-30',true),
  ('09','ديالى','Diyala','owner decision 2026-11-30',true),
  ('10','كركوك','Kirkuk','owner decision 2026-11-30',true),
  ('11','ميسان','Maysan','owner decision 2026-11-30',true),
  ('12','ذي قار','Dhi Qar','owner decision 2026-11-30',true),
  ('13','المثنى','Muthanna','owner decision 2026-11-30',true),
  ('14','القادسية','Al-Qadisiyah','owner decision 2026-11-30',true),
  ('15','النجف','Najaf','owner decision 2026-11-30',true),
  ('16','أربيل','Erbil','owner decision 2026-11-30',true),
  ('17','السليمانية','Sulaymaniyah','owner decision 2026-11-30',true),
  ('18','دهوك','Duhok','owner decision 2026-11-30',true),
  ('19','حلبجة','Halabja','reserved, inactive until the owner activates it',false)
on conflict (code) do nothing;

-- ---------- institution types ----------
create table if not exists institution_types (
  code     smallint primary key check (code between 1 and 9),
  name_ar  text not null,
  name_en  text not null,
  allowed  boolean not null default true
);
insert into institution_types(code, name_ar, name_en, allowed) values
  (1,'جامعة حكومية','Public university',true), (2,'جامعة تقنية','Technical university',true),
  (3,'جامعة أهلية','Private university',true), (4,'كلية مستقلة','Independent college',true),
  (5,'معهد مستقل','Independent institute',true)
on conflict (code) do nothing;

-- ---------- record categories ----------
create table if not exists record_categories (
  code     smallint primary key check (code between 1 and 9),
  name_ar  text not null,
  name_en  text not null,
  allowed  boolean not null default true
);
insert into record_categories(code, name_ar, name_en, allowed) values
  (1,'طالب','Student',true), (2,'هيئة تدريسية','Teaching staff',true),
  (3,'موظف إداري','Administrative staff',true), (4,'محاضر خارجي / متعاقد','External lecturer / contractor',true)
on conflict (code) do nothing;

-- ---------- access: everyone reads, only the platform owner writes ----------
do $$
declare t text;
begin
  foreach t in array array['governorates','institution_types','record_categories'] loop
    execute format('alter table %I enable row level security', t);
    execute format('revoke all on %I from anon, authenticated', t);
    execute format('grant select on %I to anon, authenticated', t);
    execute format('grant insert, update on %I to authenticated', t);
    execute format('grant all on %I to service_role', t);
    execute format('drop policy if exists %I on %I', t || '_read', t);
    execute format('create policy %I on %I for select using (true)', t || '_read', t);
    execute format('drop policy if exists %I on %I', t || '_ins', t);
    execute format('create policy %I on %I for insert with check (is_platform_owner())', t || '_ins', t);
    execute format('drop policy if exists %I on %I', t || '_upd', t);
    execute format('create policy %I on %I for update using (is_platform_owner()) with check (is_platform_owner())', t || '_upd', t);
  end loop;
end $$;

-- institutions point at the governorate table (every existing code is 01-19)
alter table institutions drop constraint if exists institutions_gov_fk;
alter table institutions add constraint institutions_gov_fk foreign key (gov) references governorates(code);

-- ---------- Damm check digit (H. M. Damm, 2004) ----------
create or replace function damm_check(p text) returns int
language plpgsql immutable strict set search_path = public as $$
declare
  t constant int[] := array[
    0,3,1,7,5,9,8,6,4,2, 7,0,9,2,1,5,4,8,6,3, 4,2,0,6,8,7,1,3,5,9, 1,7,5,0,9,8,3,4,2,6, 6,1,2,3,0,4,5,9,7,8,
    3,6,7,4,2,0,9,5,8,1, 5,8,6,9,7,2,0,1,3,4, 8,9,4,5,3,6,2,0,1,7, 9,4,3,8,6,1,7,2,0,5, 2,5,8,1,4,3,6,7,9,0];
  i int := 0; k int;
begin
  if p !~ '^[0-9]*$' then raise exception 'digits only'; end if;
  for k in 1..length(p) loop
    i := t[i * 10 + substr(p, k, 1)::int + 1];
  end loop;
  return i;
end $$;

/** True when the last digit is the Damm check digit of the others (the whole number reduces to 0). */
create or replace function damm_valid(p text) returns boolean
language sql immutable strict set search_path = public as $$
  select p ~ '^[0-9]{2,}$' and damm_check(p) = 0;
$$;

do $$ begin   -- mandatory test vector (docs/sis/07): 572 -> 4
  if damm_check('572') <> 4 or not damm_valid('5724') or damm_valid('5742') or damm_valid('5274') then
    raise exception 'Damm self-test failed';
  end if;
end $$;

grant execute on function damm_check(text), damm_valid(text) to anon, authenticated, service_role;
