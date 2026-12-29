-- Retain cancelled plan snapshots and shared events. Only live plan terms
-- and actual cash postings require a live wallet. No finance rows are changed.
begin;
do $patch$
declare
  definition text := pg_get_functiondef('public.validate_life_finance(uuid)'::regprocedure);
  anchor text := $old$where r.owner_id=actor and r.deleted_at is null and ref.id is not null$old$;
begin
  if (length(definition)-length(replace(definition,anchor,'')))<>length(anchor) then
    raise exception 'Unexpected finance relationship validator';
  end if;
  execute replace(definition,anchor,anchor||$new$
      and not (ref.kind='account' and r.kind='subscription' and coalesce(r.payload->'deleted'='true'::jsonb,false))
$new$);
end $patch$;

do $patch$
declare
  definition text := pg_get_functiondef('public.validate_shared_finance(uuid)'::regprocedure);
  anchor text := $old$if p.payload->>'scenario'='shared' and (s->>'payTotal')::boolean$old$;
begin
  if (length(definition)-length(replace(definition,anchor,'')))<>length(anchor) then
    raise exception 'Unexpected shared debit validator';
  end if;
  execute replace(definition,anchor,$new$if p.payload->>'scenario'='shared' and not coalesce(p.payload->'deleted'='true'::jsonb,false) and (s->>'payTotal')::boolean$new$);
end $patch$;

-- Include versioned, overridden and legacy terms in the same live relationship
-- check as the client. Historical deleted plans remain intact.
do $patch$
declare
  definition text := pg_get_functiondef('public.validate_life_finance(uuid)'::regprocedure);
  anchor text := 'perform public.validate_life_finance_settlements(actor);';
begin
  if (length(definition)-length(replace(definition,anchor,'')))<>length(anchor) then
    raise exception 'Unexpected finance validator';
  end if;
  execute replace(definition,anchor,$new$
  if exists (
    select 1 from public.life_finance_records r
    cross join lateral (select r.payload as series union all
      select r.payload->'legacySettlement' where r.payload?'legacySettlement') p
    cross join lateral (select p.series as terms union all
      select value from jsonb_each(p.series->'versions') union all
      select value from jsonb_each(p.series->'overrides')) t
    cross join lateral (values (nullif(t.terms->>'account','')),
      (case when t.terms->>'type'='transfer' then nullif(t.terms->>'target','') end)) ref(id)
    where r.owner_id=actor and r.kind='subscription' and r.deleted_at is null
      and not coalesce(r.payload->'deleted'='true'::jsonb,false)
      and ref.id is not null and not exists(select 1 from public.life_finance_records a
        where a.owner_id=actor and a.kind='account' and a.id=ref.id and a.deleted_at is null)
  ) then raise exception 'Finance relationship is missing'; end if;
$new$||anchor);
end $patch$;

-- A deleted plan can still receive legitimate historical events / settlements,
-- but may never be reopened via a stale editor or older client.
do $patch$
declare
  definition text := pg_get_functiondef('public.guard_shared_finance_event()'::regprocedure);
  anchor text := $old$elsif old.kind='subscription' then$old$;
begin
  if (length(definition)-length(replace(definition,anchor,'')))<>length(anchor) then
    raise exception 'Unexpected recurring history guard';
  end if;
  execute replace(definition,anchor,anchor||$new$
    if old.payload->'deleted'='true'::jsonb and
      (new.payload->'deleted' is distinct from 'true'::jsonb or new.payload->>'state' is distinct from 'cancelled') then
      raise exception 'Deleted recurring plan cannot be reopened';
    end if;
$new$);
end $patch$;
commit;
