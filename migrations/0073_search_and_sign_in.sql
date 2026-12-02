-- uhub 0073 (full review, December 2026 — docs/performance-2026-12.md):
--   1. Searching by part of a name or number (the students, teachers and people lists) had no index able to answer «contains»:
--      with hundreds of thousands of people every search would read them all. Trigram indexes (pg_trgm, the standard Postgres
--      way) answer «name contains …» and «number contains …» directly, whatever the size.
--   2. Sign-in guessing limits (0071), made fair: 10 failures for one number counted per address. Before, anyone who knew a
--      student's number could keep that student locked out by failing 10 times every 15 minutes; now such a person locks out
--      only their own address. A number tried from many addresses is still stopped after 50 failures in the window, and an
--      address after 100. Same functions, same arguments: the server function record-sign-in needs no change.
create extension if not exists pg_trgm with schema extensions;
create index if not exists persons_name_trgm on persons using gin (full_name extensions.gin_trgm_ops);
create index if not exists persons_uid_trgm on persons using gin (uid extensions.gin_trgm_ops);

create or replace function sign_in_allowed(p_number text, p_ip text) returns boolean
language sql stable security definer set search_path = public as $$
  with f as (select key, failures from sign_in_failures where window_start = sign_in_window()
             and key in ('n:' || p_number, 'na:' || p_number || '@' || coalesce(p_ip, ''), 'ip:' || coalesce(p_ip, '')))
  select coalesce((select failures from f where key = 'n:' || p_number), 0) < case when p_ip is null then 10 else 50 end
     and coalesce((select failures from f where key = 'na:' || p_number || '@' || coalesce(p_ip, '')), 0) < 10
     and coalesce((select failures from f where key = 'ip:' || coalesce(p_ip, '')), 0) < 100;
$$;

create or replace function sign_in_failed(p_number text, p_ip text) returns void
language sql volatile security definer set search_path = public as $$
  insert into sign_in_failures (key, window_start, failures)
  select k, sign_in_window(), 1 from unnest(array['n:' || p_number]
    || case when p_ip is null then '{}'::text[] else array['na:' || p_number || '@' || p_ip, 'ip:' || p_ip] end) k
  on conflict (key, window_start) do update set failures = sign_in_failures.failures + 1;
$$;
revoke execute on function sign_in_allowed(text, text), sign_in_failed(text, text) from public, anon, authenticated;
grant execute on function sign_in_allowed(text, text), sign_in_failed(text, text) to service_role;
