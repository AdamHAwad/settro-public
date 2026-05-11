-- Add menu item availability tracking
-- Tracks which menu items are currently unavailable (86'd)

CREATE TABLE IF NOT EXISTS menu_item_availability (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  restaurant_id UUID NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  item_name TEXT NOT NULL,
  category TEXT,
  is_available BOOLEAN NOT NULL DEFAULT TRUE,
  unavailable_reason TEXT,
  unavailable_since TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(restaurant_id, item_name)
);

-- Indexes for quick lookups
CREATE INDEX IF NOT EXISTS idx_menu_availability_restaurant ON menu_item_availability(restaurant_id);
CREATE INDEX IF NOT EXISTS idx_menu_availability_available ON menu_item_availability(restaurant_id, is_available);
CREATE INDEX IF NOT EXISTS idx_menu_availability_item_name ON menu_item_availability(restaurant_id, item_name);

-- RLS policies
ALTER TABLE menu_item_availability ENABLE ROW LEVEL SECURITY;

-- Service role can manage all availability records
CREATE POLICY "Service role can manage menu availability" ON menu_item_availability
  FOR ALL
  USING (auth.role() = 'service_role');

-- Restaurant owners/staff can view and update their own restaurant's menu availability
CREATE POLICY "Users can view own restaurant menu availability" ON menu_item_availability
  FOR SELECT
  USING (
    restaurant_id IN (
      SELECT restaurant_id FROM user_restaurants WHERE user_id = auth.uid()
    )
  );

CREATE POLICY "Users can insert own restaurant menu availability" ON menu_item_availability
  FOR INSERT
  WITH CHECK (
    restaurant_id IN (
      SELECT restaurant_id FROM user_restaurants WHERE user_id = auth.uid()
    )
  );

CREATE POLICY "Users can update own restaurant menu availability" ON menu_item_availability
  FOR UPDATE
  USING (
    restaurant_id IN (
      SELECT restaurant_id FROM user_restaurants WHERE user_id = auth.uid()
    )
  );

-- Trigger to update updated_at timestamp
CREATE OR REPLACE FUNCTION update_menu_availability_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER menu_availability_updated_at
  BEFORE UPDATE ON menu_item_availability
  FOR EACH ROW
  EXECUTE FUNCTION update_menu_availability_updated_at();;
