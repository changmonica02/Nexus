-- 全部九階段完成後執行。唯讀；異常查詢必須為 0 筆。
begin transaction read only;
select e.owner_id,e.id,'missing item' issue from public.life_stock_events e
left join public.life_items i on (i.owner_id,i.id)=(e.owner_id,e.item_id) where i.id is null;
select e.owner_id,e.id,'missing position' issue from public.life_stock_events e
left join public.life_stock_positions p on (p.owner_id,p.id)=(e.owner_id,e.position_id)
where e.position_id is not null and p.id is null;
select e.owner_id,e.id,'missing shopping item' issue from public.life_stock_events e
left join public.life_items i on (i.owner_id,i.id)=(e.owner_id,e.shopping_id)
where e.shopping_id is not null and i.id is null;
select e.owner_id,e.id,'missing prior event' issue from public.life_stock_events e
where e.sequence>1 and not exists(select 1 from public.life_stock_events p where p.owner_id=e.owner_id and p.container_id=e.container_id and p.sequence=e.sequence-1);
select owner_id,container_id,sequence,count(*) from public.life_stock_events group by 1,2,3 having count(*)>1;
select owner_id,payload->>'source',count(*) from public.life_finance_records
where kind='transaction' and nullif(payload->>'source','') is not null group by 1,2 having count(*)>1;
-- 以下安全狀態必須全為 true。管理者執行不代表 RLS 實際隔離通過，另以兩個測試帳號驗證。
select c.relname,c.relrowsecurity as rls_enabled,
not has_table_privilege('authenticated',c.oid,'INSERT') as no_direct_insert,
not has_table_privilege('authenticated',c.oid,'UPDATE') as no_direct_update,
not has_table_privilege('authenticated',c.oid,'DELETE') as no_direct_delete,
not has_table_privilege('anon',c.oid,'SELECT') as no_anon_read
from pg_class c join pg_namespace n on n.oid=c.relnamespace
where n.nspname='public' and c.relname in ('life_stock_events','life_stock_positions','life_task_executions');
commit;
