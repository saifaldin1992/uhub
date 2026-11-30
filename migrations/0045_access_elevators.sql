-- uhub 0045: cards phase 4 (docs/cards 11, 04.3) — elevators. An elevator is a zone of kind «elevator»; its floors are zones
-- of kind «floor» inside it. A permission on the elevator covers every floor; on a floor, that floor only. Elevator readers
-- receive, per floor, the chips allowed; a floor can be given in a check or an event. The elevator itself is driven only by
-- its approved controller, never by the app or the database. Exceptions can be renewed (forward only, audited), and may
-- carry a supporting document kept in a private bucket that only the admin and the card office of the institution can read.
-- Reasons stay codes (no diagnosis anywhere).

alter table access_events add column if not exists floor_code text;
alter table access_grants add column if not exists doc_path text;
alter table access_grants add column if not exists renewed_count int not null default 0;

/** The decision for a zone (the core of access_decide; used for an elevator floor too). */
create or replace function access_decide_zone(p_inst char(3), p_uid_hash text, p_zone uuid, p_at timestamptz default now())
returns table (result text, reason text, card_id uuid, person_id uuid)
language plpgsql stable security definer set search_path = public as $$
declare cr card_credentials; c cards; r person_records; t timestamp := p_at at time zone 'Asia/Baghdad';
  d smallint := extract(dow from t)::smallint; hm time := t::time; zones uuid[] := array(select access_zone_chain(p_zone));
begin
  select * into cr from card_credentials where institution_code = p_inst and uid_hash = p_uid_hash and status = 'active';
  if cr.id is null then return query select 'deny', 'UNKNOWN_CARD', null::uuid, null::uuid; return; end if;
  select * into c from cards where id = cr.card_id;
  if c.status <> 'active' or (c.expires_on is not null and c.expires_on < t::date) then
    return query select 'deny', 'CARD_NOT_ACTIVE', c.id, c.person_id; return; end if;
  select * into r from person_records where id = c.record_id;
  if r.status <> 'active' then return query select 'deny', 'RECORD_NOT_ACTIVE', c.id, c.person_id; return; end if;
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

/** The zone a decision is about: the point's zone, or — at an elevator reader — the chosen floor inside the elevator. */
create or replace function access_target_zone(p_point uuid, p_floor text) returns uuid language sql stable security definer set search_path = public as $$
  select coalesce((select f.id from access_zones f where nullif(trim(p_floor), '') is not null and f.parent_id = pt.zone_id
                     and f.kind = 'floor' and f.active and f.code = trim(p_floor)), pt.zone_id)
  from access_points pt where pt.id = p_point;
$$;

create or replace function access_decide(p_inst char(3), p_uid_hash text, p_point uuid, p_at timestamptz default now())
returns table (result text, reason text, card_id uuid, person_id uuid)
language plpgsql stable security definer set search_path = public as $$
declare pt access_points;
begin
  select * into pt from access_points where id = p_point and institution_code = p_inst;
  if pt.id is null or not pt.active then return query select 'deny', 'UNKNOWN_POINT', null::uuid, null::uuid; return; end if;
  return query select * from access_decide_zone(p_inst, p_uid_hash, pt.zone_id, p_at);
end $$;

/** The chips allowed in a zone and their time windows (for a device's offline snapshot). */
create or replace function access_allowed(p_inst char(3), p_zone uuid) returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('uid_hash', cr.uid_hash, 'until', c.expires_on, 'windows', w.windows)), '[]'::jsonb)
  from card_credentials cr join cards c on c.id = cr.card_id and c.status = 'active'
  join person_records r on r.id = c.record_id and r.status = 'active'
  cross join lateral (select jsonb_agg(jsonb_build_object('days', x.days, 'from', x.from_time, 'to', x.to_time, 'valid_to', x.valid_to)) windows
    from (select ru.days, ru.from_time, ru.to_time, null::date valid_to from access_rules ru where ru.active and ru.category = r.category
            and ru.institution_code = p_inst and ru.zone_id in (select access_zone_chain(p_zone))
          union all select g.days, g.from_time, g.to_time, g.valid_to from access_grants g where g.status = 'active'
            and g.person_id = c.person_id and g.valid_to >= current_date and g.zone_id in (select access_zone_chain(p_zone))) x) w
  where cr.institution_code = p_inst and cr.status = 'active' and w.windows is not null;
$$;

create or replace function device_snapshot(p_token text) returns jsonb language plpgsql security definer set search_path = public as $$
declare dv devices := device_auth(p_token);
begin
  return jsonb_build_object('version', (select version from access_sync where institution_code = dv.institution_code),
    'generated_at', now(), 'timezone', 'Asia/Baghdad',
    'points', coalesce((select jsonb_agg(jsonb_build_object('id', pt.id, 'name', pt.name, 'kind', pt.kind,
      'direction_capable', pt.direction_capable, 'allowed', access_allowed(dv.institution_code, pt.zone_id),
      'floors', case when pt.kind = 'elevator_reader' then coalesce((select jsonb_agg(jsonb_build_object('code', f.code, 'name', f.name_ar,
          'allowed', access_allowed(dv.institution_code, f.id)) order by f.code)
        from access_zones f where f.parent_id = pt.zone_id and f.kind = 'floor' and f.active), '[]'::jsonb) end))
      from access_points pt where pt.device_id = dv.id and pt.active), '[]'::jsonb));
end $$;

