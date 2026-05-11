-- Add driver_tip_cents column for delivery order tips
ALTER TABLE orders ADD COLUMN IF NOT EXISTS driver_tip_cents INTEGER DEFAULT NULL;

-- Add comment for documentation
COMMENT ON COLUMN orders.driver_tip_cents IS 'Driver tip amount in cents for delivery orders';;
