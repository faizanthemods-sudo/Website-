-- Malika Project — Complete Supabase PostgreSQL Schema & Permissions
-- Run this in your Supabase SQL Editor (https://supabase.com/dashboard -> SQL Editor)

create extension if not exists "pgcrypto";

create table if not exists public.platform_settings (
  id integer primary key default 1,
  platform_name text not null default 'Malika Project',
  imgbb_api_key text not null default '',
  whatsapp_channel_url text not null default 'https://whatsapp.com/channel/',
  whatsapp_reward_amount numeric not null default 50,
  registration_bonus numeric not null default 0,
  min_deposit numeric not null default 500,
  min_withdrawal numeric not null default 300,
  withdrawal_tax_percent numeric not null default 5,
  level1_percent numeric not null default 10,
  level2_percent numeric not null default 4,
  level3_percent numeric not null default 2,
  team_leader_24h_target numeric not null default 5000,
  withdrawal_rules jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);

create table if not exists public.users (
  id text primary key,
  name text not null,
  phone text unique not null,
  password_hash text not null,
  role text not null default 'user' check (role in ('user', 'admin')),
  is_team_leader boolean not null default false,
  referral_code text unique not null,
  referred_by_code text,
  joined_via_link boolean not null default false,
  balance numeric not null default 0,
  total_invested numeric not null default 0,
  total_earned numeric not null default 0,
  total_withdrawn numeric not null default 0,
  referral_commission_earned numeric not null default 0,
  task_reward_earned numeric not null default 0,
  whatsapp_reward_status text not null default 'none' check (whatsapp_reward_status in ('none', 'pending', 'approved', 'rejected')),
  whatsapp_screenshot_url text,
  bound_method_name text,
  bound_account_number text,
  bound_holder_name text,
  created_at timestamptz not null default now()
);

create table if not exists public.investment_plans (
  id text primary key,
  name text not null,
  price numeric not null,
  daily_profit numeric not null,
  duration_days integer not null default 30,
  never_expire boolean not null default false,
  first_income_mode text not null default 'instant' check (first_income_mode in ('instant', 'after_24h')),
  description text not null default '',
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.payment_methods (
  id text primary key,
  name text not null,
  logo_url text not null default '',
  account_number text not null,
  holder_name text not null default '',
  is_available boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.user_plans (
  id text primary key,
  user_id text not null,
  plan_id text not null,
  plan_name text not null,
  invested_amount numeric not null,
  daily_profit numeric not null,
  never_expire boolean not null default false,
  first_income_mode text not null default 'instant',
  activated_at timestamptz not null default now(),
  next_payout_at timestamptz not null,
  last_payout_at timestamptz,
  expires_at timestamptz,
  total_cycles_paid integer not null default 0,
  status text not null default 'active' check (status in ('active', 'completed')),
  activated_by_admin boolean not null default false
);

create table if not exists public.deposits (
  id text primary key,
  user_id text not null,
  user_name text not null,
  user_phone text not null,
  plan_id text not null,
  plan_name text not null,
  amount numeric not null,
  method_id text not null,
  method_name text not null,
  screenshot_url text not null,
  transaction_note text not null default '',
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz
);

create table if not exists public.withdrawals (
  id text primary key,
  user_id text not null,
  user_name text not null,
  user_phone text not null,
  method_name text not null,
  account_number text not null,
  holder_name text not null,
  gross_amount numeric not null,
  tax_percent numeric not null,
  tax_amount numeric not null,
  net_amount numeric not null,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz
);

create table if not exists public.withdrawal_proofs (
  id text primary key,
  user_id text not null,
  user_name text not null,
  screenshot_url text not null,
  comment text not null default '',
  reward_amount numeric not null default 0,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz
);

create table if not exists public.whatsapp_tasks (
  id text primary key,
  user_id text not null,
  user_name text not null,
  user_phone text not null,
  screenshot_url text not null,
  reward_amount numeric not null,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz
);

create table if not exists public.transactions (
  id text primary key,
  user_id text not null,
  type text not null,
  title text not null,
  amount numeric not null,
  tax_amount numeric,
  net_amount numeric,
  meta text,
  created_at timestamptz not null default now()
);

create table if not exists public.chat_relay_queue (
  id text primary key,
  thread_user_id text not null,
  thread_user_name text not null default '',
  sender_role text not null check (sender_role in ('user', 'admin')),
  sender_name text not null,
  text text not null default '',
  image_url text,
  created_at timestamptz not null default now()
);

create table if not exists public.promo_codes (
  id text primary key,
  code text unique not null,
  reward_amount numeric not null,
  max_uses integer not null default 100,
  used_by_user_ids jsonb not null default '[]'::jsonb,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.malika_app_state (
  id text primary key default 'primary',
  payload jsonb not null,
  updated_at timestamptz not null default now()
);

-- Grant schema and table privileges so both Anon and Service Role clients work cleanly
grant usage on schema public to anon, authenticated, service_role;
grant all on all tables in schema public to anon, authenticated, service_role;
grant all on all sequences in schema public to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;

-- Enable RLS and allow controlled access
alter table public.malika_app_state enable row level security;
drop policy if exists "Allow app state read/write" on public.malika_app_state;
create policy "Allow app state read/write" on public.malika_app_state
  for all to anon, authenticated, service_role using (true) with check (true);
