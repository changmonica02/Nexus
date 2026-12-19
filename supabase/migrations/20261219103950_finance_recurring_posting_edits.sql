-- Keep the immutable shared event as the billing and participant history.
-- A user can change or delete its own canonical cash posting.
do $migration$
declare
  definition text := pg_get_functiondef('public.validate_shared_finance(uuid)'::regprocedure);
  anchor text := '   if delta is null then';
begin
  if (length(definition)-length(replace(definition,anchor,''))) <> length(anchor)
     or position('Unexpected shared cash transaction' in definition)=0 then
    raise exception 'Unexpected shared finance validator';
  end if;
  execute replace(definition,anchor,$override$
   if delta is not null and exists(
     select 1 from public.life_finance_records f
     where f.owner_id=actor and f.kind='transaction'
       and f.id='subscription:'||p.id||'|shared|'||e.id
       and f.payload->>'source'=p.id||'|shared|'||e.id
       and (f.deleted_at is not null or f.payload->'cashOverride'='true'::jsonb)
   ) then continue; end if;
$override$||anchor);
end $migration$;

do $migration$
declare
  definition text := pg_get_functiondef('public.guard_shared_finance_event()'::regprocedure);
  anchor text := $old$    if new.deleted_at is distinct from old.deleted_at or new.kind is distinct from old.kind
      or (new.payload - 'category') is distinct from (old.payload - 'category') then
      raise exception 'Shared cash history is immutable';
    end if;$old$;
begin
  if (length(definition)-length(replace(definition,anchor,''))) <> length(anchor) then
    raise exception 'Unexpected shared finance history guard';
  end if;
  execute replace(definition,anchor,$new$    if new.kind is distinct from old.kind
      or new.payload->>'source' is distinct from old.payload->>'source'
      or ((new.payload - 'category') is distinct from (old.payload - 'category')
          and new.payload->'cashOverride' is distinct from 'true'::jsonb) then
      raise exception 'Shared cash history is immutable';
    end if;$new$);
end $migration$;
