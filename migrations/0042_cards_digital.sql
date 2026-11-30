-- uhub 0042: cards phase 2 (docs/cards 7–8, C8) — signed QR codes, the digital card, public verification and NFC binding.
-- * A secret key per institution, readable by no user (only these functions). Codes are HMAC-SHA256 signed.
-- * Printed card: a static code «P0»; the digital card: a code bound to the current minute «D<minute>», so a screenshot stops
--   working within ~2 minutes. Renewing the code (qr_version + 1) or closing the card invalidates every earlier code.
-- * Verification returns valid/invalid, and only when valid the name, role, institution and photo (C8) — never numbers.
-- * NFC: only a hash of the chip identifier is kept (and its last 4 characters for display); one active binding per chip
--   in the institution and per card; closing a card releases its chip.

create extension if not exists pgcrypto with schema extensions;

create table if not exists card_keys (
  institution_code char(3) primary key references institutions(code),
  secret           bytea not null default extensions.gen_random_bytes(32),
  created_at       timestamptz not null default now()
);
alter table card_keys enable row level security;
revoke all on card_keys from anon, authenticated;

alter table cards add column if not exists qr_version int not null default 1;
alter table card_events drop constraint if exists card_events_event_check;
alter table card_events add constraint card_events_event_check check (event in ('ISSUED','ACTIVATED','SUSPENDED','RESUMED','LOST',
  'CANCELLED','EXPIRED','REPLACED','RENEWED','AUTO_SUSPENDED','QR_RENEWED','NFC_BOUND','NFC_REVOKED'));

create table if not exists card_credentials (
  id               uuid primary key default gen_random_uuid(),
  institution_code char(3) not null references institutions(code),
  card_id          uuid not null references cards(id),
  kind             text not null default 'nfc' check (kind = 'nfc'),
  uid_hash         text not null,
  uid_last4        text not null,
  status           text not null default 'active' check (status in ('active','revoked')),
  bound_by         uuid references persons(id) default current_person_id(),
  bound_at         timestamptz not null default now(),
  revoked_at       timestamptz,
  revoke_reason    text
);
create unique index if not exists card_credentials_chip on card_credentials(institution_code, uid_hash) where status = 'active';
create unique index if not exists card_credentials_card on card_credentials(card_id) where status = 'active';
alter table card_credentials enable row level security;
revoke all on card_credentials from anon, authenticated;
grant select on card_credentials to authenticated;
grant all on card_credentials to service_role;
drop policy if exists card_credentials_read on card_credentials;
create policy card_credentials_read on card_credentials for select using (inst_cards(institution_code) or has_role('auditor', institution_code));
drop trigger if exists card_credentials_no_delete on card_credentials;
create trigger card_credentials_no_delete before delete on card_credentials for each row execute function forbid_delete();
drop trigger if exists card_credentials_audit on card_credentials;
create trigger card_credentials_audit after insert or update on card_credentials for each row execute function audit_row();

-- ---------- signing ----------
create or replace function card_sig(p_inst char(3), p_payload text) returns text language plpgsql security definer set search_path = public as $$
declare k bytea;
begin
  insert into card_keys(institution_code) values (p_inst) on conflict do nothing;
  select secret into k from card_keys where institution_code = p_inst;
  return left(encode(extensions.hmac(convert_to(p_payload, 'UTF8'), k, 'sha256'), 'hex'), 24);
end $$;

/** <card id without dashes>.<version>.<P0 | D<minute>>.<signature> */
create or replace function card_token(c cards, p_mode text) returns text language sql security definer set search_path = public as $$
  select replace(c.id::text, '-', '') || '.' || c.qr_version || '.' || p_mode || '.'
         || card_sig(c.institution_code, c.id::text || '|' || c.qr_version || '|' || p_mode);
$$;

/** The static code printed on the card (card office; open cards only). */
create or replace function card_qr_token(p_card uuid) returns text language plpgsql security definer set search_path = public as $$
declare c cards;
begin
  select * into c from cards where id = p_card;
  if c.id is null or not inst_cards(c.institution_code) then raise exception 'not allowed'; end if;
  if c.status not in ('pending','active','suspended') then raise exception 'a closed card stays closed; issue a replacement'; end if;
  return card_token(c, 'P0');
end $$;

/** Renew the code: every earlier printed or digital code stops working (e.g. a leaked photo of the card). */
create or replace function card_renew_qr(p_card uuid, p_reason text) returns void language plpgsql security definer set search_path = public as $$
declare c cards;
begin
  select * into c from cards where id = p_card for update;
  if c.id is null or not inst_cards(c.institution_code) then raise exception 'not allowed'; end if;
  if coalesce(length(trim(p_reason)), 0) < 3 then raise exception 'give the reason'; end if;
  perform card_event(c, c.status, 'QR_RENEWED', p_reason);
  update cards set qr_version = qr_version + 1 where id = p_card;
end $$;

/** The signed-in person's digital cards with a code for the current minute (the app refreshes it). */
create or replace function my_digital_cards() returns table (card_number text, status text, expires_on date, snapshot jsonb,
  institution text, inst_number text, token text)
language sql security definer set search_path = public as $$
  select c.card_number, c.status, c.expires_on, c.snapshot - 'full_number', i.name, trim(i.number),
    case when c.status = 'active' then card_token(c, 'D' || floor(extract(epoch from now()) / 60)::bigint) end
  from cards c join institutions i on i.code = c.institution_code
  where c.person_id = current_person_id() and 'digital' = any (c.kinds) and c.status in ('active','suspended')
  order by c.issued_at desc;
