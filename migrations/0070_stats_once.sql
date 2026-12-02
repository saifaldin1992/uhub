-- uhub 0070 (performance plan, phase 3): the statistics screen (sis_stats) decides which number categories the caller may see
-- ONCE, instead of asking can_see_category(...) for every number of the institution (each time finding the caller's roles again).
-- 3.3 s on staging for an institution of a few thousand numbers. The rule is the same: the categories are the digits 0-9 (the
-- 5th digit of every record number, by the numbering standard), and a number is counted exactly when can_see_category(institution,
-- its category) is true, as before. Checked on staging by comparing the result for every kind of account before and after.
-- The function body is edited in place (as in 0054), so every other line stays exactly as it is.
do $$
declare d text := pg_get_functiondef('sis_stats'::regproc);
begin
  if position('seen_categories' in d) = 0 then
    d := replace(d, E'  res jsonb;\n', E'  res jsonb;\n  seen_categories smallint[] := array(select c::smallint from generate_series(0, 9) c where can_see_category(p_inst, c::smallint));\n');
    d := replace(d, 'where r0.institution_code = p_inst and can_see_category(p_inst, r0.category))',
      'where r0.institution_code = p_inst and r0.category = any (seen_categories))');
    if position('r0.category = any (seen_categories)' in d) = 0 or position('seen_categories smallint[]' in d) = 0 then
      raise exception 'sis_stats did not match';
    end if;
    execute d;
  end if;
end $$;
