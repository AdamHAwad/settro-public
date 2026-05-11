-- AI-Powered Upsell Suggestions Migration
-- Enables AI-driven upsell suggestions based on customer orders and order history.

-- Create upsell_rules table for storing learned/configured item pairings
CREATE TABLE IF NOT EXISTS upsell_rules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id UUID NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,

  -- Rule definition
  trigger_category TEXT NOT NULL,           -- e.g., "Wraps", "Entrees", "Main"
  trigger_item_pattern TEXT,                -- Optional: specific item pattern to match (regex)
  suggested_category TEXT NOT NULL,         -- e.g., "Drinks", "Sides", "Desserts"
  suggested_items TEXT[],                   -- Specific items to suggest (if empty, AI picks from category)
  suggestion_reason TEXT NOT NULL,          -- e.g., "pairs_well", "complete_meal", "popular_combo"
  suggestion_message TEXT,                  -- Custom message template, e.g., "Would you like to add a drink?"

  -- Metrics for learning
  times_shown INTEGER NOT NULL DEFAULT 0,
  times_accepted INTEGER NOT NULL DEFAULT 0,
  acceptance_rate DECIMAL(5,4) GENERATED ALWAYS AS (
    CASE WHEN times_shown > 0 THEN times_accepted::DECIMAL / times_shown ELSE 0 END
  ) STORED,

  -- Configuration
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  priority INTEGER NOT NULL DEFAULT 0,      -- Higher priority rules shown first
  max_suggestions INTEGER NOT NULL DEFAULT 2, -- Max items to suggest from this rule

  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_upsell_rules_restaurant ON upsell_rules(restaurant_id);
CREATE INDEX idx_upsell_rules_trigger ON upsell_rules(restaurant_id, trigger_category) WHERE is_active = TRUE;

-- Create upsell_history table for tracking suggestions and responses
CREATE TABLE IF NOT EXISTS upsell_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id UUID NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  contact_id UUID NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
  conversation_id UUID REFERENCES conversations(id) ON DELETE SET NULL,

  -- The suggestion that was made
  suggested_items JSONB NOT NULL,           -- Array of {name, category, price_cents, reason}
  suggestion_message TEXT NOT NULL,         -- The message shown to customer
  upsell_rule_id UUID REFERENCES upsell_rules(id) ON DELETE SET NULL,

  -- Customer response
  response TEXT,                            -- 'accepted', 'declined', 'partial', 'no_response'
  accepted_items JSONB,                     -- Items customer accepted (subset of suggested_items)
  response_message TEXT,                    -- Customer's raw response

  -- Value tracking
  potential_value_cents INTEGER,            -- Sum of suggested item prices
  actual_value_cents INTEGER DEFAULT 0,     -- Value of accepted items

  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  responded_at TIMESTAMPTZ
);

CREATE INDEX idx_upsell_history_order ON upsell_history(order_id);
CREATE INDEX idx_upsell_history_contact ON upsell_history(contact_id);
CREATE INDEX idx_upsell_history_restaurant ON upsell_history(restaurant_id);
CREATE INDEX idx_upsell_history_response ON upsell_history(restaurant_id, response) WHERE response IS NOT NULL;

-- Add upsell tracking columns to orders table
ALTER TABLE orders
  ADD COLUMN IF NOT EXISTS upsell_suggested BOOLEAN DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS upsell_suggestion_id UUID REFERENCES upsell_history(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS upsell_items_added JSONB;

-- Create function to update upsell rule metrics
CREATE OR REPLACE FUNCTION update_upsell_rule_metrics()
RETURNS TRIGGER AS $$
BEGIN
  -- When a response is recorded, update the rule metrics
  IF NEW.response IS NOT NULL AND NEW.upsell_rule_id IS NOT NULL THEN
    UPDATE upsell_rules
    SET
      times_shown = times_shown + 1,
      times_accepted = times_accepted + CASE
        WHEN NEW.response IN ('accepted', 'partial') THEN 1
        ELSE 0
      END,
      updated_at = NOW()
    WHERE id = NEW.upsell_rule_id;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Create trigger for updating metrics
DROP TRIGGER IF EXISTS upsell_history_metrics_trigger ON upsell_history;
CREATE TRIGGER upsell_history_metrics_trigger
  AFTER INSERT OR UPDATE OF response ON upsell_history
  FOR EACH ROW
  EXECUTE FUNCTION update_upsell_rule_metrics();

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

-- Grant service role full access (for backend operations)
GRANT ALL ON upsell_rules TO service_role;
GRANT ALL ON upsell_history TO service_role;

-- Insert default upsell rules for common scenarios
-- These can be customized per restaurant later
COMMENT ON TABLE upsell_rules IS 'Stores rules for AI-powered upsell suggestions. Rules can be configured per restaurant or learned from order history.';
COMMENT ON TABLE upsell_history IS 'Tracks upsell suggestions shown to customers and their responses for analytics and learning.';
