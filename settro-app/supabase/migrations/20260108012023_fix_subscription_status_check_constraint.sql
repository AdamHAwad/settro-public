
-- Fix the subscription_status check constraint to include 'pending'
-- The current constraint only allows: trial, active, past_due, canceled
-- But new restaurants need to start with 'pending' status

-- Drop the existing constraint
ALTER TABLE restaurants DROP CONSTRAINT restaurants_subscription_status_check;

-- Add the updated constraint with 'pending' included
ALTER TABLE restaurants ADD CONSTRAINT restaurants_subscription_status_check 
CHECK (subscription_status = ANY (ARRAY['pending'::text, 'trial'::text, 'active'::text, 'past_due'::text, 'canceled'::text]));
;
