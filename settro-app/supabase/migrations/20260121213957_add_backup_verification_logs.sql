-- Table to store backup verification results
CREATE TABLE backup_verification_logs (
  id UUID PRIMARY KEY DEFAULT extensions.uuid_generate_v4(),
  verification_type VARCHAR(50) NOT NULL,
  status VARCHAR(20) NOT NULL CHECK (status IN ('success', 'failure', 'warning')),
  details JSONB DEFAULT '{}'::jsonb,
  tables_checked INTEGER DEFAULT 0,
  tables_accessible INTEGER DEFAULT 0,
  error_message TEXT,
  duration_ms INTEGER,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Index for querying recent verifications
CREATE INDEX idx_backup_verification_logs_created_at ON backup_verification_logs(created_at DESC);

-- Index for filtering by status
CREATE INDEX idx_backup_verification_logs_status ON backup_verification_logs(status);

COMMENT ON TABLE backup_verification_logs IS 'Stores results of automated backup verification checks';;
