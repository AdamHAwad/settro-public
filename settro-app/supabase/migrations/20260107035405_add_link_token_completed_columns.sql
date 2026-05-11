-- Add completed tracking columns to link_tokens table
ALTER TABLE link_tokens
ADD COLUMN IF NOT EXISTS completed BOOLEAN DEFAULT FALSE,
ADD COLUMN IF NOT EXISTS completed_at TIMESTAMPTZ;;
