-- Dedicated V3 authorization, scoped to transaction, actor and validated entry IDs.
create table if not exists public.dictionary_v3_write_capability (
 transaction_id bigint not null, actor_id uuid not null, entry_id uuid not null,
 primary key(transaction_id,actor_id,entry_id)
);
alter table public.dictionary_v3_write_capability enable row level security;
revoke all on public.dictionary_v3_write_capability from public,anon,authenticated;
create or replace function public.dictionary_v3_can_write(eid uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.dictionary_v3_write_capability
 where transaction_id=txid_current() and actor_id=auth.uid() and entry_id=eid)
$$;
revoke all on function public.dictionary_v3_can_write(uuid) from public,anon,authenticated;
-- Preserve every existing guard condition except the authorization alternatives.
do $patch$
declare f text:=pg_get_functiondef('public.dictionary_guard_change()'::regprocedure);
 a text:='exists(select 1 from public.dictionary_approval_capability where transaction_id=txid_current() and entry_id=new.id)';
 b text:='exists(select 1 from public.dictionary_publication_confirmation where transaction_id=txid_current() and actor_id=auth.uid())';
begin
 if strpos(f,'public.dictionary_v3_can_write(new.id)')>0 then return; end if;
 if strpos(f,a)=0 or strpos(f,b)=0 then raise exception 'Unexpected dictionary guard authorization contract'; end if;
 f:=replace(f,a,'('||a||' or public.dictionary_v3_can_write(new.id))');
 f:=replace(f,b,'('||b||' or public.dictionary_v3_can_write(new.id))');
 execute f;
