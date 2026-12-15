begin;
create table public.workspace_sync_heads(owner_id uuid primary key, sequence bigint not null default 0);
create table public.workspace_sync_changes(owner_id uuid not null, entity_type text not null, entity_id text not null, sequence bigint not null, primary key(owner_id,entity_type,entity_id), unique(owner_id,sequence));
alter table public.workspace_sync_heads enable row level security;
alter table public.workspace_sync_changes enable row level security;
revoke all on public.workspace_sync_heads,public.workspace_sync_changes from public,anon,authenticated;
create function public.track_workspace_change() returns trigger language plpgsql security definer set search_path='' as $$
declare actor uuid; entity text; ident text; seq bigint;
begin
 if tg_op='DELETE' then return old; end if;
 actor:=new.owner_id;
 if actor is null then return new; end if;
 if tg_table_name='workspace_tombstones' then entity:=new.entity_type; ident:=new.entity_id;
 else entity:=tg_table_name; ident:=new.id; end if;
 if entity not in ('pages','attachments','life_lists','life_categories','life_items','life_dashboard_configs','life_schedule_events','life_habits','life_finance_records','life_timer_results','life_health_records','life_automation_runs','life_task_executions','life_stock_events','life_stock_positions') then return new; end if;
 if tg_op='UPDATE' and to_jsonb(old)=to_jsonb(new) then return new; end if;
 insert into public.workspace_sync_heads(owner_id,sequence) values(actor,1)
 on conflict(owner_id) do update set sequence=public.workspace_sync_heads.sequence+1 returning sequence into seq;
 insert into public.workspace_sync_changes values(actor,entity,ident,seq)
 on conflict(owner_id,entity_type,entity_id) do update set sequence=excluded.sequence;
 return new;
end $$;
revoke all on function public.track_workspace_change() from public,anon,authenticated;
do $$ declare t text; begin
 foreach t in array array['pages','attachments','life_lists','life_categories','life_items','life_dashboard_configs','life_schedule_events','life_habits','life_finance_records','life_timer_results','life_health_records','life_automation_runs','life_task_executions','life_stock_events','life_stock_positions','workspace_tombstones'] loop
 execute format('create trigger workspace_delta after insert or update on public.%I for each row execute function public.track_workspace_change()',t);
 end loop;
end $$;
-- A bootstrap reads a watermark BEFORE full hydration; replay catches concurrent writes.
create function public.workspace_sync_watermark() returns text language sql security definer set search_path='' as $$
 select coalesce((select sequence from public.workspace_sync_heads where owner_id=auth.uid()),0)::text where auth.uid() is not null
$$;
create function public.pull_workspace_changes(after_sequence text) returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); cursor_value bigint; head bigint; c record; payload jsonb; tomb record; output jsonb:='[]'::jsonb;
begin
 if actor is null then raise exception 'Authentication required'; end if;
 cursor_value:=after_sequence::bigint;
 select sequence into head from public.workspace_sync_heads where owner_id=actor;
 head:=coalesce(head,0);
 if cursor_value<0 or cursor_value>head then return jsonb_build_object('reset',true,'changes','[]'::jsonb); end if;
 for c in select * from public.workspace_sync_changes where owner_id=actor and sequence>cursor_value order by sequence limit 200 loop
   if c.entity_type not in ('pages','attachments','life_lists','life_categories','life_items','life_dashboard_configs','life_schedule_events','life_habits','life_finance_records','life_timer_results','life_health_records','life_automation_runs','life_task_executions','life_stock_events','life_stock_positions') then raise exception 'Invalid workspace entity'; end if;
   select revision,deleted_at into tomb from public.workspace_tombstones where owner_id=actor and entity_type=c.entity_type and entity_id=c.entity_id;
   if found then
    output:=output||jsonb_build_array(jsonb_build_object('sequence',c.sequence::text,'entity_type',c.entity_type,'entity_id',c.entity_id,'revision',tomb.revision,'deleted_at',tomb.deleted_at,'hard_deleted',true));
   else
    execute format('select to_jsonb(r) from public.%I r where owner_id=$1 and id=$2',c.entity_type) into payload using actor,c.entity_id;
    if payload is null then raise exception 'Workspace change missing authoritative record'; end if;
    output:=output||jsonb_build_array(jsonb_build_object('sequence',c.sequence::text,'entity_type',c.entity_type,'entity_id',c.entity_id,'revision',payload->'revision','deleted_at',payload->'deleted_at','hard_deleted',false,'row',payload));
   end if;
 end loop;
 return jsonb_build_object('reset',false,'changes',output);
end $$;
revoke all on function public.workspace_sync_watermark(),public.pull_workspace_changes(text) from public,anon;
grant execute on function public.workspace_sync_watermark(),public.pull_workspace_changes(text) to authenticated;
commit;
