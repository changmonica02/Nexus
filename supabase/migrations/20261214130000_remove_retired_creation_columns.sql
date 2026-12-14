-- The earlier permanent retirement migration remains in history.
-- Remove only creation-specific page payloads; keep shared assistant and attachment fields.
do $$
declare definition text; anchor text := '''creative_type'',''character_data'',''novel_settings'',''assistant_blocks''';
begin
  if exists(select 1 from public.pages where kind in ('creative','novel_chapter')) then
    raise exception 'Retired creation rows must be purged first';
  end if;
  select pg_get_functiondef('public.apply_workspace_operations(jsonb)'::regprocedure) into definition;
  if (length(definition)-length(replace(definition,anchor,'')))/length(anchor) <> 1
     or position('tomb.retired_creation' in definition)=0 then
    raise exception 'Unexpected retirement RPC contract';
  end if;
  execute replace(definition,anchor,'''assistant_blocks''');
end $$;
alter table public.pages
  drop constraint if exists novel_chapter_required_fields,
  drop column creative_type,
  drop column character_data,
  drop column novel_settings;
drop index if exists public.pages_novel_chapter_order;
