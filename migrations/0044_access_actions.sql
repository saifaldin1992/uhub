-- uhub 0044: cards phase 3 — the entry decision, the device interface (service role only, through the access-devices edge
-- function), and the management functions of zones, points, devices, policies and exceptions. Times are Baghdad local time.
-- A rule or exception on a zone covers everything inside it (a building covers its floors and rooms).

create or replace function access_hash(p_inst char(3), p_uid text) returns text language sql immutable set search_path = public as $$
  select encode(extensions.digest(p_inst || ':' || upper(regexp_replace(coalesce(p_uid, ''), '[^0-9A-Fa-f]', '', 'g')), 'sha256'), 'hex');
$$;

/** The zone and every zone that contains it. */
create or replace function access_zone_chain(p_zone uuid) returns setof uuid language sql stable set search_path = public as $$
  with recursive up(id, parent_id) as (select id, parent_id from access_zones where id = p_zone
    union all select z.id, z.parent_id from access_zones z join up on z.id = up.parent_id)
  select id from up;
$$;

/** Allow or deny, and why: a card held by a person entering a point at a time. */
create or replace function access_decide(p_inst char(3), p_uid_hash text, p_point uuid, p_at timestamptz default now())
returns table (result text, reason text, card_id uuid, person_id uuid)
language plpgsql stable security definer set search_path = public as $$
declare cr card_credentials; c cards; r person_records; pt access_points; t timestamp := p_at at time zone 'Asia/Baghdad';
  d smallint := extract(dow from t)::smallint; hm time := t::time; zones uuid[];
begin
  select * into pt from access_points where id = p_point and institution_code = p_inst;
  if pt.id is null or not pt.active then return query select 'deny', 'UNKNOWN_POINT', null::uuid, null::uuid; return; end if;
  select * into cr from card_credentials where institution_code = p_inst and uid_hash = p_uid_hash and status = 'active';
  if cr.id is null then return query select 'deny', 'UNKNOWN_CARD', null::uuid, null::uuid; return; end if;
  select * into c from cards where id = cr.card_id;
  if c.status <> 'active' or (c.expires_on is not null and c.expires_on < t::date) then
    return query select 'deny', 'CARD_NOT_ACTIVE', c.id, c.person_id; return; end if;
  select * into r from person_records where id = c.record_id;
  if r.status <> 'active' then return query select 'deny', 'RECORD_NOT_ACTIVE', c.id, c.person_id; return; end if;
  zones := array(select access_zone_chain(pt.zone_id));
  if exists (select 1 from access_rules x where x.institution_code = p_inst and x.active and x.category = r.category
               and x.zone_id = any (zones) and d = any (x.days) and hm between x.from_time and x.to_time)
     or exists (select 1 from access_grants g where g.institution_code = p_inst and g.status = 'active' and g.person_id = c.person_id
               and g.zone_id = any (zones) and t::date between g.valid_from and g.valid_to and d = any (g.days)
               and hm between g.from_time and g.to_time) then
    return query select 'allow', null::text, c.id, c.person_id; return; end if;
  if exists (select 1 from access_rules x where x.institution_code = p_inst and x.active and x.category = r.category and x.zone_id = any (zones))
     or exists (select 1 from access_grants g where g.status = 'active' and g.person_id = c.person_id and g.zone_id = any (zones)) then
    return query select 'deny', 'OUTSIDE_HOURS', c.id, c.person_id; return; end if;
  return query select 'deny', 'NO_PERMISSION', c.id, c.person_id;
end $$;

-- ---------- the device interface (service role only) ----------
create or replace function device_auth(p_token text) returns devices language plpgsql security definer set search_path = public as $$
declare dv devices;
begin
  select * into dv from devices where token_hash = encode(extensions.digest(coalesce(p_token, ''), 'sha256'), 'hex') and active;
  if dv.id is null then raise exception 'unknown device'; end if;
  update devices set last_seen = now() where id = dv.id;
  return dv;
end $$;

