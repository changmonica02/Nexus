begin;
-- Preserve account history; only convert the supported, unposted test plans.
do $convert$
begin
 if exists(select 1 from public.life_finance_records p where p.kind='subscription' and p.deleted_at is null and p.payload?'participants' and not(p.payload?'sharedBalance') and (
 p.payload->>'type' is distinct from 'income' or p.payload#>>'{split,method}' is distinct from 'fixed' or p.payload->'split'?'payer' or
 exists(select 1 from public.life_finance_records t where t.owner_id=p.owner_id and t.kind='transaction' and t.deleted_at is null and split_part(t.payload->>'source','|',1)=p.id))) then raise exception 'Unsupported legacy plan; conversion aborted'; end if;
end $convert$;
update public.life_finance_records p set payload=(p.payload - array['participants','participantIds','memberAmounts','split','originalExpense','expenseByPeriod','versions','overrides','accrualPausedAt']) || jsonb_build_object(
 'account','','scenario','shared','amount','0','sharedSequence',0,
 'sharedBalance',jsonb_build_object('mode','manual','payTotal',true,'debitAccount',p.payload->>'account','total',p.payload#>>'{split,total}','selfShare',p.payload#>>'{split,inputs,0}',
 'members',(select jsonb_agg(jsonb_build_object('id',coalesce(p.payload->'participantIds'->>m.name,gen_random_uuid()::text),'name',m.name,'amount',p.payload->'memberAmounts'->>m.name) order by m.n) from jsonb_array_elements_text(p.payload->'participants') with ordinality m(name,n)))),
 revision=revision+1,updated_at=(extract(epoch from clock_timestamp())*1000)::bigint
 where p.kind='subscription' and p.deleted_at is null and p.payload?'participants' and not(p.payload?'sharedBalance');

