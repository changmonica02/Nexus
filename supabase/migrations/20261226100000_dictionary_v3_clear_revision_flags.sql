CREATE OR REPLACE FUNCTION public.dictionary_v3_commit_staged(preview_token uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare receipt public.dictionary_v3_preview_receipts%rowtype; result jsonb;
begin
 if auth.uid() is null or public.is_dictionary_admin() is not true then raise exception 'Dictionary admin required'; end if;
 perform pg_advisory_xact_lock(710,1);
 select * into receipt from public.dictionary_v3_preview_receipts r
 where r.id=preview_token and r.actor_id=auth.uid() and r.expires_at>clock_timestamp() for update;
 if not found then raise exception 'V3 preview expired, consumed or invalid; preview again'; end if;
 -- Confirm exactly the immutable, actor-bound receipt. Revalidate every version,
 -- every reference and the actual final diff; no intermediate formal commits.
 result:=public.apply_dictionary_exchange_v3_drafts(receipt.operations,false);
 if result->'changes' is distinct from receipt.changes then raise exception 'V3 confirmed changes differ; preview again'; end if;
 -- Only clear the exact exported marker for an entry with an authoritative change.
 delete from public.dictionary_revision_flags f
 using jsonb_array_elements(receipt.operations) op
 where f.entry_id=(op->>'entry_id')::uuid
 and f.revision::text=op->>'review_revision'
 and exists(select 1 from jsonb_array_elements(result->'changes') c where c->>'entry_id'=f.entry_id::text);
 delete from public.dictionary_v3_preview_receipts r where r.id=receipt.id;
 return jsonb_build_object('change_count',jsonb_array_length(result->'changes'));
end $function$
;
revoke execute on function public.dictionary_v3_commit_staged(uuid) from public,anon,authenticated;
