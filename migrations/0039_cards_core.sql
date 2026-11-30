-- uhub 0039: cards phase 1 (docs/cards) — university cards linked to the person's own file. The card number is the
-- institution's own plain sequence (decision C2), separate from the person's number, never reused. One open card per
-- person record (C4, a setting). A card whose holder's record ends is suspended (C3). Student cards end on 31 August of
-- the academic year; staff cards do not expire while the record is active (C7). Nothing is deleted (D10).

insert into roles(name, description) values ('card_officer', 'Identity cards: issues, suspends and replaces university cards')
on conflict (name) do nothing;
create or replace function inst_cards(p char) returns boolean language sql stable security definer set search_path = public as
  $$ select has_role('university_admin', p) or has_role('card_officer', p) $$;
-- the card officer reads the people and records of the institution (to find them and print their cards)
create or replace function can_see_category(p char, c smallint) returns boolean language sql stable security definer
  set search_path = public as $$
  select has_role('university_admin', p) or has_role('auditor', p) or has_role('card_officer', p)
    or (c = 1 and has_role('registrar', p)) or (c in (2,3,4) and has_role('hr', p));
$$;
-- the admin may grant the new role
do $$
declare d text;
begin
  select pg_get_functiondef('admin_set_staff_role'::regproc) into d;
  if position('card_officer' in d) = 0 then
    execute replace(d, '''registrar'',''hr'',''auditor'')', '''registrar'',''hr'',''auditor'',''card_officer'')');
  end if;
  select pg_get_functiondef('admin_institution_staff'::regproc) into d;
  if position('card_officer' in d) = 0 then
    execute replace(d, '''registrar'',''hr'',''auditor'')', '''registrar'',''hr'',''auditor'',''card_officer'')');
  end if;
end $$;

-- ---------- numbering settings (one row per institution) ----------
create table if not exists card_settings (
  institution_code  char(3) primary key references institutions(code),
  prefix            text not null default '' check (prefix ~ '^[A-Za-z0-9-]{0,6}$'),
  start_no          bigint not null default 1 check (start_no between 1 and 9999999999),
  digits            smallint not null default 6 check (digits between 1 and 10),
  last_no           bigint not null default 0,
  allow_two_active  boolean not null default false,
  updated_at        timestamptz not null default now()
);

create or replace function card_settings_save(p_inst char(3), p_prefix text, p_start bigint, p_digits smallint, p_allow_two boolean)
returns void language plpgsql security definer set search_path = public as $$
declare cur card_settings;
begin
  if not has_role('university_admin', p_inst) then raise exception 'not allowed'; end if;
  select * into cur from card_settings where institution_code = p_inst for update;
  if cur.last_no > 0 and (coalesce(p_prefix, '') <> cur.prefix or p_digits <> cur.digits) then
    raise exception 'cards were issued: the prefix and the number of digits are fixed'; end if;
  if cur.last_no > 0 and p_start <= cur.last_no then
    raise exception 'cards were issued: the next number can only move forward (after %)', cur.last_no; end if;
  if length(p_start::text) > p_digits then raise exception 'the start number has more digits than allowed'; end if;
  insert into card_settings(institution_code, prefix, start_no, digits, allow_two_active, last_no)
  values (p_inst, coalesce(p_prefix, ''), p_start, p_digits, coalesce(p_allow_two, false), 0)
  on conflict (institution_code) do update set prefix = excluded.prefix, start_no = excluded.start_no, digits = excluded.digits,
    allow_two_active = excluded.allow_two_active, updated_at = now(),
    last_no = case when card_settings.last_no > 0 then excluded.start_no - 1 else 0 end;
end $$;

