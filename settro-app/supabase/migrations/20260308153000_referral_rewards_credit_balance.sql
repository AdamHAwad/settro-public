-- Referral rewards: replace free-month tracking with Stripe credit-balance rewards.
-- This migration is additive and leaves the legacy free_months_* columns in place
-- for one release while the app switches to cent-based credit accounting.

ALTER TABLE public.referrals
  ADD COLUMN IF NOT EXISTS reward_plan TEXT
    CHECK (reward_plan IS NULL OR reward_plan IN ('minimal', 'growth', 'scale')),
  ADD COLUMN IF NOT EXISTS reward_amount_cents INTEGER
    CHECK (reward_amount_cents IS NULL OR reward_amount_cents > 0),
  ADD COLUMN IF NOT EXISTS reward_currency TEXT NOT NULL DEFAULT 'usd'
    CHECK (reward_currency = lower(reward_currency)),
  ADD COLUMN IF NOT EXISTS qualified_invoice_id TEXT,
  ADD COLUMN IF NOT EXISTS qualified_event_id TEXT,
  ADD COLUMN IF NOT EXISTS reward_stripe_customer_id TEXT,
  ADD COLUMN IF NOT EXISTS reward_stripe_balance_transaction_id TEXT;

CREATE INDEX IF NOT EXISTS idx_referrals_referring_restaurant_status
  ON public.referrals (referring_restaurant_id, status);

CREATE UNIQUE INDEX IF NOT EXISTS idx_referrals_reward_balance_txn
  ON public.referrals (reward_stripe_balance_transaction_id)
  WHERE reward_stripe_balance_transaction_id IS NOT NULL;

DROP TRIGGER IF EXISTS qualify_referral_trigger ON public.restaurants;
DROP FUNCTION IF EXISTS public.qualify_referral();

COMMENT ON TABLE public.referrals IS 'Tracks referral relationships and Stripe credit-balance rewards between restaurants.';
COMMENT ON COLUMN public.referrals.reward_plan IS 'Locked reward plan for this referral after the referred restaurant pays its first qualifying subscription invoice.';
COMMENT ON COLUMN public.referrals.reward_amount_cents IS 'Locked Stripe customer balance credit amount in cents for this referral reward.';
COMMENT ON COLUMN public.referrals.reward_currency IS 'Currency for the reward amount and Stripe balance transaction.';
COMMENT ON COLUMN public.referrals.qualified_invoice_id IS 'Stripe invoice ID that qualified the referral reward.';
COMMENT ON COLUMN public.referrals.qualified_event_id IS 'Stripe webhook event ID used to qualify the referral reward.';
COMMENT ON COLUMN public.referrals.reward_stripe_customer_id IS 'Stripe customer that received the referral reward balance transaction.';
COMMENT ON COLUMN public.referrals.reward_stripe_balance_transaction_id IS 'Stripe customer balance transaction ID created for the referral reward.';
