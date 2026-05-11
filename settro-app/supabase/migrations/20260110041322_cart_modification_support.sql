-- Cart Modification Support
-- Adds fields to track cart modification state when customer says "CHANGE"

-- Add modification tracking fields to orders table
ALTER TABLE orders
  ADD COLUMN IF NOT EXISTS modification_pending BOOLEAN DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS modification_context JSONB,
  ADD COLUMN IF NOT EXISTS modification_instruction TEXT;

-- Add index for finding orders pending modification
CREATE INDEX IF NOT EXISTS idx_orders_modification_pending
  ON orders (conversation_id, modification_pending)
  WHERE modification_pending = TRUE;

-- Comment on columns
COMMENT ON COLUMN orders.modification_pending IS 'True when customer has said CHANGE and we are waiting for their modification request';
COMMENT ON COLUMN orders.modification_context IS 'Stores original cart items and context for modification';
COMMENT ON COLUMN orders.modification_instruction IS 'The customer modification instruction text';;
