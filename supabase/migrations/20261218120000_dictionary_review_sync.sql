begin;
-- Separate derived state keeps exchange versions and publication authority intact.
create table public.dictionary_additive_reviews(
 review_id uuid primary key references public.dictionary_review_drafts(id) on delete cascade,
 revision bigint not null
);
alter table public.dictionary_additive_reviews enable row level security;
revoke all on public.dictionary_additive_reviews from public,anon,authenticated;

create function public.dictionary_only_additions(base jsonb, proposed jsonb)
returns boolean language plpgsql immutable set search_path='' as $$
declare k text; a jsonb; b jsonb; changed boolean:=false;
begin
 if coalesce(base->'component_order','[]') is distinct from coalesce(proposed->'component_order','[]')
 or proposed ? 'ai' then return false; end if;
 foreach k in array array['dictionary_entries','dictionary_senses','dictionary_relations',
 'dictionary_etymologies','dictionary_learning_notes','examples','pronunciations','derivations','public_notes'] loop
  a:=coalesce(base->'bundle'->k,base->k,'[]');
  b:=coalesce(proposed->'bundle'->k,proposed->k,'[]');
  if a=b then continue; end if;
  if exists(select from jsonb_array_elements(a) x where not exists(
   select from jsonb_array_elements(b) y where y->>'id'=x->>'id'
   and jsonb_strip_nulls(x-'revision'-'updated_at')=jsonb_strip_nulls(y-'revision'-'updated_at')
  )) then return false; end if;
  if jsonb_array_length(b)>jsonb_array_length(a) then
   if k in ('dictionary_entries','dictionary_relations') then return false; end if;
   changed:=true;
  end if;
 end loop;
 return changed;
end $$;

create function public.dictionary_refresh_additive(r public.dictionary_review_drafts)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 if r.state='active' and r.source='json' and (r.revision=1 or exists(
  select from public.dictionary_import_review_items i where i.entry_id=r.entry_id::text
   and i.source->>'type'='json' and i.result#>>'{result,id}'=r.id::text
   and i.result#>>'{result,revision}'=r.revision::text and i.item->>'status'='applied'
 )) and
 public.dictionary_only_additions(public.dictionary_snapshot_candidate(r.base_snapshot),r.candidate) then
  insert into public.dictionary_additive_reviews values(r.id,r.revision)
   on conflict(review_id) do update set revision=excluded.revision;
  return true;
 end if;
 delete from public.dictionary_additive_reviews where review_id=r.id;
 return false;
end $$;
create function public.dictionary_track_additions() returns trigger language plpgsql security definer set search_path='' as $$
begin
 perform public.dictionary_refresh_additive(new);
 return new;
end $$;
create trigger track_import_additions after insert or update on public.dictionary_review_drafts
for each row execute function public.dictionary_track_additions();
revoke all on function public.dictionary_only_additions(jsonb,jsonb),public.dictionary_refresh_additive(public.dictionary_review_drafts),public.dictionary_track_additions() from public,anon,authenticated;

-- Keep all search, ranking and visibility predicates from the installed catalog.
do $$
declare f text:=pg_get_functiondef('public.search_dictionary_catalog(text,text,text,text,text[],text[],integer,boolean,text[])'::regprocedure);
begin
 if strpos(f,'select entry_id,count(*)::int n,case')=0 or strpos(f,'p.n>0 or r.n>0')=0 then
  raise exception 'Unexpected dictionary catalog definition';
 end if;
 f:=replace(f,'select entry_id,count(*)::int n,case',
 'select entry_id,count(*)::int n,bool_and(exists(select from public.dictionary_additive_reviews a where a.review_id=dictionary_review_drafts.id and a.revision=dictionary_review_drafts.revision and exists(select from public.dictionary_entries live where live.id=dictionary_review_drafts.entry_id and live.revision=dictionary_review_drafts.base_revision))) additive,case');
 f:=replace(f,'p.n>0 or r.n>0 then ''red'' when e.status=',
 'p.n>0 or r.n>1 or (r.n=1 and not r.additive) then ''red'' when (r.additive and r.n=1) or e.status=');
 if strpos(f,'when (r.additive')=0 then raise exception 'Unexpected review filter'; end if;
 execute f;
end $$;

