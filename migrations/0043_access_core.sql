-- uhub 0043: cards phase 3 (docs/cards 04, 05) — access control. Zones (campus > building > floor > area) and access points,
-- the devices that read cards (each with its own secret token, kept only as a hash), entry policies per category (data, not
-- code), individual exceptions with dates, the access events (deduplicated; kept 12 months then reduced to counts — C5),
-- and the synchronisation version: every change that affects who may enter raises the institution's version, and each
-- device acknowledges the version it has applied, so the screens can show whether a cancellation has reached the doors.

create table if not exists access_zones (
  id               uuid primary key default gen_random_uuid(),
  institution_code char(3) not null references institutions(code),
  parent_id        uuid references access_zones(id),
  kind             text not null check (kind in ('campus','building','floor','area','lab','library','admin','staff','elevator')),
  code             text not null check (code ~ '^[A-Za-z0-9-]{1,20}$'),
  name_ar          text not null check (length(trim(name_ar)) between 2 and 120),
  active           boolean not null default true,
  unique (institution_code, code)
);
create table if not exists devices (
  id               uuid primary key default gen_random_uuid(),
  institution_code char(3) not null references institutions(code),
  name             text not null check (length(trim(name)) between 2 and 120),
  kind             text not null check (kind in ('reader','door_controller','elevator_controller')),
  vendor           text check (vendor is null or length(vendor) <= 80),
  adapter          text not null default 'generic',
  token_hash       text not null unique,
  active           boolean not null default true,
  last_seen        timestamptz,
  acked_version    bigint not null default 0,
  acked_at         timestamptz,
  created_at       timestamptz not null default now()
);
create table if not exists access_points (
  id                uuid primary key default gen_random_uuid(),
  institution_code  char(3) not null references institutions(code),
  zone_id           uuid not null references access_zones(id),
  name              text not null check (length(trim(name)) between 2 and 120),
  kind              text not null check (kind in ('gate','door','turnstile','elevator_reader')),
  direction_capable boolean not null default false,
  device_id         uuid references devices(id),
  active            boolean not null default true
);
create table if not exists access_rules (
  id               uuid primary key default gen_random_uuid(),
  institution_code char(3) not null references institutions(code),
  category         smallint not null check (category between 1 and 4),
  zone_id          uuid not null references access_zones(id),
  days             smallint[] not null default '{0,1,2,3,4}' check (days <@ array[0,1,2,3,4,5,6]::smallint[] and days <> '{}'),
  from_time        time not null default '00:00',
  to_time          time not null default '23:59',
  active           boolean not null default true,
  created_at       timestamptz not null default now(),
  check (from_time < to_time)
);
create table if not exists access_grants (
  id               uuid primary key default gen_random_uuid(),
  institution_code char(3) not null references institutions(code),
  person_id        uuid not null references persons(id),
  zone_id          uuid not null references access_zones(id),
  days             smallint[] not null default '{0,1,2,3,4,5,6}' check (days <@ array[0,1,2,3,4,5,6]::smallint[] and days <> '{}'),
  from_time        time not null default '00:00',
  to_time          time not null default '23:59',
  valid_from       date not null default current_date,
  valid_to         date not null,
  reason_code      text not null check (reason_code in ('MOBILITY','HEALTH_TEMP','DUTY','EVENT','OTHER')),
  approved_by      text not null check (length(trim(approved_by)) between 2 and 120),
  approval_ref     text check (approval_ref is null or length(approval_ref) <= 60),
  status           text not null default 'active' check (status in ('active','revoked','expired')),
  created_by       uuid references persons(id) default current_person_id(),
  created_at       timestamptz not null default now(),
  check (valid_to >= valid_from), check (from_time < to_time)
);
create table if not exists access_events (
  id               bigint generated always as identity primary key,
  institution_code char(3) not null references institutions(code),
  device_id        uuid not null references devices(id),
  point_id         uuid references access_points(id),
  card_id          uuid references cards(id),
  person_id        uuid references persons(id),
  at               timestamptz not null,
  direction        text not null default 'unknown' check (direction in ('in','out','unknown')),
  result           text not null check (result in ('allow','deny')),
  deny_reason      text,
  device_event_id  text not null check (length(device_event_id) between 1 and 80),
  received_at      timestamptz not null default now(),
  unique (device_id, device_event_id)
);
create index if not exists access_events_inst_at on access_events(institution_code, at desc);
create index if not exists access_events_person on access_events(person_id, at desc);
create table if not exists access_event_counts (
  institution_code char(3) not null references institutions(code),
  day              date not null,
  point_id         uuid,
  result           text not null,
  n                bigint not null,
  primary key (institution_code, day, point_id, result)
);
create table if not exists access_sync (
  institution_code char(3) primary key references institutions(code),
  version          bigint not null default 1,
  changed_at       timestamptz not null default now()
);
alter table cards add column if not exists sync_version bigint not null default 0;

