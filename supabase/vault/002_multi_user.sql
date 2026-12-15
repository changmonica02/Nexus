-- Environment capability authorizes the server; auth.uid() selects the individual vault.
begin;
-- The v1 format was not deployed with keys. Refuse an unsafe upgrade if any vault exists.
do $$ begin
 if exists(select 1 from nexus_vault_private.vaults) then
  raise exception 'Existing vaults require an explicit encryption format migration';
 end if;
end $$;
alter table nexus_vault_private.environment_access drop column owner_id;
create or replace function nexus_vault_private.authorize(p_scope text,p_capability text)
returns uuid language plpgsql security definer set search_path='' as $$
declare v_owner uuid:=auth.uid(); v_session text:=auth.jwt()->>'session_id';
begin
 if v_owner is null or v_session is null or coalesce(auth.jwt()->>'is_anonymous','false')='true'
 or p_capability is null or p_capability !~ '^[0-9a-f]{64}$'
 or not exists(select 1 from auth.sessions s where s.id::text=v_session and s.user_id=v_owner and (s.not_after is null or s.not_after>now()))
 or not exists(select 1 from nexus_vault_private.environment_access a where a.scope=p_scope and a.capability_hash=pg_catalog.sha256(pg_catalog.convert_to(p_capability,'UTF8')))
 then raise exception 'vault access denied' using errcode='42501'; end if;
 return v_owner;
end $$;
revoke all on function nexus_vault_private.authorize(text,text) from public,anon,authenticated,service_role;
commit;
