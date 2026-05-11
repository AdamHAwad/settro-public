-- Migration: Add delivery support

-- 1. Update order_type enum to include delivery
ALTER TYPE order_type ADD VALUE IF NOT EXISTS 'delivery';

-- 2. Add fulfillment columns to restaurants
ALTER TABLE restaurants
  ADD COLUMN IF NOT EXISTS fulfillment_modes TEXT[] DEFAULT ARRAY['pickup'],
  ADD COLUMN IF NOT EXISTS delivery_fee_cents INTEGER,
  ADD COLUMN IF NOT EXISTS delivery_minimum_cents INTEGER,
  ADD COLUMN IF NOT EXISTS delivery_radius_miles NUMERIC(4,1);

-- 3. Add fulfillment columns to orders
ALTER TABLE orders
  ADD COLUMN IF NOT EXISTS fulfillment_type TEXT DEFAULT 'pickup'
    CHECK (fulfillment_type IN ('pickup', 'delivery')),
  ADD COLUMN IF NOT EXISTS delivery_address TEXT,
  ADD COLUMN IF NOT EXISTS delivery_address_validated BOOLEAN DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS delivery_instructions TEXT;

-- 4. Add saved delivery info to contacts
ALTER TABLE contacts
  ADD COLUMN IF NOT EXISTS saved_delivery_address TEXT,
  ADD COLUMN IF NOT EXISTS saved_delivery_instructions TEXT;

-- 5. Update existing restaurants to have pickup in fulfillment_modes
UPDATE restaurants
SET fulfillment_modes = ARRAY['pickup']
WHERE fulfillment_modes IS NULL;

-- 6. Update existing orders to have fulfillment_type = 'pickup'
UPDATE orders
SET fulfillment_type = 'pickup'
WHERE fulfillment_type IS NULL;;
