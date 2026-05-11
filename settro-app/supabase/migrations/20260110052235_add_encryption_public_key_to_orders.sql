-- Add encryption_public_key column to orders table
-- This stores the RSA public key for encrypting payment data
-- The key is generated when the agent is spawned and used by the payment form
ALTER TABLE orders ADD COLUMN IF NOT EXISTS encryption_public_key TEXT;;
