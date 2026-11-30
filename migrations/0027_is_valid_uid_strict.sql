-- uhub 0027: is_valid_uid skips an empty number (STRICT), so a person can be created before the record number is issued
-- (0024 made persons.uid optional; without STRICT the Luhn loop failed on NULL).
create or replace function is_valid_uid(u text) returns boolean language sql immutable strict set search_path = public as $$
  select (u ~ '^[0-9]{16}$' and luhn_check(substr(u, 1, 15)) = substr(u, 16, 1)::int)
      or (u ~ '^[0-9]{18}$' and damm_valid(u));
$$;