create or replace function public.validate_shared_finance(actor uuid) returns void language plpgsql set search_path='' as $fn$
declare p record; e record; t record; s jsonb; v jsonb; c jsonb; k text; a text; delta numeric; reversed text[]; occurrences text[]; seen text[]; n bigint; member_ids text[]; event_ids text[]; total numeric;
begin
 if exists(select 1 from public.life_finance_records f where f.owner_id=actor and f.deleted_at is null and ((f.kind='subscription' and f.payload?'participants') or (f.kind='transaction' and (f.payload?'settlement' or f.payload->>'source' like '%|settlement|%')))) then raise exception 'Legacy recurring settlement is retired'; end if;
 if exists(select 1 from public.life_finance_records f where f.owner_id=actor and f.deleted_at is null and f.kind='shared_event' and not exists(select 1 from public.life_finance_records q where q.owner_id=actor and q.id=f.payload->>'plan' and q.kind='subscription' and q.deleted_at is null and q.payload?'sharedBalance')) then raise exception 'Shared plan missing'; end if;
 for p in select * from public.life_finance_records where owner_id=actor and kind='subscription' and deleted_at is null and payload?'sharedBalance' loop
  s:=p.payload->'sharedBalance';
  if jsonb_typeof(s) is distinct from 'object' or p.payload->>'scenario' is distinct from 'shared' or coalesce(s->>'mode','') not in ('manual','automatic') or jsonb_typeof(s->'payTotal') is distinct from 'boolean' or coalesce(s->>'total','') !~ '^[0-9]{1,24}$' or coalesce(s->>'selfShare','') !~ '^[0-9]{1,24}$' or jsonb_typeof(s->'members') is distinct from 'array' or coalesce(p.payload->>'sharedSequence','') !~ '^[0-9]{1,15}$' then raise exception 'Invalid shared settings'; end if;
  if jsonb_array_length(s->'members') not between 1 and 30 or exists(select 1 from jsonb_array_elements(s->'members') m where coalesce(m->>'id','')='' or length(btrim(coalesce(m->>'name',''))) not between 1 and 80 or coalesce(m->>'amount','') !~ '^[0-9]{1,24}$') then raise exception 'Invalid shared members'; end if;
  select array_agg(m->>'id'),sum((m->>'amount')::numeric) into member_ids,total from jsonb_array_elements(s->'members') m;
  if cardinality(member_ids)<>(select count(distinct m->>'id') from jsonb_array_elements(s->'members') m) or cardinality(member_ids)<>(select count(distinct btrim(m->>'name')) from jsonb_array_elements(s->'members') m) then raise exception 'Duplicate shared member'; end if;
  if (s->>'payTotal')::boolean and ((s->>'total')::numeric<=0 or (s->>'total')::numeric<>total+(s->>'selfShare')::numeric or not exists(select 1 from public.life_finance_records q where q.owner_id=actor and q.kind='account' and q.deleted_at is null and q.id=s->>'debitAccount' and q.payload->>'currency'=p.payload->>'currency')) then raise exception 'Invalid shared debit'; end if;
  reversed:='{}'; occurrences:='{}'; seen:='{}'; n:=0;
  for e in select * from public.life_finance_records where owner_id=actor and kind='shared_event' and deleted_at is null and payload->>'plan'=p.id order by (payload->>'sequence')::bigint loop
   n:=n+1; v:=e.payload->'event'; k:=v->>'kind';
   if (e.payload->>'sequence')::bigint<>n or v->>'id' is distinct from e.id or coalesce(v->>'date','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then raise exception 'Invalid shared event'; end if;
   perform (v->>'date')::date;
   if k='charge' then
    if coalesce(v->>'occurrence','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' or jsonb_typeof(v->'shares') is distinct from 'array' or not(v?'cash') then raise exception 'Invalid shared charge'; end if;
    perform (v->>'occurrence')::date;
    if v->>'occurrence'=any(occurrences) then raise exception 'Duplicate shared charge'; end if;
    if jsonb_array_length(v->'shares') not between 1 and 30 or exists(select 1 from jsonb_array_elements(v->'shares') m where coalesce(m->>'id','')='' or not(m->>'id'=any(member_ids)) or coalesce(m->>'amount','') !~ '^[0-9]{1,24}$') or jsonb_array_length(v->'shares')<>(select count(distinct m->>'id') from jsonb_array_elements(v->'shares') m) then raise exception 'Invalid charge shares'; end if;
    c:=v->'cash';
    if c<>'null'::jsonb and (jsonb_typeof(c) is distinct from 'object' or coalesce(c->>'account','')='' or coalesce(c->>'delta','') !~ '^-[0-9]{1,24}$' or (c->>'delta')::numeric>=0) then raise exception 'Invalid charge cash'; end if;
    occurrences:=array_append(occurrences,v->>'occurrence');
   elsif k in ('receipt','adjustment') then
    if not coalesce(v->>'member'=any(member_ids),false) then raise exception 'Unknown shared member'; end if;
    if k='receipt' and (coalesce(v->>'amount','') !~ '^[0-9]{1,24}$' or (v->>'amount')::numeric<=0 or coalesce(v->>'account','')='') then raise exception 'Invalid shared receipt'; end if;
    if k='adjustment' and (coalesce(v->>'delta','') !~ '^-?[0-9]{1,24}$' or (v->>'delta')::numeric=0) then raise exception 'Invalid adjustment'; end if;
   elsif k='reverse' then
    if not coalesce(v->>'target'=any(seen),false) or v->>'target'=any(reversed) then raise exception 'Invalid or duplicate reversal'; end if;
    select f.payload->'event' into c from public.life_finance_records f where f.owner_id=actor and f.id=v->>'target' and f.kind='shared_event' and f.deleted_at is null;
    if c->>'kind'='reverse' then raise exception 'Cannot reverse reversal'; end if;
    reversed:=array_append(reversed,v->>'target');
    if c->>'kind'='charge' then occurrences:=array_remove(occurrences,c->>'occurrence'); end if;
   else raise exception 'Unknown shared event kind';
   end if;
   seen:=array_append(seen,e.id);
  end loop;
  if n<>(p.payload->>'sharedSequence')::bigint then raise exception 'Shared event sequence mismatch'; end if;
  for e in select * from public.life_finance_records where owner_id=actor and kind='shared_event' and deleted_at is null and payload->>'plan'=p.id loop
   v:=e.payload->'event'; k:=v->>'kind'; a:=null; delta:=null;
   if k='charge' and v->'cash'<>'null'::jsonb then a:=v#>>'{cash,account}'; delta:=(v#>>'{cash,delta}')::numeric;
   elsif k='receipt' then a:=v->>'account'; delta:=(v->>'amount')::numeric; end if;
   select * into t from public.life_finance_records where owner_id=actor and kind='transaction' and deleted_at is null and payload->>'source'=p.id||'|shared|'||e.id;
   if delta is null or e.id=any(reversed) then if found then raise exception 'Unexpected shared cash transaction'; end if;
   elsif not found or t.payload->>'account' is distinct from a or t.payload->>'date' is distinct from v->>'date' or t.payload->>'type' is distinct from (case when delta<0 then 'expense' else 'income' end) or (t.payload->>'amount')::numeric is distinct from abs(delta) or not exists(select 1 from public.life_finance_records q where q.owner_id=actor and q.kind='account' and q.deleted_at is null and q.id=a and q.payload->>'currency'=p.payload->>'currency') then raise exception 'Shared cash mismatch';
   end if;
  end loop;
 end loop;
 if exists(select 1 from public.life_finance_records f where f.owner_id=actor and f.kind='transaction' and f.deleted_at is null and f.payload->>'source' like '%|shared|%' and not exists(select 1 from public.life_finance_records q where q.owner_id=actor and q.kind='shared_event' and q.deleted_at is null and f.payload->>'source'=q.payload->>'plan'||'|shared|'||q.id)) then raise exception 'Orphan shared cash transaction'; end if;
end $fn$;
revoke all on function public.validate_shared_finance(uuid) from public,anon,authenticated;

-- Events are append-only; all reversal effects are represented by a new event.
create function public.guard_shared_finance_event() returns trigger language plpgsql set search_path='' as $$
begin
 if old.kind='shared_event' then
  if tg_op='DELETE' then raise exception 'Shared events are immutable'; end if;
  if new.payload is distinct from old.payload or new.deleted_at is distinct from old.deleted_at or new.kind is distinct from old.kind then raise exception 'Shared events are immutable'; end if;
 end if;
 if tg_op='DELETE' then return old; end if;
 return new;
end $$;
revoke all on function public.guard_shared_finance_event() from public,anon,authenticated;
create trigger guard_shared_finance_event before update or delete on public.life_finance_records for each row when (old.kind='shared_event') execute function public.guard_shared_finance_event();
do $$ declare actor uuid; begin for actor in select distinct owner_id from public.life_finance_records where kind='subscription' and payload?'sharedBalance' loop perform public.validate_shared_finance(actor); end loop; end $$;
commit;
