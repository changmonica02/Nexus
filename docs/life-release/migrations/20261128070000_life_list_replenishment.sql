begin;
alter table public.life_items add column replenishment jsonb;
alter table public.life_stock_events add column shopping_id text;
alter table public.life_stock_events add foreign key(owner_id,shopping_id) references public.life_items(owner_id,id);
create index life_stock_shopping_lot on public.life_stock_events(owner_id,shopping_id,lot_id) where shopping_id is not null;
create function public.life_purchased_count(r jsonb) returns numeric language sql immutable set search_path=pg_catalog as $$
 select coalesce(sum((entry->>'quantity')::numeric),0) from jsonb_array_elements(r->'receipts') entry
 where not(coalesce(r->'reversals','[]'::jsonb) ? (entry->>'id'))
$$;
create unique index life_active_restock on public.life_items(owner_id,list_id,(replenishment->>'source'))
 where deleted_at is null and replenishment->>'cancelled'='false' and public.life_purchased_count(replenishment)<(replenishment->>'planned')::numeric;

create function public.check_life_purchase() returns trigger language plpgsql set search_path=pg_catalog,public as $$
declare r jsonb:=new.replenishment; prior jsonb; entry jsonb; receipt_id text; receipt_count integer; reversed boolean;
begin
 if tg_op='UPDATE' then prior:=old.replenishment;end if;
 if r is null and prior is null then return new;end if;
 if r is null or jsonb_typeof(r->'source') is distinct from 'string' or not exists(
  select from public.life_items i where i.owner_id=new.owner_id and i.id=r->>'source' and i.list_id<>new.list_id)
  or jsonb_typeof(r->'planned') is distinct from 'number' or (r->>'planned') !~ '^[1-9][0-9]{0,5}$'
  or jsonb_typeof(r->'cancelled') is distinct from 'boolean' or jsonb_typeof(r->'receipts') is distinct from 'array'
  or length(trim(coalesce(r->>'unit',''))) not between 1 and 20
  then raise exception 'Invalid replenishment'; end if;
 if prior is not null and (prior->'source'<>r->'source' or (select exists(
   select from jsonb_array_elements(prior->'receipts') with ordinality e(v,n) where v is distinct from r->'receipts'->(n::int-1)))
   or not(coalesce(r->'reversals','[]') @> coalesce(prior->'reversals','[]'))
   or (prior->>'cancelled'='true' and r->'receipts'<>prior->'receipts')) then raise exception 'Purchase history is immutable';end if;
 if public.life_purchased_count(r)>(r->>'planned')::numeric then raise exception 'Purchase exceeds planned quantity';end if;
 if exists(select from jsonb_array_elements(r->'receipts') e group by e->>'id' having count(*)>1)
   or exists(select from jsonb_array_elements_text(coalesce(r->'reversals','[]')) v where not exists(select from jsonb_array_elements(r->'receipts') e where e->>'id'=v))
   then raise exception 'Invalid receipt IDs';end if;
 for entry in select value from jsonb_array_elements(r->'receipts') loop
  receipt_id:=entry->>'id';
  if nullif(receipt_id,'') is null or jsonb_typeof(entry->'quantity') is distinct from 'number'
    or (entry->>'quantity') !~ '^[1-9][0-9]{0,5}$' or jsonb_typeof(entry->'stocked') is distinct from 'boolean'
    or (entry->>'date')::date is null or (entry->>'price' is null)<>(entry->>'currency' is null)
    or (entry->>'price' is not null and ((entry->>'price') !~ '^[0-9]{1,14}(\.[0-9]{1,4})?$' or (entry->>'currency') !~ '^[A-Z]{3}$'))
    then raise exception 'Invalid purchase receipt';end if;
  if (entry->>'stocked')::boolean then
   select count(*) into receipt_count from public.life_stock_events where owner_id=new.owner_id and shopping_id=new.id and sequence=1 and lot_id=receipt_id
    and item_id=r->>'source' and purchased_on=(entry->>'date')::date and price is not distinct from entry->>'price' and currency is not distinct from entry->>'currency';
   if receipt_count<>(entry->>'quantity')::integer then raise exception 'Purchase lot does not match receipt';end if;
   reversed:=coalesce(r->'reversals','[]') ? receipt_id;
   if reversed and (select count(*) from public.life_stock_events where owner_id=new.owner_id and shopping_id=new.id and lot_id=receipt_id and sequence=2 and action='discard' and note='撤銷購入')<>receipt_count then raise exception 'Purchase lot already used'; end if;
  end if;
 end loop;
 return new;
end $$;
create constraint trigger life_purchase_integrity after insert or update on public.life_items deferrable initially deferred for each row execute function public.check_life_purchase();

create function public.check_life_purchase_lot() returns trigger language plpgsql set search_path=pg_catalog,public as $$
declare r jsonb; entry jsonb;
begin
 if new.shopping_id is null then
  if new.sequence>1 and exists(select from public.life_stock_events where owner_id=new.owner_id and container_id=new.container_id and sequence=1 and shopping_id is not null) then raise exception 'Purchase link changed';end if;
  return new;
 end if;
 select replenishment into r from public.life_items where owner_id=new.owner_id and id=new.shopping_id;
 select e into entry from jsonb_array_elements(r->'receipts') e where e->>'id'=new.lot_id;
 if entry is null or entry->>'stocked'<>'true' or new.item_id<>r->>'source'
   or (select count(*) from public.life_stock_events where owner_id=new.owner_id and shopping_id=new.shopping_id and lot_id=new.lot_id and sequence=1)<>(entry->>'quantity')::int
   or not exists(select from public.life_stock_events where owner_id=new.owner_id and container_id=new.container_id and sequence=1 and shopping_id=new.shopping_id)
   then raise exception 'Invalid purchase lot';end if;
 if coalesce(r->'reversals','[]') ? new.lot_id and new.sequence>1 and not(new.sequence=2 and new.action='discard' and new.note='撤銷購入') then raise exception 'Purchase already reversed'; end if;
 return new;
end $$;
create constraint trigger life_purchase_lot_integrity after insert on public.life_stock_events deferrable initially deferred for each row execute function public.check_life_purchase_lot();

do $migration$
declare definition text:=pg_get_functiondef('public.apply_workspace_operations(jsonb)'::regprocedure);
begin
 definition:=replace(definition,$$'sort_order','stock_preferences']$$,$$'sort_order','stock_preferences','replenishment']$$);
 definition:=replace(definition,$$'currency','used_at']$$,$$'currency','used_at','shopping_id']$$);
 if strpos(definition,$$'stock_preferences','replenishment']$$)=0 or strpos(definition,$$'used_at','shopping_id']$$)=0 then raise exception 'Inventory RPC schema mismatch';end if;
 execute definition;
end $migration$;
commit;
