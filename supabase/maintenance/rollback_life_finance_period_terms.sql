begin;
lock table public.life_finance_records in share mode;
do $guard$
begin
  if exists (select 1 from public.life_finance_records where kind='subscription' and
    (payload ?| array['versions','memberAmounts','split','expenseByPeriod'] or exists
      (select 1 from jsonb_each(payload->'overrides') where value ?| array['participants','memberAmounts','split'])))
  then raise exception 'Existing period terms require the newer validator'; end if;
end
$guard$;

-- Settlement and the recurring series revision travel in the same workspace batch.
-- Validate the resulting records inside that transaction before acknowledging it.
create or replace function public.validate_life_finance_settlements(actor uuid) returns void
language plpgsql set search_path = '' as $fn$
begin
  if exists (
    select 1
    from public.life_finance_records t
    left join public.life_finance_records s
      on s.owner_id=t.owner_id and s.id=split_part(t.payload->>'source','|',1)
      and s.kind='subscription' and s.deleted_at is null
    left join public.life_finance_records a
      on a.owner_id=t.owner_id and a.id=t.payload->>'account' and a.kind='account' and a.deleted_at is null
    where t.owner_id=actor and t.kind='transaction' and t.deleted_at is null
      and t.payload ? 'settlement'
      and (
        coalesce(t.payload->>'source','') not like '%|settlement|%' or s.id is null or a.id is null
        or t.payload->>'type' not in ('income','expense')
        or t.payload->>'type' is distinct from s.payload->>'type'
        or a.payload->>'currency' is distinct from s.payload->>'currency'
        or not coalesce((s.payload->'participants') ? (t.payload#>>'{settlement,person}'), false)
        or jsonb_typeof(t.payload#>'{settlement,allocations}') is distinct from 'array'
      )
  ) then raise exception 'Invalid recurring settlement'; end if;

  if exists (
    select 1
    from public.life_finance_records t
    cross join lateral jsonb_array_elements(t.payload#>'{settlement,allocations}') part
    where t.owner_id=actor and t.kind='transaction' and t.deleted_at is null
      and (coalesce(part->>'amount','') !~ '^[0-9]{1,24}$' or coalesce(part->>'amount','') ~ '^0+$'
        or coalesce(part->>'date','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' or (part->>'date' > t.payload->>'date' and t.payload#>'{settlement,advance}' is distinct from 'true'::jsonb))
  ) then raise exception 'Invalid recurring settlement allocation'; end if;

  if exists (
    select 1 from public.life_finance_records t
    join public.life_finance_records s on s.owner_id=t.owner_id and s.id=split_part(t.payload->>'source','|',1)
    cross join lateral jsonb_array_elements(t.payload#>'{settlement,allocations}') part
    cross join lateral (select (part->>'date')::date as due, (s.payload->>'next')::date as first_day,
      (s.payload->>'interval')::integer as frequency) period
    where t.owner_id=actor and t.kind='transaction' and t.deleted_at is null and part->>'date' > t.payload->>'date'
      and (due < first_day or part->>'date' > s.payload->>'until' or part->>'date' > s.payload->>'accrualPausedAt'
        or (s.payload->'skipped') ? (part->>'date')
        or case when s.payload->>'cycle' in ('week','custom') then
          mod(due-first_day,frequency * case when s.payload->>'cycle'='week' then 7 else 1 end) <> 0
        else due <> first_day and (
          mod(((extract(year from due)-extract(year from first_day))*12 + extract(month from due)-extract(month from first_day))::integer,
             frequency * case s.payload->>'cycle' when 'quarter' then 3 when 'year' then 12 else 1 end) <> 0
          or date_trunc('month',due) = date_trunc('month',first_day)
          or extract(day from due) <> least((s.payload->>'anchorDay')::integer,
            extract(day from date_trunc('month',due) + interval '1 month - 1 day'))) end)
  ) then raise exception 'Invalid advance settlement period'; end if;

  if exists (
    select 1
    from public.life_finance_records t
    cross join lateral (
      select count(*) as count, count(distinct part->>'date') as dates, sum((part->>'amount')::numeric) as amount
      from jsonb_array_elements(t.payload#>'{settlement,allocations}') part
    ) parts
    where t.owner_id=actor and t.kind='transaction' and t.deleted_at is null and t.payload ? 'settlement'
      and (parts.count=0 or parts.count<>parts.dates or parts.amount is distinct from (t.payload->>'amount')::numeric)
  ) then raise exception 'Recurring settlement amount does not match allocations'; end if;

  if exists (
    select 1
    from public.life_finance_records t
    cross join lateral jsonb_array_elements(t.payload#>'{settlement,allocations}') part
    join public.life_finance_records s
      on s.owner_id=t.owner_id and s.id=split_part(t.payload->>'source','|',1)
    where t.owner_id=actor and t.kind='transaction' and t.deleted_at is null and t.payload ? 'settlement'
    group by s.id, t.payload#>>'{settlement,person}', part->>'date',
      coalesce(s.payload->'overrides'->(part->>'date')->>'amount',s.payload->>'amount')
    having sum((part->>'amount')::numeric) > coalesce(s.payload->'overrides'->(part->>'date')->>'amount',s.payload->>'amount')::numeric
  ) then raise exception 'Recurring period is overpaid'; end if;

  if exists (
    select 1
    from public.life_finance_records t
    left join public.life_finance_records original
      on original.owner_id=t.owner_id and original.id=t.payload#>>'{settlement,originalExpense}'
      and original.kind='transaction' and original.deleted_at is null
      and original.payload->>'type'='expense' and not (original.payload ? 'settlement')
    left join public.life_finance_records receipt_account
      on receipt_account.owner_id=t.owner_id and receipt_account.id=t.payload->>'account'
    left join public.life_finance_records original_account
      on original_account.owner_id=t.owner_id and original_account.id=original.payload->>'account'
    where t.owner_id=actor and t.kind='transaction' and t.deleted_at is null
      and t.payload#>>'{settlement,originalExpense}' is not null
    group by original.id, original.payload, receipt_account.payload->>'currency', original_account.payload->>'currency'
    having original.id is null
      or receipt_account.payload->>'currency' is distinct from original_account.payload->>'currency'
      or max(original.payload->>'date') > min(t.payload->>'date')
  ) then raise exception 'Invalid original expense for recurring settlement'; end if;

  if exists (
    select 1
    from public.life_finance_records t
    join public.life_finance_records original
      on original.owner_id=t.owner_id and original.id=t.payload#>>'{settlement,originalExpense}'
    where t.owner_id=actor and t.kind='transaction' and t.deleted_at is null and t.payload->>'type'='income'
    group by original.id, original.payload->>'amount'
    having sum((t.payload->>'amount')::numeric) > (original.payload->>'amount')::numeric
  ) then raise exception 'Recurring reimbursement exceeds original expense'; end if;
end
$fn$;

drop function if exists public.life_plan_terms(jsonb,text);
commit;
