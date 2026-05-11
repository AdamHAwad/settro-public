-- Migration 008: Make Instagram fields nullable for stub client records
-- This allows creating client records before Instagram OAuth during checkout

-- Make instagram_id nullable (will be populated during onboarding)
ALTER TABLE clients ALTER COLUMN instagram_id DROP NOT NULL;

-- Make instagram_username nullable (will be populated during onboarding)
ALTER TABLE clients ALTER COLUMN instagram_username DROP NOT NULL;

-- Make access_token nullable (will be populated during onboarding)
ALTER TABLE clients ALTER COLUMN access_token DROP NOT NULL;

-- Add comment explaining the nullable fields
COMMENT ON COLUMN clients.instagram_id IS 'Instagram user ID - populated during onboarding after OAuth';
COMMENT ON COLUMN clients.instagram_username IS 'Instagram username - populated during onboarding after OAuth';
COMMENT ON COLUMN clients.access_token IS 'Instagram access token - populated during onboarding after OAuth';

-- Note: We still maintain the UNIQUE constraint on instagram_id, but it allows NULL values
-- Multiple rows can have NULL instagram_id, which is correct for stub records
