-- Add verification_code column to orders table for storing Toast SMS verification codes
ALTER TABLE orders
ADD COLUMN verification_code TEXT;

COMMENT ON COLUMN orders.verification_code IS 'Toast SMS verification code provided by customer, cleared after use';

-- Update the orders status check constraint to include 'awaiting_verification'
ALTER TABLE orders DROP CONSTRAINT IF EXISTS orders_status_check;
ALTER TABLE orders ADD CONSTRAINT orders_status_check 
  CHECK (status = ANY (ARRAY[
    'pending'::text, 
    'processing'::text, 
    'cart_ready'::text, 
    'payment_pending'::text, 
    'scheduling_required'::text,
    'awaiting_verification'::text,
    'placing'::text, 
    'completed'::text, 
    'failed'::text, 
    'cancelled'::text
  ]));

-- Add WAITING_VERIFICATION_CODE to the conversation_state enum
ALTER TYPE conversation_state ADD VALUE IF NOT EXISTS 'WAITING_VERIFICATION_CODE';;
