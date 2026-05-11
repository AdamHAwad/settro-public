-- Create upsell_rules table for storing learned/configured item pairings
CREATE TABLE IF NOT EXISTS upsell_rules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id UUID NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  trigger_category TEXT NOT NULL,
  trigger_item_pattern TEXT,
  suggested_category TEXT NOT NULL,
  suggested_items TEXT[],
  suggestion_reason TEXT NOT NULL,
  suggestion_message TEXT,
  times_shown INTEGER NOT NULL DEFAULT 0,
  times_accepted INTEGER NOT NULL DEFAULT 0,
  acceptance_rate DECIMAL(5,4) GENERATED ALWAYS AS (
    CASE WHEN times_shown > 0 THEN times_accepted::DECIMAL / times_shown ELSE 0 END
  ) STORED,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  priority INTEGER NOT NULL DEFAULT 0,
  max_suggestions INTEGER NOT NULL DEFAULT 2,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_upsell_rules_restaurant ON upsell_rules(restaurant_id);
CREATE INDEX IF NOT EXISTS idx_upsell_rules_trigger ON upsell_rules(restaurant_id, trigger_category) WHERE is_active = TRUE;

-- Create upsell_history table
CREATE TABLE IF NOT EXISTS upsell_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id UUID NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  contact_id UUID NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
  conversation_id UUID REFERENCES conversations(id) ON DELETE SET NULL,
  suggested_items JSONB NOT NULL,
  suggestion_message TEXT NOT NULL,
  upsell_rule_id UUID REFERENCES upsell_rules(id) ON DELETE SET NULL,
  response TEXT,
  accepted_items JSONB,
  response_message TEXT,
  potential_value_cents INTEGER,
  actual_value_cents INTEGER DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  responded_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_upsell_history_order ON upsell_history(order_id);
CREATE INDEX IF NOT EXISTS idx_upsell_history_contact ON upsell_history(contact_id);
CREATE INDEX IF NOT EXISTS idx_upsell_history_restaurant ON upsell_history(restaurant_id);

-- Add upsell tracking columns to orders table
ALTER TABLE orders
  ADD COLUMN IF NOT EXISTS upsell_suggested BOOLEAN DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS upsell_suggestion_id UUID REFERENCES upsell_history(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS upsell_items_added JSONB;

-- Enable RLS
ALTER TABLE upsell_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE upsell_history ENABLE ROW LEVEL SECURITY;

-- RLS policies for upsell_rules
CREATE POLICY "upsell_rules_select_policy" ON upsell_rules
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM user_restaurants ur
      WHERE ur.restaurant_id = upsell_rules.restaurant_id
      AND ur.user_id = auth.uid()
    )
  );

CREATE POLICY "upsell_rules_insert_policy" ON upsell_rules
  FOR INSERT WITH CHECK (
    EXISTS (
      SELECT 1 FROM user_restaurants ur
      WHERE ur.restaurant_id = upsell_rules.restaurant_id
      AND ur.user_id = auth.uid()
    )
  );

CREATE POLICY "upsell_rules_update_policy" ON upsell_rules
  FOR UPDATE USING (
    EXISTS (
      SELECT 1 FROM user_restaurants ur
      WHERE ur.restaurant_id = upsell_rules.restaurant_id
      AND ur.user_id = auth.uid()
    )
  );

CREATE POLICY "upsell_rules_delete_policy" ON upsell_rules
  FOR DELETE USING (
    EXISTS (
      SELECT 1 FROM user_restaurants ur
      WHERE ur.restaurant_id = upsell_rules.restaurant_id
      AND ur.user_id = auth.uid()
    )
  );

-- RLS policies for upsell_history
CREATE POLICY "upsell_history_select_policy" ON upsell_history
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM user_restaurants ur
      WHERE ur.restaurant_id = upsell_history.restaurant_id
      AND ur.user_id = auth.uid()
    )
  );

CREATE POLICY "upsell_history_insert_policy" ON upsell_history
  FOR INSERT WITH CHECK (
    EXISTS (
      SELECT 1 FROM user_restaurants ur
      WHERE ur.restaurant_id = upsell_history.restaurant_id
      AND ur.user_id = auth.uid()
    )
  );

-- Grant service role full access
GRANT ALL ON upsell_rules TO service_role;
GRANT ALL ON upsell_history TO service_role;;
