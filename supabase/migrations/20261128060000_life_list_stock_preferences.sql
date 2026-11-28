begin;
alter table public.life_items add column stock_preferences jsonb;
alter table public.life_stock_events add column used_at bigint check (used_at is null or (action='use' and used_at>0));

create function public.valid_life_stock_preferences(p jsonb) returns boolean
language plpgsql immutable set search_path=pg_catalog as $$
declare slot jsonb; k text; n numeric;
begin
  if jsonb_typeof(p) is distinct from 'object' or jsonb_typeof(p->'shortcuts') is distinct from 'array' then return false; end if;
  if jsonb_array_length(p->'shortcuts')<>2 or not(p ? 'container') then return false; end if;
  if p->'container'<>'null' and (jsonb_typeof(p->'container')<>'string' or length(p->>'container') not between 1 and 160) then return false; end if;
  for slot in select value from jsonb_array_elements(p->'shortcuts') loop
    if slot='null' then continue; end if;
    if jsonb_typeof(slot->'amount') is distinct from 'number' or jsonb_typeof(slot->'unit') is distinct from 'string' then return false; end if;
    n:=(slot->>'amount')::numeric;
    if n<=0 or n>1000000000 or trunc(n,6)<>n or length(trim(slot->>'unit')) not between 1 and 20 then return false; end if;
  end loop;
  foreach k in array array['afterOpeningDays','minimumContainers'] loop
    if p ? k then
      if jsonb_typeof(p->k)<>'number' then return false; end if;
      n:=(p->>k)::numeric;
      if trunc(n)<>n or n not between 0 and 100000 then return false; end if;
    end if;
  end loop;
  return octet_length(p::text)<=1000;
end $$;
alter table public.life_items add constraint valid_stock_preferences check(stock_preferences is null or public.valid_life_stock_preferences(stock_preferences));
do $migration$
declare definition text:=pg_get_functiondef('public.apply_workspace_operations(jsonb)'::regprocedure);
begin
 definition:=replace(definition,$$'attachment_ids','schema_version','sort_order']$$,$$'attachment_ids','schema_version','sort_order','stock_preferences']$$);
 definition:=replace(definition,$$'opened_on','state','note','price','currency']$$,$$'opened_on','state','note','price','currency','used_at']$$);
 if strpos(definition,$$'sort_order','stock_preferences']$$)=0 or strpos(definition,$$'currency','used_at']$$)=0 then raise exception 'Inventory RPC schema mismatch'; end if;
 execute definition;
end $migration$;
commit;
