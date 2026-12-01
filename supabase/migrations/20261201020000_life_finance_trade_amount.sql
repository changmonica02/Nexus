begin;

-- Accept exact net settlement amounts while retaining legacy price/fee records.
-- Preserve all unrelated validation and permissions.
do $migration$
declare
  definition text := pg_get_functiondef('public.validate_life_finance(uuid)'::regprocedure);
  previous text := $match$when 'trade' then coalesce(r.payload->>'price','') !~ '^[0-9]{1,24}$'
          or coalesce(r.payload->>'fee','') !~ '^[0-9]{1,24}$' or coalesce(r.payload->>'instrument','') = ''$match$;
  replacement text := $match$when 'trade' then
          (case when r.payload ? 'amount' then
            jsonb_typeof(r.payload->'amount') is distinct from 'string'
            or coalesce(r.payload->>'amount','') !~ '^[0-9]{1,24}$'
          else coalesce(r.payload->>'price','') !~ '^[0-9]{1,24}$'
            or coalesce(r.payload->>'fee','') !~ '^[0-9]{1,24}$' end)
          or coalesce(r.payload->>'instrument','') = ''$match$;
begin
  if strpos(definition, previous) = 0 then
    raise exception 'Unexpected finance trade validation definition';
  end if;
  execute replace(definition, previous, replacement);
end
$migration$;

commit;
