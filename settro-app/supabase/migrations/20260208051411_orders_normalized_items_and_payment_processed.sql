-- Adds backend-required columns for AI ordering + payment processing.
-- Safe to run multiple times (IF NOT EXISTS).

alter table public.orders
  add column if not exists normalized_items jsonb;

alter table public.orders
  add column if not exists payment_processed boolean not null default false;

alter table public.orders
  add column if not exists payment_processed_at timestamptz;

