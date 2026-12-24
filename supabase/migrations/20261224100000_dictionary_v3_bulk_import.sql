-- V3 bulk transport and bounded work inside the existing all-or-nothing executor.
create or replace function public.apply_dictionary_exchange_v3_drafts(operations jsonb, preview boolean default true)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare op jsonb; eid uuid; result jsonb; tbl text; base_bundle jsonb; changes jsonb; batch record;
begin
 if preview is null then raise exception 'Explicit preview flag required'; end if;
 if auth.uid() is null or public.is_dictionary_admin() is not true then raise exception 'Dictionary admin required'; end if;
 if jsonb_typeof(operations) is distinct from 'array' or jsonb_array_length(operations) not between 1 and 50000 then raise exception 'Invalid V3 batch'; end if;
 perform pg_advisory_xact_lock(710,1);
 lock table public.dictionary_entries, public.dictionary_senses, public.dictionary_relations,
 public.dictionary_etymologies, public.dictionary_learning_notes, public.dictionary_examples,
 public.dictionary_pronunciations, public.dictionary_sense_derivations, public.dictionary_public_notes,
 public.dictionary_ai_metadata, public.dictionary_review_drafts,
 public.study_card_dictionary_links, public.official_study_pack_entries in share row exclusive mode;
 -- Use indexed work rows instead of repeatedly copying growing JSON objects/arrays.
 -- Never reuse a caller-created temp table (SECURITY DEFINER).
 create temporary table pg_temp.nexus_v3_work(
   seq bigint primary key, entry_id uuid not null unique, operation jsonb not null,
   baseline jsonb, candidate jsonb, plain_create boolean not null default false
 ) on commit drop;
 create temporary table pg_temp.nexus_v3_results(seq bigint primary key, value jsonb not null) on commit drop;
 if exists(select 1 from jsonb_array_elements(operations) x group by (x->>'entry_id')::uuid having count(*)>1 or (x->>'entry_id')::uuid is null) then
  raise exception 'Invalid or duplicate entry';
 end if;
 insert into pg_temp.nexus_v3_work(seq,entry_id,operation)
 select n,(v->>'entry_id')::uuid,v from jsonb_array_elements(operations) with ordinality x(v,n);
 -- Snapshot existing IDs once and validate the complete batch before taking
 -- the transaction-scoped write capability. Creates do not need snapshots.
 analyze pg_temp.nexus_v3_work;
 update pg_temp.nexus_v3_work w set baseline=public.dictionary_exchange_record(w.entry_id)
 from public.dictionary_entries e where e.id=w.entry_id;
 if exists(select 1 from pg_temp.nexus_v3_work w where (w.baseline->>'version') is distinct from (w.operation->>'version')) then raise exception 'V3 version conflict'; end if;
 if exists(select 1 from pg_temp.nexus_v3_work w join public.dictionary_entries e on e.id=w.entry_id where e.status<>'published') then raise exception 'V3 requires formal dictionary baseline'; end if;
 if exists(select 1 from pg_temp.nexus_v3_work w join public.dictionary_review_drafts r on r.entry_id=w.entry_id where r.state='active') then raise exception 'Active Review blocks V3 write'; end if;
 if exists(select 1 from pg_temp.nexus_v3_work w where w.operation->>'operation' not in ('create','update','delete') or w.operation->>'operation' is null) then raise exception 'Unsupported operation in draft executor'; end if;
 if exists(select 1 from pg_temp.nexus_v3_work w where (w.operation->>'operation'='create') is distinct from (w.baseline is null)) then raise exception 'V3 identity conflict'; end if;
 if exists(select 1 from pg_temp.nexus_v3_work w where w.operation->>'operation'='delete' and (
  exists(select 1 from public.study_card_dictionary_links l where l.dictionary_entry_id=w.entry_id)
  or exists(select 1 from public.official_study_pack_entries l where l.dictionary_entry_id=w.entry_id)
  or exists(select 1 from public.dictionary_ai_metadata m where m.published_entry_id=w.entry_id and m.entry_id<>w.entry_id))) then raise exception 'Protected entry reference'; end if;
 update pg_temp.nexus_v3_work w set candidate=w.operation->'draft' where w.operation->>'operation'<>'delete';
 if exists(select 1 from pg_temp.nexus_v3_work w where w.operation->>'operation'<>'delete'
  and (jsonb_typeof(w.candidate) is distinct from 'object' or w.candidate ? 'ai' or w.candidate ? 'replace_editor_children')) then raise exception 'Unsupported draft payload'; end if;
 if exists(select 1 from pg_temp.nexus_v3_work w where w.candidate is not null and
  (jsonb_array_length(w.candidate->'bundle'->'dictionary_entries') is distinct from 1
   or (w.candidate->'bundle'->'dictionary_entries'->0->>'id')::uuid is distinct from w.entry_id)) then raise exception 'Draft identity mismatch'; end if;
 if exists(select 1 from pg_temp.nexus_v3_work w join public.dictionary_entries e on e.id=w.entry_id
  where w.operation->>'operation'='update' and (w.candidate#>>'{bundle,dictionary_entries,0,kind}') is distinct from e.kind::text) then raise exception 'Entry kind immutable'; end if;
 -- Validate collection types and ownership before grouping the existing writer.
 foreach tbl in array array['dictionary_senses','dictionary_relations','dictionary_etymologies','dictionary_learning_notes','examples','pronunciations','derivations','public_notes'] loop
  if exists(select 1 from pg_temp.nexus_v3_work w cross join lateral (select case when tbl like 'dictionary_%' then w.candidate->'bundle'->tbl else w.candidate->tbl end as rows) v
   where v.rows is not null and jsonb_typeof(v.rows) is distinct from 'array') then raise exception 'Invalid final collection'; end if;
  if exists(select 1 from pg_temp.nexus_v3_work w cross join lateral jsonb_array_elements(case when tbl like 'dictionary_%' then w.candidate->'bundle'->tbl else w.candidate->tbl end) x
   where (x->>'entry_id')::uuid is distinct from w.entry_id) then raise exception 'Content belongs to another entry'; end if;
 end loop;
 -- Common one-sense Word creates have no extension or relation work. The
 -- normal bundle writer would insert these same two rows, then read both
 -- again only to skip them. Restrict this fast path to its exact simple
 -- shape; every other candidate goes through the existing guarded writer.
 update pg_temp.nexus_v3_work w set plain_create=true
 where w.operation->>'operation'='create'
  and w.candidate-array['origin','bundle','examples','pronunciations','derivations','public_notes']='{}'::jsonb
  and (w.candidate->'bundle')-array['dictionary_entries','dictionary_senses','dictionary_relations','dictionary_etymologies','dictionary_learning_notes']='{}'::jsonb
  and w.candidate#>>'{bundle,dictionary_entries,0,kind}'='word'
  and (w.candidate#>'{bundle,dictionary_entries,0}')-array['id','kind','headword','revision']='{}'::jsonb
  and jsonb_typeof(w.candidate#>'{bundle,dictionary_entries,0,headword}')='string'
  and jsonb_array_length(w.candidate#>'{bundle,dictionary_senses}')=1
  and (w.candidate#>'{bundle,dictionary_senses,0}')-array['id','entry_id','part_of_speech','gloss_zh_tw','revision']='{}'::jsonb
  and jsonb_typeof(w.candidate#>'{bundle,dictionary_senses,0,id}')='string'
  and jsonb_typeof(w.candidate#>'{bundle,dictionary_senses,0,part_of_speech}')='string'
  and jsonb_typeof(w.candidate#>'{bundle,dictionary_senses,0,gloss_zh_tw}')='string'
  and coalesce(w.candidate#>'{bundle,dictionary_relations}','[]')='[]'::jsonb
  and coalesce(w.candidate#>'{bundle,dictionary_etymologies}','[]')='[]'::jsonb
  and coalesce(w.candidate#>'{bundle,dictionary_learning_notes}','[]')='[]'::jsonb
  and coalesce(w.candidate->'examples','[]')='[]'::jsonb
  and coalesce(w.candidate->'pronunciations','[]')='[]'::jsonb
  and coalesce(w.candidate->'derivations','[]')='[]'::jsonb
  and coalesce(w.candidate->'public_notes','[]')='[]'::jsonb;
 -- Existing draft writer raises on any failure, and preview rolls back its subtransaction.
 begin
  insert into public.dictionary_v3_write_capability(transaction_id,actor_id,entry_id)
   select txid_current(),auth.uid(),w.entry_id from pg_temp.nexus_v3_work w;
  update public.dictionary_entries set status='draft' where id in (select w.entry_id from pg_temp.nexus_v3_work w);
  -- Remove outgoing relations of explicitly deleted entries before target removal.
  delete from public.dictionary_relations where entry_id in (select w.entry_id from pg_temp.nexus_v3_work w where w.operation->>'operation'='delete');
  -- The exact plain-create shape uses set inserts; all constraints, audit,
  -- revision and publication triggers remain active. Existing IDs still
  -- conflict rather than being upserted or reassigned.
  insert into public.dictionary_entries(id,kind,headword)
   select w.entry_id,'word',w.candidate#>>'{bundle,dictionary_entries,0,headword}' from pg_temp.nexus_v3_work w where w.plain_create;
  insert into public.dictionary_senses(id,entry_id,part_of_speech,gloss_zh_tw)
   select (w.candidate#>>'{bundle,dictionary_senses,0,id}')::uuid,w.entry_id,
    w.candidate#>>'{bundle,dictionary_senses,0,part_of_speech}',w.candidate#>>'{bundle,dictionary_senses,0,gloss_zh_tw}'
   from pg_temp.nexus_v3_work w where w.plain_create;
  -- Phase 1: establish every entry and sense before writing cross-entry relations.
  -- Keep existing segments untouched until the full relation set is available.
  for batch in select (w.seq-1)/200 as bucket,
     jsonb_agg((w.candidate#>'{bundle,dictionary_entries,0}')-'word_segments' order by w.seq) as entries
     from pg_temp.nexus_v3_work w where w.candidate is not null and not w.plain_create group by 1 order by 1 loop
   select jsonb_build_object('dictionary_entries',batch.entries,
     'dictionary_senses',coalesce(jsonb_agg(x.value order by w.seq,x.n),'[]'))
    into base_bundle
    from pg_temp.nexus_v3_work w cross join lateral jsonb_array_elements(w.candidate#>'{bundle,dictionary_senses}') with ordinality x(value,n)
    where w.seq between batch.bucket*200+1 and (batch.bucket+1)*200 and not w.plain_create;
   perform public.apply_dictionary_bundle(base_bundle,false,true);
  end loop;
  -- Phase 2: remove only explicitly omitted dependent rows from final drafts.
  -- Senses are retained until all relation updates have finished.
  foreach tbl in array array['dictionary_examples','dictionary_pronunciations','dictionary_relations','dictionary_etymologies','dictionary_learning_notes','dictionary_sense_derivations','dictionary_public_notes'] loop
   execute format('delete from public.%I t using pg_temp.nexus_v3_work w where t.entry_id=w.entry_id and w.operation->>''operation''=''update'' and (%s) is not null and not exists(select 1 from jsonb_array_elements(%s) x where (x->>''id'')::uuid=t.id)',tbl,
    case tbl when 'dictionary_examples' then 'w.candidate->''examples''' when 'dictionary_pronunciations' then 'w.candidate->''pronunciations''' when 'dictionary_sense_derivations' then 'w.candidate->''derivations''' when 'dictionary_public_notes' then 'w.candidate->''public_notes''' else format('w.candidate->''bundle''->%L',tbl) end,
    case tbl when 'dictionary_examples' then 'w.candidate->''examples''' when 'dictionary_pronunciations' then 'w.candidate->''pronunciations''' when 'dictionary_sense_derivations' then 'w.candidate->''derivations''' when 'dictionary_public_notes' then 'w.candidate->''public_notes''' else format('w.candidate->''bundle''->%L',tbl) end);
  end loop;
  -- Refresh revisions changed by phase 1, all under the same lock.
  update pg_temp.nexus_v3_work w set candidate=jsonb_set(
    jsonb_set(w.candidate,'{bundle,dictionary_entries,0}',(w.candidate#>'{bundle,dictionary_entries,0}')||jsonb_build_object('revision',e.revision)),
    '{bundle,dictionary_senses}',coalesce((select jsonb_agg(x.value||jsonb_build_object('revision',s.revision) order by x.n)
     from jsonb_array_elements(w.candidate#>'{bundle,dictionary_senses}') with ordinality x(value,n)
     join public.dictionary_senses s on s.id=(x.value->>'id')::uuid),'[]'))
   from public.dictionary_entries e where w.entry_id=e.id and w.candidate is not null and not w.plain_create;
  -- Phase 3: write final relations and extensions while all target senses exist.
  for batch in select (w.seq-1)/200 bucket,jsonb_agg(w.candidate order by w.seq) drafts
    from pg_temp.nexus_v3_work w where w.candidate is not null and not w.plain_create group by 1 order by 1 loop
   insert into pg_temp.nexus_v3_results values(batch.bucket,public.apply_dictionary_drafts(batch.drafts,false,true));
  end loop;
  if exists(select 1 from pg_temp.nexus_v3_work w where w.plain_create) then
   insert into pg_temp.nexus_v3_results
    select -1,jsonb_build_object('inserted',0,'updated',0,'skipped',count(*)*2,'warnings','[]'::jsonb,
      'items',jsonb_agg(jsonb_build_object('entry_id',w.entry_id,'kind','word','headword',w.candidate#>>'{bundle,dictionary_entries,0,headword}','status','unchanged') order by w.seq))
    from pg_temp.nexus_v3_work w where w.plain_create;
  end if;
  select jsonb_build_object('inserted',coalesce(sum((r.value->>'inserted')::int),0),
    'updated',coalesce(sum((r.value->>'updated')::int),0),'skipped',coalesce(sum((r.value->>'skipped')::int),0),
    'warnings',coalesce((select jsonb_agg(x.value order by z.seq,x.n) from pg_temp.nexus_v3_results z cross join lateral jsonb_array_elements(z.value->'warnings') with ordinality x(value,n)),'[]'),
    'items',coalesce((select jsonb_agg(x.value order by z.seq,x.n) from pg_temp.nexus_v3_results z cross join lateral jsonb_array_elements(z.value->'items') with ordinality x(value,n)),'[]'))
    into result from pg_temp.nexus_v3_results r;
  -- Phase 4: remove obsolete senses only after every relation has been updated.
  delete from public.dictionary_senses s using pg_temp.nexus_v3_work w
  where w.entry_id=s.entry_id and w.operation->>'operation'='update'
    and not exists(select 1 from jsonb_array_elements(w.candidate#>'{bundle,dictionary_senses}') x where (x->>'id')::uuid=s.id);
  for op in select value from jsonb_array_elements(operations) where value->>'operation'='delete' loop
   eid:=(op->>'entry_id')::uuid;
   if exists(select 1 from public.dictionary_relations where target_entry_id=eid) then raise exception 'Remaining composition reference'; end if;
   foreach tbl in array array['dictionary_examples','dictionary_sense_derivations','dictionary_pronunciations','dictionary_etymologies','dictionary_learning_notes','dictionary_public_notes','dictionary_senses','dictionary_ai_metadata'] loop
    execute format('delete from public.%I where entry_id=$1',tbl) using eid;
   end loop;
   delete from public.dictionary_entries where id=eid;
  end loop;
  -- Publish components before words so the existing integrity guard sees formal targets.
  update public.dictionary_entries set status='published' where id in (select w.entry_id from pg_temp.nexus_v3_work w) and kind<>'word';
  update public.dictionary_entries set status='published' where id in (select w.entry_id from pg_temp.nexus_v3_work w) and kind='word';
  for eid in select id from public.dictionary_entries where id in (select w.entry_id from pg_temp.nexus_v3_work w) loop
   perform public.dictionary_assert_segment_links(eid);
  end loop;
  -- Obtain each authoritative after snapshot once; no version hash or review
  -- reread is needed for the after diff. Aggregate rows in one pass instead of
  -- executing nine separate diff queries per entry.
  with snapshots as materialized (
   select w.seq,w.entry_id,w.baseline->'snapshot' before_snapshot,
    case when w.operation->>'operation'<>'delete' then public.dictionary_current_morphology_json(public.dictionary_clean_ipa_snapshot(public.get_dictionary_ai_snapshot(w.entry_id))) end after_snapshot
   from pg_temp.nexus_v3_work w
  ), sections as (
   select z.seq,z.entry_id,c.section,c.n,
    case when c.section='entry' then case when z.before_snapshot#>'{detail,entry}' is null then '[]'::jsonb else jsonb_build_array(z.before_snapshot#>'{detail,entry}') end
     else coalesce(z.before_snapshot->'detail'->c.section,'[]') end old_rows,
    case when c.section='entry' then case when z.after_snapshot#>'{detail,entry}' is null then '[]'::jsonb else jsonb_build_array(z.after_snapshot#>'{detail,entry}') end
     else coalesce(z.after_snapshot->'detail'->c.section,'[]') end new_rows
   from snapshots z cross join unnest(array['entry','senses','relations','etymologies','learning_notes','examples','pronunciations','derivations','public_notes']) with ordinality c(section,n)
  ), differences as (
   select k.seq,k.n,coalesce(x.a->>'id',x.b->>'id') row_id,
    jsonb_build_object('entry_id',k.entry_id,'collection',k.section,'id',coalesce(x.a->>'id',x.b->>'id'),'operation',case when x.a is null then 'create' when x.b is null then 'delete' else 'update' end,'before',x.a,'after',x.b) change
   from sections k cross join lateral (
    select a,b from
      (select value-'revision'-'updated_at'-'created_at'-'published_at'-'status' a from jsonb_array_elements(k.old_rows)) o
      full join (select value-'revision'-'updated_at'-'created_at'-'published_at'-'status' b from jsonb_array_elements(k.new_rows)) v on a->>'id'=b->>'id'
    where a is distinct from b
   ) x
   union all
   select z.seq,10,z.entry_id::text,jsonb_build_object('entry_id',z.entry_id,'collection','component_order','id',z.entry_id,'operation','update','before',coalesce(z.before_snapshot#>'{metadata,component_order}','[]'),'after',coalesce(z.after_snapshot#>'{metadata,component_order}','[]'))
   from snapshots z where coalesce(z.before_snapshot#>'{metadata,component_order}','[]') is distinct from coalesce(z.after_snapshot#>'{metadata,component_order}','[]')
  )
  select coalesce(jsonb_agg(d.change order by d.seq,d.n,d.row_id),'[]') into changes from differences d;
  delete from public.dictionary_v3_write_capability where transaction_id=txid_current() and actor_id=auth.uid() and entry_id in (select w.entry_id from pg_temp.nexus_v3_work w);
  result:=result||jsonb_build_object('changes',changes,'preview',preview,'deleted',(select count(*) from jsonb_array_elements(operations) where value->>'operation'='delete'));
  if preview then raise exception using errcode='ZX714',message='V3 preview rollback'; end if;
 exception when sqlstate 'ZX714' then
  if not preview or result is null or not(result ? 'changes') then raise; end if;
 end;
 drop table pg_temp.nexus_v3_results;
 drop table pg_temp.nexus_v3_work;
 return result;
end $$;

revoke all on function public.apply_dictionary_exchange_v3_drafts(jsonb,boolean) from public,anon,authenticated;

-- Stage transport only; no formal dictionary rows or review records are written here.
create table public.dictionary_v3_upload_batches (
 actor_id uuid not null,
 upload_id uuid not null,
 batch_no integer not null check(batch_no between 0 and 49999),
 operations jsonb not null,
 expires_at timestamptz not null,
 primary key(actor_id,upload_id,batch_no)
);
alter table public.dictionary_v3_upload_batches enable row level security;
revoke all on public.dictionary_v3_upload_batches from public,anon,authenticated;
create index dictionary_v3_upload_batches_expiry on public.dictionary_v3_upload_batches(expires_at);
create index if not exists dictionary_v3_preview_receipts_expiry on public.dictionary_v3_preview_receipts(expires_at);
create index if not exists official_study_pack_entries_dictionary_entry_lookup on public.official_study_pack_entries(dictionary_entry_id);

create function public.dictionary_v3_stage_batch(upload_id uuid,batch_no integer,operations jsonb)
returns integer language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); existing jsonb;
begin
 if actor is null or public.is_dictionary_admin() is not true then raise exception 'Dictionary admin required'; end if;
 if upload_id is null or batch_no is null or batch_no not between 0 and 49999
   or jsonb_typeof(operations) is distinct from 'array' or jsonb_array_length(operations) not between 1 and 200
   or octet_length(operations::text)>4194304 then raise exception 'Invalid V3 upload batch'; end if;
 -- Clean up abandoned uploads on a new session, not every chunk.
 if batch_no=0 then delete from public.dictionary_v3_upload_batches b where b.expires_at<=clock_timestamp(); end if;
 insert into public.dictionary_v3_upload_batches(actor_id,upload_id,batch_no,operations,expires_at)
 values(actor,upload_id,batch_no,operations,clock_timestamp()+interval '2 hours')
 on conflict on constraint dictionary_v3_upload_batches_pkey do nothing;
 select b.operations into existing from public.dictionary_v3_upload_batches b
 where b.actor_id=actor and b.upload_id=dictionary_v3_stage_batch.upload_id and b.batch_no=dictionary_v3_stage_batch.batch_no and b.expires_at>clock_timestamp();
 if existing is distinct from operations then raise exception 'V3 upload batch conflict; preview again'; end if;
 return jsonb_array_length(operations);
end $$;

create table public.dictionary_v3_preview_pages (
 preview_token uuid not null references public.dictionary_v3_preview_receipts(id) on delete cascade,
 page_offset integer not null,
 changes jsonb not null,
 primary key(preview_token,page_offset)
);
alter table public.dictionary_v3_preview_pages enable row level security;
revoke all on public.dictionary_v3_preview_pages from public,anon,authenticated;

create function public.dictionary_v3_preview_staged(upload_id uuid,batch_count integer,operation_count integer)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); ops jsonb; num integer; first_no integer; last_no integer; result jsonb;
begin
 if actor is null or public.is_dictionary_admin() is not true then raise exception 'Dictionary admin required'; end if;
 if upload_id is null or batch_count is null or operation_count is null or batch_count not between 1 and 50000 or operation_count not between 1 and 50000 then
  raise exception 'Invalid V3 upload'; end if;
 perform pg_advisory_xact_lock(710,1);
 select count(*),min(b.batch_no),max(b.batch_no) into num,first_no,last_no from public.dictionary_v3_upload_batches b
 where b.actor_id=actor and b.upload_id=dictionary_v3_preview_staged.upload_id and b.expires_at>clock_timestamp();
 if num<>batch_count or first_no<>0 or last_no<>batch_count-1 then raise exception 'Incomplete V3 upload; preview again'; end if;
 select jsonb_agg(x.value order by b.batch_no,x.n) into ops
 from public.dictionary_v3_upload_batches b cross join lateral jsonb_array_elements(b.operations) with ordinality x(value,n)
 where b.actor_id=actor and b.upload_id=dictionary_v3_preview_staged.upload_id and b.expires_at>clock_timestamp();
 if jsonb_array_length(ops) is distinct from operation_count then raise exception 'Incomplete V3 upload; preview again'; end if;
 result:=public.confirm_dictionary_exchange_v3(ops,null,null);
 if result->>'preview_token' is not null then
  insert into public.dictionary_v3_preview_pages(preview_token,page_offset,changes)
  select (result->>'preview_token')::uuid,((x.n-1)/1000*1000)::int,jsonb_agg(x.value order by x.n)
  from jsonb_array_elements(result->'changes') with ordinality x(value,n) group by (x.n-1)/1000;
 end if;
 delete from public.dictionary_v3_upload_batches b where b.actor_id=actor and b.upload_id=dictionary_v3_preview_staged.upload_id;
 return jsonb_build_object('preview_token',result->'preview_token','change_count',jsonb_array_length(result->'changes'));
end $$;

create function public.dictionary_v3_preview_page(preview_token uuid,page_offset integer)
returns jsonb language plpgsql security definer set search_path='' as $$
declare page_changes jsonb;
begin
 if auth.uid() is null or public.is_dictionary_admin() is not true then raise exception 'Dictionary admin required'; end if;
 if page_offset is null or page_offset<0 or page_offset%1000<>0 then raise exception 'Invalid V3 preview offset'; end if;
 select p.changes into page_changes from public.dictionary_v3_preview_pages p
 join public.dictionary_v3_preview_receipts r on r.id=p.preview_token
 where r.id=dictionary_v3_preview_page.preview_token and p.page_offset=dictionary_v3_preview_page.page_offset
   and r.actor_id=auth.uid() and r.expires_at>clock_timestamp();
 if not found then raise exception 'V3 preview expired, consumed or invalid; preview again'; end if;
 return page_changes;
end $$;

create function public.dictionary_v3_commit_staged(preview_token uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare receipt public.dictionary_v3_preview_receipts%rowtype; result jsonb;
begin
 if auth.uid() is null or public.is_dictionary_admin() is not true then raise exception 'Dictionary admin required'; end if;
 perform pg_advisory_xact_lock(710,1);
 select * into receipt from public.dictionary_v3_preview_receipts r
 where r.id=preview_token and r.actor_id=auth.uid() and r.expires_at>clock_timestamp() for update;
 if not found then raise exception 'V3 preview expired, consumed or invalid; preview again'; end if;
 -- Confirm exactly the immutable, actor-bound receipt. Revalidate every version,
 -- every reference and the actual final diff; no intermediate formal commits.
 result:=public.apply_dictionary_exchange_v3_drafts(receipt.operations,false);
 if result->'changes' is distinct from receipt.changes then raise exception 'V3 confirmed changes differ; preview again'; end if;
 delete from public.dictionary_v3_preview_receipts r where r.id=receipt.id;
 return jsonb_build_object('change_count',jsonb_array_length(result->'changes'));
end $$;

revoke all on function public.dictionary_v3_stage_batch(uuid,integer,jsonb),
 public.dictionary_v3_preview_staged(uuid,integer,integer),
 public.dictionary_v3_preview_page(uuid,integer),public.dictionary_v3_commit_staged(uuid) from public,anon;
grant execute on function public.dictionary_v3_stage_batch(uuid,integer,jsonb),
 public.dictionary_v3_preview_page(uuid,integer) to authenticated;
revoke execute on function public.dictionary_v3_preview_staged(uuid,integer,integer),public.dictionary_v3_commit_staged(uuid) from authenticated;

create or replace function public.dictionary_v3_baselines(entry_ids uuid[])
returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or public.is_dictionary_admin() is not true then raise exception 'Dictionary admin required'; end if;
 if entry_ids is null or cardinality(entry_ids)>50000 then raise exception 'Invalid V3 batch'; end if;
 return (with records as materialized (select public.dictionary_exchange_record(eid) r from unnest(entry_ids) eid)
 select coalesce(jsonb_agg(r),'[]') from records where r is not null);
end $$;

-- Supabase's client request deadline cannot cover a 50k-entry transaction.
-- Queue only the long RPCs; reuse their exact preview/commit transaction and receipt.
create table public.dictionary_v3_jobs (
 actor_id uuid not null,
 job_id uuid not null,
 job_kind text not null check(job_kind in ('preview','commit')),
 session_id text not null,
 batch_count integer,
 operation_count integer,
 state text not null default 'pending' check(state in ('pending','done','failed')),
 result jsonb,
 error_message text,
 created_at timestamptz not null default clock_timestamp(),
 expires_at timestamptz not null default clock_timestamp()+interval '2 hours',
 primary key(actor_id,job_id,job_kind)
);
alter table public.dictionary_v3_jobs enable row level security;
revoke all on public.dictionary_v3_jobs from public,anon,authenticated;
create index dictionary_v3_jobs_pending on public.dictionary_v3_jobs(created_at) where state='pending';
create index dictionary_v3_jobs_expiry on public.dictionary_v3_jobs(expires_at);

create function public.dictionary_v3_enqueue(job_id uuid,job_kind text,batch_count integer default null,operation_count integer default null)
returns void language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); actor_session text:=auth.jwt()->>'session_id'; job public.dictionary_v3_jobs%rowtype;
begin
 if actor is null or actor_session is null or public.is_dictionary_admin() is not true then raise exception 'Dictionary admin required'; end if;
 if job_id is null or job_kind is null or job_kind not in ('preview','commit') then raise exception 'Invalid V3 job'; end if;
 if job_kind='preview' and (batch_count is null or operation_count is null or batch_count not between 1 and 50000 or operation_count not between 1 and 50000) then raise exception 'Invalid V3 upload'; end if;
 if job_kind='commit' and (batch_count is not null or operation_count is not null) then raise exception 'Invalid V3 commit'; end if;
 select * into job from public.dictionary_v3_jobs j where j.actor_id=actor and j.job_id=dictionary_v3_enqueue.job_id and j.job_kind=dictionary_v3_enqueue.job_kind;
 if found then
  if job.batch_count is distinct from batch_count or job.operation_count is distinct from operation_count then raise exception 'V3 job conflict'; end if;
  if job.state<>'failed' or job_kind='preview' then return; end if;
 end if;
 if job_kind='commit' and not exists(select 1 from public.dictionary_v3_preview_receipts r where r.id=job_id and r.actor_id=actor and r.expires_at>clock_timestamp()) then raise exception 'V3 preview expired, consumed or invalid; preview again'; end if;
 insert into public.dictionary_v3_jobs(actor_id,job_id,job_kind,batch_count,operation_count,session_id)
 values(actor,job_id,job_kind,batch_count,operation_count,actor_session)
 on conflict on constraint dictionary_v3_jobs_pkey do update set state='pending',error_message=null,result=null,session_id=excluded.session_id,expires_at=clock_timestamp()+interval '2 hours'
 where dictionary_v3_jobs.state='failed' and dictionary_v3_jobs.job_kind='commit';
end $$;

create function public.dictionary_v3_job_status(job_id uuid,job_kind text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare job public.dictionary_v3_jobs%rowtype;
begin
 if auth.uid() is null or public.is_dictionary_admin() is not true then raise exception 'Dictionary admin required'; end if;
 select * into job from public.dictionary_v3_jobs j where j.actor_id=auth.uid() and j.job_id=dictionary_v3_job_status.job_id and j.job_kind=dictionary_v3_job_status.job_kind;
 if not found then raise exception 'V3 job not found'; end if;
 if job.state='pending' and job.expires_at<=clock_timestamp() then return jsonb_build_object('state','failed','error','V3 job expired; preview again'); end if;
 return jsonb_build_object('state',job.state,'result',job.result,'error',job.error_message);
end $$;

-- Only the migration owner / existing cron worker can run jobs. The actor is
-- written by the authenticated enqueue RPC, never supplied by a caller.
create function public.dictionary_v3_run_job()
returns void language plpgsql security definer set search_path='' as $$
declare job public.dictionary_v3_jobs%rowtype; outcome jsonb; old_sub text; old_claims text; old_claim text; actor_claims text;
begin
 select * into job from public.dictionary_v3_jobs j where j.state='pending' and j.expires_at>clock_timestamp()
 order by j.created_at limit 1 for update skip locked;
 if not found then return; end if;
 old_sub:=current_setting('request.jwt.claim.sub',true);
 old_claims:=current_setting('request.jwt.claims',true);
 old_claim:=current_setting('request.jwt.claim',true);
 begin
  perform set_config('request.jwt.claim.sub',job.actor_id::text,true);
  -- ORDO checks the real Auth session in addition to the actor's identity.
  -- Persist only that validated session ID, never an access/refresh token.
  actor_claims:=jsonb_build_object('sub',job.actor_id,'role','authenticated','session_id',job.session_id)::text;
  perform set_config('request.jwt.claims',actor_claims,true);
  perform set_config('request.jwt.claim',actor_claims,true);
  if public.is_dictionary_admin() is not true then raise exception 'Dictionary admin required'; end if;
  if job.job_kind='preview' then
   outcome:=public.dictionary_v3_preview_staged(job.job_id,job.batch_count,job.operation_count);
  else
   outcome:=public.dictionary_v3_commit_staged(job.job_id);
  end if;
  update public.dictionary_v3_jobs j set state='done',result=outcome,expires_at=clock_timestamp()+interval '2 hours'
   where j.actor_id=job.actor_id and j.job_id=job.job_id and j.job_kind=job.job_kind;
 exception when others or query_canceled then
  -- Formal writes and receipt consumption roll back together on every failure.
  update public.dictionary_v3_jobs j set state='failed',error_message=sqlerrm,expires_at=clock_timestamp()+interval '2 hours'
   where j.actor_id=job.actor_id and j.job_id=job.job_id and j.job_kind=job.job_kind;
 end;
 perform set_config('request.jwt.claim.sub',coalesce(old_sub,''),true);
 perform set_config('request.jwt.claims',coalesce(old_claims,''),true);
 perform set_config('request.jwt.claim',coalesce(old_claim,''),true);
end $$;

revoke all on function public.dictionary_v3_enqueue(uuid,text,integer,integer),public.dictionary_v3_job_status(uuid,text),public.dictionary_v3_run_job() from public,anon,authenticated;
grant execute on function public.dictionary_v3_enqueue(uuid,text,integer,integer),public.dictionary_v3_job_status(uuid,text) to authenticated;

-- Existing Nexus pg_cron, verified on the deployment schema. Local fixtures
-- without the extension invoke the private runner as the fixture owner.
do $cron$
begin
 if to_regclass('cron.job') is not null then
  perform cron.schedule('nexus-dictionary-v3-worker','10 seconds',
    $command$set statement_timeout='45min'; select public.dictionary_v3_run_job();$command$);
  perform cron.schedule('nexus-dictionary-v3-cleanup','15 4 * * *',
    $command$delete from public.dictionary_v3_jobs where expires_at<=clock_timestamp(); delete from public.dictionary_v3_upload_batches where expires_at<=clock_timestamp(); delete from public.dictionary_v3_preview_receipts where expires_at<=clock_timestamp();$command$);
 end if;
end $cron$;
notify pgrst,'reload schema';
