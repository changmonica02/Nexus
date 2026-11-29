begin;
do $migration$
declare definition text:=pg_get_functiondef('public.apply_workspace_operations(jsonb)'::regprocedure);
begin
 definition:=replace(definition,$$then raise exception 'Cross-list move forbidden';end if;$$,$$
 then
  if entity<>'life_items' or op->>'move_from_list' is distinct from current_row->>'list_id' then raise exception 'Cross-list move forbidden';end if;
  if exists(select from public.life_stock_events s where s.owner_id=actor and s.item_id=entity_id)
   and not exists(select from public.life_lists l where l.owner_id=actor and l.id=op->'value'->>'list_id' and l.configuration->>'inventory'='true')
   then raise exception 'Inventory capability required at destination';end if;
 end if;$$);
 if strpos(definition,'Inventory capability required at destination')=0 then raise exception 'Workspace RPC schema mismatch';end if;
 execute definition;
end $migration$;
commit;
