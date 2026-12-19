begin;
alter table public.dictionary_examples drop constraint dictionary_examples_body_check,
 add constraint dictionary_examples_text_check check (
   btrim(body)<>'' or (derivation_id is not null and coalesce(btrim(translation_zh_tw),'')<>'')
 );
do $migration$
declare f text:=pg_get_functiondef('public.dictionary_apply_sense_extensions(uuid,jsonb,boolean)'::regprocedure);
 old_clause text:=$$or nullif(btrim(r->>'body'),'') is null$$;
begin
 if strpos(f,old_clause)=0 then raise exception 'Unexpected example validation'; end if;
 execute replace(f,old_clause,$$or jsonb_typeof(r->'body') is distinct from 'string'
     or (nullif(btrim(r->>'body'),'') is null and nullif(btrim(r->>'translation_zh_tw'),'') is null)$$);
end $migration$;
commit;
