begin;
-- Count-only endpoint retains the same membership and admin guard as the existing export.
do $migration$
declare f text:=pg_get_functiondef('public.export_dictionary_exchange_page(text[],text[],text,text,text,boolean,boolean)'::regprocedure);
 pos integer;
begin
 pos:=strpos(f,' select coalesce(array_agg(e.id order by e.id)');
 if pos=0 then raise exception 'Unexpected export scope definition'; end if;
 f:=replace(substr(f,1,pos-1),'public.export_dictionary_exchange_page(','public.count_dictionary_exchange_scope(');
 f:=f||$tail$
 return jsonb_build_object('total',cardinality(keys),'scope_version','','large_pages',true);
end$function$;
$tail$;
 execute f;
end $migration$;
revoke all on function public.count_dictionary_exchange_scope(text[],text[],text,text,text,boolean,boolean) from public,anon;
grant execute on function public.count_dictionary_exchange_scope(text[],text[],text,text,text,boolean,boolean) to authenticated;

-- Preserve the exact digest format and ordering, but permit a hash/semi join
-- rather than repeatedly searching a large parameter array for every row.
do $migration$
declare f text:=pg_get_functiondef('public.dictionary_exchange_scope_version(uuid[])'::regprocedure);
begin
 if strpos(f,'=any($1)')=0 then raise exception 'Unexpected scope version definition'; end if;
 execute replace(f,'=any($1)',' in (select unnest($1))');
end $migration$;
commit;
