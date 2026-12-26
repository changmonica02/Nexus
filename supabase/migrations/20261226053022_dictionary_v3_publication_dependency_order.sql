-- Preserve the existing executor, security and preview rollback logic.
-- Fail closed if the expected publication phase has changed.
do $migration$
declare definition text; expected constant text := $old$  -- Publish components before words so the existing integrity guard sees formal targets.
  update public.dictionary_entries set status='published' where id in (select w.entry_id from pg_temp.nexus_v3_work w) and kind<>'word';
  update public.dictionary_entries set status='published' where id in (select w.entry_id from pg_temp.nexus_v3_work w) and kind='word';
$old$;
 replacement constant text := $new$  -- Publish only entries whose final dependencies are already published.
  -- Each wave is independent; no row-order assumption within a single UPDATE.
  while exists(select 1 from public.dictionary_entries e join pg_temp.nexus_v3_work w on w.entry_id=e.id where e.status<>'published') loop
   update public.dictionary_entries e set status='published'
   from pg_temp.nexus_v3_work w
   where e.id=w.entry_id and e.status<>'published'
     and not exists(select 1 from public.dictionary_relations r
       join public.dictionary_entries t on t.id=r.target_entry_id
       where r.entry_id=e.id and t.status<>'published');
   if not found then
    raise exception 'V3 cannot publish: cyclic dependency or unpublished related entry';
   end if;
  end loop;
$new$;
begin
 select pg_get_functiondef('public.apply_dictionary_exchange_v3_drafts(jsonb,boolean)'::regprocedure) into strict definition;
 if strpos(definition,replacement)>0 then return; end if;
 if strpos(definition,expected)=0 or length(definition)-length(replace(definition,expected,''))<>length(expected) then
  raise exception 'Unexpected V3 publication phase; migration aborted';
 end if;
 execute replace(definition,expected,replacement);
end $migration$;
