ALTER TABLE restaurants
  ADD COLUMN IF NOT EXISTS proposed_domain TEXT,
  ADD COLUMN IF NOT EXISTS proposed_domain_tld TEXT,
  ADD COLUMN IF NOT EXISTS proposed_domain_price_usd NUMERIC(8,2),
  ADD COLUMN IF NOT EXISTS domain_purchase_status TEXT DEFAULT 'not_started',
  ADD COLUMN IF NOT EXISTS domain_order_id TEXT,
  ADD COLUMN IF NOT EXISTS domain_order_status TEXT,
  ADD COLUMN IF NOT EXISTS domain_selected_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS domain_purchased_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS vercel_project_id TEXT,
  ADD COLUMN IF NOT EXISTS vercel_project_name TEXT,
  ADD COLUMN IF NOT EXISTS vercel_deployment_id TEXT,
  ADD COLUMN IF NOT EXISTS vercel_deployment_url TEXT,
  ADD COLUMN IF NOT EXISTS vercel_domain_verified BOOLEAN DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS domain_last_error TEXT,
  ADD COLUMN IF NOT EXISTS domain_last_error_at TIMESTAMPTZ;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_restaurants_domain_purchase_status'
  ) THEN
    ALTER TABLE restaurants
      ADD CONSTRAINT chk_restaurants_domain_purchase_status
      CHECK (
        domain_purchase_status IN (
          'not_started',
          'proposed',
          'purchase_pending',
          'purchase_disabled',
          'purchased',
          'order_failed',
          'project_ready',
          'deployed',
          'domain_attached',
          'domain_verified',
          'ready_for_a2p',
          'action_required'
        )
      );
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_restaurants_domain_purchase_status
  ON restaurants (domain_purchase_status);

CREATE INDEX IF NOT EXISTS idx_restaurants_proposed_domain
  ON restaurants (proposed_domain);

CREATE INDEX IF NOT EXISTS idx_restaurants_domain_order_id
  ON restaurants (domain_order_id);