-- ---------- cards and their history ----------
create table if not exists cards (
  id                uuid primary key default gen_random_uuid(),
  institution_code  char(3) not null references institutions(code),
  card_number       text not null,
  issue_no          int not null check (issue_no >= 1),
  person_id         uuid not null references persons(id),
  record_id         uuid not null references person_records(id),
  kinds             text[] not null check (kinds <> '{}' and kinds <@ array['printed','nfc','digital']),
  status            text not null default 'pending'
                      check (status in ('pending','active','suspended','lost','cancelled','expired','replaced')),
  issued_on         date not null default current_date,
  expires_on        date,
  replaces_card_id  uuid references cards(id),
  snapshot          jsonb not null,
  issued_by         uuid references persons(id) default current_person_id(),
  issued_at         timestamptz not null default now(),
  unique (institution_code, card_number)
);
create index if not exists cards_person_idx on cards(person_id);
create index if not exists cards_inst_status_idx on cards(institution_code, status);

create table if not exists card_events (
  id               bigint generated always as identity primary key,
  institution_code char(3) not null references institutions(code),
  card_id          uuid not null references cards(id),
  from_status      text,
  to_status        text not null,
  event            text not null check (event in ('ISSUED','ACTIVATED','SUSPENDED','RESUMED','LOST','CANCELLED','EXPIRED',
                     'REPLACED','RENEWED','AUTO_SUSPENDED')),
  reason           text check (reason is null or length(reason) <= 300),
  by_person        uuid references persons(id) default current_person_id(),
  at               timestamptz not null default now()
);
create index if not exists card_events_card_idx on card_events(card_id, at);
create index if not exists card_events_inst_idx on card_events(institution_code, at desc);

-- closed cards never open again; cards and their history are never deleted or rewritten
create or replace function guard_cards() returns trigger language plpgsql set search_path = public as $$
begin
  if tg_op = 'DELETE' then raise exception 'cards are never deleted'; end if;
  if (new.card_number, new.person_id, new.record_id, new.institution_code, new.issue_no, new.issued_at)
     is distinct from (old.card_number, old.person_id, old.record_id, old.institution_code, old.issue_no, old.issued_at) then
    raise exception 'the identity of a card never changes'; end if;
  if old.status in ('lost','cancelled','expired','replaced') and new.status <> old.status
     and not (old.status in ('lost','expired') and new.status = 'replaced') then
    raise exception 'a closed card stays closed; issue a replacement'; end if;
  return new;
end $$;
drop trigger if exists cards_guard on cards;
create trigger cards_guard before update or delete on cards for each row execute function guard_cards();
drop trigger if exists card_events_no_delete on card_events;
create trigger card_events_no_delete before delete on card_events for each row execute function forbid_delete();
drop trigger if exists card_events_no_update on card_events;
create trigger card_events_no_update before update on card_events for each row execute function forbid_update();
drop trigger if exists card_settings_no_delete on card_settings;
create trigger card_settings_no_delete before delete on card_settings for each row execute function forbid_delete();
drop trigger if exists cards_audit on cards;
create trigger cards_audit after insert or update on cards for each row execute function audit_row();
drop trigger if exists card_settings_audit on card_settings;
create trigger card_settings_audit after insert or update on card_settings for each row execute function audit_row();

-- ---------- access ----------
alter table card_settings enable row level security;
alter table cards enable row level security;
alter table card_events enable row level security;
revoke all on card_settings, cards, card_events from anon, authenticated;
grant select on card_settings, cards, card_events to authenticated;
grant all on card_settings, cards, card_events to service_role;
drop policy if exists card_settings_read on card_settings;
create policy card_settings_read on card_settings for select using (inst_cards(institution_code) or has_role('auditor', institution_code));
drop policy if exists cards_read on cards;
create policy cards_read on cards for select
  using (inst_cards(institution_code) or has_role('auditor', institution_code) or person_id = current_person_id());
drop policy if exists card_events_read on card_events;
create policy card_events_read on card_events for select using (inst_cards(institution_code) or has_role('auditor', institution_code)
  or exists (select 1 from cards c where c.id = card_id and c.person_id = current_person_id()));
