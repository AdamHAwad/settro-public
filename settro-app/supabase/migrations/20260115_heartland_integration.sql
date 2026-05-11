-- Heartland POS Integration Support
-- Adds columns for storing Heartland API credentials and menu caching

-- Add Heartland-specific columns to restaurants table
ALTER TABLE restaurants
ADD COLUMN IF NOT EXISTS heartland_api_key TEXT,
ADD COLUMN IF NOT EXISTS heartland_merchant_id TEXT;

-- Add comments for documentation
COMMENT ON COLUMN restaurants.heartland_api_key IS 'API key for Heartland Restaurant POS integration (encrypted in application layer)';
COMMENT ON COLUMN restaurants.heartland_merchant_id IS 'Heartland merchant identifier for reference';

-- Create menu cache table for storing fetched menus
-- This avoids fetching the menu on every order (24-hour cache)
CREATE TABLE IF NOT EXISTS restaurant_menu_cache (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  restaurant_id UUID NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  pos_type TEXT NOT NULL CHECK (pos_type IN ('heartland', 'toast', 'square', 'clover', 'generic')),
  menu_data JSONB NOT NULL,
  modifiers_data JSONB,
  ingredients_data JSONB,
  sizes_data JSONB,
  last_synced_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(restaurant_id, pos_type)
);

-- Index for quick lookups
CREATE INDEX IF NOT EXISTS idx_menu_cache_restaurant ON restaurant_menu_cache(restaurant_id);
CREATE INDEX IF NOT EXISTS idx_menu_cache_pos_type ON restaurant_menu_cache(pos_type);

-- RLS policies for menu cache
ALTER TABLE restaurant_menu_cache ENABLE ROW LEVEL SECURITY;

-- Service role can manage all menu caches
CREATE POLICY "Service role can manage menu cache" ON restaurant_menu_cache
  FOR ALL
  USING (auth.role() = 'service_role');

-- Users can view their own restaurant's menu cache
CREATE POLICY "Users can view own restaurant menu cache" ON restaurant_menu_cache
  FOR SELECT
  USING (
    restaurant_id IN (
      SELECT restaurant_id FROM user_restaurants WHERE user_id = auth.uid()
    )
  );
