-- uhub 0055: separation readiness, phase 1 (decision 10, docs/separation.md). Nothing is moved; nothing changes for users.
--   * institution_environments: where each institution runs — today every institution is 'shared'. Central, owner-read.
--   * tenant_tables: the classification of every table (the same as migrations/tenancy.json, checked on every deploy).
--   * institution_export(p_inst) / institution_export_check(p_inst): the data of ONE institution and its integrity checks,
--     for the operators only (service role): never callable from the app, because the export holds personal data.

create table if not exists institution_environments (
  institution_code char(3) primary key references institutions(code),
  environment text not null default 'shared' check (environment in ('shared', 'dedicated')),
  label text not null default 'البيئة المشتركة',
  status text not null default 'active' check (status in ('active', 'migrating', 'rolled_back')),
  since timestamptz not null default now(),
  notes text
);
alter table institution_environments enable row level security;
drop policy if exists institution_environments_owner on institution_environments;
create policy institution_environments_owner on institution_environments for select to authenticated using (is_platform_owner());
grant select on institution_environments to authenticated;
insert into institution_environments(institution_code) select code from institutions on conflict do nothing;

create or replace function institution_environment_default() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into institution_environments(institution_code) values (new.code) on conflict do nothing;
  return new;
end $$;
drop trigger if exists institutions_environment on institutions;
create trigger institutions_environment after insert on institutions for each row execute function institution_environment_default();

create table if not exists tenant_tables (
  table_name text primary key,
  scope text not null check (scope in ('institution', 'via', 'central', 'mixed')),
  via_column text,
  parent_table text
);
alter table tenant_tables enable row level security;
insert into tenant_tables(table_name, scope, via_column, parent_table) values
  ('academic_enrollments', 'institution', null, null),
  ('academic_terms', 'institution', null, null),
  ('access_event_counts', 'institution', null, null),
  ('access_events', 'institution', null, null),
  ('access_grants', 'institution', null, null),
  ('access_points', 'institution', null, null),
  ('access_rules', 'institution', null, null),
  ('access_sync', 'institution', null, null),
  ('access_zones', 'institution', null, null),
  ('admissions', 'institution', null, null),
  ('announcements', 'institution', null, null),
  ('assignments', 'via', 'course_id', 'courses'),
  ('attendance', 'via', 'course_id', 'courses'),
  ('attendance_corrections', 'institution', null, null),
  ('audit_events', 'mixed', null, null),
  ('audit_log', 'mixed', null, null),
  ('calendar_events', 'institution', null, null),
  ('card_credentials', 'institution', null, null),
  ('card_events', 'institution', null, null),
  ('card_keys', 'institution', null, null),
  ('card_settings', 'institution', null, null),
  ('cards', 'institution', null, null),
  ('class_meetings', 'via', 'course_id', 'courses'),
  ('client_errors', 'central', null, null),
  ('courses', 'institution', null, null),
  ('decisions', 'institution', null, null),
  ('departments', 'institution', null, null),
  ('devices', 'institution', null, null),
  ('employment_assignments', 'institution', null, null),
  ('enrollments', 'via', 'course_id', 'courses'),
  ('exams', 'via', 'course_id', 'courses'),
  ('faculties', 'institution', null, null),
  ('governorates', 'central', null, null),
  ('grades', 'via', 'record_id', 'person_records'),
  ('id_counters', 'institution', null, null),
  ('institution_requests', 'central', null, null),
  ('institution_types', 'central', null, null),
  ('institutions', 'central', null, null),
  ('numbering_settings', 'central', null, null),
  ('org_units', 'institution', null, null),
  ('payments', 'central', null, null),
  ('person_capability_denials', 'via', 'person_id', 'persons'),
  ('person_photos', 'via', 'person_id', 'persons'),
  ('person_records', 'institution', null, null),
  ('person_restriction_log', 'institution', null, null),
  ('persons', 'institution', null, null),
  ('plans', 'central', null, null),
  ('platform_notices', 'central', null, null),
  ('platform_settings', 'central', null, null),
  ('programs', 'institution', null, null),
  ('record_categories', 'central', null, null),
  ('record_counters', 'institution', null, null),
  ('record_reasons', 'central', null, null),
  ('record_status_events', 'institution', null, null),
  ('restriction_appeals', 'via', 'person_id', 'persons'),
  ('role_assignments', 'via', 'scope_code', 'institutions'),
  ('roles', 'central', null, null),
  ('safety_access_log', 'via', 'request_id', 'safety_access_requests'),
  ('safety_access_requests', 'institution', null, null),
  ('safety_reports', 'institution', null, null),
  ('student_advisors', 'via', 'student_id', 'students'),
  ('student_fees', 'institution', null, null),
  ('student_records', 'institution', null, null),
  ('student_requests', 'institution', null, null),
  ('students', 'institution', null, null),
  ('subscriptions', 'central', null, null),
  ('teachers', 'institution', null, null)
