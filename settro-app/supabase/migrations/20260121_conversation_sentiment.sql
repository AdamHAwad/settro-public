-- Conversation Sentiment Analysis
-- Tracks sentiment of customer messages (positive, neutral, negative, frustrated)
-- Flags frustrated customers for staff attention

-- Create sentiment enum type
CREATE TYPE conversation_sentiment AS ENUM (
  'positive',
  'neutral',
  'negative',
  'frustrated'
);

-- Add sentiment columns to conversations table
ALTER TABLE conversations
ADD COLUMN IF NOT EXISTS sentiment conversation_sentiment DEFAULT 'neutral',
ADD COLUMN IF NOT EXISTS sentiment_score DECIMAL(3,2) DEFAULT 0.50,
ADD COLUMN IF NOT EXISTS needs_attention BOOLEAN DEFAULT FALSE,
ADD COLUMN IF NOT EXISTS sentiment_updated_at TIMESTAMPTZ;

-- Create index for filtering frustrated/needs-attention conversations
CREATE INDEX IF NOT EXISTS idx_conversations_needs_attention
ON conversations(restaurant_id, needs_attention)
WHERE needs_attention = TRUE;

-- Create index for sentiment filtering
CREATE INDEX IF NOT EXISTS idx_conversations_sentiment
ON conversations(restaurant_id, sentiment);

-- Add comments for documentation
COMMENT ON COLUMN conversations.sentiment IS 'Current sentiment of the conversation based on customer messages: positive, neutral, negative, or frustrated';
COMMENT ON COLUMN conversations.sentiment_score IS 'Sentiment confidence score from 0.00 to 1.00';
COMMENT ON COLUMN conversations.needs_attention IS 'Flag indicating frustrated customers that need staff attention';
COMMENT ON COLUMN conversations.sentiment_updated_at IS 'Timestamp of last sentiment analysis';
