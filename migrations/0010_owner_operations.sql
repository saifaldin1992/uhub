-- uhub 0010: owner operations — platform settings, payments, institution admins, notice removal,
-- and an (opt-in) policy that restricts institutions whose subscription has expired.
-- Additive only: compatible with the previous app version.

-- ---------- platform settings (one row) ----------
create table if not exists platform_settings (
  id                    boolean primary key default true check (id),
  join_requests_open    boolean not null default true,
  support_email         text,
  support_phone         text,
  maintenance_message   text check (maintenance_message is null or length(maintenance_message) <= 500),
  expiry_grace_days     int check (expiry_grace_days is null or expiry_grace_days between 0 and 90),  -- null = off
  updated_by            uuid references persons(id),
  updated_at            timestamptz not null default now()
);
insert into platform_settings(id) values (true) on conflict (id) do nothing;

alter table platform_settings enable row level security;
revoke all on platform_settings from anon, authenticated;
grant select on platform_settings to anon, authenticated;   -- public: join form state, support contact, maintenance notice
grant all on platform_settings to service_role;
drop policy if exists settings_select on platform_settings;
create policy settings_select on platform_settings for select to anon, authenticated using (true);

create or replace function owner_update_settings(p_join_open boolean, p_email text, p_phone text,
                                                 p_maintenance text, p_grace int)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not is_platform_owner() then raise exception 'only the platform owner can change platform settings'; end if;
  if nullif(trim(p_email), '') is not null and trim(p_email) !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'invalid e-mail'; end if;
  update platform_settings set join_requests_open = coalesce(p_join_open, true),
    support_email = nullif(trim(p_email), ''), support_phone = nullif(trim(p_phone), ''),
    maintenance_message = nullif(trim(p_maintenance), ''), expiry_grace_days = p_grace,
    updated_by = current_person_id(), updated_at = now()
  where id;
  perform log_audit('platform.settings_changed', null,
    jsonb_build_object('join_requests_open', p_join_open, 'expiry_grace_days', p_grace), null);
end $$;

-- join requests are refused while the owner has closed them
create or replace function join_requests_must_be_open() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not coalesce((select join_requests_open from platform_settings where id), true) then
    raise exception 'join requests are closed';
  end if;
  return new;
end $$;
drop trigger if exists institution_requests_open on institution_requests;
create trigger institution_requests_open before insert on institution_requests
  for each row execute function join_requests_must_be_open();

-- ---------- payments (owner only) ----------
create table if not exists payments (
  id                uuid primary key default gen_random_uuid(),
  institution_code  char(3) not null references institutions(code),
  amount_iqd        numeric(14,0) not null check (amount_iqd > 0),
  paid_on           date not null default current_date,
  method            text not null default 'transfer' check (method in ('cash','transfer','card','other')),
  reference         text check (reference is null or length(reference) <= 120),
  notes             text check (notes is null or length(notes) <= 500),
  voided_at         timestamptz,
  void_reason       text,
  recorded_by       uuid references persons(id),
  created_at        timestamptz not null default now()
);
create index if not exists payments_institution_idx on payments(institution_code, paid_on desc);

alter table payments enable row level security;
revoke all on payments from anon, authenticated;
grant select on payments to authenticated;
grant all on payments to service_role;
drop policy if exists payments_select on payments;
create policy payments_select on payments for select to authenticated using (is_platform_owner());

create or replace function owner_record_payment(p_code char, p_amount numeric, p_paid_on date, p_method text,
                                                p_reference text, p_notes text)
returns uuid language plpgsql security definer set search_path = public as $$
declare pid uuid;
begin
  if not is_platform_owner() then raise exception 'only the platform owner can record payments'; end if;
  if not exists (select 1 from institutions where code = p_code) then raise exception 'institution not found'; end if;
  insert into payments(institution_code, amount_iqd, paid_on, method, reference, notes, recorded_by)
  values (p_code, p_amount, coalesce(p_paid_on, current_date), coalesce(p_method, 'transfer'),
          nullif(trim(p_reference), ''), nullif(trim(p_notes), ''), current_person_id())
  returning id into pid;
  perform log_audit('institution.payment_recorded', p_code,
    jsonb_build_object('amount_iqd', p_amount, 'paid_on', p_paid_on, 'method', p_method), p_code);
  return pid;
end $$;

