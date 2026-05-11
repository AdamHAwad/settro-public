ALTER TABLE contacts
  ADD COLUMN IF NOT EXISTS last_expired_payment_order_id UUID REFERENCES orders(id) ON DELETE SET NULL;
