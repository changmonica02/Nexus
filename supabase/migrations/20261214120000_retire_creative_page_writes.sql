-- Permanent creation retirement. Keep compact tombstones and original receipt fingerprints.
-- No shared attachment, study, account or FICTIO data is deleted.
alter table public.workspace_tombstones add column if not exists retired_creation boolean not null default false;
-- Existing tombstones made by the one-time purge are marked on deployment separately,
-- using verified IDs; ordinary tombstones must never be classified as creation.
do $$
declare definition text; anchor text; replacement text;
begin
  select pg_get_functiondef('public.apply_workspace_operations(jsonb)'::regprocedure) into definition;
  anchor := '    if previous.id is not null then';
  replacement := $guard$
    if entity='pages' and (
        tomb.retired_creation
        or current_row->>'kind' in ('creative','novel_chapter')
        or (current_row is null and action='save' and op->'value'->>'kind' in ('creative','novel_chapter'))
    ) then
      -- Never destroy a live normal page based on an incoming kind.
      if current_row is not null and current_row->>'kind' not in ('creative','novel_chapter') then
        raise exception 'Retired creation ID conflicts with active page';
      end if;
      if tomb.entity_id is null then
        next_revision := greatest(coalesce((current_row->>'revision')::bigint,0)+1,expected+1);
        stamp := floor(extract(epoch from clock_timestamp())*1000)::bigint;
        insert into public.workspace_tombstones(owner_id,entity_type,entity_id,revision,deleted_at,retired_creation)
          values(actor,'pages',entity_id,next_revision,stamp,true);
        delete from public.pages p where p.owner_id=actor and p.id=workspace.entity_id and p.kind in ('creative','novel_chapter');
      else
        next_revision := tomb.revision;
        stamp := tomb.deleted_at;
      end if;
      result := jsonb_build_object('entity_type',entity,'entity_id',entity_id,'revision',next_revision,'deleted_at',stamp,'hard_deleted',true);
      if previous.id is null then
        insert into public.workspace_operation_receipts(owner_id,id,fingerprint,result) values(actor,operation_id,fingerprint,result);
      end if;
      results := results || jsonb_build_array(result);
      continue;
    end if;
    if previous.id is not null then$guard$;
  if (length(definition)-length(replace(definition,anchor,'')))/length(anchor) <> 1
     or position('if found and previous.fingerprint <> fingerprint' in definition)=0
     or position('into current_row using entity_id, actor;' in definition)=0 then
    raise exception 'Unexpected workspace RPC contract; retirement not applied';
  end if;
  execute replace(definition,anchor,replacement);
end $$;
-- Purge any surviving creation rows, with permanent owner-scoped tombstones.
insert into public.workspace_tombstones(owner_id,entity_type,entity_id,revision,deleted_at,retired_creation)
select owner_id,'pages',id,revision+1,floor(extract(epoch from clock_timestamp())*1000)::bigint,true
from public.pages where kind in ('creative','novel_chapter')
on conflict(owner_id,entity_type,entity_id) do update set retired_creation=true;
delete from public.pages where kind in ('creative','novel_chapter');
-- Defense in depth: direct writes are already revoked; prevent other privileged paths.
alter table public.pages add constraint pages_no_retired_creation
check (kind not in ('creative','novel_chapter'));
