-- Verification Code Support Migration
-- Adds support for phone verification during checkout

-- Add WAITING_VERIFICATION_CODE state to conversation_state enum
ALTER TYPE conversation_state ADD VALUE IF NOT EXISTS 'WAITING_VERIFICATION_CODE';

-- Add verification_code column to orders table
ALTER TABLE orders
  ADD COLUMN IF NOT EXISTS verification_code TEXT;

-- Update status constraint to include awaiting_verification
-- First drop the existing constraint
ALTER TABLE orders DROP CONSTRAINT IF EXISTS orders_status_check;

-- Add new constraint with awaiting_verification status
ALTER TABLE orders ADD CONSTRAINT orders_status_check
  CHECK (status IN ('pending', 'processing', 'cart_ready', 'payment_pending', 'awaiting_verification', 'placing', 'completed', 'failed', 'cancelled', 'canceled'));

-- Add index for quick lookup of orders awaiting verification
CREATE INDEX IF NOT EXISTS idx_orders_awaiting_verification
  ON orders(conversation_id, status)
  WHERE status = 'awaiting_verification';;
