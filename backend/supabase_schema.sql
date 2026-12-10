-- FX Trade Supabase PostgreSQL Schema
-- Run this script once in Supabase Dashboard -> SQL Editor for project pyebmsquurukrsliwwnb

CREATE TABLE IF NOT EXISTS public.users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  demo_balance NUMERIC DEFAULT 700000,
  real_balance NUMERIC DEFAULT 0,
  active_account_type TEXT DEFAULT 'DEMO',
  currency TEXT DEFAULT 'INR',
  vip_level TEXT DEFAULT 'STANDARD',
  is_kyc_verified BOOLEAN DEFAULT FALSE,
  status TEXT DEFAULT 'ACTIVE',
  total_trades INTEGER DEFAULT 0,
  total_deposited_usd NUMERIC DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.transactions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  type TEXT NOT NULL,
  amount NUMERIC DEFAULT 0,
  currency TEXT DEFAULT 'INR',
  amount_usd NUMERIC DEFAULT 0,
  status TEXT DEFAULT 'PENDING',
  payment_method TEXT,
  reference TEXT,
  utr_number TEXT,
  proof_image TEXT,
  bank_details JSONB,
  promo_code TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_transactions_user_id ON public.transactions (user_id);
CREATE INDEX IF NOT EXISTS idx_transactions_type ON public.transactions (type);

CREATE TABLE IF NOT EXISTS public.trades (
  id TEXT PRIMARY KEY,
  user_id TEXT,
  asset_id TEXT NOT NULL,
  direction TEXT NOT NULL,
  amount NUMERIC NOT NULL,
  duration INTEGER NOT NULL,
  entry_price NUMERIC NOT NULL,
  exit_price NUMERIC,
  entry_time BIGINT NOT NULL,
  expiry_time BIGINT NOT NULL,
  status TEXT NOT NULL,
  payout NUMERIC NOT NULL,
  profit NUMERIC,
  account_type TEXT DEFAULT 'DEMO',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_trades_user_id ON public.trades (user_id);

CREATE TABLE IF NOT EXISTS public.coupons (
  code TEXT PRIMARY KEY,
  bonus_percentage NUMERIC NOT NULL,
  min_deposit_usd NUMERIC DEFAULT 0,
  max_bonus_usd NUMERIC DEFAULT 0,
  is_active BOOLEAN DEFAULT TRUE,
  total_uses INTEGER DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Enable Row Level Security (RLS) so public anon keys cannot read or mutate tables directly;
-- the backend uses the Supabase service_role key which bypasses RLS safely.
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trades ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.coupons ENABLE ROW LEVEL SECURITY;
