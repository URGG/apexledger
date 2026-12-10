-- ApexLedger initial schema with strict per-user RLS and private paystub storage

create or replace function public.set_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create table if not exists public.financial_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  credit_tier text not null default 'fair'
    check (credit_tier in ('none', 'building', 'fair', 'good', 'excellent')),
  strategy text not null default 'avalanche'
    check (strategy in ('avalanche', 'snowball')),
  extra_debt_pct numeric(5,2) not null default 85 check (extra_debt_pct >= 0 and extra_debt_pct <= 100),
  extra_income numeric(12,2) not null default 0 check (extra_income >= 0),
  emergency_fund_current numeric(12,2) not null default 500 check (emergency_fund_current >= 0),
  emergency_fund_target numeric(12,2) not null default 1500 check (emergency_fund_target >= 0),
  expenses jsonb not null default '{"rent":1350,"utilities":180,"groceries":400,"transport":280,"other":150}'::jsonb,
  investing jsonb not null default '{"initial":1000,"monthly_invest":150,"years":40,"roll_freed_debt":true}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger financial_profiles_updated_at
  before update on public.financial_profiles
  for each row execute function public.set_updated_at();

create table if not exists public.income_sources (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  label text not null default 'Paystub',
  paystub_net numeric(12,2) not null default 0 check (paystub_net >= 0),
  frequency text not null default 'biweekly'
    check (frequency in ('weekly', 'biweekly', 'semimonthly', 'monthly')),
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists income_sources_user_id_idx on public.income_sources (user_id);

create table if not exists public.debts (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  category text not null default 'other'
    check (category in ('credit_card', 'auto', 'student', 'personal', 'other')),
  name text not null default 'Debt',
  balance numeric(12,2) not null default 0 check (balance >= 0),
  apr numeric(6,3) not null default 0 check (apr >= 0 and apr <= 100),
  min_payment numeric(12,2) not null default 0 check (min_payment >= 0),
  credit_limit numeric(12,2) not null default 0 check (credit_limit >= 0),
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists debts_user_id_idx on public.debts (user_id);

create table if not exists public.paystub_scans (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  file_name text not null,
  employer_label text,
  detected_net_pay numeric(12,2),
  detected_gross_pay numeric(12,2),
  detected_frequency text,
  storage_path text,
  created_at timestamptz not null default now()
);

create index if not exists paystub_scans_user_id_idx on public.paystub_scans (user_id);

-- Explicit privileges for authenticated users via Data API
grant usage on schema public to authenticated;
grant select, insert, update, delete on table public.financial_profiles to authenticated;
grant select, insert, update, delete on table public.income_sources to authenticated;
grant select, insert, update, delete on table public.debts to authenticated;
grant select, insert, update, delete on table public.paystub_scans to authenticated;

-- Enable Row Level Security on every exposed table
alter table public.financial_profiles enable row level security;
alter table public.income_sources enable row level security;
alter table public.debts enable row level security;
alter table public.paystub_scans enable row level security;

-- RLS Policies for financial_profiles
create policy "Users can view own profile"
  on public.financial_profiles for select
  to authenticated
  using ((select auth.uid()) = user_id);

create policy "Users can insert own profile"
  on public.financial_profiles for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

create policy "Users can update own profile"
  on public.financial_profiles for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "Users can delete own profile"
  on public.financial_profiles for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- RLS Policies for income_sources
create policy "Users can view own income sources"
  on public.income_sources for select
  to authenticated
  using ((select auth.uid()) = user_id);

create policy "Users can insert own income sources"
  on public.income_sources for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

create policy "Users can update own income sources"
  on public.income_sources for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "Users can delete own income sources"
  on public.income_sources for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- RLS Policies for debts
create policy "Users can view own debts"
  on public.debts for select
  to authenticated
  using ((select auth.uid()) = user_id);

create policy "Users can insert own debts"
  on public.debts for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

create policy "Users can update own debts"
  on public.debts for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "Users can delete own debts"
  on public.debts for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- RLS Policies for paystub_scans
create policy "Users can view own paystub scans"
  on public.paystub_scans for select
  to authenticated
  using ((select auth.uid()) = user_id);

create policy "Users can insert own paystub scans"
  on public.paystub_scans for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

create policy "Users can update own paystub scans"
  on public.paystub_scans for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "Users can delete own paystub scans"
  on public.paystub_scans for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- Private storage bucket for optional paystub uploads
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'paystubs',
  'paystubs',
  false,
  10485760,
  array['application/pdf', 'image/png', 'image/jpeg', 'image/webp', 'image/heic']
)
on conflict (id) do nothing;

create policy "Users can view own paystub files"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'paystubs'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "Users can upload own paystub files"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'paystubs'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "Users can update own paystub files"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'paystubs'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  )
  with check (
    bucket_id = 'paystubs'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "Users can delete own paystub files"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'paystubs'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
