-- Pre-confirmation + payment idempotency + normalized items

-- Add new conversation state for order confirmation before spawning the agent
ALTER TYPE conversation_state ADD VALUE IF NOT EXISTS 'WAITING_ORDER_CONFIRM';

-- Extend orders table with normalized items and payment idempotency fields
ALTER TABLE orders
  ADD COLUMN IF NOT EXISTS normalized_items JSONB,
  ADD COLUMN IF NOT EXISTS payment_processed BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS payment_processed_at TIMESTAMPTZ;

-- Index for querying orders with normalized items/payment flags
CREATE INDEX IF NOT EXISTS idx_orders_payment_processed ON orders(payment_processed);

-- Allow processing state to hold pre-confirm orders (reuse existing status values)
