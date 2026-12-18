begin;
-- Keep the established predicates, ranking, status rules and page projection.
-- Group only identifiers, then project the handful of fields used by search.
do $migration$
declare
 f text:=pg_get_functiondef('public.search_dictionary_catalog(text,text,text,text,text[],text[],integer,boolean,text[])'::regprocedure);
 first_pos int:=strpos(f,'), editor_pending as (');
 last_pos int:=strpos(f,'), all_entries as (');
begin
 if first_pos=0 or last_pos<=first_pos or strpos(f,'dictionary_additive_reviews')=0 then
  raise exception 'Unexpected dictionary catalog definition';
 end if;
 f:=substr(f,1,first_pos-1)||$body$
 ), active_counts as (
  select entry_id,count(*)::int n,min(id::text)::uuid review_id
  from public.dictionary_review_drafts where admin_mode and state='active' group by entry_id
 ), editor_pending as materialized (
  select g.entry_id,g.n,(a.review_id is not null and live.id is not null) additive,
   r.candidate#>>'{bundle,dictionary_entries,0,kind}' draft_kind,
   r.candidate#>>'{bundle,dictionary_entries,0,headword}' draft_headword,
   r.candidate#>'{bundle,dictionary_senses}' draft_senses,
   r.candidate is not null has_candidate
  from active_counts g
  left join public.dictionary_review_drafts r on g.n=1 and r.id=g.review_id
  left join public.dictionary_additive_reviews a on a.review_id=r.id and a.revision=r.revision
  left join public.dictionary_entries live on live.id=g.entry_id and live.revision=r.base_revision
 $body$||substr(f,last_pos);
 f:=replace(f,'coalesce(r.candidate#>>''{bundle,dictionary_entries,0,kind}'',e.kind)','coalesce(r.draft_kind,e.kind)');
 f:=replace(f,'coalesce(r.candidate#>>''{bundle,dictionary_entries,0,headword}'',e.headword)','coalesce(r.draft_headword,e.headword)');
 f:=replace(f,'coalesce(r.candidate#>''{bundle,dictionary_senses}'',''[]'')','coalesce(r.draft_senses,''[]'')');
 f:=replace(f,'and r.candidate is not null','and r.has_candidate');
 f:=replace(f,'where r.candidate is not null','where r.has_candidate');
 if strpos(substr(f,strpos(f,'), all_entries as (')),'r.candidate')>0 then raise exception 'Unexpected candidate access';end if;
 execute f;
end $migration$;
commit;
