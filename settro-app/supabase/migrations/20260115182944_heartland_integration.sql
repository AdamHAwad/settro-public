-- Add Heartland-specific configuration to restaurants table
ALTER TABLE restaurants
ADD COLUMN IF NOT EXISTS heartland_api_key TEXT,
ADD COLUMN IF NOT EXISTS heartland_merchant_id TEXT;

-- Add comments for documentation
COMMENT ON COLUMN restaurants.heartland_api_key IS 'API key for Heartland Restaurant POS integration';
COMMENT ON COLUMN restaurants.heartland_merchant_id IS 'Heartland merchant identifier';

-- Create menu cache table for storing fetched menus from POS systems
CREATE TABLE IF NOT EXISTS restaurant_menu_cache (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  restaurant_id UUID NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  pos_type TEXT NOT NULL,
  menu_data JSONB NOT NULL,
  modifiers_data JSONB,
  last_synced_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(restaurant_id, pos_type)
);

-- Create index for faster lookups
CREATE INDEX IF NOT EXISTS idx_menu_cache_restaurant ON restaurant_menu_cache(restaurant_id);;
