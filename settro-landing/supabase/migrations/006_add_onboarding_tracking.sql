-- Migration 006: Add onboarding completion tracking
-- This tracks when users complete the onboarding wizard

-- Add onboarding_completed_at timestamp to clients table
ALTER TABLE clients
ADD COLUMN onboarding_completed_at TIMESTAMP;

-- Add index for faster onboarding status lookups
CREATE INDEX idx_clients_onboarding_completed ON clients(onboarding_completed_at) WHERE onboarding_completed_at IS NOT NULL;

-- Add comment explaining the field
COMMENT ON COLUMN clients.onboarding_completed_at IS 'Timestamp when user completed onboarding wizard (Instagram + offer configuration)';

-- For existing clients that already have configuration, mark them as onboarded
-- This is a one-time backfill for existing data
UPDATE clients
SET onboarding_completed_at = created_at
WHERE onboarding_completed_at IS NULL
  AND access_token IS NOT NULL
  AND offer_name IS NOT NULL
  AND offer_name != '';
