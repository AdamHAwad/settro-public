-- AI Ordering Agent Tables Migration
-- Extends the existing orders table and adds new tables for AI-driven order placement

-- First, update the conversation_state enum to include new AI ordering states
ALTER TYPE conversation_state ADD VALUE IF NOT EXISTS 'WAITING_ORDER_DETAILS';
ALTER TYPE conversation_state ADD VALUE IF NOT EXISTS 'PROCESSING_ORDER';
ALTER TYPE conversation_state ADD VALUE IF NOT EXISTS 'WAITING_CART_CONFIRM';
ALTER TYPE conversation_state ADD VALUE IF NOT EXISTS 'WAITING_PAYMENT';
ALTER TYPE conversation_state ADD VALUE IF NOT EXISTS 'PLACING_ORDER';

-- Extend the orders table for AI ordering agent
-- First, drop the existing status constraint so we can add new statuses
ALTER TABLE orders DROP CONSTRAINT IF EXISTS orders_status_check;

-- Add new columns to orders table
ALTER TABLE orders
  ADD COLUMN IF NOT EXISTS order_text TEXT,
  ADD COLUMN IF NOT EXISTS cart_summary JSONB,
  ADD COLUMN IF NOT EXISTS total_cents INTEGER,
  ADD COLUMN IF NOT EXISTS pos_confirmation TEXT,
  ADD COLUMN IF NOT EXISTS estimated_pickup_time TEXT,
  ADD COLUMN IF NOT EXISTS confirmation_screenshot_url TEXT,
  ADD COLUMN IF NOT EXISTS payment_token TEXT UNIQUE,
  ADD COLUMN IF NOT EXISTS payment_token_expires_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS payment_submitted_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW(),
  ADD COLUMN IF NOT EXISTS completed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS error_message TEXT,
  ADD COLUMN IF NOT EXISTS error_code TEXT,
  ADD COLUMN IF NOT EXISTS agent_session_id TEXT,
  ADD COLUMN IF NOT EXISTS reorder_of_id UUID REFERENCES orders(id) ON DELETE SET NULL;

-- Update status column to support new statuses
ALTER TABLE orders ALTER COLUMN status SET DEFAULT 'pending';

-- Add new constraint for all order statuses
ALTER TABLE orders ADD CONSTRAINT orders_status_check
  CHECK (status IN ('pending', 'processing', 'cart_ready', 'payment_pending', 'placing', 'completed', 'failed', 'cancelled', 'canceled'));

-- Add indexes for the orders table
CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status);
CREATE INDEX IF NOT EXISTS idx_orders_restaurant ON orders(restaurant_id);
CREATE INDEX IF NOT EXISTS idx_orders_contact ON orders(contact_id);
CREATE INDEX IF NOT EXISTS idx_orders_payment_token ON orders(payment_token) WHERE payment_token IS NOT NULL;

-- Create order_items table for tracking individual items (for reorder feature)
CREATE TABLE IF NOT EXISTS order_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,

  -- Item details
  item_name TEXT NOT NULL,
  item_description TEXT,
  quantity INTEGER NOT NULL DEFAULT 1,
  unit_price_cents INTEGER,

  -- Modifiers as JSON array
  modifiers JSONB DEFAULT '[]',

  total_price_cents INTEGER,

  -- For replaying on reorder (helps agent find same item)
  menu_category TEXT,
  search_term TEXT,

  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_order_items_order ON order_items(order_id);

-- Create agent_sessions table for debugging and monitoring
CREATE TABLE IF NOT EXISTS agent_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,

  -- Modal.com function call ID
  modal_call_id TEXT,

  -- Status
  status TEXT NOT NULL DEFAULT 'running'
    CHECK (status IN ('running', 'completed', 'failed', 'timeout')),

  -- Logs and screenshots for debugging
  logs JSONB DEFAULT '[]',
  screenshots JSONB DEFAULT '[]',

  -- Timing
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ,

  -- Error details if failed
  error_message TEXT,
  error_stack TEXT
);

CREATE INDEX IF NOT EXISTS idx_agent_sessions_order ON agent_sessions(order_id);
CREATE INDEX IF NOT EXISTS idx_agent_sessions_status ON agent_sessions(status);

-- Add last_order_id to contacts for reorder feature
ALTER TABLE contacts
  ADD COLUMN IF NOT EXISTS last_order_id UUID REFERENCES orders(id) ON DELETE SET NULL;

-- Add ordering site configuration to restaurants
ALTER TABLE restaurants
  ADD COLUMN IF NOT EXISTS ordering_site_type TEXT DEFAULT 'generic'
    CHECK (ordering_site_type IN ('generic', 'toast', 'square', 'clover', 'doordash')),
  ADD COLUMN IF NOT EXISTS ordering_site_config JSONB DEFAULT '{}';

-- Add comment for ordering_site_config
COMMENT ON COLUMN restaurants.ordering_site_config IS 'Site-specific configuration hints for the AI agent, e.g., {"menuSearchSelector": "input[placeholder*=''search'']", "addToCartSelector": "button:contains(''Add to Cart'')"}';

-- Enable RLS on new tables
ALTER TABLE order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE agent_sessions ENABLE ROW LEVEL SECURITY;

-- RLS policies for order_items
CREATE POLICY "order_items_select_policy" ON order_items
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM orders o
      JOIN user_restaurants ur ON ur.restaurant_id = o.restaurant_id
      WHERE o.id = order_items.order_id
      AND ur.user_id = auth.uid()
    )
  );

CREATE POLICY "order_items_insert_policy" ON order_items
  FOR INSERT WITH CHECK (
    EXISTS (
      SELECT 1 FROM orders o
      JOIN user_restaurants ur ON ur.restaurant_id = o.restaurant_id
      WHERE o.id = order_items.order_id
      AND ur.user_id = auth.uid()
    )
  );

-- RLS policies for agent_sessions
CREATE POLICY "agent_sessions_select_policy" ON agent_sessions
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM orders o
      JOIN user_restaurants ur ON ur.restaurant_id = o.restaurant_id
      WHERE o.id = agent_sessions.order_id
      AND ur.user_id = auth.uid()
    )
  );

-- Grant service role full access (for backend operations)
GRANT ALL ON order_items TO service_role;
GRANT ALL ON agent_sessions TO service_role;;
