-- Existing stale debit-wallet references must not block unrelated writes.
-- Keep all other shared finance checks; enforce debit-wallet integrity for
-- affected plans and accounts at the end of each atomic batch.
-- No historical records are rewritten or deleted.
begin;
do $patch$
declare
  definition text := pg_get_functiondef('public.validate_shared_finance(uuid)'::regprocedure);
  anchor text := $old$if p.payload->>'scenario'='shared' and not coalesce(p.payload->'deleted'='true'::jsonb,false) and (s->>'payTotal')::boolean and (not exists(select 1 from public.life_finance_records q where q.owner_id=actor and q.kind='account' and q.deleted_at is null and q.id=s->>'debitAccount' and q.payload->>'currency'=p.payload->>'currency')) then raise exception 'Invalid shared debit'; end if;$old$;
begin
  if (length(definition)-length(replace(definition,anchor,'')))<>length(anchor) then
    raise exception 'Unexpected shared debit validator';
  end if;
  execute replace(definition,anchor,'-- Debit wallet relationships are checked by the deferred constraint trigger.');
end $patch$;

create function public.check_shared_debit_relationship() returns trigger
language plpgsql security definer set search_path='' as $fn$
declare
  scope_owner uuid;
  plan_id text;
  wallet_id text;
  invalid_title text;
begin
  -- Check final batch state, allowing atomic reassignment and wallet deletion.
  if tg_op = 'DELETE' then
    scope_owner := old.owner_id;
    if old.kind='account' then wallet_id := old.id; end if;
  else
    scope_owner := new.owner_id;
    if new.kind='account' then wallet_id := new.id;
    elsif new.kind='subscription' then plan_id := new.id;
    else return null;
    end if;
  end if;
  if plan_id is null and wallet_id is null then return null; end if;
  select p.payload->>'title' into invalid_title
    from public.life_finance_records p
    where p.owner_id=scope_owner and p.kind='subscription' and p.deleted_at is null
      and p.payload->>'scenario'='shared'
      and not coalesce(p.payload->'deleted'='true'::jsonb,false)
      and p.payload#>>'{sharedBalance,payTotal}'='true'
      and (p.id=plan_id or p.payload#>>'{sharedBalance,debitAccount}'=wallet_id)
      and not exists (
        select 1 from public.life_finance_records a
        where a.owner_id=p.owner_id and a.kind='account' and a.deleted_at is null
          and a.id=p.payload#>>'{sharedBalance,debitAccount}'
          and a.payload->>'currency'=p.payload->>'currency'
      )
    limit 1;
  if found then raise exception 'Invalid shared debit: %', coalesce(invalid_title, 'unknown plan'); end if;
  return null;
end $fn$;
revoke all on function public.check_shared_debit_relationship() from public,anon,authenticated;
create constraint trigger check_shared_debit_relationship
  after insert or update or delete on public.life_finance_records
  deferrable initially deferred for each row execute function public.check_shared_debit_relationship();
commit;
