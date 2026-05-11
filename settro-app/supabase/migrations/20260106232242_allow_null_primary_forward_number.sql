-- Allow primary_forward_number to be null during registration
-- The value will be set during onboarding
ALTER TABLE restaurants ALTER COLUMN primary_forward_number DROP NOT NULL;;
