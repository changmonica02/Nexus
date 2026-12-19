begin;
-- Browsing without text/domain filters needs senses only for the visible page.
-- Reuse the installed permission checks, work classification and JSON projection.
do $migration$
declare
 f text:=pg_get_functiondef('public.search_dictionary_catalog(text,text,text,text,text[],text[],integer,boolean,text[])'::regprocedure);
 first_pos int:=strpos(f,'with pending as (');
 senses_pos int:=strpos(f,'), sense_rows as (');
 summary_pos int:=strpos(f,'), summaries as (');
 last_pos int:=strpos(f,'return result;');
 browse text;
begin
 if first_pos=0 or senses_pos<=first_pos or summary_pos<=senses_pos or last_pos<=summary_pos
   or strpos(f,'r.has_candidate')=0 or strpos(f,'r.draft_senses')=0 then
  raise exception 'Unexpected catalog definition';
 end if;
 browse:=substr(f,first_pos,senses_pos-first_pos)||$page$
 ), matches as materialized (
  select e.*,0 search_rank from all_entries e
  where scope='all' or scope='word' and e.kind='word' or scope='morpheme' and e.kind=any(kind_filters)
 ), filtered as (
  select * from matches where not admin_mode or cardinality(work_filters)=0 or work_status=any(work_filters)
 ), shown as materialized (
  select * from filtered order by lower(headword) collate "C",id limit size offset page_number*size
 ), page_entries as materialized (
  select e.id,e.headword,case when e.id ~* '^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$' then e.id::uuid end eid
  from shown e
 ), page_senses as materialized (
  select e.id entry_id,s.id,s.gloss_zh_tw,s.part_of_speech::text part_of_speech,s.semantic_domain,s.semantic_subdomain,s.variants,e.headword
  from page_entries e join public.dictionary_senses s on s.entry_id=e.eid
  where not exists(select from editor_pending r where r.entry_id=e.eid and r.has_candidate)
  union all
  select e.id,(s->>'id')::uuid,s->>'gloss_zh_tw',s->>'part_of_speech',s->>'semantic_domain',s->>'semantic_subdomain',s->'variants',e.headword
  from page_entries e join editor_pending r on r.entry_id=e.eid and r.has_candidate
  cross join lateral jsonb_array_elements(coalesce(r.draft_senses,'[]')) s
 ), variant_rows as (
  select s.entry_id,s.id sid,f.ordinality ord,f.value v from page_senses s
  cross join lateral jsonb_array_elements(coalesce(nullif(s.variants,'null'),'[]')) with ordinality f
 $page$||substr(f,summary_pos,last_pos-summary_pos);
 execute substr(f,1,first_pos-1)||$$if btrim(query_text)='' and domain is null and subdomain is null then
 $$||browse||' return result; end if; '||substr(f,first_pos);
end $migration$;
commit;
