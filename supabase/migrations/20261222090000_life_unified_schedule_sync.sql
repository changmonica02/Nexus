begin;
-- These are the existing Page model fields, previously persisted only on the client.
alter table public.pages add column if not exists life_mode text;
alter table public.pages add column if not exists life_schedule jsonb;
alter table public.pages add column if not exists life_calendar_visible boolean;
do $migration$
declare definition text := pg_get_functiondef('public.apply_workspace_operations(jsonb)'::regprocedure);
begin
 if not exists(select 1 from pg_constraint where conrelid='public.pages'::regclass and conname='pages_life_mode_check') then
  alter table public.pages add constraint pages_life_mode_check check (life_mode is null or (kind='todo' and life_mode in ('task','schedule')));
 end if;
 if not exists(select 1 from pg_constraint where conrelid='public.pages'::regclass and conname='pages_life_schedule_check') then
  alter table public.pages add constraint pages_life_schedule_check check (
    (life_schedule is null or (kind='todo' and jsonb_typeof(life_schedule)='object' and octet_length(life_schedule::text)<=524288))
    and (life_mode is distinct from 'schedule' or coalesce(
      jsonb_typeof(life_schedule->'starts_at')='number' and jsonb_typeof(life_schedule->'ends_at')='number'
      and (life_schedule->>'ends_at')::numeric >= (life_schedule->>'starts_at')::numeric
      and jsonb_typeof(life_schedule->'all_day')='boolean',false)));
 end if;
 if strpos(definition, $$'planning_parent','life_mode','life_schedule','life_calendar_visible'$$)=0 then
  if strpos(definition, $$'task_plan','planning_parent'$$)=0 then raise exception 'Planning sync whitelist not found'; end if;
  definition := replace(definition, $$'task_plan','planning_parent'$$, $$'task_plan','planning_parent','life_mode','life_schedule','life_calendar_visible'$$);
 end if;
 -- Preserve the existing idempotent automation receipt behavior for Page-backed schedule occurrences.
 if strpos(definition, $$entity_id ~ '^automation:[0-9a-f]{64}$' and op->'value'->>'life_mode'='schedule'$$)=0 then
  if strpos(definition, $$entity_id ~ '^automation_task_[0-9a-f]{64}$' and op->'value'->>'kind'='todo'$$)=0 then raise exception 'Automation task guard not found'; end if;
  definition := replace(definition,
    $$entity_id ~ '^automation_task_[0-9a-f]{64}$' and op->'value'->>'kind'='todo'$$,
    $$(entity_id ~ '^automation_task_[0-9a-f]{64}$' or (entity_id ~ '^automation:[0-9a-f]{64}$' and op->'value'->>'life_mode'='schedule')) and op->'value'->>'kind'='todo'$$);
 end if;
 execute definition;
end $migration$;
commit;
