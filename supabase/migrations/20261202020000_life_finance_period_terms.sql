begin;

-- Settlement and the recurring series revision travel in the same workspace batch.
-- Validate the resulting records inside that transaction before acknowledging it.
create or replace function public.life_plan_terms(series jsonb, day text) returns jsonb
language sql immutable set search_path='' as $$
  select coalesce(series->'overrides'->day,
    (select value from jsonb_each(series->'versions') where key <= day order by key desc limit 1), series)
$$;
revoke all on function public.life_plan_terms(jsonb,text) from public, anon, authenticated;

create or replace function public.validate_life_finance_settlements(actor uuid) returns void
language plpgsql set search_path = '' as $fn$
begin
  if exists (
    select 1 from public.life_finance_records s cross join lateral jsonb_each_text(s.payload->'expenseByPeriod') ref
    left join public.life_finance_records t on t.owner_id=s.owner_id and t.id=ref.value and t.kind='transaction' and t.deleted_at is null
    left join public.life_finance_records a on a.owner_id=s.owner_id and a.id=t.payload->>'account' and a.kind='account' and a.deleted_at is null
    where s.kind='subscription' and s.owner_id=actor and s.deleted_at is null and
      (ref.key !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' or (ref.value<>'' and (t.payload->>'type' is distinct from 'expense'
        or t.payload ? 'settlement' or a.payload->>'currency' is distinct from s.payload->>'currency')))
  ) then raise exception 'Invalid expense for recurring period'; end if;
  if exists (
    select 1 from public.life_finance_records s
    cross join lateral (select s.payload as terms union all select value from jsonb_each(s.payload->'versions')
      union all select value from jsonb_each(s.payload->'overrides')) occurrence
    cross join lateral (select terms->'split' as split,coalesce(terms->'participants',s.payload->'participants') as people) params
    where s.owner_id=actor and s.kind='subscription' and s.deleted_at is null and terms ? 'split'
      and (coalesce(split->>'method','') not in ('equal','ratio','fixed','custom')
        or coalesce(split->>'total','') !~ '^[0-9]{1,24}$' or (split->>'total')::numeric <= 0
        or jsonb_typeof(split->'inputs') is distinct from 'array'
        or jsonb_array_length(split->'inputs') is distinct from jsonb_array_length(people)+1
        or jsonb_typeof(terms->'memberAmounts') is distinct from 'object'
        or case when terms->>'type'='expense' then not coalesce(people ? (split->>'payer'),false)
          else split ? 'payer' end
        or exists (select 1 from jsonb_array_elements(split->'inputs') input
          where jsonb_typeof(input)<>'string' or (input #>> '{}') !~ '^[0-9]{1,24}$')
        or exists (
          with weights as (
            select n, case when split->>'method'='equal' then 1 else v::numeric end weight,
              (split->>'total')::numeric total from jsonb_array_elements_text(split->'inputs') with ordinality input(v,n)
          ), sums as (select *,sum(weight) over () denominator from weights),
          fractions as (select *,div(total*weight,nullif(denominator,0)) whole,
            mod(total*weight,nullif(denominator,0)) fraction from sums),
          shares as (select *,case when split->>'method' in ('fixed','custom') then weight
            else whole + case when row_number() over (order by fraction desc,n) <= total-sum(whole) over () then 1 else 0 end end share from fractions),
          obligations as (select *,first_value(share) over (order by n) own,people->>((n-2)::integer) person from shares)
          select 1 from obligations where denominator=0 or (split->>'method' in ('fixed','custom') and denominator<>total)
            or (n>1 and (terms->'memberAmounts'->>person)::numeric is distinct from
              case when split ? 'payer' then case when split->>'payer'=person then own else 0 end else share end)
        ))
  ) then raise exception 'Invalid shared bill allocation'; end if;

  if exists (
    select 1 from public.life_finance_records s
    cross join lateral (select s.payload as terms union all select value from jsonb_each(s.payload->'versions')
      union all select value from jsonb_each(s.payload->'overrides')) occurrence
    cross join lateral (select coalesce(terms->'participants',s.payload->'participants') as names) members
    where s.owner_id=actor and s.kind='subscription' and s.deleted_at is null and (
      (terms ? 'memberAmounts' and (jsonb_typeof(terms->'memberAmounts') <> 'object' or names is null
        or exists (select 1 from jsonb_each(terms->'memberAmounts') m where not (names ? m.key)
          or jsonb_typeof(m.value) <> 'string' or (m.value #>> '{}') !~ '^[0-9]{1,24}$')
        or exists (select 1 from jsonb_array_elements_text(names) n where not ((terms->'memberAmounts') ? n))))
      or exists (select 1 from jsonb_array_elements_text(names) n group by trim(n) having count(*) > 1))
  ) then raise exception 'Invalid plan member amounts'; end if;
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
        or jsonb_typeof(t.payload#>'{settlement,person}') is distinct from 'string'
        or coalesce(trim(t.payload#>>'{settlement,person}'),'')=''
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
    where t.owner_id=actor and t.kind='transaction' and t.deleted_at is null and t.payload ? 'settlement'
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
  ) then raise exception 'Invalid recurring settlement period'; end if;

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
    cross join lateral (select public.life_plan_terms(s.payload,part->>'date') as terms) occurrence
    where t.owner_id=actor and t.kind='transaction' and t.deleted_at is null and t.payload ? 'settlement'
    group by s.id, t.payload#>>'{settlement,person}', part->>'date',
      coalesce(terms->'memberAmounts'->>(t.payload#>>'{settlement,person}'),terms->>'amount')
    having not bool_and(coalesce(terms->'participants',s.payload->'participants','[]') ? (t.payload#>>'{settlement,person}'))
      or sum((part->>'amount')::numeric) > coalesce(terms->'memberAmounts'->>(t.payload#>>'{settlement,person}'),terms->>'amount')::numeric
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

commit;
