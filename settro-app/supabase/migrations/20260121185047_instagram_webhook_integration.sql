-- Add Instagram/Facebook Messaging API integration fields to restaurants table
-- These fields support the Instagram Messaging webhook integration

-- Instagram Business Account ID (used to identify the Instagram account)
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS instagram_account_id VARCHAR(255);

-- Facebook Page ID linked to the Instagram account
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS facebook_page_id VARCHAR(255);

-- Facebook Page Access Token (long-lived, used for Instagram Messaging API)
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS facebook_page_access_token TEXT;

-- Instagram webhook verify token (for Meta webhook verification)
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS instagram_webhook_verify_token VARCHAR(255);

-- Add comment explanations
COMMENT ON COLUMN restaurants.instagram_account_id IS 'Instagram Business Account ID (IGSID) for messaging';
COMMENT ON COLUMN restaurants.facebook_page_id IS 'Facebook Page ID linked to Instagram account';
COMMENT ON COLUMN restaurants.facebook_page_access_token IS 'Long-lived Facebook Page Access Token for Instagram Messaging API';
COMMENT ON COLUMN restaurants.instagram_webhook_verify_token IS 'Custom verify token for Meta webhook verification';

-- Add channel column to conversations table to track message source
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'message_channel') THEN
        CREATE TYPE message_channel AS ENUM ('sms', 'instagram', 'facebook');
    END IF;
END$$;

ALTER TABLE conversations ADD COLUMN IF NOT EXISTS channel message_channel DEFAULT 'sms';

COMMENT ON COLUMN conversations.channel IS 'The messaging channel: sms, instagram, or facebook';

-- Add event types for Instagram messages
ALTER TYPE event_type ADD VALUE IF NOT EXISTS 'inbound_instagram';
ALTER TYPE event_type ADD VALUE IF NOT EXISTS 'outbound_instagram';

-- Add trigger source for Instagram
ALTER TYPE trigger_source ADD VALUE IF NOT EXISTS 'inbound_instagram';

-- Add instagram_user_id to contacts for Instagram-scoped user IDs
ALTER TABLE contacts ADD COLUMN IF NOT EXISTS instagram_user_id VARCHAR(255);
COMMENT ON COLUMN contacts.instagram_user_id IS 'Instagram-scoped User ID (IGSID) for messaging';;
