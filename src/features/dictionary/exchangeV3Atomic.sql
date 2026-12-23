-- Integration candidate; not installed in production.
-- V3 uses transaction-scoped publication capability, without creating review records.
-- Candidate only: install after integration and regression validation.
create or replace function public.apply_dictionary_exchange_v3_drafts(operations jsonb, preview boolean default true)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare op jsonb; eid uuid; current_record jsonb; draft jsonb; drafts jsonb := '[]'; ids uuid[] := '{}'; result jsonb; tbl text;
begin
 if preview is null then raise exception 'Explicit preview flag required'; end if;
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
  insert into public.dictionary_approval_capability
   select txid_current(),id from public.dictionary_entries where id=any(ids);
  update public.dictionary_entries set status='draft' where id=any(ids);
  -- Remove outgoing relations of explicitly deleted entries before target removal.
  delete from public.dictionary_relations where entry_id in (select (value->>'entry_id')::uuid from jsonb_array_elements(operations) where value->>'operation'='delete');
  if jsonb_array_length(drafts)>0 then result := public.apply_dictionary_drafts(drafts,false,true); else result:='{}'; end if;
  for op in select value from jsonb_array_elements(operations) where value->>'operation'='delete' loop
   eid:=(op->>'entry_id')::uuid;
   if exists(select 1 from public.dictionary_relations where target_entry_id=eid) then raise exception 'Remaining composition reference'; end if;
   foreach tbl in array array['dictionary_examples','dictionary_sense_derivations','dictionary_pronunciations','dictionary_etymologies','dictionary_learning_notes','dictionary_public_notes','dictionary_senses','dictionary_ai_metadata'] loop
    execute format('delete from public.%I where entry_id=$1',tbl) using eid;
   end loop;
   delete from public.dictionary_entries where id=eid;
  end loop;
  update public.dictionary_entries set status='published' where id=any(ids);
  for eid in select id from public.dictionary_entries where id=any(ids) loop
   perform public.dictionary_assert_segment_links(eid);
  end loop;
  delete from public.dictionary_approval_capability where transaction_id=txid_current();
  result:=result||jsonb_build_object('preview',preview,'deleted',(select count(*) from jsonb_array_elements(operations) where value->>'operation'='delete'));
  if preview then raise exception using errcode='ZX714',detail=result::text; end if;
  return result;
 exception when sqlstate 'ZX714' then get stacked diagnostics tbl=pg_exception_detail; return tbl::jsonb;
 end;
end $$;
revoke all on function public.apply_dictionary_exchange_v3_drafts(jsonb,boolean) from public, anon;
grant execute on function public.apply_dictionary_exchange_v3_drafts(jsonb,boolean) to authenticated;
