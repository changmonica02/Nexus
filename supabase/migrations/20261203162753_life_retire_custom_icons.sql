begin;

alter table public.life_schedule_events drop constraint if exists life_schedule_events_check1;
alter table public.life_schedule_events drop constraint if exists life_schedule_events_milestone_shape;
alter table public.life_schedule_events add constraint life_schedule_events_milestone_shape check (
  milestone is null or (
    all_day and starts_at = ends_at and jsonb_typeof(milestone) = 'object'
    and jsonb_typeof(milestone->'yearly') is not distinct from 'boolean'
    and coalesce(milestone->>'mode' in ('remaining','elapsed'), false)
    and coalesce(milestone->>'style' in ('green','sand','plain'), false)
    and (milestone->'image' = 'null'::jsonb or
      coalesce(length(milestone->>'image') <= 180000 and milestone->>'image' ~ '^data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$' , false))
  )
);

create or replace function public.life_strip_retired_default_icons()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  if tg_table_name = 'life_schedule_events' then
    if new.milestone->'icon' = '"◆"'::jsonb then
      new.milestone := new.milestone - 'icon';
    end if;
  elsif tg_table_name = 'life_finance_records' then
    if new.kind in ('account','subscription','goal') and new.payload->'icon' = '""'::jsonb then
      new.payload := new.payload - 'icon';
    end if;
    if new.kind = 'preferences' and jsonb_typeof(new.payload->'categorySettings') = 'array' then
      new.payload := jsonb_set(new.payload, '{categorySettings}', (
        select coalesce(jsonb_agg(case when item->'icon' = '"●"'::jsonb then item - 'icon' else item end order by position), '[]'::jsonb)
        from jsonb_array_elements(new.payload->'categorySettings') with ordinality as items(item, position)
      ));
    end if;
  end if;
  return new;
end;
$$;

revoke execute on function public.life_strip_retired_default_icons() from public;
drop trigger if exists life_strip_retired_finance_icons on public.life_finance_records;
create trigger life_strip_retired_finance_icons before insert or update of payload on public.life_finance_records
  for each row execute function public.life_strip_retired_default_icons();
drop trigger if exists life_strip_retired_milestone_icons on public.life_schedule_events;
create trigger life_strip_retired_milestone_icons before insert or update of milestone on public.life_schedule_events
  for each row execute function public.life_strip_retired_default_icons();

-- Keep all revisions and timestamps so queued operations retain their expected revisions.
-- Only known system defaults are eligible.
update public.life_finance_records set payload = payload
where (kind in ('account','subscription','goal') and payload->'icon' = '""'::jsonb)
   or (kind = 'preferences' and payload->'categorySettings' @> '[{"icon":"●"}]'::jsonb);
update public.life_schedule_events set milestone = milestone where milestone->'icon' = '"◆"'::jsonb;

commit;
