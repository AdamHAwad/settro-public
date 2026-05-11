-- Add scheduling columns to orders table
ALTER TABLE orders
ADD COLUMN IF NOT EXISTS scheduling_data JSONB,
ADD COLUMN IF NOT EXISTS selected_pickup_time TEXT;

-- Add comment for documentation
COMMENT ON COLUMN orders.scheduling_data IS 'Stores available pickup times when scheduling is required';
COMMENT ON COLUMN orders.selected_pickup_time IS 'The pickup time selected by the customer';

-- Update status check constraint to include scheduling_required status
-- First drop the existing constraint if it exists
DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM information_schema.constraint_column_usage 
        WHERE table_name = 'orders' AND constraint_name = 'orders_status_check'
    ) THEN
        ALTER TABLE orders DROP CONSTRAINT orders_status_check;
    END IF;
END $$;

-- Add the updated constraint with scheduling_required status
ALTER TABLE orders
ADD CONSTRAINT orders_status_check
CHECK (status IN ('pending', 'payment_pending', 'scheduling_required', 'placing', 'completed', 'failed', 'cancelled'));;
