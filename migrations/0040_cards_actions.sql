-- uhub 0040: cards phase 1 — issuing, status changes, replacement and renewal, automatic suspension and expiry, the
-- search the card office uses, and counts. Every action is a server function that checks the caller and writes the history.

/** What the card shows, read live from the person's own file (docs/cards 2.1). */
create or replace function card_snapshot(p_record uuid) returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('full_name', p.full_name, 'full_name_en', p.full_name_en, 'record_number', trim(r.record_number),
    'full_number', trim(r.full_number), 'category', r.category,
    'unit', (select u.name_ar from academic_enrollments e join org_units u on u.id = coalesce(e.department_id, e.unit_id)
             where e.record_id = r.id and e.valid_to is null limit 1),
    'unit_staff', (select u.name_ar from employment_assignments a join org_units u on u.id = a.unit_id
                   where a.record_id = r.id and a.valid_to is null order by a.created_at desc limit 1),
    'job_title', (select a.job_title from employment_assignments a where a.record_id = r.id and a.valid_to is null
                  order by a.created_at desc limit 1),
    'photo', (select f.path from person_photos f where f.person_id = p.id and f.replaced_at is null))
  from person_records r join persons p on p.id = r.person_id where r.id = p_record;
$$;

create or replace function card_event(c cards, p_to text, p_event text, p_reason text) returns void
language sql security definer set search_path = public as $$
  insert into card_events(institution_code, card_id, from_status, to_status, event, reason)
  values (c.institution_code, c.id, c.status, p_to, p_event, nullif(trim(p_reason), ''));
$$;

/** Issues a card for an active record: the next number of the institution's sequence, status pending. */
create or replace function card_issue(p_record uuid, p_kinds text[], p_replaces uuid default null) returns cards
language plpgsql security definer set search_path = public as $$
declare r person_records; s card_settings; snap jsonb; n bigint; c cards; yr int;
begin
  select * into r from person_records where id = p_record;
  if r.id is null then raise exception 'record not found'; end if;
  if not inst_cards(r.institution_code) then raise exception 'not allowed'; end if;
  if r.status <> 'active' then raise exception 'the record is not active: a card is issued only for an active record'; end if;
  snap := card_snapshot(p_record);
  if snap->>'photo' is null then raise exception 'the person has no approved photo: add it in the person''s file first'; end if;
  if coalesce(snap->>'full_name_en', '') = '' then raise exception 'the English name is missing: add it in the person''s file first'; end if;
  insert into card_settings(institution_code) values (r.institution_code) on conflict do nothing;
  select * into s from card_settings where institution_code = r.institution_code for update;
  if not s.allow_two_active and exists (select 1 from cards x where x.record_id = p_record and x.status in ('pending','active','suspended')
       and x.id is distinct from p_replaces) then
    raise exception 'this record already has an open card: replace it instead'; end if;
  n := greatest(s.last_no + 1, s.start_no);
  if length(n::text) > s.digits then raise exception 'the card numbers of this institution are exhausted: widen the number in the settings'; end if;
  update card_settings set last_no = n where institution_code = r.institution_code;
  yr := case when extract(month from current_date) >= 9 then extract(year from current_date)::int + 1 else extract(year from current_date)::int end;
  insert into cards(institution_code, card_number, issue_no, person_id, record_id, kinds, expires_on, replaces_card_id, snapshot)
  values (r.institution_code, s.prefix || lpad(n::text, s.digits, '0'),
          (select count(*) + 1 from cards x where x.person_id = r.person_id and x.institution_code = r.institution_code),
          r.person_id, p_record, p_kinds, case when r.category = 1 then make_date(yr, 8, 31) end, p_replaces, snap)
  returning * into c;
  perform card_event(c, 'pending', 'ISSUED', null);
  return c;
end $$;

/** Activate, suspend, resume, report lost, or cancel (closed states never reopen). */
create or replace function card_set_status(p_card uuid, p_status text, p_reason text default null) returns text
language plpgsql security definer set search_path = public as $$
declare c cards; ev text;
begin
  select * into c from cards where id = p_card for update;
  if c.id is null or not inst_cards(c.institution_code) then raise exception 'not allowed'; end if;
  if c.status in ('lost','cancelled','expired','replaced') then raise exception 'a closed card stays closed; issue a replacement'; end if;
  ev := case p_status when 'active' then case c.status when 'suspended' then 'RESUMED' else 'ACTIVATED' end
                      when 'suspended' then 'SUSPENDED' when 'lost' then 'LOST' when 'cancelled' then 'CANCELLED' end;
  if ev is null or p_status = c.status then raise exception 'this change does not apply to the card'; end if;
  if p_status = 'active' and not exists (select 1 from person_records r where r.id = c.record_id and r.status = 'active') then
    raise exception 'the record is not active: a card is issued only for an active record'; end if;
  if p_status in ('suspended','lost','cancelled') and coalesce(length(trim(p_reason)), 0) < 3 then raise exception 'give the reason'; end if;
  perform card_event(c, p_status, ev, p_reason);
  update cards set status = p_status where id = p_card;
  return p_status;
end $$;

/** Replacement (lost, damaged, data changed) or renewal (expired): the old card closes, a new number is issued,
 *  the person's number never changes. */
create or replace function card_replace(p_card uuid, p_reason text, p_renew boolean default false) returns cards
language plpgsql security definer set search_path = public as $$
declare c cards; nc cards;
begin
  select * into c from cards where id = p_card for update;
  if c.id is null or not inst_cards(c.institution_code) then raise exception 'not allowed'; end if;
  if c.status in ('replaced','cancelled') then raise exception 'this card was already replaced or cancelled'; end if;
  if coalesce(length(trim(p_reason)), 0) < 3 then raise exception 'give the reason'; end if;
  nc := card_issue(c.record_id, c.kinds, c.id);
  perform card_event(c, 'replaced', case when p_renew then 'RENEWED' else 'REPLACED' end, p_reason || ' → ' || nc.card_number);
  update cards set status = 'replaced' where id = c.id;
  return nc;
