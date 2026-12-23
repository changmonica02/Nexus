-- Optional entry-level profile; all legacy senses, IDs, notes and relations remain untouched.
begin;
alter table public.dictionary_entries add column morpheme_profile jsonb;
alter table public.dictionary_entries add constraint dictionary_morpheme_profile_valid check (
 morpheme_profile is null or (
  kind in ('prefix','root','suffix') and jsonb_typeof(morpheme_profile)='object'
  and morpheme_profile ?& array['gloss_zh_tw','source_language','semantic_domain','semantic_subdomain']
  and morpheme_profile-array['gloss_zh_tw','source_language','semantic_domain','semantic_subdomain']='{}'::jsonb
  and jsonb_typeof(morpheme_profile->'gloss_zh_tw')='string'
  and jsonb_typeof(morpheme_profile->'source_language')='string'
  and morpheme_profile->>'source_language' in ('la','grc','ang','fro','non','enm','fr','ine-pro','gem-pro','la-med','la-new','de','nl','it','es','pt','ar','he','sa','fa','other','unknown')
  and jsonb_typeof(morpheme_profile->'semantic_domain') in ('string','null')
  and jsonb_typeof(morpheme_profile->'semantic_subdomain') in ('string','null')
  and public.dictionary_valid_morpheme_sense(morpheme_profile->>'semantic_domain',morpheme_profile->>'semantic_subdomain',null)
 ) is true
);

-- Reuse existing guarded, revision-aware RPCs. Abort on incompatible server source.
do $migration$
declare f text; old text;
begin
 f:=pg_get_functiondef('public.apply_dictionary_bundle(jsonb,boolean,boolean)'::regprocedure);
 old:=$a$array['id','kind','headword','revision','word_segments']$a$;
 if strpos(f,old)=0 then raise exception 'Unexpected bundle whitelist';end if;
 f:=replace(f,old,$a$array['id','kind','headword','revision','word_segments','morpheme_profile']$a$);execute f;

 f:=pg_get_functiondef('public.get_published_dictionary_entry(uuid)'::regprocedure);
 old:='e.id,e.kind,e.headword,e.status,e.published_at,e.word_segments';
 if strpos(f,old)=0 then raise exception 'Unexpected published entry projection';end if;
 execute replace(f,old,old||',e.morpheme_profile');

 f:=pg_get_functiondef('public.dictionary_normalize_snapshot(jsonb)'::regprocedure);
 old:=$a$case when s#>'{detail,entry,word_segments}'='null'::jsonb then s#-'{detail,entry,word_segments}' else s end$a$;
 if strpos(f,old)=0 then raise exception 'Unexpected snapshot normalizer';end if;
 execute replace(f,old,'(case when s#>''{detail,entry,morpheme_profile}''=''null''::jsonb then ('||old||')#-''{detail,entry,morpheme_profile}'' else ('||old||') end)');

 f:=pg_get_functiondef('public.dictionary_assert_safe_transfer(jsonb,jsonb)'::regprocedure);
 old:=$a$foreach section in array array['dictionary_senses'$a$;
 if strpos(f,old)=0 then raise exception 'Unexpected safe transfer guard';end if;
 execute replace(f,old,$a$if c#>'{bundle,dictionary_entries,0,morpheme_profile}' is not null
 and coalesce(c#>'{bundle,dictionary_entries,0,morpheme_profile}','null') is distinct from coalesce(base#>'{bundle,dictionary_entries,0,morpheme_profile}','null')
 and coalesce(base#>'{bundle,dictionary_entries,0,morpheme_profile}','null')<>'null'::jsonb
 then raise exception 'Existing morpheme profile requires review';end if;
 foreach section in array array['dictionary_senses'$a$);

 f:=pg_get_functiondef('public.search_dictionary_catalog(text,text,text,text,text[],text[],integer,boolean,text[])'::regprocedure);
 old:=$a$r.candidate#>'{bundle,dictionary_senses}' draft_senses,$a$;
 if strpos(f,old)=0 then raise exception 'Unexpected catalog draft projection';end if;
 f:=replace(f,old,old||$a$ r.candidate#>'{bundle,dictionary_entries,0,morpheme_profile}' draft_profile,$a$);
 old:=$a$coalesce(r.draft_headword,e.headword) headword,e.status$a$;
 if strpos(f,old)=0 then raise exception 'Unexpected catalog entry projection';end if;
 f:=replace(f,old,$a$coalesce(r.draft_headword,e.headword) headword,case when r.draft_profile is not null then nullif(r.draft_profile,'null'::jsonb) else e.morpheme_profile end morpheme_profile,e.status$a$);
 old:=$a$select p.entry_id,p.kind,p.headword,'draft',0$a$;
 if strpos(f,old)=0 then raise exception 'Unexpected pending catalog projection';end if;
 f:=replace(f,old,$a$select p.entry_id,p.kind,p.headword,null::jsonb,'draft',0$a$);
 old:=$a$and (domain is null or sf.domain_match)$a$;
 if strpos(f,old)=0 then raise exception 'Unexpected catalog domain filter';end if;
 f:=replace(f,old,$a$and (domain is null or case when e.morpheme_profile is null then sf.domain_match else e.morpheme_profile->>'semantic_domain'=domain and (subdomain is null or e.morpheme_profile->>'semantic_subdomain'=subdomain) end)$a$);
 old:=$a$or sf.gloss_match or vh.entry_id is not null$a$;
 if strpos(f,old)=0 then raise exception 'Unexpected catalog text filter';end if;
 f:=replace(f,old,old||$a$ or strpos(lower(e.morpheme_profile->>'gloss_zh_tw'),lower(btrim(query_text)))>0 or strpos(lower(e.morpheme_profile->>'source_language'),lower(btrim(query_text)))>0$a$);
 old:=$a$coalesce(s.summary,'') summary$a$;
 if strpos(f,old)=0 then raise exception 'Unexpected catalog summary';end if;
 f:=replace(f,old,$a$coalesce(e.morpheme_profile->>'gloss_zh_tw',s.summary,'') summary$a$);
 execute f;

 f:=pg_get_functiondef('public.search_dictionary_relation_targets(text,integer)'::regprocedure);
 old:=$a$when exists(select 1 from public.dictionary_senses s where s.entry_id=e.id and strpos(lower(s.gloss_zh_tw),q)>0)$a$;
 if strpos(f,old)=0 then raise exception 'Unexpected relation search';end if;
 f:=replace(f,old,$a$when strpos(lower(e.morpheme_profile->>'gloss_zh_tw'),q)>0 or exists(select 1 from public.dictionary_senses s where s.entry_id=e.id and strpos(lower(s.gloss_zh_tw),q)>0)$a$);
 old:=$a$'part_of_speech',s.part_of_speech) order by s.id$a$;
 if strpos(f,old)=0 then raise exception 'Unexpected relation sense projection';end if;
 execute replace(f,old,$a$'part_of_speech',s.part_of_speech,'variants',s.variants) order by s.id$a$);
end $migration$;
notify pgrst,'reload schema';
commit;
