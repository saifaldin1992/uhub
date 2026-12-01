-- uhub 0057: card fees (decision 12, owner 2026-12-01). The first card of a number is free. Replacing a lost or damaged card,
-- or a new card for a photo changed at the holder's request, carries the fee the institution sets in its card settings
-- (0 = free). A student's fee is added to their financial record (الأقساط الدراسية) to be paid at the institution's
-- accounts; for staff the payment receipt number is required before the new card is issued. Renewals (expiry) and
-- replacements for the institution's own reasons ('other') are free.
-- Compatible: card_replace keeps its first three arguments; an earlier app that does not send a cause is treated as 'other'
-- (or 'lost' for a card reported lost), as before.

alter table card_settings add column if not exists replace_fee_iqd numeric not null default 0 check (replace_fee_iqd >= 0);
alter table card_settings add column if not exists photo_fee_iqd numeric not null default 0 check (photo_fee_iqd >= 0);

/** The admin sets the fees (in Iraqi dinars; 0 = free). */
create or replace function card_fees_save(p_inst char(3), p_replace numeric, p_photo numeric) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not has_role('university_admin', p_inst) then raise exception 'not allowed'; end if;
  if coalesce(p_replace, -1) < 0 or coalesce(p_photo, -1) < 0 then raise exception 'a fee is zero or more'; end if;
  insert into card_settings(institution_code, replace_fee_iqd, photo_fee_iqd) values (p_inst, p_replace, p_photo)
  on conflict (institution_code) do update set replace_fee_iqd = excluded.replace_fee_iqd, photo_fee_iqd = excluded.photo_fee_iqd,
    updated_at = now();
end $$;

drop function if exists card_replace(uuid, text, boolean);
create or replace function card_replace(p_card uuid, p_reason text, p_renew boolean default false, p_cause text default null,
  p_receipt text default null) returns cards
language plpgsql security definer set search_path = public as $$
declare c cards; nc cards; s card_settings; cause text; fee numeric := 0; cat smallint; label text; note text := '';
begin
  select * into c from cards where id = p_card for update;
  if c.id is null or not inst_cards(c.institution_code) then raise exception 'not allowed'; end if;
  if c.status in ('replaced','cancelled') then raise exception 'this card was already replaced or cancelled'; end if;
  if coalesce(length(trim(p_reason)), 0) < 3 then raise exception 'give the reason'; end if;
  cause := case when p_renew then 'renew' else coalesce(nullif(p_cause, ''), case when c.status = 'lost' then 'lost' else 'other' end) end;
  if cause not in ('renew', 'lost', 'damaged', 'photo', 'other') then raise exception 'unknown replacement cause'; end if;
  select * into s from card_settings where institution_code = c.institution_code;
  fee := case cause when 'lost' then coalesce(s.replace_fee_iqd, 0) when 'damaged' then coalesce(s.replace_fee_iqd, 0)
                    when 'photo' then coalesce(s.photo_fee_iqd, 0) else 0 end;
  select category into cat from person_records where id = c.record_id;
  if fee > 0 and cat <> 1 and coalesce(length(trim(p_receipt)), 0) < 2 then raise exception 'enter the payment receipt number'; end if;

  nc := card_issue(c.record_id, c.kinds, c.id);
  if fee > 0 then
    label := case cause when 'lost' then 'بدل فاقد' when 'damaged' then 'بدل تالف' else 'تغيير الصورة بطلب صاحبها' end;
    if cat = 1 then
      insert into student_fees(institution_code, student_id, kind, amount_iqd, description, reference, due_on, on_date, created_by)
      values (c.institution_code, c.person_id, 'fee', fee, 'غرامة بطاقة: ' || label, nc.card_number, current_date, current_date,
              current_person_id());
      note := format(' · غرامة %s د.ع أُضيفت إلى السجل المالي', fee);
    else
      note := format(' · غرامة %s د.ع، وصل %s', fee, trim(p_receipt));
    end if;
  end if;
  perform card_event(c, 'replaced', case when p_renew then 'RENEWED' else 'REPLACED' end, p_reason || ' → ' || nc.card_number || note);
  update cards set status = 'replaced' where id = c.id;
  return nc;
end $$;

revoke execute on function card_fees_save(char, numeric, numeric), card_replace(uuid, text, boolean, text, text) from public, anon;
grant execute on function card_fees_save(char, numeric, numeric), card_replace(uuid, text, boolean, text, text) to authenticated;
grant execute on all functions in schema public to service_role;
