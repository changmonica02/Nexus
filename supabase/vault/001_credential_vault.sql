-- Shared Nexus project. Apply through an authorized migration, never through the app.
-- Configure one independently random 32-byte capability per environment (64 lowercase hex).
-- Store ONLY SHA-256 of the UTF-8 hex capability in nexus_vault_private.environment_access.
-- Put the matching capability and separate base64 AES key in the respective Vercel environment.
begin;
create schema nexus_vault_private;
revoke all on schema nexus_vault_private from public, anon, authenticated, service_role;
create table nexus_vault_private.environment_access (
 scope text primary key check (scope in ('preview','production','development')),
 owner_id uuid not null references auth.users(id) on delete cascade,
 capability_hash bytea not null unique check (octet_length(capability_hash)=32)
);
create table nexus_vault_private.vaults (
 owner_id uuid not null references auth.users(id) on delete cascade,
 scope text not null check (scope in ('preview','production','development')),
 revision bigint not null check (revision >= 1),
 sealed text not null check (length(sealed) between 40 and 2097152),
 primary key (owner_id,scope)
);
alter table nexus_vault_private.environment_access enable row level security;
alter table nexus_vault_private.vaults enable row level security;
revoke all on all tables in schema nexus_vault_private from public, anon, authenticated, service_role;

-- The private function checks the verified caller, live login session and environment capability.
create function nexus_vault_private.authorize(p_scope text,p_capability text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_owner uuid := auth.uid(); v_session text := auth.jwt()->>'session_id';
begin
 if v_owner is null or v_session is null or p_capability is null or p_capability !~ '^[0-9a-f]{64}$'
    or not exists(select 1 from auth.sessions s where s.id::text=v_session and s.user_id=v_owner and (s.not_after is null or s.not_after>now()))
    or not exists(select 1 from nexus_vault_private.environment_access a where a.scope=p_scope and a.owner_id=v_owner and a.capability_hash=pg_catalog.sha256(pg_catalog.convert_to(p_capability,'UTF8')))
 then raise exception 'vault access denied' using errcode='42501'; end if;
 return v_owner;
end;
$$;
create function nexus_vault_private.read_vault(p_scope text,p_capability text)
returns table(revision bigint,sealed text) language plpgsql security definer set search_path = '' as $$
declare v_owner uuid := nexus_vault_private.authorize(p_scope,p_capability);
begin
 return query select v.revision,v.sealed from nexus_vault_private.vaults v where v.owner_id=v_owner and v.scope=p_scope;
end;
$$;
create function nexus_vault_private.cas_vault(p_scope text,p_capability text,p_expected bigint,p_sealed text)
returns bigint language plpgsql security definer set search_path = '' as $$
declare v_owner uuid := nexus_vault_private.authorize(p_scope,p_capability); v_revision bigint;
begin
 if p_expected is null or p_expected<0 or p_expected>=9007199254740991 or p_sealed is null or length(p_sealed) not between 40 and 2097152 then raise exception 'invalid vault write' using errcode='22023'; end if;
 if p_expected=0 then
  insert into nexus_vault_private.vaults(owner_id,scope,revision,sealed) values(v_owner,p_scope,1,p_sealed)
  on conflict(owner_id,scope) do nothing returning revision into v_revision;
 else
  update nexus_vault_private.vaults set revision=p_expected+1,sealed=p_sealed where owner_id=v_owner and scope=p_scope and revision=p_expected returning revision into v_revision;
 end if;
 return v_revision;
end;
$$;
revoke all on all functions in schema nexus_vault_private from public, anon, authenticated, service_role;
grant usage on schema nexus_vault_private to authenticated;
grant execute on function nexus_vault_private.read_vault(text,text),nexus_vault_private.cas_vault(text,text,bigint,text) to authenticated;
-- Public API wrappers are invoker functions; no unrestricted table access is granted.
create function public.nexus_vault_read(p_scope text,p_capability text)
returns table(revision bigint,sealed text) language sql security invoker set search_path = '' as $$
 select * from nexus_vault_private.read_vault(p_scope,p_capability);
$$;
create function public.nexus_vault_cas(p_scope text,p_capability text,p_expected bigint,p_sealed text)
returns bigint language sql security invoker set search_path = '' as $$
 select nexus_vault_private.cas_vault(p_scope,p_capability,p_expected,p_sealed);
$$;
revoke all on function public.nexus_vault_read(text,text),public.nexus_vault_cas(text,text,bigint,text) from public,anon,authenticated,service_role;
grant execute on function public.nexus_vault_read(text,text),public.nexus_vault_cas(text,text,bigint,text) to authenticated;
commit;
