-- Integration candidate; not installed in production.
-- Existing published content remains subject to the Review workflow.
create or replace function public.apply_dictionary_exchange_v3_drafts(operations jsonb, preview boolean default true)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare op jsonb; eid uuid; current_record jsonb; draft jsonb; drafts jsonb := '[]'; ids uuid[] := '{}'; result jsonb;
begin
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
  if exists(select 1 from public.dictionary_entries where id=eid and status<>'draft') then raise exception 'Published content requires Review'; end if;
  if exists(select 1 from public.dictionary_review_drafts where entry_id=eid and state='active') then raise exception 'Active Review blocks V3 write'; end if;
  if op->>'operation' not in ('create','update') or op->>'operation' is null then raise exception 'Unsupported operation in draft executor'; end if;
  if (op->>'operation'='create') is distinct from (current_record is null) then raise exception 'V3 identity conflict'; end if;
  draft := op->'draft';
  if jsonb_typeof(draft) is distinct from 'object' or draft ? 'ai' or draft ? 'replace_editor_children' then raise exception 'Unsupported draft payload'; end if;
  if jsonb_array_length(draft->'bundle'->'dictionary_entries') is distinct from 1 or (draft->'bundle'->'dictionary_entries'->0->>'id')::uuid is distinct from eid then raise exception 'Draft identity mismatch'; end if;
  drafts := drafts || jsonb_build_array(draft);
 end loop;
 -- Existing draft writer raises on any failure, and preview rolls back its subtransaction.
 result := public.apply_dictionary_drafts(drafts,preview,true);
 return result;
end $$;
revoke all on function public.apply_dictionary_exchange_v3_drafts(jsonb,boolean) from public, anon;
grant execute on function public.apply_dictionary_exchange_v3_drafts(jsonb,boolean) to authenticated;
