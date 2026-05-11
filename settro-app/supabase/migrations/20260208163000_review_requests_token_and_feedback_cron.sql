-- Support tracked Google review links sent after 5-star feedback (SMS/DM).
ALTER TABLE public.review_requests
ADD COLUMN IF NOT EXISTS token TEXT;

-- Optional uniqueness (token-based links). If token is null, it won't conflict.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_indexes
    WHERE schemaname = 'public'
      AND indexname = 'idx_review_requests_token_unique'
  ) THEN
    CREATE UNIQUE INDEX idx_review_requests_token_unique ON public.review_requests(token) WHERE token IS NOT NULL;
  END IF;
END $$;

-- Replace the legacy DB-side SMS-only feedback cron with an HTTP call to the API,
-- so feedback prompts work across SMS, Facebook DM, and Instagram DM.
-- (The old function inserts outbound_sms events but does not actually send messages.)
DO $$
BEGIN
  -- Unschedule if it exists (safe in staging/prod drift).
  PERFORM cron.unschedule('process-feedback-requests');
EXCEPTION
  WHEN undefined_function THEN
    -- pg_cron not available
    NULL;
  WHEN others THEN
    NULL;
END $$;

-- Recreate job to call the backend API every 5 minutes.
-- NOTE: This is intentionally environment-specific (devapi) to match staging.
DO $$
BEGIN
  PERFORM cron.schedule(
    'process-feedback-requests',
    '*/5 * * * *',
    $cmd$
      select net.http_post(
        url := 'https://devapi.settro.net/cron/process-feedback-requests',
        headers := jsonb_build_object(
          'Content-Type', 'application/json',
          'Authorization', 'Bearer ' || current_setting('app.settings.cron_secret', true)
        ),
        body := '{}'::jsonb
      );
    $cmd$
  );
EXCEPTION
  WHEN undefined_function THEN
    NULL;
  WHEN others THEN
    NULL;
END $$;

