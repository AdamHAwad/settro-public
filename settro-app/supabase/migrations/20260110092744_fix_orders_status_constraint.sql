-- Drop the existing constraint
ALTER TABLE orders DROP CONSTRAINT IF EXISTS orders_status_check;

-- Add the updated constraint with all valid statuses
ALTER TABLE orders
ADD CONSTRAINT orders_status_check
CHECK (status IN ('pending', 'processing', 'cart_ready', 'payment_pending', 'scheduling_required', 'placing', 'completed', 'failed', 'cancelled'));;
