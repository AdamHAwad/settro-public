-- Add Facebook user ID column to contacts table
ALTER TABLE contacts ADD COLUMN IF NOT EXISTS facebook_user_id VARCHAR(255);

-- Add comment to the column
COMMENT ON COLUMN contacts.facebook_user_id IS 'Facebook Page-Scoped User ID (PSID) for Messenger';

-- Add index for faster lookup by Facebook user ID
CREATE INDEX IF NOT EXISTS idx_contacts_facebook_user_id ON contacts(restaurant_id, facebook_user_id) WHERE facebook_user_id IS NOT NULL;

-- Add 'inbound_facebook' to trigger_source enum
ALTER TYPE trigger_source ADD VALUE IF NOT EXISTS 'inbound_facebook';

-- Add 'inbound_facebook' and 'outbound_facebook' to event_type enum
ALTER TYPE event_type ADD VALUE IF NOT EXISTS 'inbound_facebook';
ALTER TYPE event_type ADD VALUE IF NOT EXISTS 'outbound_facebook';;
