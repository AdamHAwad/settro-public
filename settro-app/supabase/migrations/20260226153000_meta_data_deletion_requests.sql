-- Meta Data Deletion Callback support
-- Adds request-tracking storage and ASID mapping fields used for Meta deletion requests.

CREATE TABLE IF NOT EXISTS meta_data_deletion_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  confirmation_code TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL CHECK (status IN ('received', 'queued', 'processing', 'completed', 'no_data_found', 'failed')),
  provider TEXT,
  app_scoped_user_id TEXT,
  app_scoped_user_id_hash TEXT,
  signed_request_hash TEXT NOT NULL UNIQUE,
  request_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  result_summary JSONB,
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  queued_at TIMESTAMPTZ,
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_meta_deletion_requests_status
  ON meta_data_deletion_requests(status);

CREATE INDEX IF NOT EXISTS idx_meta_deletion_requests_created_at
  ON meta_data_deletion_requests(created_at DESC);

CREATE INDEX IF NOT EXISTS idx_meta_deletion_requests_user_hash
  ON meta_data_deletion_requests(app_scoped_user_id_hash);

ALTER TABLE restaurants
  ADD COLUMN IF NOT EXISTS facebook_oauth_user_id TEXT,
  ADD COLUMN IF NOT EXISTS instagram_oauth_user_id TEXT;

CREATE INDEX IF NOT EXISTS idx_restaurants_facebook_oauth_user_id
  ON restaurants(facebook_oauth_user_id)
  WHERE facebook_oauth_user_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_restaurants_instagram_oauth_user_id
  ON restaurants(instagram_oauth_user_id)
  WHERE instagram_oauth_user_id IS NOT NULL;

DROP TRIGGER IF EXISTS update_meta_data_deletion_requests_updated_at
  ON meta_data_deletion_requests;

CREATE TRIGGER update_meta_data_deletion_requests_updated_at
  BEFORE UPDATE ON meta_data_deletion_requests
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();

GRANT ALL ON meta_data_deletion_requests TO service_role;

COMMENT ON TABLE meta_data_deletion_requests IS 'Tracks Meta data deletion callback requests and processing state.';
COMMENT ON COLUMN meta_data_deletion_requests.confirmation_code IS 'Opaque code returned to Meta and shown on status page.';
COMMENT ON COLUMN meta_data_deletion_requests.signed_request_hash IS 'Deterministic SHA-256 hash of signed_request for idempotency.';
COMMENT ON COLUMN restaurants.facebook_oauth_user_id IS 'Meta app-scoped user id from Facebook OAuth (/me) used for deletion callback matching.';
COMMENT ON COLUMN restaurants.instagram_oauth_user_id IS 'Meta app-scoped user id from Instagram OAuth flow used for deletion callback matching.';
