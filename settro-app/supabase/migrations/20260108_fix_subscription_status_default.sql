-- Fix subscription_status default value
-- This ensures new restaurants have a known state instead of NULL

-- Add default value for subscription_status column
ALTER TABLE restaurants
ALTER COLUMN subscription_status SET DEFAULT 'pending';

-- Update any existing NULL values to 'pending'
UPDATE restaurants
SET subscription_status = 'pending'
WHERE subscription_status IS NULL;

-- Add comment for documentation
COMMENT ON COLUMN restaurants.subscription_status IS 'Subscription status: pending, trial, active, past_due, canceled';
