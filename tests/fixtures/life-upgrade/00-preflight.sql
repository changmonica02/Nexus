-- 唯讀。先執行本檔；不可將「有版本號」視為結構正確。
begin transaction read only;
select current_database(), current_user, version(), now();
select to_regclass('supabase_migrations.schema_migrations') as migration_ledger;
-- 若上一列有表，再單獨執行 01-migration-ledger.sql；沒有記錄仍須檢查以下實際結構。
select table_name,column_name,data_type,is_nullable,column_default
from information_schema.columns where table_schema='public'
and (table_name like 'life_%' or table_name in ('pages','workspace_operation_receipts','workspace_tombstones'))
order by table_name,ordinal_position;
select c.relname,c.relrowsecurity,c.relforcerowsecurity,c.relacl
from pg_class c join pg_namespace n on n.oid=c.relnamespace
where n.nspname='public' and (c.relname like 'life_%' or c.relname='pages') and c.relkind='r' order by 1;
select * from pg_policies where schemaname='public' and (tablename like 'life_%' or tablename='pages') order by tablename,policyname;
select conrelid::regclass as relation,conname,contype,convalidated,pg_get_constraintdef(oid) as definition
from pg_constraint where connamespace='public'::regnamespace and (conrelid::regclass::text like '%life_%' or conrelid=to_regclass('public.pages')) order by 1,2;
select tablename,indexname,indexdef from pg_indexes where schemaname='public' and (tablename like 'life_%' or tablename='pages') order by 1,2;
select p.oid::regprocedure as function,p.prosecdef,p.proconfig,p.proacl,pg_get_functiondef(p.oid) as definition
from pg_proc p join pg_namespace n on n.oid=p.pronamespace
where n.nspname='public' and (p.proname in ('apply_workspace_operations','validate_life_finance') or p.proname like '%life%') order by 1;
select c.relname,t.tgname,t.tgenabled,t.tgdeferrable,t.tginitdeferred,pg_get_triggerdef(t.oid)
from pg_trigger t join pg_class c on c.oid=t.tgrelid join pg_namespace n on n.oid=c.relnamespace
where not t.tgisinternal and n.nspname='public' and (c.relname like 'life_%' or c.relname='pages') order by 1,2;
select * from pg_publication_tables where schemaname='public' and tablename like 'life_%' order by pubname,tablename;
select grantee,table_name,privilege_type from information_schema.role_table_grants
where table_schema='public' and (table_name like 'life_%' or table_name='pages') order by 2,1,3;
select grantee,routine_name,privilege_type from information_schema.role_routine_grants
where specific_schema='public' and (routine_name like '%life%' or routine_name='apply_workspace_operations') order by 2,1;
commit;
