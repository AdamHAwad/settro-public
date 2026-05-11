-- Add reorder context columns to conversations table
ALTER TABLE conversations
  ADD COLUMN IF NOT EXISTS pending_reorder_id UUID REFERENCES orders(id),
  ADD COLUMN IF NOT EXISTS pending_fulfillment_type TEXT CHECK (pending_fulfillment_type IN ('pickup', 'delivery'));

-- Add index for faster lookups
CREATE INDEX IF NOT EXISTS idx_conversations_pending_reorder ON conversations(pending_reorder_id) WHERE pending_reorder_id IS NOT NULL;;