/** What the device needs to decide on its own when the network is down: for each of its points, the chips allowed and when. */
create or replace function device_snapshot(p_token text) returns jsonb language plpgsql security definer set search_path = public as $$
declare dv devices := device_auth(p_token);
begin
  return jsonb_build_object('version', (select version from access_sync where institution_code = dv.institution_code),
    'generated_at', now(), 'timezone', 'Asia/Baghdad',
    'points', coalesce((select jsonb_agg(jsonb_build_object('id', pt.id, 'name', pt.name, 'kind', pt.kind, 'direction_capable', pt.direction_capable,
      'allowed', coalesce((select jsonb_agg(jsonb_build_object('uid_hash', cr.uid_hash, 'until', c.expires_on, 'windows', w.windows))
        from card_credentials cr join cards c on c.id = cr.card_id and c.status = 'active'
        join person_records r on r.id = c.record_id and r.status = 'active'
        cross join lateral (select jsonb_agg(jsonb_build_object('days', x.days, 'from', x.from_time, 'to', x.to_time, 'valid_to', x.valid_to)) windows
          from (select ru.days, ru.from_time, ru.to_time, null::date valid_to from access_rules ru where ru.active and ru.category = r.category
                  and ru.institution_code = dv.institution_code and ru.zone_id in (select access_zone_chain(pt.zone_id))
                union all select g.days, g.from_time, g.to_time, g.valid_to from access_grants g where g.status = 'active'
                  and g.person_id = c.person_id and g.valid_to >= current_date and g.zone_id in (select access_zone_chain(pt.zone_id))) x) w
        where cr.institution_code = dv.institution_code and cr.status = 'active' and w.windows is not null), '[]'::jsonb)))
      from access_points pt where pt.device_id = dv.id and pt.active), '[]'::jsonb));
end $$;

create or replace function device_ack(p_token text, p_version bigint) returns void language plpgsql security definer set search_path = public as $$
declare dv devices := device_auth(p_token);
begin
  update devices set acked_version = greatest(acked_version, least(p_version,
    (select version from access_sync where institution_code = dv.institution_code))), acked_at = now() where id = dv.id;
end $$;

create or replace function device_check(p_token text, p_point uuid, p_uid text) returns jsonb language plpgsql security definer set search_path = public as $$
declare dv devices := device_auth(p_token); d record;
begin
  if not exists (select 1 from access_points where id = p_point and device_id = dv.id) then return jsonb_build_object('result', 'deny', 'reason', 'UNKNOWN_POINT'); end if;
  select * into d from access_decide(dv.institution_code, access_hash(dv.institution_code, p_uid), p_point);
  return jsonb_build_object('result', d.result, 'reason', d.reason);
end $$;

/** A batch of events from a device; an event sent twice is stored once. A missing result is decided here. */
create or replace function device_events(p_token text, p_events jsonb) returns jsonb language plpgsql security definer set search_path = public as $$
declare dv devices := device_auth(p_token); e jsonb; d record; h text; pt uuid; n int := 0; dup int := 0; dir text;
begin
  if jsonb_typeof(p_events) <> 'array' or jsonb_array_length(p_events) > 500 then raise exception 'send an array of up to 500 events'; end if;
  for e in select * from jsonb_array_elements(p_events) loop
    pt := nullif(e->>'point_id', '')::uuid;
    if not exists (select 1 from access_points where id = pt and device_id = dv.id) then pt := null; end if;
    h := access_hash(dv.institution_code, e->>'uid');
    select * into d from access_decide(dv.institution_code, h, pt, coalesce((e->>'at')::timestamptz, now()));
    dir := case when (select direction_capable from access_points where id = pt) and e->>'direction' in ('in','out') then e->>'direction' else 'unknown' end;
    insert into access_events(institution_code, device_id, point_id, card_id, person_id, at, direction, result, deny_reason, device_event_id)
    values (dv.institution_code, dv.id, pt, d.card_id, d.person_id, coalesce((e->>'at')::timestamptz, now()), dir,
            coalesce(nullif(e->>'result', ''), d.result), case when coalesce(nullif(e->>'result', ''), d.result) = 'deny'
            then coalesce(e->>'reason', d.reason) end, left(coalesce(e->>'event_id', ''), 80))
    on conflict (device_id, device_event_id) do nothing;
    if found then n := n + 1; else dup := dup + 1; end if;
  end loop;
  return jsonb_build_object('stored', n, 'duplicates', dup);
end $$;

-- ---------- management (the admin; exceptions also the card office) ----------
create or replace function access_zone_save(p_inst char(3), p_parent uuid, p_kind text, p_code text, p_name text) returns uuid
language plpgsql security definer set search_path = public as $$
declare z uuid;
begin
  if not has_role('university_admin', p_inst) then raise exception 'not allowed'; end if;
  if p_parent is not null and not exists (select 1 from access_zones where id = p_parent and institution_code = p_inst) then
    raise exception 'the parent zone is not in this institution'; end if;
  insert into access_zones(institution_code, parent_id, kind, code, name_ar) values (p_inst, p_parent, p_kind, trim(p_code), trim(p_name))
  on conflict (institution_code, code) do update set name_ar = excluded.name_ar, kind = excluded.kind, parent_id = excluded.parent_id, active = true
  returning id into z;
  return z;
