-- Apply ONLY to the dedicated credential vault database for the selected environment.
-- Never apply to the shared Nexus workspace database. Separate projects/keys for Preview and Production.
begin;
create table public.nexus_credential_vaults (
 owner_id uuid not null,
 scope text not null check (scope in ('preview','production','development')),
 revision bigint not null check (revision >= 1),
 sealed text not null check (length(sealed) between 40 and 2097152),
 primary key (owner_id,scope)
);
alter table public.nexus_credential_vaults enable row level security;
revoke all on table public.nexus_credential_vaults from public, anon, authenticated;
grant select, insert, update, delete on table public.nexus_credential_vaults to service_role;
commit;