$$;

/** Public verification (called only by the card-verify edge function with the service key). */
create or replace function card_verify(p_token text) returns jsonb language plpgsql security definer set search_path = public as $$
declare parts text[] := string_to_array(coalesce(p_token, ''), '.'); c cards; m text; w bigint;
begin
  if array_length(parts, 1) <> 4 or parts[1] !~ '^[0-9a-f]{32}$' or parts[2] !~ '^[0-9]{1,6}$' or parts[3] !~ '^(P0|D[0-9]{1,12})$' then
    return jsonb_build_object('valid', false); end if;
  select * into c from cards where id = (substr(parts[1],1,8) || '-' || substr(parts[1],9,4) || '-' || substr(parts[1],13,4) || '-'
    || substr(parts[1],17,4) || '-' || substr(parts[1],21))::uuid;
  if c.id is null or parts[2]::int <> c.qr_version
     or card_sig(c.institution_code, c.id::text || '|' || c.qr_version || '|' || parts[3]) <> parts[4] then
    return jsonb_build_object('valid', false); end if;
  m := substr(parts[3], 1, 1);
  if m = 'D' then
    w := substr(parts[3], 2)::bigint;
    if abs(floor(extract(epoch from now()) / 60)::bigint - w) > 2 then return jsonb_build_object('valid', false, 'reason', 'expired_code'); end if;
  end if;
  if c.status <> 'active' or (c.expires_on is not null and c.expires_on < current_date)
     or not exists (select 1 from person_records r where r.id = c.record_id and r.status = 'active') then
    return jsonb_build_object('valid', false, 'reason', 'card_not_active'); end if;
  return jsonb_build_object('valid', true, 'full_name', c.snapshot->>'full_name', 'full_name_en', c.snapshot->>'full_name_en',
    'category', (c.snapshot->>'category')::int, 'institution', (select name from institutions where code = c.institution_code),
    'photo', (select f.path from person_photos f where f.person_id = c.person_id and f.replaced_at is null), 'digital', m = 'D');
end $$;

-- ---------- NFC ----------
create or replace function card_bind_nfc(p_card uuid, p_uid text) returns void language plpgsql security definer set search_path = public as $$
declare c cards; u text := upper(regexp_replace(coalesce(p_uid, ''), '[^0-9A-Fa-f]', '', 'g')); h text;
begin
  select * into c from cards where id = p_card for update;
  if c.id is null or not inst_cards(c.institution_code) then raise exception 'not allowed'; end if;
  if c.status not in ('pending','active') then raise exception 'NFC is bound only to a pending or active card'; end if;
  if length(u) not between 8 and 20 then raise exception 'the chip identifier: 8 to 20 hexadecimal characters'; end if;
  h := encode(extensions.digest(c.institution_code || ':' || u, 'sha256'), 'hex');
  if exists (select 1 from card_credentials where institution_code = c.institution_code and uid_hash = h and status = 'active') then
    raise exception 'this chip is already bound to another active card'; end if;
  if exists (select 1 from card_credentials where card_id = p_card and status = 'active') then
    raise exception 'the card already has a chip: release it first'; end if;
  insert into card_credentials(institution_code, card_id, uid_hash, uid_last4) values (c.institution_code, p_card, h, right(u, 4));
  if not ('nfc' = any (c.kinds)) then update cards set kinds = kinds || 'nfc'::text where id = p_card; end if;
  perform card_event(c, c.status, 'NFC_BOUND', '…' || right(u, 4));
end $$;

create or replace function card_release_nfc(p_card uuid, p_reason text) returns void language plpgsql security definer set search_path = public as $$
declare c cards;
begin
  select * into c from cards where id = p_card;
  if c.id is null or not inst_cards(c.institution_code) then raise exception 'not allowed'; end if;
  if coalesce(length(trim(p_reason)), 0) < 3 then raise exception 'give the reason'; end if;
  update card_credentials set status = 'revoked', revoked_at = now(), revoke_reason = trim(p_reason) where card_id = p_card and status = 'active';
  if not found then raise exception 'the card has no chip'; end if;
  perform card_event(c, c.status, 'NFC_REVOKED', p_reason);
end $$;

-- a closed card releases its chip
create or replace function cards_release_on_close() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status in ('lost','cancelled','expired','replaced') and new.status is distinct from old.status then
    update card_credentials set status = 'revoked', revoked_at = now(), revoke_reason = 'card ' || new.status
    where card_id = new.id and status = 'active';
  end if;
  return new;
end $$;
drop trigger if exists cards_release_nfc on cards;
create trigger cards_release_nfc after update of status on cards for each row execute function cards_release_on_close();

revoke execute on function card_sig(char, text), card_token(cards, text), card_verify(text), cards_release_on_close() from public, anon, authenticated;
revoke execute on function card_qr_token(uuid), card_renew_qr(uuid, text), my_digital_cards(), card_bind_nfc(uuid, text),
  card_release_nfc(uuid, text) from public, anon;
grant execute on function card_qr_token(uuid), card_renew_qr(uuid, text), my_digital_cards(), card_bind_nfc(uuid, text),
  card_release_nfc(uuid, text) to authenticated;
grant execute on all functions in schema public to service_role;
