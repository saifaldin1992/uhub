-- uhub 0071 (performance and protection plan, phase 4): guessing passwords on the sign-in with a record number is slowed down.
-- Every sign-in with a number goes through the record-sign-in server function, so Supabase Auth sees the server function's address,
-- not the person's: its own per-address limit cannot tell one guesser from thousands of students. The function now counts failed
-- attempts itself, in 15-minute windows:
--   - per number typed: after 10 failures in the window, that number is refused until the window ends;
--   - per person's address (as Cloudflare reports it): after 100 failures in the window, that address is refused until it ends.
-- Any number typed is counted, whether it exists or not, so the refusal tells nothing about which numbers exist. A correct password
-- does not clear the count. Only the server function (service role) can read or write these counts. Nothing is ever deleted: a row
-- is one key in one window.
create table if not exists sign_in_failures (
  key text not null,                        -- 'n:<number>' or 'ip:<address>'
  window_start timestamptz not null,        -- the start of the 15-minute window
  failures int not null default 0,
  primary key (key, window_start)
);
alter table sign_in_failures enable row level security;   -- no policy: only the service role (the server function) reaches it
revoke all on sign_in_failures from anon;
revoke all on sign_in_failures from authenticated;

create or replace function sign_in_window() returns timestamptz language sql stable set search_path = public as
  $$ select date_bin('15 minutes', now(), timestamptz '2000-01-01') $$;

/** May this number be tried from this address now? */
create or replace function sign_in_allowed(p_number text, p_ip text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select failures from sign_in_failures where key = 'n:' || p_number and window_start = sign_in_window()), 0) < 10
     and (p_ip is null or coalesce((select failures from sign_in_failures where key = 'ip:' || p_ip and window_start = sign_in_window()), 0) < 100);
$$;

/** Counts one failed attempt for the number and the address. */
create or replace function sign_in_failed(p_number text, p_ip text) returns void
language sql volatile security definer set search_path = public as $$
  insert into sign_in_failures (key, window_start, failures)
  select k, sign_in_window(), 1 from unnest(array['n:' || p_number] || case when p_ip is null then '{}'::text[] else array['ip:' || p_ip] end) k
  on conflict (key, window_start) do update set failures = sign_in_failures.failures + 1;
$$;

revoke execute on function sign_in_window(), sign_in_allowed(text, text), sign_in_failed(text, text) from public, anon, authenticated;
grant execute on function sign_in_window(), sign_in_allowed(text, text), sign_in_failed(text, text) to service_role;
