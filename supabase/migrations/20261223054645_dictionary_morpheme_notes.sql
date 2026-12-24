-- Keep the shared Word etymology column, but retire its use for morphemes.
-- Stable sense and relation IDs are untouched. Only duplicate scoped notes are
-- consolidated; the smallest existing UUID survives and bodies retain ID order.
begin;
select pg_advisory_xact_lock(710,1);
lock table public.dictionary_entries,public.dictionary_etymologies,
 public.dictionary_review_drafts,public.dictionary_import_review_items,
 public.dictionary_import_operations in share row exclusive mode;

-- This is a maintenance-only rewrite of published content. The table is locked
-- for the transaction; preserve content revisions so unrelated Reviews remain valid.
alter table public.dictionary_etymologies disable trigger dictionary_guard;
with grouped as (
 select n.entry_id,n.sense_id,(array_agg(n.id order by n.id))[1] keep_id,
        string_agg(n.body,E'\n' order by n.id) body
 from public.dictionary_etymologies n join public.dictionary_entries e on e.id=n.entry_id
 where e.kind<>'word' and n.sense_id is not null
 group by n.entry_id,n.sense_id having count(*)>1
)
update public.dictionary_etymologies n set body=g.body
from grouped g where n.id=g.keep_id;
delete from public.dictionary_etymologies n using public.dictionary_entries e
where n.entry_id=e.id and e.kind<>'word' and n.sense_id is not null
and exists(select 1 from public.dictionary_etymologies x where x.entry_id=n.entry_id
 and x.sense_id=n.sense_id and x.id<n.id);
update public.dictionary_etymologies n set data_source=''
from public.dictionary_entries e where n.entry_id=e.id and e.kind<>'word'
and n.data_source is distinct from '';
alter table public.dictionary_etymologies enable trigger dictionary_guard;

create function public.dictionary_morpheme_note_guard() returns trigger
language plpgsql set search_path='' as $$
declare entry_kind text;
begin
 select kind into entry_kind from public.dictionary_entries where id=new.entry_id for update;
 if entry_kind in ('prefix','root','suffix') then
  new.data_source:='';
  if new.sense_id is not null and exists(select 1 from public.dictionary_etymologies n
   where n.entry_id=new.entry_id and n.sense_id=new.sense_id and n.id<>new.id) then
   raise exception 'Morpheme sense permits at most one note';
  end if;
 end if;
 return new;
end $$;
revoke all on function public.dictionary_morpheme_note_guard() from public,anon,authenticated;
create trigger dictionary_morpheme_note_guard before insert or update
 on public.dictionary_etymologies for each row execute function public.dictionary_morpheme_note_guard();

