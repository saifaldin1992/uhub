-- uhub 0053: a readmission follows an ended record of the same PERSON, who now has a separate (linked) account for each
-- number (decision 11, 0052). The rule accepts an ended record of any account linked to the new one.
create or replace function check_readmission() returns trigger language plpgsql set search_path = public as $$
declare grp uuid := (select coalesce(link_group, id) from persons where id = new.person_id);
begin
  if new.issue_reason like 'READMISSION%' and not exists (select 1 from person_records p join persons o on o.id = p.person_id
       where p.id = new.previous_record_id and coalesce(o.link_group, o.id) = grp and p.status = 'ended') then
    raise exception 'a readmission must follow an ended record of the same person';
  end if;
  return new;
end $$;
