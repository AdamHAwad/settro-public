
-- Add grace period tracking fields to restaurants table
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS grace_period_started_at TIMESTAMPTZ;
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS service_suspended_at TIMESTAMPTZ;

-- Update check constraint to include 'grace_period' and 'suspended' statuses
ALTER TABLE restaurants DROP CONSTRAINT IF EXISTS restaurants_subscription_status_check;
ALTER TABLE restaurants ADD CONSTRAINT restaurants_subscription_status_check 
CHECK (subscription_status = ANY (ARRAY['pending'::text, 'trial'::text, 'active'::text, 'grace_period'::text, 'suspended'::text, 'past_due'::text, 'canceled'::text]));

-- Add comments for documentation
COMMENT ON COLUMN restaurants.grace_period_started_at IS 'Timestamp when payment failed and grace period began';
COMMENT ON COLUMN restaurants.service_suspended_at IS 'Timestamp when grace period expired and services were suspended';
;