-- payments are never deleted; a wrong entry is voided with a reason
create or replace function owner_void_payment(p_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
declare inst char(3);
begin
  if not is_platform_owner() then raise exception 'only the platform owner can void payments'; end if;
  if coalesce(length(trim(p_reason)), 0) < 5 then raise exception 'a reason is required'; end if;
  update payments set voided_at = now(), void_reason = trim(p_reason)
  where id = p_id and voided_at is null returning institution_code into inst;
  if inst is null then raise exception 'payment not found or already voided'; end if;
  perform log_audit('institution.payment_voided', inst, jsonb_build_object('reason', trim(p_reason)), inst);
end $$;

-- ---------- institution admins (the owner manages the accounts it created) ----------
create or replace function owner_institution_admins(p_code char)
returns table(person_id uuid, uid char(16), full_name text, must_change_password boolean, is_active boolean, granted_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_platform_owner() then raise exception 'only the platform owner can list institution admins'; end if;
  return query
    select p.id, p.uid, p.full_name, p.must_change_password, p.is_active, ra.granted_at
    from role_assignments ra join persons p on p.id = ra.person_id
    where ra.role = 'university_admin' and ra.scope_type = 'university' and ra.scope_code = p_code and ra.revoked_at is null
    order by ra.granted_at;
end $$;

create or replace function owner_revoke_admin(p_code char, p_person uuid, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
declare who char(16);
begin
  if not is_platform_owner() then raise exception 'only the platform owner can revoke institution admins'; end if;
  if coalesce(length(trim(p_reason)), 0) < 5 then raise exception 'a reason is required'; end if;
  update role_assignments set revoked_at = now()
  where person_id = p_person and role = 'university_admin' and scope_type = 'university'
    and scope_code = p_code and revoked_at is null;
  if not found then raise exception 'admin not found'; end if;
  select uid into who from persons where id = p_person;
  perform log_audit('institution.admin_revoked', p_code, jsonb_build_object('uid', who, 'reason', trim(p_reason)), p_code);
end $$;

-- ---------- notices can be removed ----------
create or replace function owner_delete_notice(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare t text;
begin
  if not is_platform_owner() then raise exception 'only the platform owner can remove notices'; end if;
  delete from platform_notices where id = p_id returning title into t;
  if t is null then raise exception 'notice not found'; end if;
  perform log_audit('platform.notice_deleted', null, jsonb_build_object('title', t), null);
end $$;

-- ---------- subscription expiry policy (off until the owner sets a grace period) ----------
create or replace function apply_subscription_policy()
returns int language plpgsql security definer set search_path = public as $$
declare grace int; n int := 0; r record;
begin
  select expiry_grace_days into grace from platform_settings where id;
  if grace is null then return 0; end if;
  for r in
    select s.institution_code from subscriptions s join institutions i on i.code = s.institution_code
    where s.ends_on is not null and s.ends_on + grace < current_date
      and s.status <> 'cancelled' and i.status = 'active'
  loop
    update institutions set status = 'restricted' where code = r.institution_code;
    update subscriptions set status = 'past_due', updated_at = now() where institution_code = r.institution_code;
    perform log_audit('institution.status_changed', r.institution_code,
      jsonb_build_object('status', 'restricted', 'reason', 'انتهاء الاشتراك (تلقائي)'), r.institution_code);
    n := n + 1;
  end loop;
  return n;
end $$;

create or replace function owner_apply_subscription_policy() returns int
language plpgsql security definer set search_path = public as $$
begin
  if not is_platform_owner() then raise exception 'only the platform owner can run the subscription policy'; end if;
  return apply_subscription_policy();
end $$;

-- daily run at 00:15 UTC (03:15 Baghdad)
create extension if not exists pg_cron;
select cron.schedule('uhub-subscription-policy', '15 0 * * *', 'select public.apply_subscription_policy()');

-- ---------- execution rights ----------
revoke execute on function owner_update_settings(boolean, text, text, text, int), join_requests_must_be_open(),
  owner_record_payment(char, numeric, date, text, text, text), owner_void_payment(uuid, text),
  owner_institution_admins(char), owner_revoke_admin(char, uuid, text), owner_delete_notice(uuid),
  apply_subscription_policy(), owner_apply_subscription_policy() from public, anon;
revoke execute on function apply_subscription_policy() from authenticated;
grant execute on function owner_update_settings(boolean, text, text, text, int),
  owner_record_payment(char, numeric, date, text, text, text), owner_void_payment(uuid, text),
  owner_institution_admins(char), owner_revoke_admin(char, uuid, text), owner_delete_notice(uuid),
  owner_apply_subscription_policy() to authenticated;
grant execute on all functions in schema public to service_role;
