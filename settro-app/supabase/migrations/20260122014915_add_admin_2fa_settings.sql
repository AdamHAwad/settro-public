-- Admin 2FA settings table
-- Since admin is a single user via env vars, we use a singleton pattern
CREATE TABLE IF NOT EXISTS admin_2fa_settings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  -- Only one row allowed (singleton)
  singleton_key BOOLEAN DEFAULT TRUE UNIQUE CHECK (singleton_key = TRUE),
  -- TOTP secret encrypted with AES-256-GCM
  totp_secret_encrypted TEXT,
  -- Whether 2FA is currently enabled
  enabled BOOLEAN DEFAULT FALSE,
  -- When 2FA was enabled
  enabled_at TIMESTAMPTZ,
  -- Backup codes (hashed, JSON array)
  backup_codes_hash TEXT,
  -- Audit fields
  last_used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Admin 2FA audit log for security tracking
CREATE TABLE IF NOT EXISTS admin_2fa_audit_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_type TEXT NOT NULL CHECK (event_type IN ('setup_started', 'setup_completed', 'verify_success', 'verify_failed', 'disabled', 'backup_code_used')),
  ip_address INET,
  user_agent TEXT,
  details JSONB,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Index for audit log queries
CREATE INDEX IF NOT EXISTS idx_admin_2fa_audit_log_created_at ON admin_2fa_audit_log(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_admin_2fa_audit_log_event_type ON admin_2fa_audit_log(event_type);

-- Insert initial singleton row (disabled by default)
INSERT INTO admin_2fa_settings (singleton_key, enabled)
VALUES (TRUE, FALSE)
ON CONFLICT (singleton_key) DO NOTHING;

-- Updated at trigger
CREATE OR REPLACE FUNCTION update_admin_2fa_settings_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trigger_admin_2fa_settings_updated_at ON admin_2fa_settings;
CREATE TRIGGER trigger_admin_2fa_settings_updated_at
  BEFORE UPDATE ON admin_2fa_settings
  FOR EACH ROW
  EXECUTE FUNCTION update_admin_2fa_settings_updated_at();;
