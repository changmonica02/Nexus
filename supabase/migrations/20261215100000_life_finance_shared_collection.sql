begin;
create or replace function public.validate_shared_finance(actor uuid) returns void language plpgsql set search_path='' as $fn$
declare p record; e record; t record; s jsonb; v jsonb; c jsonb; k text; a text; delta numeric; reversed text[]; occurrences text[]; seen text[]; n bigint; member_ids text[]; event_ids text[]; total numeric;
begin
 if exists(select 1 from public.life_finance_records f where f.owner_id=actor and f.deleted_at is null and f.kind='shared_event' and not exists(select 1 from public.life_finance_records q where q.owner_id=actor and q.id=f.payload->>'plan' and q.kind='subscription' and q.deleted_at is null and q.payload?'sharedBalance')) then raise exception 'Shared plan missing'; end if;
 for p in select * from public.life_finance_records where owner_id=actor and kind='subscription' and deleted_at is null and payload?'sharedBalance' loop
  s:=p.payload->'sharedBalance';
  if jsonb_typeof(s) is distinct from 'object' or coalesce(p.payload->>'scenario','') not in ('shared','subscription','expense') or coalesce(s->>'mode','') not in ('manual','automatic') or jsonb_typeof(s->'payTotal') is distinct from 'boolean' or coalesce(s->>'total','') !~ '^[0-9]{1,24}$' or coalesce(s->>'selfShare','') !~ '^[0-9]{1,24}$' or jsonb_typeof(s->'members') is distinct from 'array' or coalesce(p.payload->>'sharedSequence','') !~ '^[0-9]{1,15}$' then raise exception 'Invalid shared settings'; end if;
  if jsonb_array_length(s->'members') not between 1 and 30 or exists(select 1 from jsonb_array_elements(s->'members') m where coalesce(m->>'id','')='' or length(btrim(coalesce(m->>'name',''))) not between 1 and 80 or coalesce(m->>'amount','') !~ '^[0-9]{1,24}$') then raise exception 'Invalid shared members'; end if;
  select array_agg(m->>'id'),sum((m->>'amount')::numeric) filter (where coalesce(m->>'archived','false')='false') into member_ids,total from jsonb_array_elements(s->'members') m;
  if cardinality(member_ids)<>(select count(distinct m->>'id') from jsonb_array_elements(s->'members') m) or total is null or exists (select 1 from jsonb_array_elements(s->'members') m
       where (m?'archived' and jsonb_typeof(m->'archived')<>'boolean')
       or (coalesce(m->>'archived','false')='false' and 1<(select count(*) from jsonb_array_elements(s->'members') duplicate
         where btrim(duplicate->>'name')=btrim(m->>'name') and coalesce(duplicate->>'archived','false')='false'))) then raise exception 'Duplicate shared member'; end if;
  if s ? 'payer' and ((s->>'payTotal')::boolean or not exists (select 1 from jsonb_array_elements(s->'members') m where m->>'id'=s->>'payer' and coalesce(m->>'archived','false')='false')) then raise exception 'Invalid shared payer'; end if;
  if ((s->>'payTotal')::boolean or s ? 'payer') and ((s->>'total')::numeric<>total+(s->>'selfShare')::numeric or (s->>'total')::numeric<=0) then raise exception 'Invalid shared total'; end if;
  if p.payload->>'scenario'='shared' and (s->>'payTotal')::boolean and (not exists(select 1 from public.life_finance_records q where q.owner_id=actor and q.kind='account' and q.deleted_at is null and q.id=s->>'debitAccount' and q.payload->>'currency'=p.payload->>'currency')) then raise exception 'Invalid shared debit'; end if;
  reversed:='{}'; occurrences:='{}'; seen:='{}'; n:=0;
  for e in select * from public.life_finance_records where owner_id=actor and kind='shared_event' and deleted_at is null and payload->>'plan'=p.id order by (payload->>'sequence')::bigint loop
   n:=n+1; v:=e.payload->'event'; k:=v->>'kind';
   if (e.payload->>'sequence')::bigint<>n or v->>'id' is distinct from e.id or coalesce(v->>'date','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then raise exception 'Invalid shared event'; end if;
   perform (v->>'date')::date;
   if k='charge' then
    if coalesce(v->>'occurrence','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' or jsonb_typeof(v->'shares') is distinct from 'array' or not(v?'cash') then raise exception 'Invalid shared charge'; end if;
    perform (v->>'occurrence')::date;
    if v->>'occurrence'=any(occurrences) then raise exception 'Duplicate shared charge'; end if;
    if jsonb_array_length(v->'shares') > 30 or (not(v?'payable') and jsonb_array_length(v->'shares')=0) or exists(select 1 from jsonb_array_elements(v->'shares') m where coalesce(m->>'id','')='' or not(m->>'id'=any(member_ids)) or coalesce(m->>'amount','') !~ '^[0-9]{1,24}$') or jsonb_array_length(v->'shares')<>(select count(distinct m->>'id') from jsonb_array_elements(v->'shares') m) then raise exception 'Invalid charge shares'; end if;
    c:=v->'cash';
    if c<>'null'::jsonb and (jsonb_typeof(c) is distinct from 'object' or coalesce(c->>'account','')='' or coalesce(c->>'delta','') !~ '^-[0-9]{1,24}$' or (c->>'delta')::numeric>=0) then raise exception 'Invalid charge cash'; end if;
    if v?'snapshot' and (jsonb_typeof(v->'snapshot') is distinct from 'object'
      or coalesce(v#>>'{snapshot,total}','') !~ '^[0-9]{1,24}$' or coalesce(v#>>'{snapshot,selfShare}','') !~ '^[0-9]{1,24}$'
      or (v#>>'{snapshot,selfShare}')::numeric>(v#>>'{snapshot,total}')::numeric
      or (c<>'null'::jsonb and ((v#>>'{snapshot,total}')::numeric<>-(c->>'delta')::numeric or
        (v#>>'{snapshot,total}')::numeric<>(v#>>'{snapshot,selfShare}')::numeric +
          (select coalesce(sum((m->>'amount')::numeric),0) from jsonb_array_elements(v->'shares') m)))) then
      raise exception 'Invalid shared charge snapshot';
    end if;
    if v?'payable' and (jsonb_typeof(v->'payable') is distinct from 'object' or c<>'null'::jsonb
      or not(v?'snapshot') or exists(select 1 from jsonb_array_elements(v->'shares') m where m->>'id'=v#>>'{payable,id}')
      or not coalesce(v#>>'{payable,id}'=any(member_ids),false)
      or coalesce(v#>>'{payable,amount}','') !~ '^[0-9]{1,24}$'
      or (case when (v->'snapshot')?'payerShare' then
        coalesce(v#>>'{snapshot,payerShare}','') !~ '^[0-9]{1,24}
      raise exception 'Invalid shared payable';
    end if;
    occurrences:=array_append(occurrences,v->>'occurrence');
   elsif k in ('receipt','payment','adjustment') then
    if not coalesce(v->>'member'=any(member_ids),false) then raise exception 'Unknown shared member'; end if;
    if k in ('receipt','payment') and (coalesce(v->>'amount','') !~ '^[0-9]{1,24}$' or (v->>'amount')::numeric<=0 or coalesce(v->>'account','')='') then raise exception 'Invalid shared receipt'; end if;
    if k='adjustment' and ((v?'payable' and jsonb_typeof(v->'payable') is distinct from 'boolean') or coalesce(v->>'delta','') !~ '^-?[0-9]{1,24}$' or (v->>'delta')::numeric=0) then raise exception 'Invalid adjustment'; end if;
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
  if exists(select 1 from public.life_finance_records f where f.owner_id=actor and f.kind='transaction' and f.deleted_at is null
    and split_part(f.payload->>'source','|',1)=p.id and split_part(f.payload->>'source','|',2)=any(occurrences)
    and split_part(f.payload->>'source','|',3)='') then raise exception 'Duplicate recurring charge'; end if;
  for e in select * from public.life_finance_records where owner_id=actor and kind='shared_event' and deleted_at is null and payload->>'plan'=p.id loop
   v:=e.payload->'event'; k:=v->>'kind'; a:=null; delta:=null;
   if k='charge' and v->'cash'<>'null'::jsonb then a:=v#>>'{cash,account}'; delta:=(v#>>'{cash,delta}')::numeric;
   elsif k in ('receipt','payment') then
     a:=v->>'account'; delta:=(v->>'amount')::numeric * case when k='payment' then -1 else 1 end;
   end if;
   select * into t from public.life_finance_records where owner_id=actor and kind='transaction' and deleted_at is null and payload->>'source'=p.id||'|shared|'||e.id;
   if delta is null then
    if found then raise exception 'Unexpected shared cash transaction'; end if;
   elsif not found and e.id=any(reversed) then
    -- Earlier clients soft-deleted the cash row during reversal.
    continue;
   elsif not found or t.payload->>'account' is distinct from a or t.payload->>'date' is distinct from v->>'date' or t.payload->>'type' is distinct from (case when delta<0 then 'expense' else 'income' end) or (t.payload->>'amount')::numeric is distinct from abs(delta) or not exists(select 1 from public.life_finance_records q where q.owner_id=actor and q.kind='account' and q.deleted_at is null and q.id=a and q.payload->>'currency'=p.payload->>'currency') then raise exception 'Shared cash mismatch';
   end if;
  end loop;
 end loop;
 if exists(select 1 from public.life_finance_records f where f.owner_id=actor and f.kind='transaction' and f.deleted_at is null and f.payload->>'source' like '%|shared|%' and not exists(select 1 from public.life_finance_records q where q.owner_id=actor and q.kind='shared_event' and q.deleted_at is null and f.payload->>'source'=q.payload->>'plan'||'|shared|'||q.id)) then raise exception 'Orphan shared cash transaction'; end if;
end $fn$;
revoke all on function public.validate_shared_finance(uuid) from public,anon,authenticated;



        or (v#>>'{payable,amount}')::numeric is distinct from (v#>>'{snapshot,selfShare}')::numeric+(select coalesce(sum((m->>'amount')::numeric),0) from jsonb_array_elements(v->'shares') m)
        or (v#>>'{snapshot,total}')::numeric is distinct from (v#>>'{payable,amount}')::numeric+(v#>>'{snapshot,payerShare}')::numeric
      else jsonb_array_length(v->'shares')<>0 or (v#>>'{payable,amount}')::numeric is distinct from (v#>>'{snapshot,selfShare}')::numeric end)) then
      raise exception 'Invalid shared payable';
    end if;
    occurrences:=array_append(occurrences,v->>'occurrence');
   elsif k in ('receipt','payment','adjustment') then
    if not coalesce(v->>'member'=any(member_ids),false) then raise exception 'Unknown shared member'; end if;
    if k in ('receipt','payment') and (coalesce(v->>'amount','') !~ '^[0-9]{1,24}$' or (v->>'amount')::numeric<=0 or coalesce(v->>'account','')='') then raise exception 'Invalid shared receipt'; end if;
    if k='adjustment' and ((v?'payable' and jsonb_typeof(v->'payable') is distinct from 'boolean') or coalesce(v->>'delta','') !~ '^-?[0-9]{1,24}$' or (v->>'delta')::numeric=0) then raise exception 'Invalid adjustment'; end if;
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
  if exists(select 1 from public.life_finance_records f where f.owner_id=actor and f.kind='transaction' and f.deleted_at is null
    and split_part(f.payload->>'source','|',1)=p.id and split_part(f.payload->>'source','|',2)=any(occurrences)
    and split_part(f.payload->>'source','|',3)='') then raise exception 'Duplicate recurring charge'; end if;
  for e in select * from public.life_finance_records where owner_id=actor and kind='shared_event' and deleted_at is null and payload->>'plan'=p.id loop
   v:=e.payload->'event'; k:=v->>'kind'; a:=null; delta:=null;
   if k='charge' and v->'cash'<>'null'::jsonb then a:=v#>>'{cash,account}'; delta:=(v#>>'{cash,delta}')::numeric;
   elsif k in ('receipt','payment') then
     a:=v->>'account'; delta:=(v->>'amount')::numeric * case when k='payment' then -1 else 1 end;
   end if;
   select * into t from public.life_finance_records where owner_id=actor and kind='transaction' and deleted_at is null and payload->>'source'=p.id||'|shared|'||e.id;
   if delta is null then
    if found then raise exception 'Unexpected shared cash transaction'; end if;
   elsif not found and e.id=any(reversed) then
    -- Earlier clients soft-deleted the cash row during reversal.
    continue;
   elsif not found or t.payload->>'account' is distinct from a or t.payload->>'date' is distinct from v->>'date' or t.payload->>'type' is distinct from (case when delta<0 then 'expense' else 'income' end) or (t.payload->>'amount')::numeric is distinct from abs(delta) or not exists(select 1 from public.life_finance_records q where q.owner_id=actor and q.kind='account' and q.deleted_at is null and q.id=a and q.payload->>'currency'=p.payload->>'currency') then raise exception 'Shared cash mismatch';
   end if;
  end loop;
 end loop;
 if exists(select 1 from public.life_finance_records f where f.owner_id=actor and f.kind='transaction' and f.deleted_at is null and f.payload->>'source' like '%|shared|%' and not exists(select 1 from public.life_finance_records q where q.owner_id=actor and q.kind='shared_event' and q.deleted_at is null and f.payload->>'source'=q.payload->>'plan'||'|shared|'||q.id)) then raise exception 'Orphan shared cash transaction'; end if;
end $fn$;
revoke all on function public.validate_shared_finance(uuid) from public,anon,authenticated;



create or replace function public.check_new_shared_charge() returns trigger language plpgsql set search_path='' as $$
declare
  plan jsonb;
  settings jsonb;
  charge jsonb := new.payload->'event';
begin
  select payload into plan from public.life_finance_records
   where owner_id=new.owner_id and id=new.payload->>'plan' and kind='subscription' and deleted_at is null;
  settings := plan->'sharedBalance';
  if charge->>'kind'='charge' then
    if plan->>'scenario' is distinct from 'shared' or settings is null
      or (charge#>>'{snapshot,total}')::numeric is distinct from (settings->>'total')::numeric
      or (charge#>>'{snapshot,selfShare}')::numeric is distinct from (settings->>'selfShare')::numeric
      or (charge#>>'{payable,id}') is distinct from (settings->>'payer')
      or ((charge->'snapshot')?'payerShare' and (charge#>>'{snapshot,payerShare}')::numeric is distinct from (select (m->>'amount')::numeric from jsonb_array_elements(settings->'members') m where m->>'id'=settings->>'payer'))
      or charge->>'occurrence' >= plan->>'next'
      or (settings->>'mode'='automatic' and charge->>'date' is distinct from charge->>'occurrence')
      or (settings->>'payTotal'='true' and (charge#>>'{cash,account}') is distinct from (settings->>'debitAccount'))
      or (settings->>'payTotal'='false' and charge->'cash' is distinct from 'null'::jsonb)
      or ((not(settings?'payer') or (charge->'snapshot')?'payerShare') and (
        select coalesce(jsonb_object_agg(m->>'id',(m->>'amount')::numeric),'{}'::jsonb)
        from jsonb_array_elements(settings->'members') m where coalesce(m->>'archived','false')='false' and m->>'id' is distinct from settings->>'payer'
      ) is distinct from (
        select coalesce(jsonb_object_agg(m->>'id',(m->>'amount')::numeric),'{}'::jsonb) from jsonb_array_elements(charge->'shares') m
      )) then raise exception 'Shared charge does not match recorded terms'; end if;
  end if;
  return new;
end $$;
revoke all on function public.check_new_shared_charge() from public,anon,authenticated;

commit;
