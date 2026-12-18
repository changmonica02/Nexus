begin;
-- Preserve the export contract, including membership, content hashes and cursor.
do $migration$
declare
 f text:=pg_get_functiondef('public.export_dictionary_exchange_page(text[],text[],text,text,text,boolean,boolean)'::regprocedure);
 h text:=pg_get_functiondef('public.recheck_dictionary_reviews(uuid)'::regprocedure);
begin
 if strpos(f,'e.id::text=any(keys)')=0 or strpos(f,'where e.id::text=k;')=0
 or strpos(f,'foreach k in array')=0 or strpos(f,'  end loop;')=0 or strpos(f,'order by key limit 100')=0 or strpos(h,'limit 100 for update')=0 or strpos(h,'when n=100 then')=0 then
  raise exception 'Unexpected dictionary batch definitions';
 end if;
 f:=replace(f,'=any(keys)',' in (select unnest(keys))');
 -- The original endpoint continues serving clients resuming 100-row jobs.
 f:=replace(f,'return jsonb_build_object(''records'',result','return jsonb_build_object(''large_pages'',true,''records'',result');
 execute f;
 f:=replace(f,'public.export_dictionary_exchange_page(','public.export_dictionary_exchange_large_page(');
 f:=replace(f,'order by key limit 100','order by key limit 300');
 f:=substr(f,1,strpos(f,'  foreach k in array')-1)||$page$
  with page_rows as materialized (
   select x.key as entry_key, case when e.id is not null then public.dictionary_exchange_record(e.id) end as snapshot_record,
    public.dictionary_transfer_reviews(x.key) as pending_sources
   from unnest(batch) as x(key) left join public.dictionary_entries e
    on e.id=case when x.key ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then x.key::uuid end
  )
  select coalesce(jsonb_agg(
   coalesce(snapshot_record,jsonb_build_object('snapshot',null,'reviews','[]'::jsonb,'version',null))
   ||jsonb_build_object('entry_id',entry_key,'import_reviews',pending_sources)
   ||case when jsonb_array_length(pending_sources)=1 then jsonb_build_object('import_candidate',pending_sources->0->'item'->'draft') else '{}'::jsonb end
   order by entry_key),'[]'::jsonb),max(entry_key) into result,last_key from page_rows;
 $page$||substr(f,strpos(f,'  end loop;')+length('  end loop;'));
 execute f;
 execute replace(replace(h,'limit 100 for update','limit 400 for update'),'when n=100 then','when n=400 then');
end $migration$;
revoke all on function public.export_dictionary_exchange_large_page(text[],text[],text,text,text,boolean,boolean) from public,anon;
grant execute on function public.export_dictionary_exchange_large_page(text[],text[],text,text,text,boolean,boolean) to authenticated;
-- Rechecking an unchanged yellow draft must not churn the cache or its WAL.
do $$
declare f text:=pg_get_functiondef('public.dictionary_refresh_additive(public.dictionary_review_drafts)'::regprocedure);
begin
 execute replace(f,'do update set revision=excluded.revision;',
 'do update set revision=excluded.revision where dictionary_additive_reviews.revision<>excluded.revision;');
end $$;
commit;