on conflict (table_name) do update set scope = excluded.scope, via_column = excluded.via_column, parent_table = excluded.parent_table;
insert into tenant_tables(table_name, scope) values ('institution_environments', 'central'), ('tenant_tables', 'central')
on conflict do nothing;

/** The rows of one table that belong to the institution (a SQL condition on alias t). */
create or replace function tenant_condition(p_table text, p_inst char(3)) returns text language plpgsql stable set search_path = public as $$
declare tt tenant_tables;
begin
  select * into tt from tenant_tables where table_name = p_table;
  if tt.scope in ('institution', 'mixed') then return format('t.institution_code = %L', p_inst); end if;
  if tt.scope = 'via' and tt.parent_table = 'institutions' then return format('t.%I = %L', tt.via_column, p_inst); end if;
  if tt.scope = 'via' then   -- through the parent's primary key (e.g. students.person_id)
    return format('t.%I in (select %I from %I where institution_code = %L)', tt.via_column,
      (select a.attname from pg_index i join pg_attribute a on a.attrelid = i.indrelid and a.attnum = i.indkey[0]
       where i.indrelid = tt.parent_table::regclass and i.indisprimary), tt.parent_table, p_inst);
  end if;
  return 'false';
end $$;

/** All the data of one institution as { table: [rows] } (operators only). */
create or replace function institution_export(p_inst char(3)) returns jsonb language plpgsql security definer set search_path = public as $$
declare tt tenant_tables; rows jsonb; out jsonb := '{}';
begin
  for tt in select * from tenant_tables where scope <> 'central' and to_regclass(table_name) is not null order by table_name loop
    execute format('select coalesce(jsonb_agg(to_jsonb(t)), ''[]'') from %I t where %s', tt.table_name, tenant_condition(tt.table_name, p_inst))
      into rows;
    out := out || jsonb_build_object(tt.table_name, rows);
  end loop;
  return out;
end $$;

/** Integrity of one institution's data before a move: row counts per table, and references to people of ANOTHER
 *  institution (must be zero, decision 11: a person in two institutions is two accounts). Operators only. */
create or replace function institution_export_check(p_inst char(3)) returns table (table_name text, rows bigint, foreign_people bigint)
language plpgsql security definer set search_path = public as $$
declare tt tenant_tables; n bigint; n2 bigint; bad bigint; col text;
begin
  for tt in select * from tenant_tables where scope <> 'central' and to_regclass(tenant_tables.table_name) is not null
             order by tenant_tables.table_name loop
    execute format('select count(*) from %I t where %s', tt.table_name, tenant_condition(tt.table_name, p_inst)) into n;
    bad := 0;
    for col in select a.attname from pg_constraint f join pg_attribute a on a.attrelid = f.conrelid and a.attnum = f.conkey[1]
               where f.conrelid = tt.table_name::regclass and f.contype = 'f' and f.confrelid = 'persons'::regclass loop
      execute format('select count(*) from %I t join persons p on p.id = t.%I where %s and p.institution_code is distinct from %L',
        tt.table_name, col, tenant_condition(tt.table_name, p_inst), p_inst) into n2;
      bad := bad + n2;
    end loop;
    table_name := tt.table_name; rows := n; foreign_people := bad;
    return next;
  end loop;
end $$;

revoke execute on function institution_export(char), institution_export_check(char), tenant_condition(text, char),
  institution_environment_default() from public, anon, authenticated;
grant execute on function institution_export(char), institution_export_check(char), tenant_condition(text, char) to service_role;
