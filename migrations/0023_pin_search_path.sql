-- uhub 0023: pin the search_path of helper functions added in 0019 and 0022 (Supabase security advisor:
-- "function_search_path_mutable"). No behaviour change.
alter function reserved_slug(text) set search_path = public;
alter function institution_type_digit(text, text) set search_path = public;
alter function forbid_delete() set search_path = public;
alter function forbid_update() set search_path = public;
