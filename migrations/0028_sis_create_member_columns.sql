-- uhub 0028: in sis_create_member the result column "person_id" clashed with table columns of the same name
-- (ON CONFLICT targets); the function now prefers the table column.
do $$
declare d text;
begin
  select pg_get_functiondef('sis_create_member'::regproc) into d;
  if position('#variable_conflict' in d) = 0 then
    execute replace(d, E'AS $function$\n', E'AS $function$\n#variable_conflict use_column\n');
  end if;
end $$;
