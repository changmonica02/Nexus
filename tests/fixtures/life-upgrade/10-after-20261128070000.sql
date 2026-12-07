-- 第 8 階段：補貨與部分購入。唯讀；與原始 migration 定義逐一比對。
-- 預期：兩欄位、FK、索引、兩 DEFERRABLE INITIALLY DEFERRED triggers、RPC shopping_id。
begin transaction read only;
select table_name,column_name,data_type from information_schema.columns where table_schema='public' and (table_name like 'life_%' or table_name='pages') order by 1,ordinal_position;
select conrelid::regclass,conname,convalidated,pg_get_constraintdef(oid) from pg_constraint where connamespace='public'::regnamespace and (conrelid::regclass::text like '%life_%' or conrelid=to_regclass('public.pages')) order by 1,2;
select tablename,indexname,indexdef from pg_indexes where schemaname='public' and tablename like 'life_%' order by 1,2;
select p.oid::regprocedure,p.prosecdef,p.proconfig,p.proacl,pg_get_functiondef(p.oid) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and (p.proname like '%life%' or p.proname='apply_workspace_operations') order by 1;
select * from pg_policies where schemaname='public' and tablename like 'life_%' order by tablename,policyname;
select tgname,tgdeferrable,tginitdeferred,pg_get_triggerdef(oid) from pg_trigger where not tgisinternal and tgname like 'life_%' order by 1;
-- 以下布林結果必須全為 true；仍需逐項比對上列完整定義，不能僅靠存在檢查。
select '補貨索引' as check_name, (to_regclass('public.life_active_restock') is not null) as passed
union all
select '購入批次驗證函式' as check_name, (to_regprocedure('public.check_life_purchase_lot()') is not null) as passed
union all
select '延後購入觸發器' as check_name, (exists(select 1 from pg_trigger where tgrelid=to_regclass('public.life_items') and tgname='life_purchase_integrity' and tgdeferrable and tginitdeferred)) as passed;
commit;
-- 再次執行 02-data-conflicts.sql，核對遷移前後資料指紋；禁止在不一致時繼續下一階段。