end $patch$;
-- Integration candidate; not installed in production.
-- V3 uses transaction-scoped publication capability, without creating review records.
-- Candidate only: install after integration and regression validation.
create or replace function public.apply_dictionary_exchange_v3_drafts(operations jsonb, preview boolean default true)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare op jsonb; eid uuid; current_record jsonb; draft jsonb; drafts jsonb := '[]'; ids uuid[] := '{}'; result jsonb; tbl text; base_bundle jsonb; rows jsonb; phase_draft jsonb; phase_drafts jsonb := '[]'; entry_row jsonb; baseline jsonb := '{}'; changes jsonb := '[]'; before_detail jsonb; after_detail jsonb; old_rows jsonb; new_rows jsonb;
begin
 if preview is distinct from true then raise exception 'V3 preview-only mode: writes disabled'; end if;
 if auth.uid() is null or not public.is_dictionary_admin() then raise exception 'Dictionary admin required'; end if;
 if jsonb_typeof(operations) is distinct from 'array' or jsonb_array_length(operations) not between 1 and 50000 then raise exception 'Invalid V3 batch'; end if;
 perform pg_advisory_xact_lock(710,1);
 lock table public.dictionary_entries, public.dictionary_senses, public.dictionary_relations,
 public.dictionary_etymologies, public.dictionary_learning_notes, public.dictionary_examples,
 public.dictionary_pronunciations, public.dictionary_sense_derivations, public.dictionary_public_notes,
 public.dictionary_ai_metadata, public.dictionary_review_drafts,
 public.study_card_dictionary_links, public.official_study_pack_entries in share row exclusive mode;
 for op in select value from jsonb_array_elements(operations) loop
  eid := (op->>'entry_id')::uuid;
  if eid is null or eid=any(ids) then raise exception 'Invalid or duplicate entry'; end if;
  ids := array_append(ids,eid);
  current_record := public.dictionary_exchange_record(eid);
  baseline := baseline || jsonb_build_object(eid::text,current_record);
  if (current_record->>'version') is distinct from (op->>'version') then raise exception 'V3 version conflict'; end if;
  if exists(select 1 from public.dictionary_entries where id=eid and status<>'published') then raise exception 'V3 requires formal dictionary baseline'; end if;
  if exists(select 1 from public.dictionary_review_drafts where entry_id=eid and state='active') then raise exception 'Active Review blocks V3 write'; end if;
  if op->>'operation' not in ('create','update','delete') or op->>'operation' is null then raise exception 'Unsupported operation in draft executor'; end if;
  if (op->>'operation'='create') is distinct from (current_record is null) then raise exception 'V3 identity conflict'; end if;
  if op->>'operation'='delete' then
   if current_record is null then raise exception 'Missing deletion target'; end if;
   if exists(select 1 from public.study_card_dictionary_links where dictionary_entry_id=eid) or exists(select 1 from public.official_study_pack_entries where dictionary_entry_id=eid) or exists(select 1 from public.dictionary_ai_metadata where published_entry_id=eid and entry_id<>eid) then raise exception 'Protected entry reference'; end if;
   continue;
  end if;
  draft := op->'draft';
  if jsonb_typeof(draft) is distinct from 'object' or draft ? 'ai' or draft ? 'replace_editor_children' then raise exception 'Unsupported draft payload'; end if;
  if jsonb_array_length(draft->'bundle'->'dictionary_entries') is distinct from 1 or (draft->'bundle'->'dictionary_entries'->0->>'id')::uuid is distinct from eid then raise exception 'Draft identity mismatch'; end if;
  if op->>'operation'='update' then
   if (draft#>>'{bundle,dictionary_entries,0,kind}') is distinct from (select kind::text from public.dictionary_entries where id=eid) then raise exception 'Entry kind immutable'; end if;
   draft:=draft||jsonb_build_object('replace_editor_children',true);
  end if;
  drafts := drafts || jsonb_build_array(draft);
 end loop;
 -- Existing draft writer raises on any failure, and preview rolls back its subtransaction.
 begin
  insert into public.dictionary_v3_write_capability(transaction_id,actor_id,entry_id)
   select txid_current(),auth.uid(),x from unnest(ids) x;
  update public.dictionary_entries set status='draft' where id=any(ids);
  -- Remove outgoing relations of explicitly deleted entries before target removal.
  delete from public.dictionary_relations where entry_id in (select (value->>'entry_id')::uuid from jsonb_array_elements(operations) where value->>'operation'='delete');
  -- Phase 1: establish every entry and sense before writing cross-entry relations.
  -- Keep existing segments untouched until the full relation set is available.
  for draft in select value from jsonb_array_elements(drafts) loop
   eid := (draft#>>'{bundle,dictionary_entries,0,id}')::uuid;
   entry_row := (draft#>'{bundle,dictionary_entries,0}')-'word_segments';
   base_bundle := jsonb_build_object('dictionary_entries',jsonb_build_array(entry_row),
     'dictionary_senses',coalesce(draft#>'{bundle,dictionary_senses}','[]'));
   perform public.apply_dictionary_bundle(base_bundle,false,true);
  end loop;
  -- Phase 2: remove only explicitly omitted dependent rows from final drafts.
  -- Senses are retained until all relation updates have finished.
  for draft in select value from jsonb_array_elements(drafts) loop
   eid := (draft#>>'{bundle,dictionary_entries,0,id}')::uuid;
   foreach tbl in array array['dictionary_examples','dictionary_pronunciations','dictionary_relations','dictionary_etymologies','dictionary_learning_notes','dictionary_sense_derivations','dictionary_public_notes'] loop
    rows := case tbl when 'dictionary_examples' then draft->'examples' when 'dictionary_pronunciations' then draft->'pronunciations' when 'dictionary_sense_derivations' then draft->'derivations' when 'dictionary_public_notes' then draft->'public_notes' else draft->'bundle'->tbl end;
    if rows is not null then
     if jsonb_typeof(rows) is distinct from 'array' then raise exception 'Invalid final collection'; end if;
     execute format('delete from public.%I t where t.entry_id=$1 and not exists(select 1 from jsonb_array_elements($2) x where (x->>''id'')::uuid=t.id)',tbl) using eid,rows;
    end if;
   end loop;
   -- Refresh entry/sense revisions changed by phase 1, under the same lock.
   entry_row := (draft#>'{bundle,dictionary_entries,0}')||jsonb_build_object('revision',(select revision from public.dictionary_entries where id=eid));
   draft := jsonb_set(draft,'{bundle,dictionary_entries,0}',entry_row);
   draft := jsonb_set(draft,'{bundle,dictionary_senses}',coalesce((select jsonb_agg(x.value||jsonb_build_object('revision',s.revision)) from jsonb_array_elements(draft#>'{bundle,dictionary_senses}') x join public.dictionary_senses s on s.id=(x.value->>'id')::uuid),'[]'));
   phase_drafts := phase_drafts||jsonb_build_array(draft-'replace_editor_children');
  end loop;
  -- Phase 3: write final relations and extensions while all target senses exist.
  if jsonb_array_length(phase_drafts)>0 then result := public.apply_dictionary_drafts(phase_drafts,false,true); else result:='{}'; end if;
  -- Phase 4: remove obsolete senses only after every relation has been updated.
  for draft in select value from jsonb_array_elements(drafts) loop
   eid := (draft#>>'{bundle,dictionary_entries,0,id}')::uuid;
   delete from public.dictionary_senses s where s.entry_id=eid and not exists(select 1 from jsonb_array_elements(draft#>'{bundle,dictionary_senses}') x where (x->>'id')::uuid=s.id);
  end loop;
  for op in select value from jsonb_array_elements(operations) where value->>'operation'='delete' loop
   eid:=(op->>'entry_id')::uuid;
   if exists(select 1 from public.dictionary_relations where target_entry_id=eid) then raise exception 'Remaining composition reference'; end if;
   foreach tbl in array array['dictionary_examples','dictionary_sense_derivations','dictionary_pronunciations','dictionary_etymologies','dictionary_learning_notes','dictionary_public_notes','dictionary_senses','dictionary_ai_metadata'] loop
    execute format('delete from public.%I where entry_id=$1',tbl) using eid;
   end loop;
   delete from public.dictionary_entries where id=eid;
  end loop;
  -- Publish components before words so the existing integrity guard sees formal targets.
  update public.dictionary_entries set status='published' where id=any(ids) and kind<>'word';
  update public.dictionary_entries set status='published' where id=any(ids) and kind='word';
  for eid in select id from public.dictionary_entries where id=any(ids) loop
   perform public.dictionary_assert_segment_links(eid);
  end loop;
  -- Compute actual changes from authoritative snapshots, not client-supplied diffs.
  for eid in select unnest(ids) loop
   before_detail := baseline->eid::text->'snapshot'->'detail';
   after_detail := public.dictionary_exchange_record(eid)->'snapshot'->'detail';
   foreach tbl in array array['entry','senses','relations','etymologies','learning_notes','examples','pronunciations','derivations','public_notes'] loop
    old_rows := case when tbl='entry' then case when before_detail->tbl is null then '[]'::jsonb else jsonb_build_array(before_detail->tbl) end else coalesce(before_detail->tbl,'[]') end;
    new_rows := case when tbl='entry' then case when after_detail->tbl is null then '[]'::jsonb else jsonb_build_array(after_detail->tbl) end else coalesce(after_detail->tbl,'[]') end;
    changes := changes || coalesce((select jsonb_agg(jsonb_build_object('entry_id',eid,'collection',tbl,'id',coalesce(a->>'id',b->>'id'),'operation',case when a is null then 'create' when b is null then 'delete' else 'update' end,'before',a,'after',b) order by coalesce(a->>'id',b->>'id')) from
      (select value-'revision'-'updated_at'-'created_at'-'published_at'-'status' a from jsonb_array_elements(old_rows)) x
      full join (select value-'revision'-'updated_at'-'created_at'-'published_at'-'status' b from jsonb_array_elements(new_rows)) y on a->>'id'=b->>'id'
      where a is distinct from b),'[]');
   end loop;
   old_rows := coalesce(baseline->eid::text->'snapshot'->'metadata'->'component_order','[]');
   new_rows := coalesce(public.dictionary_exchange_record(eid)->'snapshot'->'metadata'->'component_order','[]');
   if old_rows is distinct from new_rows then changes:=changes||jsonb_build_array(jsonb_build_object('entry_id',eid,'collection','component_order','id',eid,'operation','update','before',old_rows,'after',new_rows)); end if;
  end loop;
  delete from public.dictionary_v3_write_capability where transaction_id=txid_current() and actor_id=auth.uid() and entry_id=any(ids);
  result:=result||jsonb_build_object('changes',changes,'preview',preview,'deleted',(select count(*) from jsonb_array_elements(operations) where value->>'operation'='delete'));
  if preview then raise exception using errcode='ZX714',detail=result::text; end if;
  return result;
 exception when sqlstate 'ZX714' then get stacked diagnostics tbl=pg_exception_detail; return tbl::jsonb;
 end;
end $$;
revoke all on function public.apply_dictionary_exchange_v3_drafts(jsonb,boolean) from public, anon;
grant execute on function public.apply_dictionary_exchange_v3_drafts(jsonb,boolean) to authenticated;

-- Short-lived, single-use server-issued preview receipts. No pending dictionary state.
create table if not exists public.dictionary_v3_preview_receipts(
 id uuid primary key default gen_random_uuid(),
 actor_id uuid not null,
 operations jsonb not null,
 changes jsonb not null,
 expires_at timestamptz not null
);
alter table public.dictionary_v3_preview_receipts enable row level security;
revoke all on public.dictionary_v3_preview_receipts from public,anon,authenticated;
drop function if exists public.confirm_dictionary_exchange_v3(jsonb,jsonb);
create or replace function public.confirm_dictionary_exchange_v3(operations jsonb, expected_changes jsonb default null, preview_token uuid default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb; receipt public.dictionary_v3_preview_receipts%rowtype; token uuid;
begin
 if auth.uid() is null or not public.is_dictionary_admin() then raise exception 'Dictionary admin required'; end if;
 perform pg_advisory_xact_lock(710,1);
 if expected_changes is null and preview_token is null then
  result:=public.apply_dictionary_exchange_v3_drafts(operations,true);
  delete from public.dictionary_v3_preview_receipts where expires_at<=clock_timestamp();
  if jsonb_array_length(result->'changes')=0 then return result; end if;
  insert into public.dictionary_v3_preview_receipts(actor_id,operations,changes,expires_at)
   values(auth.uid(),operations,result->'changes',clock_timestamp()+interval '30 minutes') returning id into token;
  return result||jsonb_build_object('preview_token',token);
 end if;
 raise exception 'V3 preview-only mode: writes disabled';
 if preview_token is null or jsonb_typeof(expected_changes) is distinct from 'array' or jsonb_array_length(expected_changes)=0 then raise exception 'Explicit confirmed preview token required'; end if;
 select * into receipt from public.dictionary_v3_preview_receipts where id=preview_token and actor_id=auth.uid() and expires_at>clock_timestamp() for update;
 if not found then raise exception 'V3 preview expired, consumed or invalid; preview again'; end if;
 if receipt.operations is distinct from operations or receipt.changes is distinct from expected_changes then raise exception 'V3 confirmed changes differ; preview again'; end if;
 result:=public.apply_dictionary_exchange_v3_drafts(operations,false);
 if (select jsonb_agg(value order by value::text) from jsonb_array_elements(result->'changes'))
 is distinct from (select jsonb_agg(value order by value::text) from jsonb_array_elements(receipt.changes))
 then raise exception 'V3 confirmed changes differ; preview again'; end if;
 delete from public.dictionary_v3_preview_receipts where id=receipt.id;
 return result;
end $$;
revoke all on function public.confirm_dictionary_exchange_v3(jsonb,jsonb,uuid) from public,anon;
grant execute on function public.confirm_dictionary_exchange_v3(jsonb,jsonb,uuid) to authenticated;
revoke execute on function public.apply_dictionary_exchange_v3_drafts(jsonb,boolean) from authenticated;

-- Fetch authoritative baselines for the V3 planner; never expose private links.
create or replace function public.dictionary_v3_baselines(entry_ids uuid[])
returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or not public.is_dictionary_admin() then raise exception 'Dictionary admin required'; end if;
 if entry_ids is null or cardinality(entry_ids)>50000 then raise exception 'Invalid V3 batch'; end if;
 return coalesce((select jsonb_agg(r) from (select public.dictionary_exchange_record(eid) r from unnest(entry_ids) eid) q where r is not null),'[]');
end $$;
revoke all on function public.dictionary_v3_baselines(uuid[]) from public,anon;
grant execute on function public.dictionary_v3_baselines(uuid[]) to authenticated;
