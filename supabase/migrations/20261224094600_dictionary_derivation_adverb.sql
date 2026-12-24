begin;
do $patch$
declare f text;
begin
  f := pg_get_functiondef('public.dictionary_valid_morpheme_sense(text,text,jsonb)'::regprocedure);
  if strpos(f, '"derivation":["verb","noun","adjective","variable"]') = 0 then
    raise exception 'Unexpected derivation category definition';
  end if;
  execute replace(f, '"derivation":["verb","noun","adjective","variable"]', '"derivation":["verb","noun","adjective","adverb","variable"]');
end
$patch$;
commit;
