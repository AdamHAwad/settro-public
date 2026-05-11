-- Create sentiment enum type if not exists
DO $$ BEGIN
  CREATE TYPE conversation_sentiment AS ENUM (
    'positive',
    'neutral',
    'negative',
    'frustrated'
  );
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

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
ON conversations(restaurant_id, sentiment);;
