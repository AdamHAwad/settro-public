-- Menu Change Detection Alerts
-- Stores history of menu changes and alert preferences

-- Table to store menu change history and alerts
CREATE TABLE IF NOT EXISTS menu_change_alerts (
    id UUID PRIMARY KEY DEFAULT extensions.uuid_generate_v4(),
    restaurant_id UUID NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
    change_type TEXT NOT NULL CHECK (change_type IN ('new_items', 'removed_items', 'price_increase', 'price_decrease', 'category_change')),
    item_name TEXT NOT NULL,
    category TEXT,
    old_value TEXT,
    new_value TEXT,
    price_change_percent NUMERIC,
    detected_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    alert_sent_at TIMESTAMPTZ,
    alert_sent_via TEXT CHECK (alert_sent_via IN ('email', 'sms', 'both')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Index for querying alerts by restaurant and date
CREATE INDEX IF NOT EXISTS idx_menu_change_alerts_restaurant ON menu_change_alerts(restaurant_id);
CREATE INDEX IF NOT EXISTS idx_menu_change_alerts_detected ON menu_change_alerts(detected_at);
CREATE INDEX IF NOT EXISTS idx_menu_change_alerts_pending ON menu_change_alerts(restaurant_id) WHERE alert_sent_at IS NULL;

-- Table to store alert preferences for each restaurant
CREATE TABLE IF NOT EXISTS menu_alert_preferences (
    id UUID PRIMARY KEY DEFAULT extensions.uuid_generate_v4(),
    restaurant_id UUID NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE UNIQUE,
    alert_on_new_items BOOLEAN NOT NULL DEFAULT TRUE,
    alert_on_removed_items BOOLEAN NOT NULL DEFAULT TRUE,
    alert_on_price_change BOOLEAN NOT NULL DEFAULT TRUE,
    price_change_threshold_percent NUMERIC NOT NULL DEFAULT 10,
    notify_via_email BOOLEAN NOT NULL DEFAULT TRUE,
    notify_via_sms BOOLEAN NOT NULL DEFAULT FALSE,
    alert_email TEXT,
    alert_phone TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Add previous_menu_data column to restaurant_menu_cache for comparison
ALTER TABLE restaurant_menu_cache
ADD COLUMN IF NOT EXISTS previous_menu_data JSONB,
ADD COLUMN IF NOT EXISTS previous_item_count INTEGER,
ADD COLUMN IF NOT EXISTS previous_category_count INTEGER,
ADD COLUMN IF NOT EXISTS last_change_detected_at TIMESTAMPTZ;

-- Comments for documentation
COMMENT ON TABLE menu_change_alerts IS 'Stores detected menu changes for alerting restaurant owners';
COMMENT ON TABLE menu_alert_preferences IS 'Stores notification preferences for menu change alerts';
COMMENT ON COLUMN restaurant_menu_cache.previous_menu_data IS 'Previous menu data for detecting changes';
COMMENT ON COLUMN restaurant_menu_cache.last_change_detected_at IS 'When significant menu changes were last detected';

-- Enable RLS on menu_change_alerts
ALTER TABLE menu_change_alerts ENABLE ROW LEVEL SECURITY;

-- Policy for viewing own restaurant's alerts
CREATE POLICY "Users can view their restaurant's menu alerts"
ON menu_change_alerts FOR SELECT
USING (
    restaurant_id IN (
        SELECT restaurant_id FROM user_restaurants WHERE user_id = auth.uid()
    )
);

-- Enable RLS on menu_alert_preferences
ALTER TABLE menu_alert_preferences ENABLE ROW LEVEL SECURITY;

-- Policy for viewing and managing own restaurant's alert preferences
CREATE POLICY "Users can manage their restaurant's alert preferences"
ON menu_alert_preferences FOR ALL
USING (
    restaurant_id IN (
        SELECT restaurant_id FROM user_restaurants WHERE user_id = auth.uid()
    )
);

-- Insert default preferences for existing restaurants with menu caches
INSERT INTO menu_alert_preferences (restaurant_id)
SELECT DISTINCT restaurant_id FROM restaurant_menu_cache
WHERE NOT EXISTS (
    SELECT 1 FROM menu_alert_preferences WHERE menu_alert_preferences.restaurant_id = restaurant_menu_cache.restaurant_id
)
ON CONFLICT (restaurant_id) DO NOTHING;;