-- ---------- every change that affects entry raises the institution's version ----------
create or replace function access_bump(p_inst char(3)) returns bigint language plpgsql security definer set search_path = public as $$
declare v bigint;
begin
  insert into access_sync(institution_code) values (p_inst)
  on conflict (institution_code) do update set version = access_sync.version + 1, changed_at = now() returning version into v;
  return v;
end $$;
create or replace function access_changed() returns trigger language plpgsql security definer set search_path = public as $$
declare v bigint := access_bump(coalesce(new.institution_code, old.institution_code));
begin
  if tg_table_name = 'cards' then update cards set sync_version = v where id = new.id;
  elsif tg_table_name = 'card_credentials' then update cards set sync_version = v where id = new.card_id; end if;
  return coalesce(new, old);
end $$;
drop trigger if exists cards_access_sync on cards;
create trigger cards_access_sync after insert or update of status on cards for each row execute function access_changed();
do $$
declare t text;
begin
  foreach t in array array['card_credentials','access_rules','access_grants','access_points','access_zones'] loop
    execute format('drop trigger if exists %I on %I', t || '_access_sync', t);
    execute format('create trigger %I after insert or update on %I for each row execute function access_changed()', t || '_access_sync', t);
  end loop;
end $$;

-- ---------- nothing is deleted; administrative changes are audited ----------
do $$
declare t text;
begin
  foreach t in array array['access_zones','devices','access_points','access_rules','access_grants'] loop
    execute format('drop trigger if exists %I on %I', t || '_no_delete', t);
    execute format('create trigger %I before delete on %I for each row execute function forbid_delete()', t || '_no_delete', t);
    execute format('drop trigger if exists %I on %I', t || '_audit', t);
    execute format('create trigger %I after insert or update on %I for each row execute function audit_row()', t || '_audit', t);
  end loop;
end $$;
drop trigger if exists access_events_no_update on access_events;
create trigger access_events_no_update before update on access_events for each row execute function forbid_update();

-- ---------- reading: the card office and the admin; the auditor reads; writes go through functions ----------
do $$
declare t text;
begin
  foreach t in array array['access_zones','devices','access_points','access_rules','access_grants','access_events',
                           'access_event_counts','access_sync'] loop
    execute format('alter table %I enable row level security', t);
    execute format('revoke all on %I from anon, authenticated', t);
    execute format('grant select on %I to authenticated', t);
    execute format('grant all on %I to service_role', t);
    execute format('drop policy if exists %I on %I', t || '_read', t);
    execute format('create policy %I on %I for select using (inst_cards(institution_code) or has_role(''auditor'', institution_code))',
                   t || '_read', t);
  end loop;
end $$;
revoke select on devices from authenticated;
grant select (id, institution_code, name, kind, vendor, adapter, active, last_seen, acked_version, acked_at, created_at) on devices to authenticated;