drop function if exists device_check(text, uuid, text);
create or replace function device_check(p_token text, p_point uuid, p_uid text, p_floor text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare dv devices := device_auth(p_token); d record;
begin
  if not exists (select 1 from access_points where id = p_point and device_id = dv.id and active) then
    return jsonb_build_object('result', 'deny', 'reason', 'UNKNOWN_POINT'); end if;
  select * into d from access_decide_zone(dv.institution_code, access_hash(dv.institution_code, p_uid), access_target_zone(p_point, p_floor));
  return jsonb_build_object('result', d.result, 'reason', d.reason);
end $$;

create or replace function device_events(p_token text, p_events jsonb) returns jsonb language plpgsql security definer set search_path = public as $$
declare dv devices := device_auth(p_token); e jsonb; d record; h text; pt uuid; n int := 0; dup int := 0; dir text; fl text;
begin
  if jsonb_typeof(p_events) <> 'array' or jsonb_array_length(p_events) > 500 then raise exception 'send an array of up to 500 events'; end if;
  for e in select * from jsonb_array_elements(p_events) loop
    pt := nullif(e->>'point_id', '')::uuid;
    if not exists (select 1 from access_points where id = pt and device_id = dv.id) then pt := null; end if;
    fl := nullif(left(trim(coalesce(e->>'floor', '')), 20), '');
    h := access_hash(dv.institution_code, e->>'uid');
    if pt is null then select 'deny' result, 'UNKNOWN_POINT' reason, null::uuid card_id, null::uuid person_id into d;
    else select * into d from access_decide_zone(dv.institution_code, h, access_target_zone(pt, fl), coalesce((e->>'at')::timestamptz, now())); end if;
    dir := case when (select direction_capable from access_points where id = pt) and e->>'direction' in ('in','out') then e->>'direction' else 'unknown' end;
    insert into access_events(institution_code, device_id, point_id, card_id, person_id, at, direction, result, deny_reason, device_event_id, floor_code)
    values (dv.institution_code, dv.id, pt, d.card_id, d.person_id, coalesce((e->>'at')::timestamptz, now()), dir,
            coalesce(nullif(e->>'result', ''), d.result), case when coalesce(nullif(e->>'result', ''), d.result) = 'deny'
            then coalesce(e->>'reason', d.reason) end, left(coalesce(e->>'event_id', ''), 80), fl)
    on conflict (device_id, device_event_id) do nothing;
    if found then n := n + 1; else dup := dup + 1; end if;
  end loop;
  return jsonb_build_object('stored', n, 'duplicates', dup);
end $$;

-- ---------- exceptions: renewal and the supporting document ----------
create or replace function access_grant_renew(p_grant uuid, p_to date, p_approved_by text, p_ref text) returns void
language plpgsql security definer set search_path = public as $$
declare g access_grants;
begin
  select * into g from access_grants where id = p_grant for update;
  if g.id is null or not inst_cards(g.institution_code) then raise exception 'not allowed'; end if;
  if g.status = 'revoked' then raise exception 'a cancelled exception is not renewed: record a new one'; end if;
  if p_to is null or p_to <= greatest(g.valid_to, current_date) then raise exception 'the new end date must be later than the current one'; end if;
  if coalesce(length(trim(p_approved_by)), 0) < 2 then raise exception 'name who approved the renewal'; end if;
  update access_grants set valid_to = p_to, status = 'active', renewed_count = renewed_count + 1, approved_by = trim(p_approved_by),
    approval_ref = coalesce(nullif(trim(p_ref), ''), approval_ref) where id = p_grant;
end $$;

insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('access-docs', 'access-docs', false, 5242880, array['application/pdf', 'image/jpeg', 'image/png'])
on conflict (id) do update set public = false;
-- the institution of the exception a document belongs to (only the code: nothing else of the exception is exposed)
create or replace function grant_inst_of_doc(name text) returns char(3) language sql stable security definer set search_path = public as $$
  select institution_code from access_grants where id::text = split_part(name, '/', 1);
$$;
drop policy if exists access_docs_upload on storage.objects;
create policy access_docs_upload on storage.objects for insert to authenticated
  with check (bucket_id = 'access-docs' and public.inst_cards(public.grant_inst_of_doc(name)));
drop policy if exists access_docs_read on storage.objects;
create policy access_docs_read on storage.objects for select to authenticated
  using (bucket_id = 'access-docs' and public.inst_cards(public.grant_inst_of_doc(name)));

create or replace function access_grant_set_doc(p_grant uuid, p_path text) returns void language plpgsql security definer set search_path = public as $$
declare g access_grants;
begin
  select * into g from access_grants where id = p_grant;
  if g.id is null or not inst_cards(g.institution_code) then raise exception 'not allowed'; end if;
  if split_part(coalesce(p_path, ''), '/', 1) <> p_grant::text
     or not exists (select 1 from storage.objects where bucket_id = 'access-docs' and name = p_path) then raise exception 'upload the document first'; end if;
  update access_grants set doc_path = p_path where id = p_grant;
end $$;

-- the card office dashboard: exceptions that end within 14 days
create or replace function access_expiring(p_inst char(3)) returns bigint language sql stable security definer set search_path = public as $$
  select case when inst_cards(p_inst) then (select count(*) from access_grants where institution_code = p_inst and status = 'active'
    and valid_to between current_date and current_date + 14) end;
$$;

revoke execute on function access_decide_zone(char, text, uuid, timestamptz), access_target_zone(uuid, text), access_allowed(char, uuid),
  device_check(text, uuid, text, text), grant_inst_of_doc(text) from public, anon, authenticated;
grant execute on function grant_inst_of_doc(text) to authenticated;
revoke execute on function access_grant_renew(uuid, date, text, text), access_grant_set_doc(uuid, text), access_expiring(char) from public, anon;
grant execute on function access_grant_renew(uuid, date, text, text), access_grant_set_doc(uuid, text), access_expiring(char) to authenticated;
grant execute on all functions in schema public to service_role;
