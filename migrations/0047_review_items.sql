-- uhub 0047: platform review items 5–7 and the student plan by stage. Additive only: the previous app version keeps working.
--   * courses.stage: the year of study (المرحلة) a course belongs to in the plan; empty = not set yet.
--   * access_events_search: entry events searched in the database (dates, person, card or point, result), not only the latest 1000.
--   * access_zone_set_active: switch a zone off or on (never deleted); refused while it still has active points or zones inside.
--   * client_errors: browser errors reported automatically, counted per day and per error (no names, numbers or accounts),
--     read by the platform owner only.

-- ---------- the stage of a course ----------
alter table courses add column if not exists stage smallint check (stage between 1 and 8);

-- ---------- access events searched on the server ----------
create or replace function access_events_search(p_inst char(3), p_from date, p_to date, p_text text default null,
  p_result text default null) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare q text := nullif(trim(coalesce(p_text, '')), '');
begin
  if not (inst_cards(p_inst) or has_role('auditor', p_inst)) then raise exception 'not allowed'; end if;
  if p_from is null or p_to is null or p_to < p_from then raise exception 'choose a valid date range'; end if;
  if p_to - p_from > 366 then raise exception 'the range is at most one year'; end if;
  return coalesce((select jsonb_agg(x order by x.at desc) from (
    select e.id, e.at, e.direction, e.result, e.deny_reason, e.floor_code, e.point_id, e.device_id,
      jsonb_build_object('full_name', p.full_name) as person, jsonb_build_object('card_number', c.card_number) as card
    from access_events e
    left join persons p on p.id = e.person_id
    left join cards c on c.id = e.card_id
    left join access_points pt on pt.id = e.point_id
    where e.institution_code = p_inst
      and e.at >= (p_from::timestamp at time zone 'Asia/Baghdad') and e.at < ((p_to + 1)::timestamp at time zone 'Asia/Baghdad')
      and (p_result is null or e.result = p_result)
      and (q is null or p.full_name ilike '%' || q || '%' or c.card_number ilike '%' || q || '%' or pt.name ilike '%' || q || '%')
    order by e.at desc limit 2000) x), '[]'::jsonb);
end $$;

-- ---------- switching a zone off (never deleted) ----------
create or replace function access_zone_set_active(p_zone uuid, p_active boolean) returns void
language plpgsql security definer set search_path = public as $$
declare z access_zones;
begin
  select * into z from access_zones where id = p_zone;
  if z.id is null or not has_role('university_admin', z.institution_code) then raise exception 'not allowed'; end if;
  if not p_active and (exists (select 1 from access_points where zone_id = p_zone and active)
      or exists (select 1 from access_zones where parent_id = p_zone and active)) then
    raise exception 'switch off the points and zones inside it first';
  end if;
  if p_active and z.parent_id is not null and not exists (select 1 from access_zones where id = z.parent_id and active) then
    raise exception 'switch on the zone that contains it first';
  end if;
  update access_zones set active = p_active where id = p_zone;
end $$;

-- ---------- browser errors, reported automatically ----------
create table if not exists client_errors (
  id bigint generated always as identity primary key,
  day date not null default (now() at time zone 'Asia/Baghdad')::date,
  fingerprint text not null,
  message text not null,
  source text,
  view text,
  app_version text,
  institution_code char(3),
  count integer not null default 1,
  first_at timestamptz not null default now(),
  last_at timestamptz not null default now(),
  unique (day, fingerprint)
);
alter table client_errors enable row level security;
create index if not exists client_errors_day on client_errors (day desc);
drop policy if exists client_errors_owner_read on client_errors;
create policy client_errors_owner_read on client_errors for select to authenticated using (is_platform_owner());

/** Counts one browser error: the same error on the same day only raises its count (bounded growth, nothing deleted). */
create or replace function log_client_error(p_message text, p_source text default null, p_view text default null,
  p_version text default null, p_inst text default null) returns void
language plpgsql security definer set search_path = public as $$
declare m text := left(regexp_replace(coalesce(p_message, ''), '\s+', ' ', 'g'), 300);
  s text := left(regexp_replace(coalesce(p_source, ''), '[?#].*$', ''), 200);
  v text := left(coalesce(p_view, ''), 40); fp text;
begin
  if m = '' then return; end if;
  fp := encode(extensions.digest(m || '|' || s || '|' || v, 'sha256'), 'hex');
  insert into client_errors(fingerprint, message, source, view, app_version, institution_code)
  values (fp, m, nullif(s, ''), nullif(v, ''), left(p_version, 40),
          case when p_inst ~ '^[0-9]{3}$' and exists (select 1 from institutions where code = p_inst) then p_inst end)
  on conflict (day, fingerprint) do update set count = least(client_errors.count + 1, 1000000), last_at = now();
end $$;

revoke execute on function access_events_search(char, date, date, text, text), access_zone_set_active(uuid, boolean),
  log_client_error(text, text, text, text, text) from public, anon, authenticated;
grant execute on function access_events_search(char, date, date, text, text), access_zone_set_active(uuid, boolean) to authenticated;
grant execute on function log_client_error(text, text, text, text, text) to anon, authenticated;
grant execute on all functions in schema public to service_role;
