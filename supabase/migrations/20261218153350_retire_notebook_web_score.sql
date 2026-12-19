-- Extend the existing offline-client retirement path. Keep only deletion
-- metadata so stale saves cannot recreate a removed page.
do $$
declare
  definition text := pg_get_functiondef('public.apply_workspace_operations(jsonb)'::regprocedure);
  anchor text := '(''creative'',''novel_chapter'')';
begin
  if (length(definition)-length(replace(definition,anchor,''))) <> 4*length(anchor)
     or position('tomb.retired_creation' in definition)=0 then
    raise exception 'Unexpected workspace sync contract';
  end if;
  execute replace(definition,anchor,'(''creative'',''novel_chapter'',''note'',''document'',''presentation'',''web'',''score'')');
end $$;

alter table public.pages add constraint pages_no_retired_editors
  check (kind not in ('note','document','presentation','web','score')) not valid;

insert into public.workspace_tombstones(owner_id,entity_type,entity_id,revision,deleted_at,retired_creation)
select owner_id,'pages',id,revision+1,floor(extract(epoch from clock_timestamp())*1000)::bigint,true
from public.pages where kind in ('note','document','presentation','web','score')
on conflict(owner_id,entity_type,entity_id) do update
set retired_creation=true, revision=greatest(workspace_tombstones.revision,excluded.revision),
    deleted_at=excluded.deleted_at;

update public.workspace_operation_receipts r
set result=jsonb_build_object('entity_type','pages','entity_id',t.entity_id,'revision',t.revision,'deleted_at',t.deleted_at,'hard_deleted',true)
from public.workspace_tombstones t
where r.owner_id=t.owner_id and t.entity_type='pages' and t.retired_creation
  and r.result->>'entity_type'='pages' and r.result->>'entity_id'=t.entity_id::text
  and r.result->'row'->>'kind' in ('note','document','presentation','web','score');

delete from public.pages where kind in ('note','document','presentation','web','score');
alter table public.pages validate constraint pages_no_retired_editors;
