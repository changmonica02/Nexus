begin;
-- Reuse the existing owner-scoped finance table and workspace RPC.
alter table public.life_finance_records drop constraint life_finance_records_kind_check;
alter table public.life_finance_records add constraint life_finance_records_kind_check
 check(kind in ('account','transaction','preferences','budget','subscription','asset','goal','contribution','instrument','trade','shared_event'));
create unique index life_finance_shared_sequence on public.life_finance_records(owner_id,(payload->>'plan'),((payload->>'sequence')::bigint)) where kind='shared_event' and deleted_at is null;
alter table public.life_finance_records add constraint life_finance_shared_event_shape check(kind<>'shared_event' or deleted_at is not null or (
 coalesce(payload->>'plan','')<>'' and coalesce(payload->>'sequence','')~'^[1-9][0-9]{0,14}$' and
 payload#>>'{event,id}'=id and coalesce(payload#>>'{event,kind}','') in ('charge','receipt','adjustment','reverse') and
 coalesce(payload#>>'{event,date}','')~'^[0-9]{4}-[0-9]{2}-[0-9]{2}$'));
create function public.validate_shared_finance(actor uuid) returns void language plpgsql set search_path='' as $$
begin
 if exists(select 1 from public.life_finance_records e left join public.life_finance_records p on p.owner_id=e.owner_id and p.id=e.payload->>'plan' and p.kind='subscription' and p.deleted_at is null where e.owner_id=actor and e.kind='shared_event' and e.deleted_at is null and (p.id is null or not(p.payload?'sharedBalance'))) then raise exception 'Shared plan missing'; end if;
 if exists(select 1 from public.life_finance_records p left join lateral(select count(*) n, max((e.payload->>'sequence')::bigint) last from public.life_finance_records e where e.owner_id=p.owner_id and e.kind='shared_event' and e.deleted_at is null and e.payload->>'plan'=p.id) s on true where p.owner_id=actor and p.kind='subscription' and p.deleted_at is null and p.payload?'sharedBalance' and (coalesce(p.payload->>'sharedSequence','') !~ '^[0-9]{1,15}$' or s.n is distinct from (p.payload->>'sharedSequence')::bigint or coalesce(s.last,0)<>s.n)) then raise exception 'Shared event sequence mismatch'; end if;
 if exists(select 1 from public.life_finance_records p left join public.life_finance_records a on a.owner_id=p.owner_id and a.kind='account' and a.id=p.payload#>>'{sharedBalance,debitAccount}' and a.deleted_at is null where p.owner_id=actor and p.kind='subscription' and p.deleted_at is null and p.payload?'sharedBalance' and p.payload#>>'{sharedBalance,payTotal}'='true' and (a.id is null or a.payload->>'currency' is distinct from p.payload->>'currency')) then raise exception 'Shared debit account invalid'; end if;
end $$;
revoke all on function public.validate_shared_finance(uuid) from public,anon,authenticated;
do $patch$ declare definition text:=pg_get_functiondef('public.validate_life_finance(uuid)'::regprocedure); anchor text:='perform public.validate_life_finance_settlements(actor);'; begin
 if strpos(definition,anchor)=0 then raise exception 'Unexpected finance validator'; end if;
 execute replace(definition,anchor,anchor||E'\n perform public.validate_shared_finance(actor);');
end $patch$;
commit;