end $$;

-- ---------- automatic: the holder's record ends (C3), and the expiry date passes (daily) ----------
create or replace function cards_follow_record() returns trigger language plpgsql security definer set search_path = public as $$
declare c cards;
begin
  if new.status in ('ended','cancelled','suspended') and new.status is distinct from old.status then
    for c in select * from cards where record_id = new.id and status in ('pending','active') loop
      perform card_event(c, 'suspended', 'AUTO_SUSPENDED', 'record ' || new.status);
      update cards set status = 'suspended' where id = c.id;
    end loop;
  end if;
  return new;
end $$;
drop trigger if exists person_records_cards on person_records;
create trigger person_records_cards after update of status on person_records for each row execute function cards_follow_record();

create or replace function cards_expire() returns int language plpgsql security definer set search_path = public as $$
declare c cards; n int := 0;
begin
  for c in select * from cards where status in ('pending','active','suspended') and expires_on < current_date loop
    perform card_event(c, 'expired', 'EXPIRED', null);
    update cards set status = 'expired' where id = c.id;
    n := n + 1;
  end loop;
  return n;
end $$;
select cron.schedule('uhub-cards-expire', '25 0 * * *', 'select public.cards_expire()');

-- ---------- the card office: search people, counts ----------
create or replace function card_people(p_inst char(3), p_query text default null, p_category smallint default null,
  p_unit uuid default null) returns table (person_id uuid, record_id uuid, full_name text, full_name_en text, record_number text,
  category smallint, record_status text, unit_name text, has_photo boolean, open_card text)
language sql stable security definer set search_path = public as $$
  select p.id, r.id, p.full_name, p.full_name_en, trim(r.record_number), r.category, r.status,
    coalesce((select u.name_ar from academic_enrollments e join org_units u on u.id = coalesce(e.department_id, e.unit_id)
              where e.record_id = r.id and e.valid_to is null limit 1),
             (select u.name_ar from employment_assignments a join org_units u on u.id = a.unit_id
              where a.record_id = r.id and a.valid_to is null order by a.created_at desc limit 1)),
    exists (select 1 from person_photos f where f.person_id = p.id and f.replaced_at is null),
    (select x.card_number from cards x where x.record_id = r.id and x.status in ('pending','active','suspended')
     order by x.issued_at desc limit 1)
  from person_records r join persons p on p.id = r.person_id
  where r.institution_code = p_inst and inst_cards(p_inst) and r.status <> 'cancelled'
    and (p_category is null or r.category = p_category)
    and (p_unit is null or exists (select 1 from academic_enrollments e where e.record_id = r.id and e.valid_to is null
                                     and (e.unit_id = p_unit or e.department_id = p_unit))
                        or exists (select 1 from employment_assignments a where a.record_id = r.id and a.valid_to is null
                                     and a.unit_id = p_unit))
    and (coalesce(trim(p_query), '') = '' or p.full_name ilike '%' || trim(p_query) || '%'
         or coalesce(p.full_name_en, '') ilike '%' || trim(p_query) || '%'
         or r.full_number like '%' || regexp_replace(p_query, '\D', '', 'g') || '%' and length(regexp_replace(p_query, '\D', '', 'g')) >= 4
         or p.display_code = upper(trim(p_query)))
  order by p.full_name limit 200;
$$;

create or replace function cards_overview(p_inst char(3)) returns jsonb language sql stable security definer set search_path = public as $$
  select case when not (inst_cards(p_inst) or has_role('auditor', p_inst)) then null else jsonb_build_object(
    'by_status', (select coalesce(jsonb_object_agg(status, n), '{}') from (select status, count(*) n from cards where institution_code = p_inst group by 1) x),
    'expiring_30', (select count(*) from cards where institution_code = p_inst and status = 'active'
                    and expires_on between current_date and current_date + 30),
    'pending', (select count(*) from cards where institution_code = p_inst and status = 'pending'),
    'active_without_card', (select count(*) from person_records r where r.institution_code = p_inst and r.status = 'active'
                            and not exists (select 1 from cards c where c.record_id = r.id and c.status in ('pending','active','suspended'))),
    'without_photo', (select count(*) from person_records r where r.institution_code = p_inst and r.status = 'active'
                      and not exists (select 1 from person_photos f where f.person_id = r.person_id and f.replaced_at is null)),
    'settings', (select to_jsonb(s) from card_settings s where s.institution_code = p_inst)) end;
$$;

-- ---------- execution rights ----------
revoke execute on function card_snapshot(uuid), card_event(cards, text, text, text), cards_follow_record(), cards_expire(), guard_cards()
  from public, anon, authenticated;
revoke execute on function inst_cards(char), card_settings_save(char, text, bigint, smallint, boolean), card_issue(uuid, text[], uuid),
  card_set_status(uuid, text, text), card_replace(uuid, text, boolean), card_people(char, text, smallint, uuid), cards_overview(char)
  from public, anon;
grant execute on function inst_cards(char), card_settings_save(char, text, bigint, smallint, boolean), card_issue(uuid, text[], uuid),
  card_set_status(uuid, text, text), card_replace(uuid, text, boolean), card_people(char, text, smallint, uuid), cards_overview(char)
  to authenticated;
grant execute on all functions in schema public to service_role;