create function public.recheck_dictionary_reviews(after_id uuid default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare r public.dictionary_review_drafts; n int:=0; last_id uuid;
begin
 if auth.uid() is null or public.is_dictionary_admin() is not true then raise exception 'Dictionary admin required'; end if;
 for r in select * from public.dictionary_review_drafts where state='active' and source='json'
 and (after_id is null or id>after_id) order by id limit 100 for update loop
  perform public.dictionary_refresh_additive(r);
  n:=n+1; last_id:=r.id;
 end loop;
 return jsonb_build_object('count',n,'next',case when n=100 then last_id end);
end $$;

-- Only remove unchanged baseline senses absent from this specific JSON proposal.
-- Never cascade into a child, an unrelated entry or an unpublished manual edit.
create function public.sync_dictionary_review_senses(requests jsonb, apply_changes boolean default false)
returns jsonb language plpgsql security definer set search_path='' as $$
declare q jsonb; r public.dictionary_review_drafts; c jsonb; wanted jsonb; dropped jsonb;
 result jsonb:='[]'; status text; label text; eid uuid; token text;
begin
 if auth.uid() is null or public.is_dictionary_admin() is not true then raise exception 'Dictionary admin required'; end if;
 if jsonb_typeof(requests)<>'array' or jsonb_array_length(requests)>100 then raise exception 'Invalid batch'; end if;
 if apply_changes then perform pg_advisory_xact_lock(710,1); end if;
 for q in select value from jsonb_array_elements(requests) loop
  dropped:='[]'; token:=null; label:=q->>'word'; eid:=(q->>'id')::uuid; wanted:=q->'keep';
  begin
   status:='blocked';
   if jsonb_typeof(wanted) is distinct from 'array' or jsonb_array_length(wanted)=0
    or (select count(distinct value) from jsonb_array_elements_text(wanted))<>jsonb_array_length(wanted)
    then raise exception 'Empty or duplicate sense IDs'; end if;
   select * into strict r from public.dictionary_review_drafts where entry_id=eid and state='active';
   c:=r.candidate;
   if r.source<>'json' or not exists(select from public.dictionary_entries e where e.id=eid and e.revision=r.base_revision and e.status='published') or r.base_revision::text is distinct from q->>'base'
    or r.base_snapshot#>>'{detail,entry,kind}' is distinct from 'word'
    or c#>>'{bundle,dictionary_entries,0,headword}' is distinct from label
    then raise exception 'Source mismatch'; end if;
   select coalesce(jsonb_agg(x order by x->>'id'),'[]') into dropped
   from jsonb_array_elements(c#>'{bundle,dictionary_senses}') x where not (wanted ? (x->>'id'));
   if exists(select from jsonb_array_elements_text(wanted) w where not exists(
    select from jsonb_array_elements(c#>'{bundle,dictionary_senses}') x where x->>'id'=w)) then
    status:='missing';
   elsif dropped='[]' then status:='unchanged';
   elsif exists(select from public.dictionary_import_review_items i
     where i.entry_id=eid::text and public.dictionary_transfer_pending(i.item,i.pending_count))
    then status:='pending';
   elsif not exists(select from public.dictionary_import_review_items i
    where i.entry_id=eid::text and i.source->>'type'='json' and i.item->>'status'='applied'
    and i.result#>>'{result,id}'=r.id::text and i.result#>>'{result,revision}'=r.revision::text
    and i.item#>>'{original,headword}'=label and i.item#>>'{original,entry_id}'=eid::text
    and (select jsonb_agg(s->>'id' order by s->>'id') from jsonb_array_elements(i.item#>'{original,senses}') s)
      =(select jsonb_agg(w order by w) from jsonb_array_elements_text(wanted) w))
    then status:='unmatched';
   elsif exists(select from jsonb_array_elements(dropped) x where not exists(
     select from jsonb_array_elements(r.base_snapshot#>'{detail,senses}') y
     where jsonb_strip_nulls(x-'revision'-'updated_at')=jsonb_strip_nulls(y-'revision'-'updated_at')))
    then status:='edited';
   elsif exists(select from jsonb_array_elements(dropped) x where exists(
     select from jsonb_array_elements(coalesce(c->'examples','[]')||coalesce(c->'derivations','[]')||
      coalesce(c->'pronunciations','[]')||coalesce(c#>'{bundle,dictionary_relations}','[]')||
      coalesce(c#>'{bundle,dictionary_learning_notes}','[]')||coalesce(c#>'{bundle,dictionary_etymologies}','[]')) child
     where child->>'sense_id'=x->>'id' or child->>'target_sense_id'=x->>'id')
     or exists(select from public.dictionary_relations t where t.target_sense_id=(x->>'id')::uuid))
    then status:='linked';
   else
    token:=md5(r.id::text||':'||r.revision::text||':'||dropped::text);
    status:='ready';
    if apply_changes then
     if token is distinct from q->>'token' then raise exception 'Preview changed'; end if;
     c:=jsonb_set(c,'{bundle,dictionary_senses}',(select jsonb_agg(x order by n)
      from jsonb_array_elements(c#>'{bundle,dictionary_senses}') with ordinality as s(x,n)
      where wanted ? (x->>'id')));
     perform public.save_dictionary_review(r.id,r.revision,c);
     status:='saved';
    end if;
   end if;
  exception when others then status:='blocked'; end;
  result:=result||jsonb_build_array(jsonb_build_object('id',eid,'status',status,'token',token,'dropped',dropped));
 end loop;
 return result;
end $$;
revoke all on function public.recheck_dictionary_reviews(uuid),public.sync_dictionary_review_senses(jsonb,boolean) from public,anon;
grant execute on function public.recheck_dictionary_reviews(uuid),public.sync_dictionary_review_senses(jsonb,boolean) to authenticated;
commit;
