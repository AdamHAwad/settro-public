-- Add pending delivery address column for address confirmation flow
ALTER TABLE conversations
  ADD COLUMN IF NOT EXISTS pending_delivery_address TEXT;;
