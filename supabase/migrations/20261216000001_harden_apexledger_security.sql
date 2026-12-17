-- Harden ApexLedger Postgres constraints, explicit privilege revocations,
-- single-level storage object policies, and transactional plan sync RPC.

-- 1. Enforce strict schema checks on financial_profiles and paystub_scans
alter table public.financial_profiles
  drop constraint if exists financial_profiles_expenses_is_object,
  add constraint financial_profiles_expenses_is_object check (jsonb_typeof(expenses) = 'object'),
  drop constraint if exists financial_profiles_investing_is_object,
  add constraint financial_profiles_investing_is_object check (jsonb_typeof(investing) = 'object');

alter table public.paystub_scans
  drop constraint if exists paystub_scans_net_pay_nonneg,
  add constraint paystub_scans_net_pay_nonneg check (detected_net_pay is null or detected_net_pay >= 0),
  drop constraint if exists paystub_scans_gross_pay_nonneg,
  add constraint paystub_scans_gross_pay_nonneg check (detected_gross_pay is null or detected_gross_pay >= 0),
  drop constraint if exists paystub_scans_frequency_valid,
  add constraint paystub_scans_frequency_valid check (
    detected_frequency is null or detected_frequency in ('weekly', 'biweekly', 'semimonthly', 'monthly')
  ),
  drop constraint if exists paystub_scans_storage_prefix,
  add constraint paystub_scans_storage_prefix check (
    storage_path is null or storage_path like (user_id::text || '/%')
  );

-- 2. Defense-in-depth privilege hardening (anon/public have zero table privileges)
revoke all on table public.financial_profiles, public.income_sources, public.debts, public.paystub_scans from anon, public;

-- 3. Enforce private bucket configuration and single-folder storage depth
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'paystubs',
  'paystubs',
  false,
  10485760,
  array['application/pdf', 'image/png', 'image/jpeg', 'image/webp', 'image/heic']
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Users can view own paystub files" on storage.objects;
create policy "Users can view own paystub files"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'paystubs'
    and array_length(storage.foldername(name), 1) = 1
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "Users can upload own paystub files" on storage.objects;
create policy "Users can upload own paystub files"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'paystubs'
    and array_length(storage.foldername(name), 1) = 1
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "Users can update own paystub files" on storage.objects;
create policy "Users can update own paystub files"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'paystubs'
    and array_length(storage.foldername(name), 1) = 1
    and (storage.foldername(name))[1] = (select auth.uid())::text
  )
  with check (
    bucket_id = 'paystubs'
    and array_length(storage.foldername(name), 1) = 1
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "Users can delete own paystub files" on storage.objects;
create policy "Users can delete own paystub files"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'paystubs'
    and array_length(storage.foldername(name), 1) = 1
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

-- 4. Atomic plan save RPC running under caller RLS (SECURITY INVOKER)
create or replace function public.save_apexledger_plan(
  p_credit_tier text,
  p_strategy text,
  p_extra_debt_pct numeric,
  p_extra_income numeric,
  p_emergency_fund_current numeric,
  p_emergency_fund_target numeric,
  p_expenses jsonb,
  p_investing jsonb,
  p_incomes jsonb,
  p_debts jsonb
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  if jsonb_typeof(coalesce(p_expenses, '{}'::jsonb)) <> 'object'
     or jsonb_typeof(coalesce(p_investing, '{}'::jsonb)) <> 'object' then
    raise exception 'expenses and investing must be JSON objects';
  end if;

  if jsonb_typeof(coalesce(p_incomes, '[]'::jsonb)) <> 'array'
     or jsonb_typeof(coalesce(p_debts, '[]'::jsonb)) <> 'array' then
    raise exception 'incomes and debts must be JSON arrays';
  end if;

  if jsonb_array_length(coalesce(p_incomes, '[]'::jsonb)) > 25
     or jsonb_array_length(coalesce(p_debts, '[]'::jsonb)) > 50 then
    raise exception 'Too many income or debt rows';
  end if;

  insert into public.financial_profiles (
    user_id,
    credit_tier,
    strategy,
    extra_debt_pct,
    extra_income,
    emergency_fund_current,
    emergency_fund_target,
    expenses,
    investing
  )
  values (
    v_uid,
    coalesce(p_credit_tier, 'fair'),
    coalesce(p_strategy, 'avalanche'),
    coalesce(p_extra_debt_pct, 85),
    greatest(0, coalesce(p_extra_income, 0)),
    greatest(0, coalesce(p_emergency_fund_current, 0)),
    greatest(0, coalesce(p_emergency_fund_target, 1500)),
    coalesce(p_expenses, '{}'::jsonb),
    coalesce(p_investing, '{}'::jsonb)
  )
  on conflict (user_id) do update
  set credit_tier = excluded.credit_tier,
      strategy = excluded.strategy,
      extra_debt_pct = excluded.extra_debt_pct,
      extra_income = excluded.extra_income,
      emergency_fund_current = excluded.emergency_fund_current,
      emergency_fund_target = excluded.emergency_fund_target,
      expenses = excluded.expenses,
      investing = excluded.investing;

  delete from public.income_sources where user_id = v_uid;

  insert into public.income_sources (user_id, label, paystub_net, frequency, sort_order)
  select
    v_uid,
    left(coalesce(nullif(trim(elem->>'label'), ''), 'Paystub'), 60),
    greatest(0, coalesce((elem->>'paystub_net')::numeric, 0)),
    case
      when elem->>'frequency' in ('weekly', 'biweekly', 'semimonthly', 'monthly')
        then elem->>'frequency'
      else 'biweekly'
    end,
    ord::integer - 1
  from jsonb_array_elements(coalesce(p_incomes, '[]'::jsonb)) with ordinality as t(elem, ord);

  delete from public.debts where user_id = v_uid;

  insert into public.debts (user_id, category, name, balance, apr, min_payment, credit_limit, sort_order)
  select
    v_uid,
    case
      when elem->>'category' in ('credit_card', 'auto', 'student', 'personal', 'other')
        then elem->>'category'
      else 'other'
    end,
    left(coalesce(nullif(trim(elem->>'name'), ''), 'Debt'), 60),
    greatest(0, coalesce((elem->>'balance')::numeric, 0)),
    least(100, greatest(0, coalesce((elem->>'apr')::numeric, 0))),
    greatest(0, coalesce((elem->>'min_payment')::numeric, 0)),
    greatest(0, coalesce((elem->>'credit_limit')::numeric, 0)),
    ord::integer - 1
  from jsonb_array_elements(coalesce(p_debts, '[]'::jsonb)) with ordinality as t(elem, ord);
end;
$$;

revoke all on function public.save_apexledger_plan(
  text, text, numeric, numeric, numeric, numeric, jsonb, jsonb, jsonb, jsonb
) from public, anon;

grant execute on function public.save_apexledger_plan(
  text, text, numeric, numeric, numeric, numeric, jsonb, jsonb, jsonb, jsonb
) to authenticated;
