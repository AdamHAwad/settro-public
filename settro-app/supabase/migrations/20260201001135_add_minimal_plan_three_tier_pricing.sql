-- Migration: Add Minimal Plan and rename Minimum to Growth for three-tier pricing
-- Settro Minimal ($29/mo) - Social only, no phone features
-- Settro Growth ($59/mo) - Phone + social features (renamed from Minimum)
-- Settro Scale ($89/mo) - All features including campaigns

-- Step 1: Drop the existing constraint
ALTER TABLE restaurants
DROP CONSTRAINT IF EXISTS chk_subscription_plan;

-- Step 2: Migrate existing 'minimum' subscribers to 'growth' (grandfather them at same features)
UPDATE restaurants
SET subscription_plan = 'growth'
WHERE subscription_plan = 'minimum';

-- Step 3: Add new constraint with three valid plans
ALTER TABLE restaurants
ADD CONSTRAINT chk_subscription_plan
CHECK (subscription_plan IS NULL OR subscription_plan IN ('minimal', 'growth', 'scale'));

-- Step 4: Add comment documenting the plan tiers
COMMENT ON COLUMN restaurants.subscription_plan IS 
'Subscription plan tier: minimal ($29/mo - social only, no phone), growth ($59/mo - phone + social), scale ($89/mo - all features including Campaigns)';;
