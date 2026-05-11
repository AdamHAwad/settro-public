-- Add Google Business Messages integration support

-- Add google_business_agent_id to restaurants table
ALTER TABLE restaurants
ADD COLUMN IF NOT EXISTS google_business_agent_id VARCHAR(255),
ADD COLUMN IF NOT EXISTS google_business_client_token TEXT;

-- Add comments for documentation
COMMENT ON COLUMN restaurants.google_business_agent_id IS 'Google Business Messages agent ID for receiving messages from Google Search/Maps';
COMMENT ON COLUMN restaurants.google_business_client_token IS 'Client token for verifying Google Business Messages webhook signatures';

-- Add google_business_user_id to contacts table
ALTER TABLE contacts
ADD COLUMN IF NOT EXISTS google_business_user_id VARCHAR(255);

COMMENT ON COLUMN contacts.google_business_user_id IS 'Google Business Messages user ID (conversation ID)';

-- Add google_business to message_channel enum
ALTER TYPE message_channel ADD VALUE IF NOT EXISTS 'google_business';

-- Add inbound_google_business and outbound_google_business to event_type enum
ALTER TYPE event_type ADD VALUE IF NOT EXISTS 'inbound_google_business';
ALTER TYPE event_type ADD VALUE IF NOT EXISTS 'outbound_google_business';

-- Add inbound_google_business to trigger_source enum
ALTER TYPE trigger_source ADD VALUE IF NOT EXISTS 'inbound_google_business';

-- Create index for efficient lookup by google_business_agent_id
CREATE INDEX IF NOT EXISTS idx_restaurants_google_business_agent_id 
ON restaurants(google_business_agent_id) 
WHERE google_business_agent_id IS NOT NULL;

-- Create index for efficient lookup by google_business_user_id
CREATE INDEX IF NOT EXISTS idx_contacts_google_business_user_id 
ON contacts(google_business_user_id) 
WHERE google_business_user_id IS NOT NULL;;