-- Scrub stored envelopes by their explicit entry kind, not by the spelling of a
-- field in arbitrary unrelated Word data. Keep the legacy key empty for v2 clients.
create function public.dictionary_scrub_morpheme_sources(s jsonb, inherited boolean default false)
returns jsonb language plpgsql immutable set search_path='' as $$
declare result jsonb; entry_kind text; morph boolean:=inherited;
begin
 if jsonb_typeof(s)='array' then
  select coalesce(jsonb_agg(public.dictionary_scrub_morpheme_sources(v,morph) order by n),'[]')
  into result from jsonb_array_elements(s) with ordinality x(v,n);
  return result;
 elsif jsonb_typeof(s)='object' then
  entry_kind:=coalesce(s#>>'{detail,entry,kind}',s#>>'{bundle,dictionary_entries,0,kind}',
    s#>>'{draft,kind}',s#>>'{candidate,bundle,dictionary_entries,0,kind}',s->>'kind');
  if entry_kind in ('word','prefix','root','suffix') then morph:=entry_kind<>'word';end if;
  select coalesce(jsonb_object_agg(k,case
   when morph and k='data_source' then '""'::jsonb
   when morph and coalesce(s#>>'{target,field}',s->>'field')='data_source' and k in ('existing','incoming') then 'null'::jsonb
   else public.dictionary_scrub_morpheme_sources(v,morph) end),'{}')
  into result from jsonb_each(s) x(k,v);
  return result;
 end if;
 return s;
end $$;
revoke all on function public.dictionary_scrub_morpheme_sources(jsonb,boolean) from public,anon;
grant execute on function public.dictionary_scrub_morpheme_sources(jsonb,boolean) to authenticated,service_role;

-- Existing Review and import envelopes are scrubbed, including nested snapshots
-- and issue values. Word rows are excluded from maintenance writes.
update public.dictionary_review_drafts r set
 base_snapshot=public.dictionary_scrub_morpheme_sources(r.base_snapshot,true),
 candidate=public.dictionary_scrub_morpheme_sources(r.candidate,true)
from public.dictionary_entries e where r.entry_id=e.id and e.kind<>'word'
and (r.base_snapshot is distinct from public.dictionary_scrub_morpheme_sources(r.base_snapshot,true)
 or r.candidate is distinct from public.dictionary_scrub_morpheme_sources(r.candidate,true));
update public.dictionary_import_review_items r set
 item=public.dictionary_scrub_morpheme_sources(r.item),
 result=public.dictionary_scrub_morpheme_sources(r.result, true)
where r.item#>>'{draft,kind}' in ('prefix','root','suffix')
and (r.item is distinct from public.dictionary_scrub_morpheme_sources(r.item)
 or r.result is distinct from public.dictionary_scrub_morpheme_sources(r.result,true));
update public.dictionary_import_operations r set
 request=public.dictionary_scrub_morpheme_sources(r.request),
 result=public.dictionary_scrub_morpheme_sources(r.result,true)
where r.request#>>'{candidate,bundle,dictionary_entries,0,kind}' in ('prefix','root','suffix')
and (r.request is distinct from public.dictionary_scrub_morpheme_sources(r.request)
 or r.result is distinct from public.dictionary_scrub_morpheme_sources(r.result,true));

create function public.dictionary_scrub_morpheme_storage() returns trigger
language plpgsql set search_path='' as $$
begin
 if tg_table_name='dictionary_review_drafts' then
  if exists(select 1 from public.dictionary_entries e where e.id=new.entry_id and e.kind<>'word') then
   new.base_snapshot:=public.dictionary_scrub_morpheme_sources(new.base_snapshot,true);
   new.candidate:=public.dictionary_scrub_morpheme_sources(new.candidate,true);
  end if;
 elsif tg_table_name='dictionary_import_review_items' then
  if new.item#>>'{draft,kind}' in ('prefix','root','suffix') then
   new.item:=public.dictionary_scrub_morpheme_sources(new.item,true);
   new.result:=public.dictionary_scrub_morpheme_sources(new.result,true);
  end if;
 elsif tg_table_name='dictionary_import_operations' then
  if new.request#>>'{candidate,bundle,dictionary_entries,0,kind}' in ('prefix','root','suffix') then
   new.request:=public.dictionary_scrub_morpheme_sources(new.request,true);
   new.result:=public.dictionary_scrub_morpheme_sources(new.result,true);
  end if;
 end if;
 return new;
end $$;
revoke all on function public.dictionary_scrub_morpheme_storage() from public,anon,authenticated;
create trigger dictionary_scrub_morpheme_storage before insert or update on public.dictionary_review_drafts
 for each row execute function public.dictionary_scrub_morpheme_storage();
create trigger dictionary_scrub_morpheme_storage before insert or update on public.dictionary_import_review_items
 for each row execute function public.dictionary_scrub_morpheme_storage();
create trigger dictionary_scrub_morpheme_storage before insert or update on public.dictionary_import_operations
 for each row execute function public.dictionary_scrub_morpheme_storage();

-- Keep the old two-argument RPC intact. Scope before counting/pagination; the
-- existing authenticated SELECT policies continue to enforce published access.
create function public.dictionary_related_word_senses(component_uuid uuid,page_number integer,sense_uuid uuid)
returns jsonb language plpgsql stable set search_path='' as $$
begin
 if auth.uid() is null then raise exception 'Authentication required';end if;
 if component_uuid is null or sense_uuid is null or page_number is null or page_number<0 or page_number>100000 then
  raise exception 'Invalid related word request';
 end if;
 return (
  with matched as materialized (
   select distinct e.id,e.headword,s.id sense_id,s.part_of_speech,s.gloss_zh_tw
   from public.dictionary_relations r
   join public.dictionary_entries e on e.id=r.entry_id and e.status='published' and e.kind='word'
   join public.dictionary_entries target on target.id=r.target_entry_id and target.status='published' and target.kind in ('prefix','root','suffix')
   join public.dictionary_senses ts on ts.id=r.target_sense_id and ts.entry_id=target.id
   join public.dictionary_senses s on s.entry_id=e.id and (r.sense_id is null or r.sense_id=s.id)
   where r.target_entry_id=component_uuid and r.target_sense_id=sense_uuid
  ), shown as (
   select * from matched order by lower(headword) collate "C",id,sense_id limit 100 offset page_number*100
  )
  select jsonb_build_object('items',coalesce((select jsonb_agg(to_jsonb(shown) order by lower(headword) collate "C",id,sense_id) from shown),'[]'::jsonb),
    'total',(select count(*) from matched),'has_more',(page_number+1)*100<(select count(*) from matched))
 );
end $$;
revoke all on function public.dictionary_related_word_senses(uuid,integer,uuid) from public,anon;
grant execute on function public.dictionary_related_word_senses(uuid,integer,uuid) to authenticated,service_role;

-- Keep old source-bearing snapshots comparable without allowing old sources to
-- reappear in stored review payloads or operation receipts.
do $migration$
declare f text; old text;
begin
 f:=pg_get_functiondef('public.dictionary_normalize_snapshot(jsonb)'::regprocedure);
 old:='public.dictionary_current_morphology_json(public.dictionary_normalize_morpheme_senses(';
 if strpos(f,old)=0 then raise exception 'Unexpected snapshot normalizer';end if;
 -- Scrub the input before existing comparison canonicalization.
 old:='case when s is null then null else jsonb_set';
 if strpos(f,old)=0 then raise exception 'Unexpected snapshot body';end if;
 -- Wrap the existing expression by editing only its SQL-body boundaries.
 if strpos(f,'AS $function$select ')=0 or strpos(f,';$function$')=0 then raise exception 'Unexpected snapshot SQL body';end if;
 f:=replace(f,'AS $function$select ','AS $function$select public.dictionary_scrub_morpheme_sources(');
 f:=replace(f,';$function$',');$function$');
 execute f;
 f:=pg_get_functiondef('public.apply_dictionary_import_operation(jsonb)'::regprocedure);
 old:='if receipt.request is distinct from operation then';
 if strpos(f,old)=0 then raise exception 'Unexpected import operation receipt';end if;
 -- Normalize old callers for idempotent retries without loosening identity checks.
 execute replace(f,old,'if receipt.request is distinct from public.dictionary_scrub_morpheme_sources(operation) then');
 f:=pg_get_functiondef('public.get_published_dictionary_entry(uuid)'::regprocedure);
 old:='jsonb_agg(h order by id) from histories h';
 if strpos(f,old)=0 then raise exception 'Unexpected public note projection';end if;
 execute replace(f,old,'jsonb_agg(case when v.kind=''word'' then to_jsonb(h) else to_jsonb(h)-''data_source'' end order by id) from histories h');
end $migration$;
notify pgrst,'reload schema';
commit;
