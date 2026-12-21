begin;
-- Exclude pending imports and active reviews from first publication, both
-- when capturing membership and when rechecking it under the publication lock.
do $migration$
declare f text:=pg_get_functiondef('public.dictionary_bulk_publish_work(text[],text,boolean,text)'::regprocedure);
 scope text:=$$from public.dictionary_entries where status='draft'$$;
begin
 if array_length(string_to_array(f,scope),1)<>3 then raise exception 'Unexpected publication scope'; end if;
 execute replace(f,scope,scope||$$
   and not exists(select from public.dictionary_review_drafts r where r.entry_id=dictionary_entries.id and r.state='active')
   and not exists(select from public.dictionary_import_review_items i where i.entry_id=dictionary_entries.id::text
     and public.dictionary_transfer_pending(i.item,i.pending_count))$$);
end $migration$;

-- Capture only identifiers and revisions, scoped to the same expiring admin token.
create table public.dictionary_bulk_additions(
 token uuid references public.dictionary_bulk_publish_previews(id) on delete cascade,
 review_id uuid, revision bigint not null, primary key(token,review_id)
);
alter table public.dictionary_bulk_additions enable row level security;
revoke all on public.dictionary_bulk_additions from public,anon,authenticated;

create function public.publish_safe_dictionary_drafts(content_verified boolean, previous_token uuid default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 job uuid:=previous_token; batch jsonb; item record; done int:=0; skipped int:=0; more boolean;
begin
 if auth.uid() is null or public.is_dictionary_admin() is not true or content_verified is not true
 then raise exception 'Confirmed dictionary administrator required'; end if;
 perform pg_advisory_xact_lock(710,1);
 if job is null then
  batch:=public.preview_dictionary_bulk_publish('{}','');
  job:=(batch->>'signature')::uuid;
  insert into public.dictionary_bulk_additions
   select job,r.id,r.revision from public.dictionary_additive_reviews a
   join public.dictionary_review_drafts r on r.id=a.review_id and r.revision=a.revision
   join public.dictionary_entries e on e.id=r.entry_id and e.revision=r.base_revision
   where e.status='published' and r.state='active' and r.source='json'
   and not exists(select from public.dictionary_review_drafts other where other.entry_id=r.entry_id and other.state='active' and other.id<>r.id)
   and not exists(select from public.dictionary_import_review_items i where i.entry_id=e.id::text and public.dictionary_transfer_pending(i.item,i.pending_count));
 else
  perform 1 from public.dictionary_bulk_publish_previews where id=job and actor_id=auth.uid()
   and expires_at>now() and kind_filters='{}' and query_text='' for update;
  if not found then raise exception 'Invalid publication token'; end if;
 end if;
 if exists(select from public.dictionary_bulk_publish_previews p cross join lateral jsonb_array_elements(p.plan) n
           where p.id=job and n->>'state'='pending') then
  batch:=public.publish_dictionary_bulk('{}','',job::text,true);
  done:=(batch->>'published')::int;
  if (batch->>'continuation')::boolean and not (batch->>'no_progress')::boolean then
   return jsonb_build_object('signature',job,'published',done,'continuation',true,'attempted',batch->'attempted');
  end if;
 end if;
 for item in select * from public.dictionary_bulk_additions where token=job order by review_id limit 50 loop
  -- Recheck classification, competing drafts and pending imports at execution.
  perform r.id from public.dictionary_review_drafts r
   join public.dictionary_additive_reviews a on a.review_id=r.id and a.revision=r.revision
   join public.dictionary_entries e on e.id=r.entry_id and e.revision=r.base_revision
   where r.id=item.review_id and r.revision=item.revision and r.state='active' and r.source='json' and e.status='published'
   and not exists(select from public.dictionary_review_drafts other where other.entry_id=r.entry_id and other.state='active' and other.id<>r.id)
   and not exists(select from public.dictionary_import_review_items i where i.entry_id=e.id::text and public.dictionary_transfer_pending(i.item,i.pending_count))
   and public.dictionary_only_additions(public.dictionary_snapshot_candidate(r.base_snapshot),r.candidate)
   for update of r,e;
  if found then
   begin
    perform public.approve_dictionary_review(item.review_id,item.revision,true);
    done:=done+1;
   exception when raise_exception or integrity_constraint_violation then skipped:=skipped+1;
   end;
  else skipped:=skipped+1;
  end if;
  delete from public.dictionary_bulk_additions where token=job and review_id=item.review_id;
 end loop;
 more:=exists(select from public.dictionary_bulk_additions where token=job);
 return jsonb_build_object('signature',job,'published',done,'continuation',more,'attempted',done+skipped,'skipped',skipped);
end $$;
revoke all on function public.publish_safe_dictionary_drafts(boolean,uuid) from public,anon;
grant execute on function public.publish_safe_dictionary_drafts(boolean,uuid) to authenticated;
commit;
