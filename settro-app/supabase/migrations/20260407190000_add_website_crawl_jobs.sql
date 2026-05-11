CREATE TABLE IF NOT EXISTS website_crawl_jobs (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  restaurant_id UUID NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  requested_by_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  website_url TEXT NOT NULL,
  normalized_root_url TEXT NOT NULL,
  purpose TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued',
  attempt_count INTEGER NOT NULL DEFAULT 0,
  claimed_at TIMESTAMPTZ,
  started_at TIMESTAMPTZ,
  finished_at TIMESTAMPTZ,
  error_code TEXT,
  error_message TEXT,
  result_json JSONB,
  diagnostics_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  correlation_id TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_website_crawl_jobs_status
    CHECK (status IN ('queued', 'running', 'succeeded', 'failed', 'cancelled', 'timed_out'))
);

CREATE INDEX IF NOT EXISTS idx_website_crawl_jobs_claim
  ON website_crawl_jobs (status, updated_at, created_at)
  WHERE status IN ('queued', 'running');

CREATE INDEX IF NOT EXISTS idx_website_crawl_jobs_restaurant_purpose
  ON website_crawl_jobs (restaurant_id, purpose, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_website_crawl_jobs_root
  ON website_crawl_jobs (restaurant_id, purpose, normalized_root_url, created_at DESC);

DROP TRIGGER IF EXISTS update_website_crawl_jobs_updated_at ON website_crawl_jobs;
CREATE TRIGGER update_website_crawl_jobs_updated_at
  BEFORE UPDATE ON website_crawl_jobs
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
