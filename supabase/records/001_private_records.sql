-- General-purpose records; legacy encrypted vault remains unchanged.
begin;
create table if not exists public.nexus_private_records (
 owner_id uuid primary key references auth.users(id) on delete cascade,
 revision integer not null check (revision > 0),
 items jsonb not null default '[]'::jsonb check (jsonb_typeof(items) = 'array' and jsonb_array_length(items) <= 500 and octet_length(items::text) <= 1048576)
);
alter table public.nexus_private_records enable row level security;
alter table public.nexus_private_records force row level security;
revoke all on public.nexus_private_records from public, anon, authenticated;
grant select, insert, update on public.nexus_private_records to authenticated;
create policy records_select on public.nexus_private_records for select to authenticated using ((select auth.uid()) = owner_id and coalesce((select auth.jwt())->>'is_anonymous','false') = 'false');
create policy records_insert on public.nexus_private_records for insert to authenticated with check ((select auth.uid()) = owner_id and coalesce((select auth.jwt())->>'is_anonymous','false') = 'false');
create policy records_update on public.nexus_private_records for update to authenticated using ((select auth.uid()) = owner_id and coalesce((select auth.jwt())->>'is_anonymous','false') = 'false') with check ((select auth.uid()) = owner_id and coalesce((select auth.jwt())->>'is_anonymous','false') = 'false');
commit;
