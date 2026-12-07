-- 僅在基準 Life 表已存在時執行；不存在即停止，先核對 main 基準。
begin transaction read only;
-- 下列查詢均應為 0 筆；傳回列必須人工處理，禁止直接刪除或覆寫紀錄。
select owner_id,id,cadence from public.life_habits where cadence not in ('daily','weekly','monthly');
select owner_id,id,task_repeat from public.pages where task_repeat not in ('daily','weekly','monthly','after_completion');
select owner_id,id,kind,payload from public.life_finance_records where deleted_at is null and (
(kind='subscription' and not (coalesce(payload->>'type','expense') in ('expense','income','transfer') and
(coalesce(payload->>'type','expense')<>'transfer' or (coalesce(payload->>'account','')<>'' and coalesce(payload->>'target','')<>'' and payload->>'account'<>payload->>'target' and coalesce(payload->>'targetAmount','') ~ '^[0-9]{1,24}$' and coalesce(payload->>'targetAmount','') !~ '^0+$'))))
or (kind='transaction' and payload ? 'interest' and not (payload->>'type'='repayment' and coalesce(payload->>'interest','') ~ '^[0-9]{1,24}$')));
select owner_id,payload->>'account' account,count(*) from public.life_finance_records
where kind='goal' and deleted_at is null and payload->>'progress'='balance' and coalesce(payload->>'state','active') in ('active','paused')
and payload->>'account' is not null group by 1,2 having count(*)>1;
select owner_id,data->>'medication',data->>'date',data->>'planned',count(*) from public.life_health_records
where kind='dose' and deleted_at is null and data->>'managedSlot'='true' and coalesce(data->>'planned','')<>''
and data->>'medication' is not null and data->>'date' is not null group by 1,2,3,4 having count(*)>1;
select owner_id,data->>'task',data->>'taskOccurrence',count(*) from public.life_health_records
where deleted_at is null and data->>'taskRunOnce'='true' and data ? 'taskOccurrence'
and data->>'task' is not null and data->>'taskOccurrence' is not null group by 1,2,3 having count(*)>1;
select owner_id,payload->>'task',payload->>'taskOccurrence',count(*) from public.life_finance_records
where kind='transaction' and deleted_at is null and payload->>'taskRunOnce'='true' and payload ? 'taskOccurrence'
and payload->>'task' is not null and payload->>'taskOccurrence' is not null group by 1,2,3 having count(*)>1;
select owner_id,id,count(*) from public.life_items group by 1,2 having count(*)>1;
-- 前後比對：各表筆數、ID、revision、JSON 原文須保留。執行期間暫停新寫入才能比較一致快照。
select 'pages' as relation,count(*) as rows,md5(coalesce(string_agg(md5(jsonb_build_array(owner_id,id,revision,title,content_json,content_text,task_repeat)::text),'' order by owner_id,id),'')) as fingerprint from public.pages
union all select 'life_items',count(*),md5(coalesce(string_agg(md5(jsonb_build_array(owner_id,id,revision,title,list_id,"values",attachment_ids)::text),'' order by owner_id,id),'')) from public.life_items
union all select 'life_finance_records',count(*),md5(coalesce(string_agg(md5(to_jsonb(r)::text),'' order by owner_id,id),'')) from public.life_finance_records r
union all select 'life_health_records',count(*),md5(coalesce(string_agg(md5(to_jsonb(r)::text),'' order by owner_id,id),'')) from public.life_health_records r
union all select 'life_habits',count(*),md5(coalesce(string_agg(md5(to_jsonb(r)::text),'' order by owner_id,id),'')) from public.life_habits r;
commit;
