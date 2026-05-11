-- PCI-DSS Compliance: Data Retention and Security Improvements
--
-- This migration adds:
-- 1. A scheduled job to clean up encrypted card data older than 24 hours
-- 2. An index for efficient cleanup queries
-- 3. Adds encryption marker column for API keys

-- Add index for efficient card data cleanup
CREATE INDEX IF NOT EXISTS idx_agent_sessions_created_logs
ON agent_sessions (started_at)
WHERE logs IS NOT NULL;

-- Create a function to clean up old encrypted card data
-- PCI-DSS requires minimizing storage of sensitive authentication data
CREATE OR REPLACE FUNCTION cleanup_expired_card_data()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  deleted_count INTEGER;
BEGIN
  -- Remove encrypted_card from logs for sessions older than 24 hours
  -- This preserves other log data while removing sensitive payment data
  UPDATE agent_sessions
  SET logs = logs - 'payment_received'
  WHERE started_at < NOW() - INTERVAL '24 hours'
    AND logs ? 'payment_received';

  GET DIAGNOSTICS deleted_count = ROW_COUNT;

  IF deleted_count > 0 THEN
    RAISE NOTICE '[PCI-AUDIT] Cleaned up encrypted card data from % old sessions', deleted_count;
  END IF;
END;
$$;

-- Grant execute permission to service role
GRANT EXECUTE ON FUNCTION cleanup_expired_card_data() TO service_role;

-- Add comment documenting PCI compliance purpose
COMMENT ON FUNCTION cleanup_expired_card_data() IS
'PCI-DSS compliance: Removes encrypted card data from agent_sessions after 24 hours.
This minimizes retention of sensitive authentication data per PCI requirement 3.2.';

-- Create a cron job to run the cleanup daily
-- Note: This requires pg_cron extension which is available on Supabase
DO $$
BEGIN
  -- Check if pg_cron is available
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    -- Schedule cleanup to run every hour
    PERFORM cron.schedule(
      'cleanup-expired-card-data',
      '0 * * * *',  -- Run every hour at minute 0
      'SELECT cleanup_expired_card_data()'
    );
    RAISE NOTICE 'Scheduled hourly cleanup of expired card data';
  ELSE
    RAISE NOTICE 'pg_cron not available - manual cleanup will be required';
  END IF;
EXCEPTION WHEN OTHERS THEN
  -- pg_cron might not be available, log and continue
  RAISE NOTICE 'Could not schedule cron job: %. Manual cleanup will be required.', SQLERRM;
END;
$$;

-- Also clean up verification codes after order completion
-- Verification codes should not be retained indefinitely
CREATE OR REPLACE FUNCTION cleanup_verification_codes()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  -- Clear verification codes for completed/failed orders older than 24 hours
  UPDATE orders
  SET verification_code = NULL
  WHERE verification_code IS NOT NULL
    AND status IN ('completed', 'failed', 'cancelled')
    AND updated_at < NOW() - INTERVAL '24 hours';
END;
$$;

GRANT EXECUTE ON FUNCTION cleanup_verification_codes() TO service_role;

COMMENT ON FUNCTION cleanup_verification_codes() IS
'PCI-DSS compliance: Removes verification codes after order completion to minimize data retention.';

-- Add encrypted_at column to restaurants to track when API keys were encrypted
-- This helps identify plaintext keys that need migration
ALTER TABLE restaurants
ADD COLUMN IF NOT EXISTS heartland_api_key_encrypted_at TIMESTAMPTZ;

COMMENT ON COLUMN restaurants.heartland_api_key_encrypted_at IS
'Timestamp when heartland_api_key was encrypted. NULL indicates plaintext (needs migration).';

-- Schedule verification code cleanup too
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.schedule(
      'cleanup-verification-codes',
      '30 * * * *',  -- Run every hour at minute 30
      'SELECT cleanup_verification_codes()'
    );
    RAISE NOTICE 'Scheduled hourly cleanup of verification codes';
  END IF;
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'Could not schedule verification code cleanup: %', SQLERRM;
END;
$$;