end $$;

create or replace function access_point_save(p_inst char(3), p_zone uuid, p_name text, p_kind text, p_direction boolean, p_device uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare pt uuid;
begin
  if not has_role('university_admin', p_inst) then raise exception 'not allowed'; end if;
  if not exists (select 1 from access_zones where id = p_zone and institution_code = p_inst) then raise exception 'zone not found'; end if;
  if p_device is not null and not exists (select 1 from devices where id = p_device and institution_code = p_inst) then
    raise exception 'device not found'; end if;
  insert into access_points(institution_code, zone_id, name, kind, direction_capable, device_id)
  values (p_inst, p_zone, trim(p_name), p_kind, coalesce(p_direction, false), p_device) returning id into pt;
  return pt;
end $$;

create or replace function access_point_set(p_point uuid, p_device uuid, p_active boolean) returns void
language plpgsql security definer set search_path = public as $$
declare pt access_points;
begin
  select * into pt from access_points where id = p_point;
  if pt.id is null or not has_role('university_admin', pt.institution_code) then raise exception 'not allowed'; end if;
  update access_points set device_id = p_device, active = coalesce(p_active, active) where id = p_point;
end $$;

/** Registers a device; its secret token is returned ONCE and only its hash is stored. */
create or replace function device_register(p_inst char(3), p_name text, p_kind text, p_vendor text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare tok text := encode(extensions.gen_random_bytes(24), 'hex'); dv uuid;
begin
  if not has_role('university_admin', p_inst) then raise exception 'not allowed'; end if;
  insert into devices(institution_code, name, kind, vendor, token_hash)
  values (p_inst, trim(p_name), p_kind, nullif(trim(p_vendor), ''), encode(extensions.digest(tok, 'sha256'), 'hex')) returning id into dv;
  return jsonb_build_object('device_id', dv, 'token', tok);
end $$;

create or replace function device_set_active(p_device uuid, p_active boolean) returns void language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from devices where id = p_device and has_role('university_admin', institution_code)) then raise exception 'not allowed'; end if;
  update devices set active = p_active where id = p_device;
end $$;

create or replace function access_rule_add(p_inst char(3), p_category smallint, p_zone uuid, p_days smallint[], p_from time, p_to time)
returns uuid language plpgsql security definer set search_path = public as $$
declare x uuid;
begin
  if not has_role('university_admin', p_inst) then raise exception 'not allowed'; end if;
  if not exists (select 1 from access_zones where id = p_zone and institution_code = p_inst) then raise exception 'zone not found'; end if;
  insert into access_rules(institution_code, category, zone_id, days, from_time, to_time) values (p_inst, p_category, p_zone, p_days, p_from, p_to)
  returning id into x;
  return x;
end $$;

create or replace function access_rule_set_active(p_rule uuid, p_active boolean) returns void language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from access_rules where id = p_rule and has_role('university_admin', institution_code)) then raise exception 'not allowed'; end if;
  update access_rules set active = p_active where id = p_rule;
end $$;

/** The default policies of docs/cards 4.2 on the institution's top zones of each kind (editable afterwards). */
create or replace function access_seed_defaults(p_inst char(3)) returns int language plpgsql security definer set search_path = public as $$
declare z access_zones; n int := 0; wk smallint[] := '{0,1,2,3,4}'; al smallint[] := '{0,1,2,3,4,5,6}';
begin
  if not has_role('university_admin', p_inst) then raise exception 'not allowed'; end if;
  for z in select * from access_zones where institution_code = p_inst and active and kind <> 'floor' loop
    if z.kind in ('campus','building') then
      insert into access_rules(institution_code, category, zone_id, days, from_time, to_time) values
        (p_inst, 1, z.id, wk, '07:00', '18:00'), (p_inst, 2, z.id, al, '00:00', '23:59'), (p_inst, 3, z.id, wk, '07:00', '17:00'),
        (p_inst, 4, z.id, wk, '07:00', '18:00'); n := n + 4;
    elsif z.kind = 'library' then
      insert into access_rules(institution_code, category, zone_id, days, from_time, to_time) values
        (p_inst, 1, z.id, wk, '08:00', '16:00'), (p_inst, 2, z.id, al, '00:00', '23:59'), (p_inst, 3, z.id, wk, '08:00', '16:00'),
        (p_inst, 4, z.id, wk, '08:00', '16:00'); n := n + 4;
    elsif z.kind in ('lab','admin','staff') then
      insert into access_rules(institution_code, category, zone_id, days, from_time, to_time) values (p_inst, 2, z.id, al, '00:00', '23:59'); n := n + 1;
      if z.kind in ('admin','staff') then
        insert into access_rules(institution_code, category, zone_id, days, from_time, to_time) values (p_inst, 3, z.id, wk, '07:00', '17:00'); n := n + 1;
      end if;
    elsif z.kind = 'elevator' then
      insert into access_rules(institution_code, category, zone_id, days, from_time, to_time) values
        (p_inst, 2, z.id, al, '00:00', '23:59'), (p_inst, 4, z.id, wk, '07:00', '18:00'); n := n + 2;
    end if;
  end loop;
  return n;
