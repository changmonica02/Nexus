-- 僅在 00-preflight 確認此表存在後執行。唯讀。
begin transaction read only;
select * from supabase_migrations.schema_migrations order by version;
commit;
