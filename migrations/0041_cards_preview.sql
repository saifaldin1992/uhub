-- uhub 0041: cards phase 1 — the preview of a card before it is issued: exactly what card_issue will print, read live from
-- the person's file, with the checks that would stop the issue. For the card office of the record's institution only.
create or replace function card_preview(p_record uuid) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare r person_records; snap jsonb; s card_settings; yr int;
begin
  select * into r from person_records where id = p_record;
  if r.id is null or not inst_cards(r.institution_code) then raise exception 'not allowed'; end if;
  snap := card_snapshot(p_record);
  select * into s from card_settings where institution_code = r.institution_code;
  yr := case when extract(month from current_date) >= 9 then extract(year from current_date)::int + 1 else extract(year from current_date)::int end;
  return jsonb_build_object('snapshot', snap, 'person_id', r.person_id, 'record_status', r.status, 'category', r.category,
    'institution', (select jsonb_build_object('name', i.name, 'number', i.number) from institutions i where i.code = r.institution_code),
    'next_number', coalesce(s.prefix, '') || lpad(greatest(coalesce(s.last_no, 0) + 1, coalesce(s.start_no, 1))::text, coalesce(s.digits, 6), '0'),
    'next_issue', (select count(*) + 1 from cards x where x.person_id = r.person_id and x.institution_code = r.institution_code),
    'expires_on', case when r.category = 1 then make_date(yr, 8, 31) end,
    'has_open_card', exists (select 1 from cards x where x.record_id = p_record and x.status in ('pending','active','suspended')),
    'allow_two', coalesce(s.allow_two_active, false));
end $$;
revoke execute on function card_preview(uuid) from public, anon;
grant execute on function card_preview(uuid) to authenticated;
