-- Make ordering_url nullable (collected during onboarding)
ALTER TABLE restaurants ALTER COLUMN ordering_url DROP NOT NULL;

-- Add default empty string for ordering_url if needed
ALTER TABLE restaurants ALTER COLUMN ordering_url SET DEFAULT NULL;;
