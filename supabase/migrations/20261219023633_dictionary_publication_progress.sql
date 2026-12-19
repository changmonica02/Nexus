-- This overload separates preparation from writes, and each successful call
-- commits one batch. Reopening the action creates a plan of the remaining drafts.
create function public.publish_safe_dictionary_drafts(content_verified boolean, previous_token uuid, progress_mode boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 job uuid:=previous_token; batch jsonb; item record; done int:=0; skipped int:=0; remaining int; pending_drafts int;
begin
 if auth.uid() is null or public.is_dictionary_admin() is not true or (content_verified is not true or progress_mode is not true)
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
 select count(*) into pending_drafts
 from public.dictionary_bulk_publish_previews p cross join lateral jsonb_array_elements(p.plan) n
 where p.id=job and n->>'state'='pending';
 if previous_token is null then
  select pending_drafts+count(*) into remaining from public.dictionary_bulk_additions where token=job;
  return jsonb_build_object('signature',job,'published',0,'attempted',0,'skipped',0,
    'prepared',true,'remaining',remaining,'continuation',remaining>0);
 end if;
 if pending_drafts>0 then
  batch:=public.publish_dictionary_bulk('{}','',job::text,true);
  done:=(batch->>'published')::int;
  select (batch->>'remaining')::int+count(*) into remaining from public.dictionary_bulk_additions where token=job;
  skipped:=pending_drafts-(batch->>'remaining')::int-done;
  return jsonb_build_object('signature',job,'published',done,'continuation',remaining>0,
    'attempted',done+skipped,'remaining',remaining,'skipped',skipped);
 end if;
 for item in select * from public.dictionary_bulk_additions where token=job order by review_id limit 20 loop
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
 select count(*) into remaining from public.dictionary_bulk_additions where token=job;
 return jsonb_build_object('signature',job,'published',done,'continuation',remaining>0,
   'attempted',done+skipped,'skipped',skipped,'remaining',remaining);
end $$;
revoke all on function public.publish_safe_dictionary_drafts(boolean,uuid,boolean) from public,anon;
grant execute on function public.publish_safe_dictionary_drafts(boolean,uuid,boolean) to authenticated;
