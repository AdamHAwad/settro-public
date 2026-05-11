-- Add detected_language column to conversations table
-- Stores the detected language code (en, es, ar, zh) for responding in the customer's language
ALTER TABLE conversations
ADD COLUMN IF NOT EXISTS detected_language VARCHAR(10) DEFAULT 'en',
ADD COLUMN IF NOT EXISTS language_confidence NUMERIC(3,2);

-- Add comment for documentation
COMMENT ON COLUMN conversations.detected_language IS 'Detected language code (en, es, ar, zh) of the customer based on their messages';
COMMENT ON COLUMN conversations.language_confidence IS 'Confidence score (0.00-1.00) of the language detection';;
