-- Migration: Tiered Subscription Plans
-- Adds subscription_plan column and migrates to two-tier system: 'minimum' ($49/mo) and 'scale' ($89/mo)

-- Add subscription_plan column
ALTER TABLE restaurants
ADD COLUMN subscription_plan TEXT;

-- Migrate any active restaurants to 'scale' (they get full feature access)
UPDATE restaurants
SET subscription_plan = 'scale'
WHERE subscription_status IN ('active', 'trial', 'grace_period');

-- Add check constraint to enforce valid plan values
-- Allows NULL for pending/new restaurants that haven't subscribed yet
ALTER TABLE restaurants
ADD CONSTRAINT chk_subscription_plan
CHECK (subscription_plan IS NULL OR subscription_plan IN ('minimum', 'scale'));

-- Add comment documenting the valid plan values and pricing
COMMENT ON COLUMN restaurants.subscription_plan IS 'Subscription plan: minimum ($49/mo - core features), scale ($89/mo - all features including Campaigns)';