end $$;

create or replace function access_grant_add(p_inst char(3), p_person uuid, p_zone uuid, p_valid_from date, p_valid_to date, p_days smallint[],
  p_from time, p_to time, p_reason text, p_approved_by text, p_ref text) returns uuid language plpgsql security definer set search_path = public as $$
declare g uuid;
begin
  if not inst_cards(p_inst) then raise exception 'not allowed'; end if;
  if not exists (select 1 from person_records where person_id = p_person and institution_code = p_inst and status = 'active') then
    raise exception 'the person has no active record in this institution'; end if;
  if not exists (select 1 from access_zones where id = p_zone and institution_code = p_inst) then raise exception 'zone not found'; end if;
  insert into access_grants(institution_code, person_id, zone_id, valid_from, valid_to, days, from_time, to_time, reason_code, approved_by, approval_ref)
  values (p_inst, p_person, p_zone, coalesce(p_valid_from, current_date), p_valid_to, coalesce(p_days, '{0,1,2,3,4,5,6}'),
          coalesce(p_from, '00:00'), coalesce(p_to, '23:59'), p_reason, trim(p_approved_by), nullif(trim(p_ref), '')) returning id into g;
  return g;
end $$;

create or replace function access_grant_revoke(p_grant uuid) returns void language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from access_grants where id = p_grant and inst_cards(institution_code)) then raise exception 'not allowed'; end if;
  update access_grants set status = 'revoked' where id = p_grant and status = 'active';
end $$;

-- ---------- daily and monthly jobs ----------
create or replace function access_daily() returns void language plpgsql security definer set search_path = public as $$
begin
  update access_grants set status = 'expired' where status = 'active' and valid_to < (now() at time zone 'Asia/Baghdad')::date;
  -- C5: events older than 12 months are reduced to counts per day, point and result
  insert into access_event_counts(institution_code, day, point_id, result, n)
  select institution_code, (at at time zone 'Asia/Baghdad')::date, point_id, result, count(*) from access_events
  where at < now() - interval '12 months' group by 1, 2, 3, 4
  on conflict (institution_code, day, point_id, result) do update set n = access_event_counts.n + excluded.n;
  delete from access_events where at < now() - interval '12 months';
end $$;
select cron.schedule('uhub-access-daily', '35 0 * * *', 'select public.access_daily()');

revoke execute on function access_hash(char, text), access_zone_chain(uuid), access_decide(char, text, uuid, timestamptz), device_auth(text),
  device_snapshot(text), device_ack(text, bigint), device_check(text, uuid, text), device_events(text, jsonb), access_daily(),
  access_bump(char), access_changed() from public, anon, authenticated;
revoke execute on function access_zone_save(char, uuid, text, text, text), access_point_save(char, uuid, text, text, boolean, uuid),
  access_point_set(uuid, uuid, boolean), device_register(char, text, text, text), device_set_active(uuid, boolean),
  access_rule_add(char, smallint, uuid, smallint[], time, time), access_rule_set_active(uuid, boolean), access_seed_defaults(char),
  access_grant_add(char, uuid, uuid, date, date, smallint[], time, time, text, text, text), access_grant_revoke(uuid) from public, anon;
grant execute on function access_zone_save(char, uuid, text, text, text), access_point_save(char, uuid, text, text, boolean, uuid),
  access_point_set(uuid, uuid, boolean), device_register(char, text, text, text), device_set_active(uuid, boolean),
  access_rule_add(char, smallint, uuid, smallint[], time, time), access_rule_set_active(uuid, boolean), access_seed_defaults(char),
  access_grant_add(char, uuid, uuid, date, date, smallint[], time, time, text, text, text), access_grant_revoke(uuid) to authenticated;
grant execute on all functions in schema public to service_role;
