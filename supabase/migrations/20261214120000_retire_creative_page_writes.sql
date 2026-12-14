-- Retire creation writes without deleting historical rows or changing RPC receipts.
-- A row trigger also covers direct table writes and SECURITY DEFINER RPC writes.
create or replace function public.guard_retired_creative_page()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
begin
  if TG_OP = 'UPDATE' then
    if OLD.kind in ('creative','novel_chapter') then
      -- Keep existing soft-delete semantics, but reject edits, kind changes and restores.
      if OLD.deleted_at is null and NEW.deleted_at is not null
         and (to_jsonb(OLD) - array['deleted_at','updated_at','revision'])
             = (to_jsonb(NEW) - array['deleted_at','updated_at','revision']) then
        return NEW;
      end if;
      raise exception 'Retired creative page cannot be saved or restored in Nexus' using errcode = '23514';
    end if;
  end if;
  if NEW.kind in ('creative','novel_chapter') then
    raise exception 'Retired creative page cannot be saved or restored in Nexus' using errcode = '23514';
  end if;
  return NEW;
end;
$$;
revoke all on function public.guard_retired_creative_page() from public, anon, authenticated;
create trigger guard_retired_creative_page
before insert or update on public.pages
for each row execute function public.guard_retired_creative_page();
