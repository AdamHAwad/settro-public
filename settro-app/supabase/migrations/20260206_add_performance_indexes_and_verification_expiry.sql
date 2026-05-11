-- Performance indexes for high-traffic query paths
CREATE INDEX IF NOT EXISTS idx_conversations_restaurant_created
  ON conversations(restaurant_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_contacts_restaurant_phone
  ON contacts(restaurant_id, phone_e164);

CREATE INDEX IF NOT EXISTS idx_events_restaurant_type_created
  ON events(restaurant_id, type, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_orders_restaurant_created
  ON orders(restaurant_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_agent_sessions_order_status
  ON agent_sessions(order_id, status);

-- Verification codes should expire so stale codes cannot be reused.
ALTER TABLE orders
  ADD COLUMN IF NOT EXISTS verification_code_expires_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_orders_awaiting_verification_expiry
  ON orders(status, verification_code_expires_at)
  WHERE status = 'awaiting_verification';
