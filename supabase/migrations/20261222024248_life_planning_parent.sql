begin;
alter table public.pages add column if not exists planning_parent text;
do $migration$
declare definition text := pg_get_functiondef('public.apply_workspace_operations(jsonb)'::regprocedure);
begin
 if not exists(select 1 from pg_constraint where conrelid='public.pages'::regclass and conname='pages_planning_parent_check') then
  alter table public.pages add constraint pages_planning_parent_check check (planning_parent is null or (kind='todo' and length(planning_parent) between 6 and 512 and (planning_parent like 'task:%' or planning_parent like 'schedule:%') and planning_parent <> 'task:'||id));
 end if;
 if strpos(definition, $$'task_plan','planning_parent'$$)=0 then
  if strpos(definition, $$'task_repeat_day','task_plan'$$)=0 then raise exception 'Planning sync whitelist not found'; end if;
  definition := replace(definition, $$'task_repeat_day','task_plan'$$, $$'task_repeat_day','task_plan','planning_parent'$$);
  execute definition;
 end if;
end $migration$;
commit;