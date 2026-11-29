-- uhub 0008: institutions apply to open an account; the platform owner approves or rejects.
-- Anyone (not signed in) can submit a request. Only the platform owner can read and decide requests.

create table if not exists institution_requests (
  id              uuid primary key default gen_random_uuid(),
  institution_name text not null check (length(trim(institution_name)) between 3 and 200),
  gov             char(2) not null check (gov ~ '^(0[1-9]|1[0-9])$'),
  type            text not null check (type in ('university','institute','college','school')),
  contact_name    text not null check (length(trim(contact_name)) between 3 and 120),
  contact_email   text not null check (contact_email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' and length(contact_email) <= 200),
  contact_phone   text not null check (contact_phone ~ '^[0-9+ ]{7,20}$'),
  message         text check (message is null or length(message) <= 2000),
  status          text not null default 'pending' check (status in ('pending','approved','rejected')),
  decided_by      uuid references persons(id),
  decided_at      timestamptz,
  decision_note   text,
  institution_code char(3) references institutions(code),
  created_at      timestamptz not null default now()
);

-- anti-spam: at most 3 pending requests per e-mail in 24 hours, 200 pending requests in total
create or replace function limit_institution_requests() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from institution_requests where lower(contact_email) = lower(new.contact_email)
        and created_at > now() - interval '24 hours') >= 3 then
    raise exception 'too many requests from this e-mail, try again tomorrow';
  end if;
  if (select count(*) from institution_requests where status = 'pending') >= 200 then
    raise exception 'request queue is full, try again later';
  end if;
  return new;
end $$;
drop trigger if exists institution_requests_limit on institution_requests;
create trigger institution_requests_limit before insert on institution_requests
  for each row execute function limit_institution_requests();

alter table institution_requests enable row level security;
revoke all on institution_requests from anon, authenticated;
grant insert (institution_name, gov, type, contact_name, contact_email, contact_phone, message)
  on institution_requests to anon, authenticated;
grant select on institution_requests to authenticated;
grant all on institution_requests to service_role;

-- anyone may submit a new pending request; nobody but the owner may read requests
create policy ireq_insert on institution_requests for insert to anon, authenticated
  with check (status = 'pending' and decided_by is null and institution_code is null and decision_note is null);
create policy ireq_select on institution_requests for select to authenticated using (is_platform_owner());

-- owner approves: creates the institution with the chosen code and links it to the request
create or replace function approve_institution_request(p_request uuid, p_code char)
returns void language plpgsql security definer set search_path = public as $$
declare r institution_requests;
begin
  if not is_platform_owner() then raise exception 'only the platform owner can decide requests'; end if;
  select * into r from institution_requests where id = p_request for update;
  if not found then raise exception 'request not found'; end if;
  if r.status <> 'pending' then raise exception 'request already decided'; end if;
  perform create_institution(p_code, r.institution_name, r.gov, r.type);
  update institution_requests set status = 'approved', decided_by = current_person_id(), decided_at = now(),
    institution_code = p_code where id = p_request;
  perform log_audit('institution.request_approved', p_code, jsonb_build_object('name', r.institution_name), p_code);
end $$;

-- owner rejects with a reason
create or replace function reject_institution_request(p_request uuid, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
declare r institution_requests;
begin
  if not is_platform_owner() then raise exception 'only the platform owner can decide requests'; end if;
  if coalesce(length(trim(p_reason)), 0) < 5 then raise exception 'a reason is required'; end if;
  select * into r from institution_requests where id = p_request for update;
  if not found then raise exception 'request not found'; end if;
  if r.status <> 'pending' then raise exception 'request already decided'; end if;
  update institution_requests set status = 'rejected', decided_by = current_person_id(), decided_at = now(),
    decision_note = trim(p_reason) where id = p_request;
  perform log_audit('institution.request_rejected', null, jsonb_build_object('name', r.institution_name, 'reason', trim(p_reason)), null);
end $$;

revoke execute on function approve_institution_request(uuid, char), reject_institution_request(uuid, text),
  limit_institution_requests() from public, anon;
grant execute on function approve_institution_request(uuid, char), reject_institution_request(uuid, text) to authenticated;
grant execute on function approve_institution_request(uuid, char), reject_institution_request(uuid, text),
  limit_institution_requests() to service_role;
